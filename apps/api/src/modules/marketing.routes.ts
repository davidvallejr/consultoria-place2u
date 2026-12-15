/**
 * /api/marketing — o menu Marketing: só a equipe de Marketing (marketing, head de marketing) e a diretoria. A trava da tela
 * (/marketing, `so` em tipos-usuario.ts) já barra os outros tipos; aqui a rota confere de novo (white label sem padrão).
 *
 *  - painel: o que é meu agora, o que acabou de ser liberado para mim, projetos, eventos e gravações esperando o consultor;
 *  - tarefas: individuais ou de projeto, com dependência entre pessoas (só começa quando o que ela espera está feito);
 *  - projetos: andamento pelas tarefas, fecha em 100% só com tudo feito;
 *  - rotinas do cargo, eventos, plano, processos (viram projeto), produtividade e ritmo de gravação de cada pessoa.
 * Rotas fixas antes de /:id.
 */
import { Hono } from "hono";
import { z } from "zod";
import { addDaysIso, marketing as M, tiposUsuario as TU, todaySP } from "@place2u/domain";
import { sql, type Tx } from "../db.ts";
import type { Viewer } from "../lib/auth.ts";
import { audit } from "../lib/audit.ts";
import { AppError, body, conflict, notFound, query } from "../lib/http.ts";
import { notificarUsuarios } from "./avisos-internos.service.ts";

type Row = Record<string, any>;
type C = { get: (k: "viewer") => Viewer };
export const marketingRoutes = new Hono<{ Variables: { viewer: Viewer } }>();
const r = marketingRoutes;

const TIPOS_MKT = ["diretoria", "marketing", "head_marketing"];
export const ehMkt = (v: Viewer) => v.isAdmin || TIPOS_MKT.includes(v.tipo ?? "");
/** quem organiza o setor: diretoria e head de marketing (mexe no que é dos outros, processos e plano) */
const gestor = (v: Viewer) => v.isAdmin || v.tipo === "head_marketing";
r.use("*", async (c, next) => { if (!ehMkt(c.get("viewer"))) throw new AppError(403, "O menu Marketing é só da equipe de Marketing e da diretoria."); await next(); });

const uuid = z.string().uuid();
const dia = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "data inválida (AAAA-MM-DD)").refine((d) => !Number.isNaN(Date.parse(`${d}T12:00:00Z`)), "data inválida");
const texto = (max: number) => z.string().trim().max(max);
const id = (c: { req: { param: (k: string) => string } }) => { const x = c.req.param("id"); if (!/^[0-9a-f-]{36}$/i.test(x)) throw notFound(); return x; };

/** a equipe de Marketing (quem pode ser responsável): marketing, head de marketing e diretoria */
async function equipe() {
  const us = await sql<Row[]>`SELECT u.id, u.nome, u.papel, u.tipo_uso, e.cargo, e.foto_url FROM usuarios u LEFT JOIN especialistas e ON e.usuario_id = u.id
    WHERE u.ativo AND u.papel NOT IN ('cliente', 'prestador', 'closer') ORDER BY u.nome`;
  return us.map((u) => ({ id: u.id as string, nome: u.nome as string, foto_url: u.foto_url as string | null, tipo: TU.tipoDoUsuario(u as { papel: string; cargo: string | null; tipo_uso: string | null }) }))
    .filter((u) => TIPOS_MKT.includes(u.tipo)).map((u) => ({ ...u, tipo_txt: TU.tipoTxt(u.tipo) }));
}
async function exigirDaEquipe(uid: string | null | undefined) {
  if (!uid) return;
  if (!(await equipe()).some((u) => u.id === uid)) throw new AppError(422, "O responsável precisa ser da equipe de Marketing (ou da diretoria).");
}

r.get("/equipe", async (c) => c.json({ items: await equipe(), eu: c.get("viewer").userId, gestor: gestor(c.get("viewer")) }));

// ── tarefas ────────────────────────────────────────────────────────────────────────────────────────────────────────
const COLS_T = sql`t.id, t.projeto_id, t.titulo, t.descricao, t.responsavel_id, t.prazo::text AS prazo, t.status, t.prioridade, t.ordem, t.entrega,
  t.iniciada_em, t.concluida_em, t.criado_por, t.criado_em, u.nome AS responsavel_nome, p.titulo AS projeto_titulo, p.dono_id AS projeto_dono,
  coalesce((SELECT array_agg(d.depende_de) FROM mkt_tarefa_deps d WHERE d.tarefa_id = t.id), '{}') AS depende,
  coalesce((SELECT array_agg(d.tarefa_id) FROM mkt_tarefa_deps d WHERE d.depende_de = t.id), '{}') AS libera`;
const FROM_T = sql`mkt_tarefas t LEFT JOIN usuarios u ON u.id = t.responsavel_id LEFT JOIN mkt_projetos p ON p.id = t.projeto_id`;

/** completa cada tarefa com o que ela espera (título e quem) e quantas tarefas ela segura */
async function enriquecer(ts: Row[]): Promise<Row[]> {
  const ids = [...new Set(ts.flatMap((t) => [...t.depende, ...t.libera]))];
  const outras = ids.length ? await sql<Row[]>`SELECT t.id, t.titulo, t.status, t.responsavel_id, u.nome AS responsavel_nome FROM mkt_tarefas t LEFT JOIN usuarios u ON u.id = t.responsavel_id WHERE t.id = ANY(${ids})` : [];
  const por = new Map(outras.map((o) => [o.id, o]));
  const hoje = todaySP();
  return ts.map((t) => {
    const espera = (t.depende as string[]).map((d) => por.get(d)).filter((d) => d && d.status !== "feita").map((d) => ({ id: d!.id, titulo: d!.titulo, responsavel_nome: d!.responsavel_nome }));
    const segura = t.status === "feita" ? [] : (t.libera as string[]).map((d) => por.get(d)).filter((d) => d && d.status !== "feita").map((d) => ({ id: d!.id, titulo: d!.titulo, responsavel_nome: d!.responsavel_nome }));
    return { ...t, espera, segura, bloqueada: espera.length > 0, atrasada: t.status !== "feita" && !!t.prazo && t.prazo < hoje };
  });
}
async function tarefa(tid: string) {
  const [t] = await sql<Row[]>`SELECT ${COLS_T} FROM ${FROM_T} WHERE t.id = ${tid}`;
  if (!t) throw notFound("Tarefa não encontrada.");
  return t;
}
/** mexe na tarefa: quem criou, o responsável, o dono do projeto e a gestão */
const podeEditar = (v: Viewer, t: Row) => gestor(v) || [t.criado_por, t.responsavel_id, t.projeto_dono].includes(v.userId);

