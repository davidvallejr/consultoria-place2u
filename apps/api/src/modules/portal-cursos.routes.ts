/**
 * Portal de cursos.
 *  Público:   GET /aulas e /aulas/:slug (páginas de divulgação), POST /api/aluno/cadastro | entrar | recuperar | nova-senha
 *  Aluno:     /api/aluno/* com o cookie próprio (p2u_aluno): nunca vale no painel da equipe
 *  Liderança: /api/portal-cursos/* (diretoria e heads): leads, vendas, preços e páginas
 */
import { Hono, type Context, type MiddlewareHandler } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import { z } from "zod";
import { portalCursos as PC, tiposUsuario as TU } from "@place2u/domain";
import { sql } from "../db.ts";
import { env, isProd } from "../env.ts";
import { audit } from "../lib/audit.ts";
import { checkPassword, hashToken, newToken, sameOriginWrites, type Viewer } from "../lib/auth.ts";
import { AppError, body, forbidden, notFound } from "../lib/http.ts";
import { rateLimit } from "../lib/ratelimit.ts";
import { urlBase } from "../plataforma/consultorias.service.ts";
import { linkPedido } from "./placepay.service.ts";
import * as S from "./portal-cursos.service.ts";

type Row = Record<string, any>;
declare module "hono" { interface ContextVariableMap { aluno: Row & { id: string } } }

/* ═══════════════ Páginas de divulgação ═══════════════ */
const pagina = (c: Context, html: string | null) => {
  c.header("Cache-Control", "no-store");
  return html ? c.html(html) : c.html('<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Cursos</title><body style="font-family:system-ui;background:#0b1020;color:#e8ecf5;display:grid;place-items:center;min-height:100vh;margin:0;text-align:center;padding:24px"><div><h1 style="font-size:22px">Esta página não está no ar.</h1><p><a style="color:#ffb27a" href="/aulas">Ver os cursos</a></p></div>', 404);
};
export const paginaVitrine = async (c: Context) => pagina(c, await S.vitrine());
export const paginaCurso = async (c: Context) => pagina(c, await S.paginaDoCurso((c.req.param("slug") ?? "").slice(0, 80)));

/* ═══════════════ Aluno ═══════════════ */
const COOKIE = "p2u_aluno", DIAS = 60;
async function abrirSessao(c: Context, alunoId: string) {
  const token = newToken(), expires = new Date(Date.now() + DIAS * 86_400_000);
  await sql`INSERT INTO alunos_sessoes (id, aluno_id, expira_em) VALUES (${hashToken(token)}, ${alunoId}, ${expires})`;
  setCookie(c, COOKIE, token, { httpOnly: true, secure: isProd || env.PUBLIC_URL.startsWith("https://"), sameSite: "Lax", path: "/", expires });
}
const exigeAluno: MiddlewareHandler = async (c, next) => {
  await S.exigirPortal();
  const token = getCookie(c, COOKIE);
  const [a] = token ? await sql<Row[]>`SELECT a.* FROM alunos_sessoes s JOIN alunos a ON a.id = s.aluno_id WHERE s.id = ${hashToken(token)} AND s.expira_em > now() AND a.ativo` : [];
  if (!a) throw new AppError(401, "Entre para continuar.");
  if (!a.ultimo_acesso || Date.now() - new Date(a.ultimo_acesso).getTime() > 600_000) void sql`UPDATE alunos SET ultimo_acesso = now() WHERE id = ${a.id}`.catch(() => {});
  c.set("aluno", a as never);
  await next();
};
const texto = (max: number, min = 1) => z.string().trim().min(min, "preencha").max(max);
const email = z.string().trim().toLowerCase().email("e-mail inválido").max(200);
const senha = z.string().min(8, "use 8 caracteres ou mais").max(200);