r.get("/tarefas", async (c) => {
  const v = c.get("viewer");
  const q = query(c, z.object({ quem: z.string().optional(), projeto: uuid.optional(), abertas: z.enum(["1", "0"]).optional() }));
  const quem = q.quem === "eu" || !q.quem ? v.userId : q.quem === "todos" ? null : q.quem;
  if (quem && !/^[0-9a-f-]{36}$/i.test(quem)) throw new AppError(422, "Pessoa inválida.");
  const ts = await sql<Row[]>`SELECT ${COLS_T} FROM ${FROM_T} WHERE true
    ${q.projeto ? sql`AND t.projeto_id = ${q.projeto}` : q.quem === "todos" ? sql`` : sql`AND t.responsavel_id = ${quem}`}
    ${q.abertas === "0" ? sql`` : sql`AND (t.status <> 'feita' OR t.concluida_em > now() - interval '7 days')`}
    ORDER BY t.status = 'feita', t.prazo NULLS LAST, t.prioridade, t.ordem, t.criado_em LIMIT 500`;
  return c.json({ items: await enriquecer(ts) });
});

const novaTarefa = z.object({
  titulo: texto(200).min(1, "Dê um título à tarefa."), descricao: texto(4000).nullish(), responsavel_id: uuid.nullish(), prazo: dia.nullish(),
  prioridade: z.number().int().min(1).max(3).default(2), projeto_id: uuid.nullish(), depende: z.array(uuid).max(30).default([]),
});
r.post("/tarefas", async (c) => {
  const v = c.get("viewer");
  const b = await body(c, novaTarefa);
  await exigirDaEquipe(b.responsavel_id);
  if (b.projeto_id) { const [p] = await sql`SELECT id FROM mkt_projetos WHERE id = ${b.projeto_id}`; if (!p) throw notFound("Projeto não encontrado."); }
  const tid = await sql.begin(async (tx) => {
    const [{ ordem }] = await tx<{ ordem: number }[]>`SELECT coalesce(max(ordem), 0) + 1 AS ordem FROM mkt_tarefas WHERE projeto_id IS NOT DISTINCT FROM ${b.projeto_id ?? null}`;
    const [t] = await tx<Row[]>`INSERT INTO mkt_tarefas ${tx({ titulo: b.titulo, descricao: b.descricao ?? null, responsavel_id: b.responsavel_id ?? v.userId, prazo: b.prazo ?? null, prioridade: b.prioridade, projeto_id: b.projeto_id ?? null, ordem, criado_por: v.userId })} RETURNING id`;
    await gravarDeps(tx, t!.id, b.depende, b.projeto_id ?? null);
    if (b.projeto_id) await recalcularProjeto(tx, b.projeto_id);
    return t!.id as string;
  });
  await audit(sql, { userId: v.userId, entidade: "mkt_tarefa", entidadeId: tid, acao: "criar", depois: b });
  if ((b.responsavel_id ?? v.userId) !== v.userId) await notificarUsuarios([b.responsavel_id!], { tipo: "mkt_tarefa", titulo: `Tarefa nova para você: ${b.titulo}`, texto: `${v.nome.split(" ")[0]} passou${b.prazo ? `, prazo ${b.prazo.split("-").reverse().join("/")}` : ""}.`, link: "/marketing/tarefas" });
  return c.json((await enriquecer([await tarefa(tid)]))[0], 201);
});

/** grava as dependências (só tarefas do mesmo projeto, sem ciclo) */
async function gravarDeps(tx: Tx, tid: string, depende: string[], projetoId: string | null) {
  const lista = [...new Set(depende)].filter((d) => d !== tid);
  await tx`DELETE FROM mkt_tarefa_deps WHERE tarefa_id = ${tid}`;
  if (!lista.length) return;
  const ok = await tx<{ id: string }[]>`SELECT id FROM mkt_tarefas WHERE id = ANY(${lista}) AND projeto_id IS NOT DISTINCT FROM ${projetoId}`;
  if (ok.length !== lista.length) throw new AppError(422, "Só dá para depender de tarefas do mesmo projeto.");
  const arestas = await tx<{ tarefa_id: string; depende_de: string }[]>`SELECT d.tarefa_id, d.depende_de FROM mkt_tarefa_deps d JOIN mkt_tarefas t ON t.id = d.tarefa_id WHERE t.projeto_id IS NOT DISTINCT FROM ${projetoId}`;
  for (const d of lista) {
    if (M.criaCiclo(arestas, tid, d)) throw conflict("Essa dependência fecha um círculo: uma tarefa ficaria esperando ela mesma.");
    arestas.push({ tarefa_id: tid, depende_de: d });
  }
  await tx`INSERT INTO mkt_tarefa_deps ${tx(lista.map((d) => ({ tarefa_id: tid, depende_de: d })))}`;
}
/** o projeto fecha sozinho quando tudo está feito e reabre se alguma tarefa volta */
async function recalcularProjeto(tx: Tx | typeof sql, pid: string) {
  const [x] = await tx<{ total: number; feitas: number; status: string }[]>`SELECT count(t.id)::int AS total, count(t.id) FILTER (WHERE t.status = 'feita')::int AS feitas, p.status FROM mkt_projetos p LEFT JOIN mkt_tarefas t ON t.projeto_id = p.id WHERE p.id = ${pid} GROUP BY p.status`;
  if (!x) return;
  if (x.total > 0 && x.feitas === x.total && x.status !== "concluido" && x.status !== "cancelado") await tx`UPDATE mkt_projetos SET status = 'concluido', concluido_em = now(), atualizado_em = now() WHERE id = ${pid}`;
  else if (x.status === "concluido" && x.feitas < x.total) await tx`UPDATE mkt_projetos SET status = 'andamento', concluido_em = NULL, atualizado_em = now() WHERE id = ${pid}`;
}

r.patch("/tarefas/:id", async (c) => {
  const v = c.get("viewer"), tid = id(c);
  const b = await body(c, novaTarefa.partial().omit({ projeto_id: true }).extend({ status: z.enum(["a_fazer", "fazendo", "revisao", "feita"]).optional(), entrega: texto(1000).nullish(), prioridade: z.number().int().min(1).max(3).optional() }));
  const [t] = await enriquecer([await tarefa(tid)]);
  if (!podeEditar(v, t!)) throw new AppError(403, "Quem mexe nesta tarefa é o responsável, quem criou, o dono do projeto ou a gestão.");
  if (b.responsavel_id !== undefined) await exigirDaEquipe(b.responsavel_id);
  // a regra do método: só anda quando o que ela espera está feito
  if (b.status && b.status !== "a_fazer" && b.status !== t!.status && t!.bloqueada)
    throw conflict(`Esta tarefa espera: ${t!.espera.map((e: Row) => `"${e.titulo}"${e.responsavel_nome ? ` (${e.responsavel_nome.split(" ")[0]})` : ""}`).join(", ")}.`);
  const campos: Row = { atualizado_em: sql`now()` };
  for (const k of ["titulo", "descricao", "responsavel_id", "prazo", "prioridade", "entrega"] as const) if (b[k] !== undefined) campos[k] = b[k];
  if (b.status && b.status !== t!.status) {
    campos.status = b.status;
    if (b.status === "fazendo" && !t!.iniciada_em) campos.iniciada_em = sql`now()`;
    campos.concluida_em = b.status === "feita" ? sql`now()` : null;
    campos.concluida_por = b.status === "feita" ? v.userId : null;
  }
  await sql.begin(async (tx) => {
    await tx`UPDATE mkt_tarefas SET ${tx(campos)} WHERE id = ${tid}`;
    if (b.depende) await gravarDeps(tx, tid, b.depende, t!.projeto_id);
    if (t!.projeto_id) await recalcularProjeto(tx, t!.projeto_id);
  });
  await audit(sql, { userId: v.userId, entidade: "mkt_tarefa", entidadeId: tid, acao: b.status === "feita" ? "concluir" : "editar", antes: { status: t!.status }, depois: b });
  // terminou: avisa quem estava esperando só por ela
  if (b.status === "feita" && t!.status !== "feita") {
    const liberadas = await sql<{ titulo: string; responsavel_id: string | null }[]>`SELECT t.titulo, t.responsavel_id FROM mkt_tarefas t JOIN mkt_tarefa_deps d ON d.tarefa_id = t.id AND d.depende_de = ${tid}
      WHERE t.status <> 'feita' AND NOT EXISTS (SELECT 1 FROM mkt_tarefa_deps d2 JOIN mkt_tarefas o ON o.id = d2.depende_de WHERE d2.tarefa_id = t.id AND o.status <> 'feita')`;
    for (const l of liberadas) await notificarUsuarios([l.responsavel_id], { tipo: "mkt_liberada", titulo: `Liberou para você: ${l.titulo}`, texto: `${v.nome.split(" ")[0]} terminou "${t!.titulo}".`, link: "/marketing/tarefas" });
  }
  if (b.responsavel_id && b.responsavel_id !== t!.responsavel_id && b.responsavel_id !== v.userId) await notificarUsuarios([b.responsavel_id], { tipo: "mkt_tarefa", titulo: `Tarefa passada para você: ${b.titulo ?? t!.titulo}`, link: "/marketing/tarefas" });
  return c.json((await enriquecer([await tarefa(tid)]))[0]);
});

r.delete("/tarefas/:id", async (c) => {
  const v = c.get("viewer"), tid = id(c);
  const t = await tarefa(tid);
  if (!(gestor(v) || t.criado_por === v.userId || t.projeto_dono === v.userId)) throw new AppError(403, "Quem apaga é quem criou, o dono do projeto ou a gestão.");
  await sql.begin(async (tx) => { await tx`DELETE FROM mkt_tarefas WHERE id = ${tid}`; if (t.projeto_id) await recalcularProjeto(tx, t.projeto_id); });
  await audit(sql, { userId: v.userId, entidade: "mkt_tarefa", entidadeId: tid, acao: "apagar", antes: { titulo: t.titulo } });
  return c.json({ ok: true });
});

// ── projetos ───────────────────────────────────────────────────────────────────────────────────────────────────────
const RESUMO_P = sql`p.id, p.titulo, p.descricao, p.tipo, p.dono_id, p.inicio::text AS inicio, p.prazo::text AS prazo, p.status, p.evento_id, p.plano_id, p.processo_id, p.concluido_em, p.criado_por, p.criado_em,
  u.nome AS dono_nome, ev.nome AS evento_nome, pl.titulo AS plano_titulo,
  (SELECT count(*) FROM mkt_tarefas t WHERE t.projeto_id = p.id)::int AS total,
  (SELECT count(*) FROM mkt_tarefas t WHERE t.projeto_id = p.id AND t.status = 'feita')::int AS feitas,
  (SELECT count(*) FROM mkt_tarefas t WHERE t.projeto_id = p.id AND t.status <> 'feita' AND t.prazo < (now() AT TIME ZONE 'America/Sao_Paulo')::date)::int AS atrasadas,
  (SELECT coalesce(array_agg(DISTINCT t.responsavel_id), '{}') FROM mkt_tarefas t WHERE t.projeto_id = p.id AND t.responsavel_id IS NOT NULL) AS pessoas`;
const FROM_P = sql`mkt_projetos p LEFT JOIN usuarios u ON u.id = p.dono_id LEFT JOIN mkt_eventos ev ON ev.id = p.evento_id LEFT JOIN mkt_plano pl ON pl.id = p.plano_id`;
const comProgresso = (p: Row) => ({ ...p, progresso: p.total ? (p.feitas === p.total ? 100 : Math.min(99, Math.floor((p.feitas / p.total) * 100))) : 0 });

r.get("/projetos", async (c) => {
  const q = query(c, z.object({ status: z.enum(["ativos", "todos", "concluido"]).default("ativos") }));
  const ps = await sql<Row[]>`SELECT ${RESUMO_P} FROM ${FROM_P}
    ${q.status === "ativos" ? sql`WHERE p.status IN ('planejado', 'andamento', 'pausado')` : q.status === "concluido" ? sql`WHERE p.status IN ('concluido', 'cancelado')` : sql``}
    ORDER BY p.status = 'concluido', p.prazo NULLS LAST, p.criado_em DESC LIMIT 300`;
  return c.json({ items: ps.map(comProgresso) });
});

const projetoSchema = z.object({
  titulo: texto(200).min(1, "Dê um nome ao projeto."), descricao: texto(4000).nullish(), tipo: z.enum(["campanha", "conteudo", "evento", "lancamento", "melhoria", "outro"]).default("campanha"),
  dono_id: uuid.nullish(), inicio: dia.nullish(), prazo: dia.nullish(), evento_id: uuid.nullish(), plano_id: uuid.nullish(),
});
async function criarProjeto(tx: Tx, v: Viewer, b: z.infer<typeof projetoSchema> & { processo_id?: string | null }) {
  const [p] = await tx<Row[]>`INSERT INTO mkt_projetos ${tx({ titulo: b.titulo, descricao: b.descricao ?? null, tipo: b.tipo, dono_id: b.dono_id ?? v.userId, inicio: b.inicio ?? todaySP(), prazo: b.prazo ?? null, evento_id: b.evento_id ?? null, plano_id: b.plano_id ?? null, processo_id: b.processo_id ?? null, criado_por: v.userId })} RETURNING id`;
  return p!.id as string;
}
r.post("/projetos", async (c) => {
  const v = c.get("viewer");
  const b = await body(c, projetoSchema);
  await exigirDaEquipe(b.dono_id);
  if (b.prazo && b.inicio && b.prazo < b.inicio) throw new AppError(422, "O prazo vem depois do início.");
  const pid = await sql.begin((tx) => criarProjeto(tx, v, b));
  await audit(sql, { userId: v.userId, entidade: "mkt_projeto", entidadeId: pid, acao: "criar", depois: b });
  return c.json({ id: pid }, 201);
});