export const alunoRoutes = new Hono();
alunoRoutes.use("*", sameOriginWrites, async (c, next) => { c.header("Cache-Control", "no-store"); await next(); });
alunoRoutes.post("/cadastro", rateLimit("aluno-cadastro", 15, 60 * 60_000), async (c) => {
  const b = await body(c, z.object({ nome: texto(120, 3), email, telefone: texto(30), empresa: texto(160), nicho: texto(160), canais: z.array(z.enum(PC.CANAIS_LEAD)).min(1, "marque ao menos uma opção").max(8), funcionarios: z.enum(PC.FUNCIONARIOS_LEAD), faturamento: z.enum(PC.FATURAMENTO_LEAD),
    senha, curso_id: z.string().uuid().nullable(), origem: z.record(z.string().max(40), z.string().max(300)).refine((o) => Object.keys(o).length <= 12).default({}), aceite: z.literal(true) }));
  const a = await S.cadastrar(b);
  await abrirSessao(c, a.id);
  return c.json({ ok: true }, 201);
});
// por IP e por conta: senha errada não vira adivinhação
const erros = new Map<string, { n: number; ate: number }>();
alunoRoutes.post("/entrar", rateLimit("aluno-entrar", 30, 10 * 60_000, true), async (c) => {
  await S.exigirPortal();
  const b = await body(c, z.object({ email, senha: z.string().min(1).max(200) }));
  const e = erros.get(b.email);
  if (e && e.n >= 8 && e.ate > Date.now()) throw new AppError(429, "Muitas tentativas. Aguarde 15 minutos ou crie uma nova senha.");
  const [a] = await sql<Row[]>`SELECT id, senha_hash FROM alunos WHERE email = ${b.email} AND ativo`;
  if (!(await checkPassword(b.senha, a?.senha_hash ?? null))) {
    erros.set(b.email, { n: (e && e.ate > Date.now() ? e.n : 0) + 1, ate: Date.now() + 15 * 60_000 });
    if (erros.size > 5000) for (const [k, v] of erros) if (v.ate < Date.now()) erros.delete(k);
    throw new AppError(422, "E-mail ou senha incorretos.");
  }
  erros.delete(b.email);
  await abrirSessao(c, a.id);
  return c.json({ ok: true });
});
alunoRoutes.post("/recuperar", rateLimit("aluno-recuperar", 6, 15 * 60_000), async (c) => { await S.exigirPortal(); const b = await body(c, z.object({ email })); await S.pedirCodigo(b.email); return c.json({ ok: true }); });
alunoRoutes.post("/nova-senha", rateLimit("aluno-nova-senha", 20, 15 * 60_000), async (c) => { const b = await body(c, z.object({ email, codigo: texto(12), senha })); await abrirSessao(c, await S.novaSenha(b.email, b.codigo, b.senha)); return c.json({ ok: true }); });
alunoRoutes.post("/sair", async (c) => { const t = getCookie(c, COOKIE); if (t) await sql`DELETE FROM alunos_sessoes WHERE id = ${hashToken(t)}`; deleteCookie(c, COOKIE, { path: "/" }); return c.json({ ok: true }); });

alunoRoutes.use("*", exigeAluno);
alunoRoutes.get("/eu", async (c) => { const a = c.get("aluno"), cfg = await S.configPortal(); return c.json({ nome: a.nome, email: a.email, empresa: a.empresa, gratis_ate: a.gratis_ate, tudo_ate: a.tudo_ate, hora_centavos: cfg.hora_centavos }); });
alunoRoutes.get("/cursos", async (c) => c.json({ itens: await S.cursosDoPortal(c.get("aluno")) }));
alunoRoutes.get("/cursos/:id", async (c) => c.json(await S.cursoDoPortal(c.get("aluno"), c.req.param("id"))));
alunoRoutes.put("/cursos/:id", async (c) => {
  const b = await body(c, z.object({ meu: z.boolean() })), a = c.get("aluno"), k = await S.cursoDoPortal(a, c.req.param("id"));
  if (b.meu) await sql`INSERT INTO aluno_cursos (aluno_id, curso_id) VALUES (${a.id}, ${k.id}) ON CONFLICT DO NOTHING`; else await sql`DELETE FROM aluno_cursos WHERE aluno_id = ${a.id} AND curso_id = ${k.id}`;
  return c.json({ ok: true });
});
alunoRoutes.get("/aulas/:id", async (c) => c.json(await S.aulaDoPortal(c.get("aluno"), c.req.param("id"))));
alunoRoutes.post("/aulas/:id/concluir", async (c) => { const b = await body(c, z.object({ feita: z.boolean() })); await S.concluirAulaPortal(c.get("aluno"), c.req.param("id"), b.feita); return c.json({ ok: true }); });
alunoRoutes.get("/compras", async (c) => c.json({ itens: await S.comprasDe(c.get("aluno").id) }));
alunoRoutes.post("/comprar", rateLimit("aluno-comprar", 60, 60 * 60_000), async (c) => c.json(await S.comprar(c.get("aluno"), await body(c, z.discriminatedUnion("tipo", [
  z.object({ tipo: z.literal("aula"), aula_id: z.string().uuid() }), z.object({ tipo: z.literal("curso"), curso_id: z.string().uuid() }),
  z.object({ tipo: z.literal("hora"), horas: z.number().int().min(1).max(20), recado: z.string().trim().max(1000).nullable().optional() })]))), 201));