r.get("/projetos/:id", async (c) => {
  const pid = id(c);
  const [p] = await sql<Row[]>`SELECT ${RESUMO_P} FROM ${FROM_P} WHERE p.id = ${pid}`;
  if (!p) throw notFound("Projeto não encontrado.");
  const ts = await enriquecer(await sql<Row[]>`SELECT ${COLS_T} FROM ${FROM_T} WHERE t.projeto_id = ${pid} ORDER BY t.ordem, t.criado_em`);
  return c.json({ ...comProgresso(p), tarefas: ts, camadas: M.camadas(ts.map((t) => ({ id: t.id, status: t.status, depende: t.depende }))) });
});

r.patch("/projetos/:id", async (c) => {
  const v = c.get("viewer"), pid = id(c);
  const b = await body(c, projetoSchema.partial().extend({ status: z.enum(["planejado", "andamento", "pausado", "concluido", "cancelado"]).optional() }));
  const [p] = await sql<Row[]>`SELECT ${RESUMO_P} FROM ${FROM_P} WHERE p.id = ${pid}`;
  if (!p) throw notFound("Projeto não encontrado.");
  if (!(gestor(v) || p.dono_id === v.userId || p.criado_por === v.userId)) throw new AppError(403, "Quem mexe no projeto é o dono, quem criou ou a gestão.");
  if (b.dono_id !== undefined) await exigirDaEquipe(b.dono_id);
  if (b.status === "concluido" && p.feitas < p.total) throw conflict(`Ainda faltam ${p.total - p.feitas} tarefa${p.total - p.feitas > 1 ? "s" : ""}: o projeto só fecha com todas feitas.`);
  const campos: Row = { atualizado_em: sql`now()` };
  for (const k of ["titulo", "descricao", "tipo", "dono_id", "inicio", "prazo", "evento_id", "plano_id", "status"] as const) if (b[k] !== undefined) campos[k] = b[k];
  if (b.status) campos.concluido_em = b.status === "concluido" ? sql`now()` : null;
  await sql`UPDATE mkt_projetos SET ${sql(campos)} WHERE id = ${pid}`;
  await audit(sql, { userId: v.userId, entidade: "mkt_projeto", entidadeId: pid, acao: "editar", depois: b });
  return c.json({ ok: true });
});

r.delete("/projetos/:id", async (c) => {
  const v = c.get("viewer"), pid = id(c);
  const [p] = await sql<Row[]>`SELECT titulo, criado_por, dono_id FROM mkt_projetos WHERE id = ${pid}`;
  if (!p) throw notFound("Projeto não encontrado.");
  if (!(gestor(v) || p.criado_por === v.userId)) throw new AppError(403, "Quem apaga o projeto é quem criou ou a gestão.");
  await sql`DELETE FROM mkt_projetos WHERE id = ${pid}`;
  await audit(sql, { userId: v.userId, entidade: "mkt_projeto", entidadeId: pid, acao: "apagar", antes: { titulo: p.titulo } });
  return c.json({ ok: true });
});

// ── processos (a receita) → projeto ────────────────────────────────────────────────────────────────────────────────
const passo = z.object({ titulo: texto(200).min(1), descricao: texto(2000).nullish(), responsavel_id: uuid.nullish(), dias: z.number().int().min(0).max(365).nullish(), depende: z.array(z.number().int().min(0)).max(30).default([]) });
const processoSchema = z.object({ titulo: texto(200).min(1, "Dê um nome ao processo."), objetivo: texto(2000).nullish(), passos: z.array(passo).max(60).default([]), ativo: z.boolean().default(true) })
  .superRefine((p, ctx) => p.passos.forEach((s, i) => s.depende.forEach((d) => { if (d >= i) ctx.addIssue({ code: "custom", message: `Passo ${i + 1}: só depende de passos anteriores.`, path: ["passos", i, "depende"] }); })));

r.get("/processos", async (c) => c.json({ items: await sql`SELECT p.*, u.nome AS autor FROM mkt_processos p LEFT JOIN usuarios u ON u.id = p.criado_por ORDER BY p.ativo DESC, p.titulo` }));
r.post("/processos", async (c) => {
  const v = c.get("viewer");
  if (!gestor(v)) throw new AppError(403, "Processos são escritos pelo head de Marketing ou pela diretoria.");
  const b = await body(c, processoSchema);
  for (const s of b.passos) await exigirDaEquipe(s.responsavel_id);
  const [p] = await sql<Row[]>`INSERT INTO mkt_processos ${sql({ titulo: b.titulo, objetivo: b.objetivo ?? null, passos: sql.json(b.passos as any), ativo: b.ativo, criado_por: v.userId })} RETURNING id`;
  await audit(sql, { userId: v.userId, entidade: "mkt_processo", entidadeId: p!.id, acao: "criar", depois: b });
  return c.json({ id: p!.id }, 201);
});
r.put("/processos/:id", async (c) => {
  const v = c.get("viewer"), pid = id(c);
  if (!gestor(v)) throw new AppError(403, "Processos são escritos pelo head de Marketing ou pela diretoria.");
  const b = await body(c, processoSchema);
  for (const s of b.passos) await exigirDaEquipe(s.responsavel_id);
  const [p] = await sql`UPDATE mkt_processos SET titulo = ${b.titulo}, objetivo = ${b.objetivo ?? null}, passos = ${sql.json(b.passos as any)}, ativo = ${b.ativo}, atualizado_em = now() WHERE id = ${pid} RETURNING id`;
  if (!p) throw notFound("Processo não encontrado.");
  await audit(sql, { userId: v.userId, entidade: "mkt_processo", entidadeId: pid, acao: "editar", depois: b });
  return c.json({ ok: true });
});
r.delete("/processos/:id", async (c) => {
  const v = c.get("viewer"), pid = id(c);
  if (!gestor(v)) throw new AppError(403, "Só o head de Marketing ou a diretoria apaga processos.");
  await sql`DELETE FROM mkt_processos WHERE id = ${pid}`;
  await audit(sql, { userId: v.userId, entidade: "mkt_processo", entidadeId: pid, acao: "apagar" });
  return c.json({ ok: true });
});
/** roda o processo: cada passo vira tarefa (prazo = início + dias), com as mesmas dependências */
r.post("/processos/:id/projeto", async (c) => {
  const v = c.get("viewer"), pid = id(c);
  const b = await body(c, projetoSchema.partial().extend({ titulo: texto(200).optional() }));
  const [proc] = await sql<Row[]>`SELECT * FROM mkt_processos WHERE id = ${pid}`;
  if (!proc) throw notFound("Processo não encontrado.");
  const passos = (proc.passos ?? []) as M.PassoProcesso[];
  if (!passos.length) throw new AppError(422, "Este processo ainda não tem passos.");
  const inicio = b.inicio ?? todaySP();
  const novo = await sql.begin(async (tx) => {
    const prj = await criarProjeto(tx, v, { ...b, titulo: b.titulo || proc.titulo, tipo: b.tipo ?? "campanha", inicio, processo_id: pid });
    const ids: string[] = [];
    for (const [i, s] of passos.entries()) {
      const [t] = await tx<Row[]>`INSERT INTO mkt_tarefas ${tx({ projeto_id: prj, titulo: s.titulo, descricao: s.descricao ?? null, responsavel_id: s.responsavel_id ?? null, prazo: s.dias != null ? addDaysIso(inicio, s.dias) : null, ordem: i + 1, criado_por: v.userId })} RETURNING id`;
      ids.push(t!.id);
    }
    const deps = passos.flatMap((s, i) => (s.depende ?? []).filter((d) => d < i).map((d) => ({ tarefa_id: ids[i]!, depende_de: ids[d]! })));
    if (deps.length) await tx`INSERT INTO mkt_tarefa_deps ${tx(deps)}`;
    return prj;
  });
  await audit(sql, { userId: v.userId, entidade: "mkt_projeto", entidadeId: novo, acao: "criar_do_processo", depois: { processo: proc.titulo } });
  const quem = [...new Set(passos.map((s) => s.responsavel_id).filter((x): x is string => !!x && x !== v.userId))];
  await notificarUsuarios(quem, { tipo: "mkt_projeto", titulo: `Você está no projeto ${b.titulo || proc.titulo}`, link: `/marketing/projetos/${novo}` });
  return c.json({ id: novo }, 201);
});