alunoRoutes.get("/tarefas", async (c) => c.json({ itens: await sql<Row[]>`SELECT id, titulo, prazo, feita_em FROM aluno_tarefas WHERE aluno_id = ${c.get("aluno").id} ORDER BY feita_em IS NOT NULL, prazo NULLS LAST, criado_em` }));
alunoRoutes.post("/tarefas", async (c) => {
  const b = await body(c, z.object({ titulo: texto(200), prazo: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional() })), a = c.get("aluno");
  const [{ n }] = await sql<{ n: number }[]>`SELECT count(*)::int AS n FROM aluno_tarefas WHERE aluno_id = ${a.id}` as unknown as [{ n: number }];
  if (n >= 500) throw new AppError(409, "Apague algumas tarefas antigas para criar novas.");
  const [t] = await sql<Row[]>`INSERT INTO aluno_tarefas (aluno_id, titulo, prazo) VALUES (${a.id}, ${b.titulo}, ${b.prazo ?? null}) RETURNING id`;
  return c.json(t, 201);
});
alunoRoutes.patch("/tarefas/:id", async (c) => { const b = await body(c, z.object({ feita: z.boolean() })); await sql`UPDATE aluno_tarefas SET feita_em = ${b.feita ? sql`now()` : null} WHERE id = ${c.req.param("id")} AND aluno_id = ${c.get("aluno").id}`; return c.json({ ok: true }); });
alunoRoutes.delete("/tarefas/:id", async (c) => { await sql`DELETE FROM aluno_tarefas WHERE id = ${c.req.param("id")} AND aluno_id = ${c.get("aluno").id}`; return c.json({ ok: true }); });

/* ═══════════════ Liderança ═══════════════ */
export const ehLideranca = (v: Viewer) => v.isAdmin || v.papel === "head" || (!!v.tipo && TU.tipoLidera(v.tipo));
export const portalCursosRoutes = new Hono();
portalCursosRoutes.use("*", async (c, next) => { if (!ehLideranca(c.get("viewer"))) throw forbidden("Esta área é da diretoria e dos heads."); await next(); });
const centavos = z.number().int().min(100, "o mínimo é R$ 1,00").max(10_000_000);