// ── rotinas do cargo ───────────────────────────────────────────────────────────────────────────────────────────────
r.get("/rotinas", async (c) => {
  const v = c.get("viewer");
  const q = query(c, z.object({ usuario: z.string().optional() }));
  const quem = !q.usuario || q.usuario === "eu" ? v.userId : q.usuario === "todos" ? null : q.usuario;
  if (quem && !/^[0-9a-f-]{36}$/i.test(quem)) throw new AppError(422, "Pessoa inválida.");
  const hoje = todaySP();
  const rs = await sql<Row[]>`SELECT r.*, u.nome AS usuario_nome FROM mkt_rotinas r JOIN usuarios u ON u.id = r.usuario_id WHERE r.ativo ${quem ? sql`AND r.usuario_id = ${quem}` : sql``} ORDER BY u.nome, array_position(ARRAY['diaria','semanal','mensal'], r.frequencia), r.titulo`;
  const feitos = rs.length ? await sql<Row[]>`SELECT rotina_id, periodo, feito_em FROM mkt_rotina_feitos WHERE rotina_id = ANY(${rs.map((x) => x.id)})` : [];
  const feito = new Set(feitos.map((f) => `${f.rotina_id}|${f.periodo}`));
  return c.json({ hoje, items: rs.map((x) => { const periodo = M.periodoDe(x.frequencia, hoje); return { ...x, periodo, feito: feito.has(`${x.id}|${periodo}`) }; }) });
});
const rotinaSchema = z.object({ usuario_id: uuid.optional(), titulo: texto(200).min(1, "Descreva a rotina."), descricao: texto(2000).nullish(), frequencia: z.enum(["diaria", "semanal", "mensal"]) });
r.post("/rotinas", async (c) => {
  const v = c.get("viewer");
  const b = await body(c, rotinaSchema);
  const para = b.usuario_id ?? v.userId;
  if (para !== v.userId && !gestor(v)) throw new AppError(403, "Rotina de outra pessoa é definida pelo head de Marketing ou pela diretoria.");
  await exigirDaEquipe(para);
  const [x] = await sql<Row[]>`INSERT INTO mkt_rotinas ${sql({ usuario_id: para, titulo: b.titulo, descricao: b.descricao ?? null, frequencia: b.frequencia, criado_por: v.userId })} RETURNING id`;
  await audit(sql, { userId: v.userId, entidade: "mkt_rotina", entidadeId: x!.id, acao: "criar", depois: b });
  return c.json({ id: x!.id }, 201);
});
async function rotinaMinha(v: Viewer, rid: string) {
  const [x] = await sql<Row[]>`SELECT * FROM mkt_rotinas WHERE id = ${rid}`;
  if (!x) throw notFound("Rotina não encontrada.");
  return x;
}
r.patch("/rotinas/:id", async (c) => {
  const v = c.get("viewer"), rid = id(c);
  const b = await body(c, rotinaSchema.partial().omit({ usuario_id: true }).extend({ ativo: z.boolean().optional() }));
  const x = await rotinaMinha(v, rid);
  if (!(gestor(v) || x.usuario_id === v.userId)) throw new AppError(403, "Só a própria pessoa ou a gestão muda a rotina.");
  const campos = Object.fromEntries(Object.entries(b).filter(([, y]) => y !== undefined));
  if (Object.keys(campos).length) await sql`UPDATE mkt_rotinas SET ${sql(campos)} WHERE id = ${rid}`;
  return c.json({ ok: true });
});
r.delete("/rotinas/:id", async (c) => {
  const v = c.get("viewer"), rid = id(c);
  const x = await rotinaMinha(v, rid);
  if (!(gestor(v) || x.criado_por === v.userId)) throw new AppError(403, "Quem apaga é quem criou a rotina ou a gestão.");
  await sql`UPDATE mkt_rotinas SET ativo = false WHERE id = ${rid}`;
  return c.json({ ok: true });
});
r.post("/rotinas/:id/feito", async (c) => {
  const v = c.get("viewer"), rid = id(c);
  const b = await body(c, z.object({ feito: z.boolean() }));
  const x = await rotinaMinha(v, rid);
  if (x.usuario_id !== v.userId && !gestor(v)) throw new AppError(403, "Só a própria pessoa marca a rotina dela.");
  const periodo = M.periodoDe(x.frequencia, todaySP());
  if (b.feito) await sql`INSERT INTO mkt_rotina_feitos (rotina_id, periodo, feito_por) VALUES (${rid}, ${periodo}, ${v.userId}) ON CONFLICT DO NOTHING`;
  else await sql`DELETE FROM mkt_rotina_feitos WHERE rotina_id = ${rid} AND periodo = ${periodo}`;
  return c.json({ ok: true, periodo });
});

// ── eventos ────────────────────────────────────────────────────────────────────────────────────────────────────────
const eventoSchema = z.object({
  nome: texto(200).min(1, "Dê um nome ao evento."), tipo: z.enum(["evento", "feira", "live", "webinar", "visita", "interno", "lancamento", "data_comercial", "outro"]).default("evento"),
  inicio: dia, fim: dia.nullish(), hora: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "hora inválida (HH:MM)").nullish().or(z.literal("")),
  local: texto(300).nullish(), link: texto(500).regex(/^https?:\/\//i, "Cole o endereço completo, com https://").nullish().or(z.literal("")),
  descricao: texto(4000).nullish(), responsavel_id: uuid.nullish(), status: z.enum(["previsto", "confirmado", "realizado", "cancelado"]).default("previsto"),
});
const limpaEvento = (b: Partial<z.infer<typeof eventoSchema>>) => ({ ...b, ...(b.hora === "" ? { hora: null } : {}), ...(b.link === "" ? { link: null } : {}) });
r.get("/eventos", async (c) => {
  const q = query(c, z.object({ quando: z.enum(["proximos", "passados", "todos"]).default("proximos") }));
  const hoje = todaySP();
  const evs = await sql<Row[]>`SELECT e.id, e.nome, e.tipo, e.inicio::text AS inicio, e.fim::text AS fim, e.hora, e.local, e.link, e.descricao, e.responsavel_id, e.status, e.origem, u.nome AS responsavel_nome,
      (SELECT json_agg(json_build_object('id', p.id, 'titulo', p.titulo, 'status', p.status)) FROM mkt_projetos p WHERE p.evento_id = e.id) AS projetos
    FROM mkt_eventos e LEFT JOIN usuarios u ON u.id = e.responsavel_id
    ${q.quando === "proximos" ? sql`WHERE coalesce(e.fim, e.inicio) >= ${hoje}` : q.quando === "passados" ? sql`WHERE coalesce(e.fim, e.inicio) < ${hoje}` : sql``}
    ORDER BY e.inicio ${q.quando === "passados" ? sql`DESC` : sql`ASC`} LIMIT 300`;
  return c.json({ hoje, items: evs });
});
r.post("/eventos", async (c) => {
  const v = c.get("viewer");
  const b = limpaEvento(await body(c, eventoSchema));
  if (b.fim && b.inicio && b.fim < b.inicio) throw new AppError(422, "O fim vem depois do início.");
  await exigirDaEquipe(b.responsavel_id);
  const [e] = await sql<Row[]>`INSERT INTO mkt_eventos ${sql({ ...b, fim: b.fim ?? null, hora: b.hora ?? null, local: b.local ?? null, link: b.link ?? null, descricao: b.descricao ?? null, responsavel_id: b.responsavel_id ?? null, criado_por: v.userId })} RETURNING id`;
  await audit(sql, { userId: v.userId, entidade: "mkt_evento", entidadeId: e!.id, acao: "criar", depois: b });
  return c.json({ id: e!.id }, 201);
});
r.patch("/eventos/:id", async (c) => {
  const v = c.get("viewer"), eid = id(c);
  const b = limpaEvento(await body(c, eventoSchema.partial()));
  if (b.responsavel_id) await exigirDaEquipe(b.responsavel_id);
  const campos: Row = Object.fromEntries(Object.entries(b).filter(([, y]) => y !== undefined));
  campos.atualizado_em = sql`now()`;
  const [e] = await sql`UPDATE mkt_eventos SET ${sql(campos)} WHERE id = ${eid} RETURNING id, inicio, fim`;
  if (!e) throw notFound("Evento não encontrado.");
  if (e.fim && e.fim < e.inicio) throw new AppError(422, "O fim vem depois do início.");
  await audit(sql, { userId: v.userId, entidade: "mkt_evento", entidadeId: eid, acao: "editar", depois: b });
  return c.json({ ok: true });
});
r.delete("/eventos/:id", async (c) => {
  const v = c.get("viewer"), eid = id(c);
  const [e] = await sql<Row[]>`SELECT nome, criado_por FROM mkt_eventos WHERE id = ${eid}`;
  if (!e) throw notFound("Evento não encontrado.");
  if (!(gestor(v) || e.criado_por === v.userId)) throw new AppError(403, "Quem apaga o evento é quem cadastrou ou a gestão.");
  await sql`DELETE FROM mkt_eventos WHERE id = ${eid}`;
  await audit(sql, { userId: v.userId, entidade: "mkt_evento", entidadeId: eid, acao: "apagar", antes: { nome: e.nome } });
  return c.json({ ok: true });
});

// ── plano ──────────────────────────────────────────────────────────────────────────────────────────────────────────
const planoSchema = z.object({
  periodo: z.string().regex(/^\d{4}-(0[1-9]|1[0-2]|T[1-4])$/, "período: AAAA-MM ou AAAA-T1…T4"), titulo: texto(200).min(1, "Dê um nome ao objetivo."),
  objetivo: texto(2000).nullish(), indicador: texto(200).nullish(), meta: z.number().finite().nullish(), atual: z.number().finite().nullish(),
  canal: texto(80).nullish(), dono_id: uuid.nullish(), situacao: z.enum(["no_rumo", "atencao", "fora", "concluido"]).default("no_rumo"),
});
r.get("/plano", async (c) => {
  const ps = await sql<Row[]>`SELECT pl.*, u.nome AS dono_nome,
      (SELECT json_agg(json_build_object('id', p.id, 'titulo', p.titulo, 'status', p.status,
        'total', (SELECT count(*) FROM mkt_tarefas t WHERE t.projeto_id = p.id), 'feitas', (SELECT count(*) FROM mkt_tarefas t WHERE t.projeto_id = p.id AND t.status = 'feita')))
       FROM mkt_projetos p WHERE p.plano_id = pl.id) AS projetos
    FROM mkt_plano pl LEFT JOIN usuarios u ON u.id = pl.dono_id ORDER BY pl.periodo DESC, pl.criado_em`;
  return c.json({ items: ps.map((p) => ({ ...p, meta: p.meta == null ? null : Number(p.meta), atual: p.atual == null ? null : Number(p.atual) })) });
});
r.post("/plano", async (c) => {
  const v = c.get("viewer");
  if (!gestor(v)) throw new AppError(403, "O plano é montado pelo head de Marketing ou pela diretoria.");
  const b = await body(c, planoSchema);
  await exigirDaEquipe(b.dono_id);
  const [p] = await sql<Row[]>`INSERT INTO mkt_plano ${sql({ ...b, objetivo: b.objetivo ?? null, indicador: b.indicador ?? null, meta: b.meta ?? null, atual: b.atual ?? null, canal: b.canal ?? null, dono_id: b.dono_id ?? null, criado_por: v.userId })} RETURNING id`;
  await audit(sql, { userId: v.userId, entidade: "mkt_plano", entidadeId: p!.id, acao: "criar", depois: b });
  return c.json({ id: p!.id }, 201);
});
r.patch("/plano/:id", async (c) => {
  const v = c.get("viewer"), pid = id(c);
  const b = await body(c, planoSchema.partial());
  const [p] = await sql<Row[]>`SELECT dono_id FROM mkt_plano WHERE id = ${pid}`;
  if (!p) throw notFound("Objetivo não encontrado.");
  // o dono do objetivo atualiza o número e a situação; o resto é da gestão
  const soNumero = Object.keys(b).every((k) => ["atual", "situacao"].includes(k));
  if (!(gestor(v) || (p.dono_id === v.userId && soNumero))) throw new AppError(403, "O dono do objetivo atualiza o número e a situação; o resto é do head de Marketing ou da diretoria.");
  if (b.dono_id) await exigirDaEquipe(b.dono_id);
  const campos: Row = Object.fromEntries(Object.entries(b).filter(([, y]) => y !== undefined));
  campos.atualizado_em = sql`now()`;
  await sql`UPDATE mkt_plano SET ${sql(campos)} WHERE id = ${pid}`;
  await audit(sql, { userId: v.userId, entidade: "mkt_plano", entidadeId: pid, acao: "editar", depois: b });
  return c.json({ ok: true });
});
r.delete("/plano/:id", async (c) => {
  const v = c.get("viewer"), pid = id(c);
  if (!gestor(v)) throw new AppError(403, "Só o head de Marketing ou a diretoria apaga objetivos do plano.");
  await sql`DELETE FROM mkt_plano WHERE id = ${pid}`;
  await audit(sql, { userId: v.userId, entidade: "mkt_plano", entidadeId: pid, acao: "apagar" });
  return c.json({ ok: true });
});