portalCursosRoutes.get("/", async (c) => {
  await S.garantirSlugs();
  const { crm_chave, ...cfg } = await S.configPortal(), base = urlBase();
  const cursos = await sql<Row[]>`SELECT k.id, k.titulo, k.slug, k.portal, k.publicado, k.preco_aula_centavos, k.preco_curso_centavos, (SELECT count(*)::int FROM curso_aulas a JOIN curso_modulos m ON m.id = a.modulo_id WHERE m.curso_id = k.id) AS aulas,
    (SELECT count(*)::int FROM alunos a WHERE a.curso_origem = k.id) AS cadastros FROM cursos k WHERE k.publicos = '{}' OR 'cliente' = ANY(k.publicos) OR k.portal ORDER BY k.ordem, k.criado_em`;
  return c.json({ config: { ...cfg, tem_crm_chave: !!crm_chave }, link: `${base}/aulas`, pode_config: c.get("viewer").isAdmin, cursos: cursos.map((k) => ({ ...k, link: k.portal && k.publicado && k.slug ? `${base}/aulas/${k.slug}` : null })) });
});
portalCursosRoutes.put("/config", async (c) => {
  const v = c.get("viewer"); if (!v.isAdmin) throw forbidden("Só a diretoria altera a configuração do portal.");
  const b = await body(c, z.object({ ativo: z.boolean(), dias: z.number().int().min(1).max(90), preco_aula_centavos: centavos, hora_centavos: centavos,
    crm_url: z.string().trim().url("endereço inválido").startsWith("https://", "use um endereço https").max(500).nullable(), crm_chave: z.string().trim().min(8).max(300).optional() }).partial());
  await S.salvarConfigPortal(b);
  if (b.crm_url) void S.enviarPendentes().catch((e) => console.error("[portal] crm:", (e as Error).message));
  await audit(sql, { userId: v.userId, entidade: "config", acao: "portal-cursos", depois: { ...b, crm_chave: b.crm_chave ? "(trocada)" : undefined } });
  return c.json({ ok: true });
});
portalCursosRoutes.get("/alunos", async (c) => c.json({ itens: await sql<Row[]>`SELECT a.id, a.nome, a.email, a.telefone, a.empresa, a.nicho, a.canais, a.funcionarios, a.faturamento, a.origem, a.gratis_ate, a.tudo_ate, a.ativo, a.crm_status, a.crm_erro, a.ultimo_acesso, a.criado_em, a.etapa, a.anotacao, a.etapa_em, u.nome AS etapa_por, k.titulo AS curso,
    (SELECT coalesce(sum(p.total_centavos), 0)::int FROM aluno_compras x JOIN pp_pedidos p ON p.id = x.pedido_id WHERE x.aluno_id = a.id AND p.status NOT IN ('pago','cancelado')) AS em_aberto,
    (SELECT count(*)::int FROM aluno_progresso p WHERE p.aluno_id = a.id) AS aulas_vistas,
    (SELECT coalesce(sum(p.total_centavos), 0)::int FROM aluno_compras x JOIN pp_pedidos p ON p.id = x.pedido_id WHERE x.aluno_id = a.id AND p.status = 'pago') AS comprou
  FROM alunos a LEFT JOIN cursos k ON k.id = a.curso_origem LEFT JOIN usuarios u ON u.id = a.etapa_por ORDER BY a.criado_em DESC LIMIT 5000` }));
/** teste = renova as aulas abertas; tudo = abre todas as aulas; conta a partir de hoje (ou do fim, se ainda vale) */
portalCursosRoutes.post("/alunos/:id/liberar", async (c) => {
  const v = c.get("viewer"), b = await body(c, z.object({ o_que: z.enum(["teste", "tudo"]), dias: z.number().int().min(0).max(365) })), id = c.req.param("id");
  const col = b.o_que === "tudo" ? "tudo_ate" : "gratis_ate";
  const [a] = await sql<Row[]>`UPDATE alunos SET ${sql(col)} = ${b.dias ? sql`greatest(now(), coalesce(${sql(col)}, now())) + ${b.dias} * interval '1 day'` : sql`now()`} WHERE id = ${id} RETURNING id`;
  if (!a) throw notFound("Cadastro não encontrado.");
  await audit(sql, { userId: v.userId, entidade: "aluno", entidadeId: id, acao: `liberar-${b.o_que}`, depois: { dias: b.dias } });
  return c.json({ ok: true });
});
portalCursosRoutes.patch("/alunos/:id", async (c) => {
  const v = c.get("viewer"), b = await body(c, z.object({ ativo: z.boolean(), etapa: z.enum(PC.ETAPAS_LEAD.map((e) => e.id) as [PC.EtapaLead, ...PC.EtapaLead[]]), anotacao: z.string().trim().max(2000).nullable() }).partial()), id = c.req.param("id");
  if (!Object.keys(b).length) throw new AppError(422, "Nada para alterar.");
  const [a] = await sql<Row[]>`UPDATE alunos SET ${sql({ ...b, ...(b.etapa ? { etapa_em: sql`now()`, etapa_por: v.userId } : {}) } as Row)} WHERE id = ${id} RETURNING id`;
  if (!a) throw notFound("Cadastro não encontrado.");
  if (b.ativo === undefined) { if (b.etapa) await audit(sql, { userId: v.userId, entidade: "aluno", entidadeId: id, acao: `etapa-${b.etapa}` }); return c.json({ ok: true }); }
  if (!b.ativo) await sql`DELETE FROM alunos_sessoes WHERE aluno_id = ${id}`;
  await audit(sql, { userId: v.userId, entidade: "aluno", entidadeId: id, acao: b.ativo ? "reativar" : "bloquear" });
  return c.json({ ok: true });
});
portalCursosRoutes.post("/alunos/:id/crm", async (c) => { const r = await S.enviarLead(c.req.param("id")); if (!r.ok) throw new AppError(409, r.erro!); return c.json(r); });
portalCursosRoutes.get("/vendas", async (c) => {
  const rs = await sql<Row[]>`SELECT c.id, c.tipo, c.horas, c.recado, c.atendida_em, c.criado_em, a.nome, a.telefone, a.empresa, p.produto, p.total_centavos, p.status, p.token, k.titulo AS curso, (SELECT max(x.pago_em) FROM pp_cobrancas x WHERE x.pedido_id = p.id) AS pago_em
    FROM aluno_compras c JOIN alunos a ON a.id = c.aluno_id JOIN pp_pedidos p ON p.id = c.pedido_id LEFT JOIN cursos k ON k.id = c.curso_id WHERE p.status <> 'cancelado' ORDER BY c.criado_em DESC LIMIT 5000`;
  return c.json({ itens: rs.map(({ token, ...r }) => ({ ...r, link: linkPedido(token) })) });
});
portalCursosRoutes.patch("/vendas/:id", async (c) => { const b = await body(c, z.object({ atendida: z.boolean() })); await sql`UPDATE aluno_compras SET atendida_em = ${b.atendida ? sql`now()` : null}, atendida_por = ${b.atendida ? c.get("viewer").userId : null} WHERE id = ${c.req.param("id")} AND tipo = 'hora'`; return c.json({ ok: true }); });