// ── produtividade ──────────────────────────────────────────────────────────────────────────────────────────────────
/** quantos períodos da rotina cabiam na janela (dia útil, semana ou mês), desde que ela existe */
function esperados(freq: M.Frequencia, de: string, ate: string) {
  const s = new Set<string>();
  for (let d = de; d <= ate; d = addDaysIso(d, 1)) {
    if (freq === "diaria") { const w = new Date(`${d}T12:00:00Z`).getUTCDay(); if (w === 0 || w === 6) continue; }
    s.add(M.periodoDe(freq, d));
  }
  return s.size;
}
r.get("/produtividade", async (c) => {
  const q = query(c, z.object({ dias: z.coerce.number().int().min(7).max(180).default(30) }));
  const hoje = todaySP(), de = addDaysIso(hoje, -(q.dias - 1));
  const pessoas = await equipe();
  const ids = pessoas.map((p) => p.id);
  const t = await sql<Row[]>`SELECT t.responsavel_id AS uid,
      count(*) FILTER (WHERE t.status = 'feita' AND (t.concluida_em AT TIME ZONE 'America/Sao_Paulo')::date >= ${de})::int AS feitas,
      count(*) FILTER (WHERE t.status = 'feita' AND (t.concluida_em AT TIME ZONE 'America/Sao_Paulo')::date >= ${de} AND (t.prazo IS NULL OR (t.concluida_em AT TIME ZONE 'America/Sao_Paulo')::date <= t.prazo))::int AS no_prazo,
      count(*) FILTER (WHERE t.status <> 'feita')::int AS abertas,
      count(*) FILTER (WHERE t.status <> 'feita' AND t.prazo < ${hoje})::int AS atrasadas,
      count(*) FILTER (WHERE t.status <> 'feita' AND EXISTS (SELECT 1 FROM mkt_tarefa_deps d JOIN mkt_tarefas o ON o.id = d.tarefa_id WHERE d.depende_de = t.id AND o.status <> 'feita'))::int AS segurando,
      round(avg(EXTRACT(epoch FROM t.concluida_em - coalesce(t.iniciada_em, t.criado_em)) / 86400) FILTER (WHERE t.status = 'feita' AND (t.concluida_em AT TIME ZONE 'America/Sao_Paulo')::date >= ${de})::numeric, 1)::float AS dias_medio
    FROM mkt_tarefas t WHERE t.responsavel_id = ANY(${ids}) GROUP BY t.responsavel_id`;
  const rot = await sql<Row[]>`SELECT r.id, r.usuario_id, r.frequencia, (r.criado_em AT TIME ZONE 'America/Sao_Paulo')::date::text AS desde,
      (SELECT count(*) FROM mkt_rotina_feitos f WHERE f.rotina_id = r.id AND f.feito_em >= ${de}::date)::int AS feitos
    FROM mkt_rotinas r WHERE r.ativo AND r.usuario_id = ANY(${ids})`;
  const grav = await sql<Row[]>`SELECT criado_por AS uid, count(*)::int AS pedidas, count(*) FILTER (WHERE decisao = 'aceito')::int AS aceitas FROM gravacao_pedidos WHERE criado_em >= ${de}::date AND criado_por = ANY(${ids}) GROUP BY criado_por`;
  const porT = new Map(t.map((x) => [x.uid, x])), porG = new Map(grav.map((x) => [x.uid, x]));
  return c.json({ de, ate: hoje, items: pessoas.map((p) => {
    const x = porT.get(p.id) ?? { feitas: 0, no_prazo: 0, abertas: 0, atrasadas: 0, segurando: 0, dias_medio: null };
    const minhas = rot.filter((r0) => r0.usuario_id === p.id);
    const esp = minhas.reduce((s, r0) => s + esperados(r0.frequencia, r0.desde > de ? r0.desde : de, hoje), 0), feitos = minhas.reduce((s, r0) => s + r0.feitos, 0);
    const g = porG.get(p.id);
    return { ...p, feitas: x.feitas, no_prazo_pct: x.feitas ? Math.round((x.no_prazo / x.feitas) * 100) : null, abertas: x.abertas, atrasadas: x.atrasadas, segurando: x.segurando, dias_medio: x.dias_medio,
      rotinas: minhas.length, rotinas_pct: esp ? Math.min(100, Math.round((feitos / esp) * 100)) : null, gravacoes_pedidas: g?.pedidas ?? 0, gravacoes_aceitas: g?.aceitas ?? 0 };
  }) });
});

// ── gravação: ritmo de cada pessoa e os pedidos ────────────────────────────────────────────────────────────────────
r.get("/ritmo", async (c) => {
  const ps = await sql<Row[]>`SELECT e.id, e.nome, e.cargo, e.foto_url, r.grava_curto, r.curto_min, r.grava_longo, r.longo_min, r.preparo_min, r.obs, r.atualizado_em, u.nome AS atualizado_por
    FROM especialistas e LEFT JOIN mkt_ritmo r ON r.especialista_id = e.id LEFT JOIN usuarios u ON u.id = r.atualizado_por WHERE e.ativo ORDER BY e.nome`;
  return c.json({ padrao: M.RITMO_PADRAO, items: ps.map((p) => ({ id: p.id, nome: p.nome, cargo: p.cargo, foto_url: p.foto_url, definido: p.curto_min != null, obs: p.obs ?? null, atualizado_em: p.atualizado_em, atualizado_por: p.atualizado_por,
    ritmo: p.curto_min != null ? { grava_curto: p.grava_curto, curto_min: p.curto_min, grava_longo: p.grava_longo, longo_min: p.longo_min, preparo_min: p.preparo_min } : M.RITMO_PADRAO })) });
});
r.put("/ritmo/:id", async (c) => {
  const v = c.get("viewer"), eid = id(c);
  const b = await body(c, z.object({ grava_curto: z.boolean(), curto_min: z.number().int().min(1).max(240), grava_longo: z.boolean(), longo_min: z.number().int().min(5).max(480), preparo_min: z.number().int().min(0).max(120), obs: texto(500).nullish() }));
  const [e] = await sql`SELECT id FROM especialistas WHERE id = ${eid} AND ativo`;
  if (!e) throw notFound("Pessoa não encontrada.");
  await sql`INSERT INTO mkt_ritmo ${sql({ especialista_id: eid, ...b, obs: b.obs ?? null, atualizado_por: v.userId })}
    ON CONFLICT (especialista_id) DO UPDATE SET grava_curto = EXCLUDED.grava_curto, curto_min = EXCLUDED.curto_min, grava_longo = EXCLUDED.grava_longo, longo_min = EXCLUDED.longo_min, preparo_min = EXCLUDED.preparo_min, obs = EXCLUDED.obs, atualizado_por = EXCLUDED.atualizado_por, atualizado_em = now()`;
  await audit(sql, { userId: v.userId, entidade: "mkt_ritmo", entidadeId: eid, acao: "editar", depois: b });
  return c.json({ ok: true });
});
r.get("/gravacoes", async (c) => {
  const q = query(c, z.object({ quando: z.enum(["proximas", "passadas"]).default("proximas") }));
  const gs = await sql<Row[]>`SELECT ev.id, ev.titulo, ev.inicio, ev.fim, ev.status, ev.confirmacao, e.nome AS pessoa, e.foto_url, gp.canal, gp.quantidade, gp.pauta, gp.decisao, gp.motivo, gp.decidido_em, u.nome AS pedido_por
    FROM eventos ev JOIN especialistas e ON e.id = ev.especialista_id LEFT JOIN gravacao_pedidos gp ON gp.evento_id = ev.id LEFT JOIN usuarios u ON u.id = gp.criado_por
    WHERE ev.tipo = 'gravacao' ${q.quando === "proximas" ? sql`AND ev.fim >= now() AND ev.status = 'marcado'` : sql`AND (ev.fim < now() OR ev.status <> 'marcado')`}
    ORDER BY ev.inicio ${q.quando === "proximas" ? sql`ASC` : sql`DESC`} LIMIT 200`;
  return c.json({ items: gs });
});

// ── painel ─────────────────────────────────────────────────────────────────────────────────────────────────────────
r.get("/painel", async (c) => {
  const v = c.get("viewer"), hoje = todaySP();
  const minhas = await enriquecer(await sql<Row[]>`SELECT ${COLS_T} FROM ${FROM_T} WHERE t.responsavel_id = ${v.userId} AND t.status <> 'feita' ORDER BY t.prazo NULLS LAST, t.prioridade, t.ordem LIMIT 100`);
  // liberadas nos últimos 7 dias: tudo o que ela esperava ficou pronto
  const liberadas = await sql<Row[]>`SELECT t.id, t.titulo, p.titulo AS projeto_titulo, max(o.concluida_em) AS liberada_em, (array_agg(uo.nome ORDER BY o.concluida_em DESC))[1] AS por
    FROM mkt_tarefas t JOIN mkt_tarefa_deps d ON d.tarefa_id = t.id JOIN mkt_tarefas o ON o.id = d.depende_de LEFT JOIN usuarios uo ON uo.id = o.concluida_por LEFT JOIN mkt_projetos p ON p.id = t.projeto_id
    WHERE t.responsavel_id = ${v.userId} AND t.status = 'a_fazer' GROUP BY t.id, p.titulo
    HAVING bool_and(o.status = 'feita') AND max(o.concluida_em) > now() - interval '7 days' ORDER BY liberada_em DESC`;
  const rotinas = await sql<Row[]>`SELECT r.id, r.titulo, r.frequencia FROM mkt_rotinas r WHERE r.ativo AND r.usuario_id = ${v.userId}`;
  const feitos = rotinas.length ? new Set((await sql<Row[]>`SELECT rotina_id, periodo FROM mkt_rotina_feitos WHERE rotina_id = ANY(${rotinas.map((x) => x.id)})`).map((f) => `${f.rotina_id}|${f.periodo}`)) : new Set<string>();
  const projetos = (await sql<Row[]>`SELECT ${RESUMO_P} FROM ${FROM_P} WHERE p.status IN ('planejado', 'andamento', 'pausado') ORDER BY p.prazo NULLS LAST LIMIT 12`).map(comProgresso);
  const eventos = await sql<Row[]>`SELECT id, nome, tipo, inicio::text AS inicio, fim::text AS fim, hora, local, status FROM mkt_eventos WHERE coalesce(fim, inicio) >= ${hoje} AND inicio <= ${addDaysIso(hoje, 60)} AND status <> 'cancelado' ORDER BY inicio LIMIT 8`;
  const gravacoes = await sql<Row[]>`SELECT ev.id, ev.titulo, ev.inicio, e.nome AS pessoa, gp.canal, gp.quantidade, gp.decisao FROM eventos ev JOIN especialistas e ON e.id = ev.especialista_id JOIN gravacao_pedidos gp ON gp.evento_id = ev.id
    WHERE ev.status = 'marcado' AND ev.fim >= now() AND gp.decisao IN ('pendente', 'aceito') ORDER BY gp.decisao = 'aceito', ev.inicio LIMIT 12`;
  const [time] = await sql<Row[]>`SELECT count(*) FILTER (WHERE status <> 'feita' AND prazo < ${hoje})::int AS atrasadas, count(*) FILTER (WHERE status <> 'feita')::int AS abertas,
      count(*) FILTER (WHERE status = 'feita' AND concluida_em > now() - interval '7 days')::int AS feitas_7d FROM mkt_tarefas`;
  return c.json({ hoje, minhas, liberadas, rotinas: rotinas.map((x) => ({ ...x, feito: feitos.has(`${x.id}|${M.periodoDe(x.frequencia, hoje)}`) })), projetos, eventos, gravacoes, time });
});