/** preço, página e liberação por aula (a estrutura do curso continua em /api/cursos) */
portalCursosRoutes.get("/cursos/:id", async (c) => {
  await S.garantirSlugs();
  const id = c.req.param("id"), [k] = await sql<Row[]>`SELECT id, titulo, portal, publicado, slug, preco_aula_centavos, preco_curso_centavos FROM cursos WHERE id = ${id}`;
  if (!k) throw notFound("Curso não encontrado.");
  return c.json({ ...k, preco_padrao_centavos: (await S.configPortal()).preco_aula_centavos, link: k.portal && k.publicado && k.slug ? `${urlBase()}/aulas/${k.slug}` : null, pagina: await S.dadosPagina(id),
    aulas: await sql<Row[]>`SELECT a.id, a.liberacao, a.preco_centavos FROM curso_aulas a JOIN curso_modulos m ON m.id = a.modulo_id WHERE m.curso_id = ${id}` });
});
const linhas = z.array(z.string().trim().max(200)).max(12);
portalCursosRoutes.patch("/cursos/:id", async (c) => {
  const b = await body(c, z.object({ portal: z.boolean(), preco_aula_centavos: centavos.nullable(), preco_curso_centavos: centavos.nullable(),
    pagina: z.object({ titulo: z.string().max(160), abertura: z.string().max(1200), para_quem: linhas, aprende: linhas, botao: z.string().max(40), cases: z.boolean() }).partial() }).partial());
  if (!Object.keys(b).length) throw new AppError(400, "Nada para alterar.");
  const { pagina: p, ...r } = b;
  const [k] = await sql`UPDATE cursos SET ${sql({ ...r, ...(p ? { pagina: sql.json(p as never) } : {}), atualizado_em: sql`now()` } as Row)} WHERE id = ${c.req.param("id")} RETURNING id`;
  if (!k) throw notFound("Curso não encontrado.");
  return c.json({ ok: true });
});
portalCursosRoutes.patch("/aulas/:id", async (c) => {
  const b = await body(c, z.object({ liberacao: z.enum(["livre", "paga"]).nullable(), preco_centavos: centavos.nullable() }).partial());
  if (!Object.keys(b).length) throw new AppError(400, "Nada para alterar.");
  const [a] = await sql`UPDATE curso_aulas SET ${sql(b as Row)} WHERE id = ${c.req.param("id")} RETURNING id`;
  if (!a) throw notFound("Aula não encontrada.");
  return c.json({ ok: true });
});
