/**
 * Link único de cadastro da equipe (/cadastro/<código>): a pessoa busca o próprio nome (ou diz que não está na lista),
 * informa e-mail e WhatsApp e cria a senha. Escolher um nome não prova quem é, então NADA muda no login até a diretoria
 * aprovar em Configurações › Permissões. A lista nunca traz a diretoria, e-mail, telefone nem quem já tem senha.
 */
import { Hono } from "hono";
import { z } from "zod";
import { tiposUsuario as TU } from "@place2u/domain";
import { sql } from "../db.ts";
import { audit } from "../lib/audit.ts";
import { checkPassword, clientIp, createSession, hashPassword, hashToken, newToken, requireAdmin, sameOriginWrites, type Viewer } from "../lib/auth.ts";
import { AppError, body, conflict, notFound } from "../lib/http.ts";
import { rateLimit } from "../lib/ratelimit.ts";
import { conferirLimite, urlBase } from "../plataforma/consultorias.service.ts";
import { telefoneWhats } from "./avisos.service.ts";

type Row = Record<string, any>;
const CHAVE = "cadastro_equipe";
/** perfis que nunca usam o link: a diretoria (dona do painel) e o cliente (tem o link dele) */
const FORA = ["admin", "cliente"];

/** mesmo WhatsApp, com ou sem 55 e com ou sem o 9 na frente: DDD + os 8 últimos dígitos */
export function mesmoTelefone(a: string | null | undefined, b: string | null | undefined) {
  const n = (t: string | null | undefined) => { const d = telefoneWhats(t); return d?.startsWith("55") && d.length >= 12 ? d.slice(2, 4) + d.slice(-8) : d; };
  const x = n(a), y = n(b);
  return !!x && x === y;
}

const codigoAtual = async () => ((await sql<Row[]>`SELECT valor FROM config WHERE chave = ${CHAVE}`)[0]?.valor?.codigo ?? null) as string | null;
const linkDe = (codigo: string | null) => (codigo ? `${urlBase()}/cadastro/${codigo}` : null);

// ── público
export const cadastroEquipePublicRoutes = new Hono();
async function exigeLink(codigo: string) { const c = await codigoAtual(); if (!c || c !== codigo) throw notFound("Este link de cadastro foi desligado ou trocado. Peça o novo à diretoria."); }

cadastroEquipePublicRoutes.get("/cadastro-equipe/:codigo", rateLimit("cadastro-equipe-lista", 120, 10 * 60_000), async (c) => {
  await exigeLink(c.req.param("codigo"));
  c.header("Cache-Control", "no-store");
  return c.json({ pessoas: await sql<Row[]>`SELECT u.id, u.nome, e.cargo FROM usuarios u LEFT JOIN especialistas e ON e.usuario_id = u.id
    WHERE u.ativo AND u.papel <> ALL(${FORA}) ORDER BY lower(u.nome)` });
});

cadastroEquipePublicRoutes.post("/cadastro-equipe/:codigo", rateLimit("cadastro-equipe", 60, 60 * 60_000), sameOriginWrites, async (c) => { // o escritório inteiro sai pelo mesmo IP
  await exigeLink(c.req.param("codigo"));
  const b = await body(c, z.object({
    usuario_id: z.string().uuid().nullable(), nome: z.string().trim().min(3, "Escreva o nome completo.").max(120).optional(),
    email: z.string().trim().toLowerCase().email("E-mail inválido.").max(200), telefone: z.string().trim().max(30),
    senha: z.string().min(8, "A senha precisa de pelo menos 8 caracteres.").max(200),
  }));
  if (!telefoneWhats(b.telefone)) throw new AppError(422, "Informe o WhatsApp com DDD.");
  let nome = b.nome ?? "";
  if (b.usuario_id) {
    const [u] = await sql<Row[]>`SELECT nome FROM usuarios WHERE id = ${b.usuario_id} AND ativo AND papel <> ALL(${FORA})`;
    if (!u) throw notFound("Nome não encontrado na lista. Recarregue a página.");
    nome = u.nome;
  } else if (!nome) throw new AppError(422, "Escolha o seu nome na lista ou escreva o nome completo.");
  // já foi liberado e preencheu de novo com a senha que vale hoje: entra direto, sem outro pedido para aprovar
  const [conta] = await sql<Row[]>`SELECT id, senha_hash, (SELECT count(*)::int FROM pedidos_acesso p WHERE p.usuario_id = u.id AND p.criado_em > now() - interval '1 hour') AS recentes
    FROM usuarios u WHERE email = ${b.email} AND ativo AND papel <> ALL(${FORA}) AND (bloqueado_ate IS NULL OR bloqueado_ate < now())`;
  if (conta && conta.recentes < 6 && (!b.usuario_id || b.usuario_id === conta.id) && await checkPassword(b.senha, conta.senha_hash)) { // até 6 por hora: o formulário não serve para adivinhar senha
    await sql`UPDATE pedidos_acesso SET status = 'recusado', senha_hash = NULL, decidido_em = now() WHERE usuario_id = ${conta.id} AND email = ${b.email} AND ip = ${clientIp(c)} AND status = 'pendente'`;
    await sql`UPDATE usuarios SET tentativas_erradas = 0, bloqueado_ate = NULL, ultimo_login = now() WHERE id = ${conta.id}`;
    await createSession(c, conta.id);
    return c.json({ entrou: true });
  }
  const [{ n }] = await sql<{ n: number }[]>`SELECT count(*)::int AS n FROM pedidos_acesso WHERE status = 'pendente'` as unknown as [{ n: number }];
  if (n >= 300) throw new AppError(429, "Há muitos pedidos esperando aprovação. Fale com a diretoria.");
  const acompanhar = newToken();
  await sql`INSERT INTO pedidos_acesso (usuario_id, nome, email, telefone, senha_hash, acompanhar_hash, ip)
    VALUES (${b.usuario_id}, ${nome}, ${b.email}, ${b.telefone}, ${await hashPassword(b.senha)}, ${hashToken(acompanhar)}, ${clientIp(c)})`;
  // um aviso só por administrador enquanto ele não ler: com a equipe toda se cadastrando, o sino não vira uma lista
  await sql.begin(async (tx) => {
    await tx`DELETE FROM notificacoes WHERE tipo = 'pedido_acesso' AND lida_em IS NULL`;
    await tx`INSERT INTO notificacoes (especialista_id, tipo, titulo, texto, link)
      SELECT e.id, 'pedido_acesso', ${`${nome} pediu acesso`.slice(0, 200)}, 'Abra o sino ou Permissões e usuários para permitir.', '/permissoes'
      FROM especialistas e JOIN usuarios u ON u.id = e.usuario_id WHERE u.papel = 'admin' AND u.ativo`;
  }).catch((e) => console.error("[cadastro] aviso:", (e as Error).message));
  return c.json({ acompanhar }, 201);
});

cadastroEquipePublicRoutes.get("/cadastro-equipe-pedido/:token", rateLimit("cadastro-equipe-pedido", 3000, 10 * 60_000), async (c) => {
  const [p] = await sql<Row[]>`SELECT nome, email, status FROM pedidos_acesso WHERE acompanhar_hash = ${hashToken(c.req.param("token"))}`;
  if (!p) throw notFound("Pedido não encontrado.");
  c.header("Cache-Control", "no-store");
  return c.json(p);
});

// ── diretoria (/api/permissoes/cadastro)
export const cadastroEquipeRoutes = new Hono();
cadastroEquipeRoutes.use("*", async (c, next) => { const v = c.get("viewer"); if (v.verComo) throw new AppError(403, "Saia do modo \"ver como\" para mexer nos acessos."); requireAdmin(v); await next(); });

/** `b` é a mesma pessoa enviando de novo (mesmo nome, e-mail, WhatsApp e rede): vale só o pedido mais recente, com a última senha */
const reenvio = (a: string, b: string) => sql`(${sql(b)}.status = 'pendente' AND ${sql(b)}.usuario_id IS NOT DISTINCT FROM ${sql(a)}.usuario_id AND lower(${sql(b)}.nome) = lower(${sql(a)}.nome)
  AND ${sql(b)}.email = ${sql(a)}.email AND regexp_replace(${sql(b)}.telefone, '\\D', '', 'g') = regexp_replace(${sql(a)}.telefone, '\\D', '', 'g') AND ${sql(b)}.ip = ${sql(a)}.ip)`;
const pendentes = async () => {
  const rows = await sql<Row[]>`SELECT p.id, p.usuario_id, p.nome, p.email, p.telefone, p.criado_em, u.email::text AS email_atual, u.senha_hash IS NOT NULL AS ja_tem_senha, e.telefone AS telefone_cadastro, e.cargo,
      (SELECT count(*)::int FROM pedidos_acesso o WHERE o.usuario_id = p.usuario_id AND o.status = 'pendente' AND NOT ${reenvio("p", "o")}) AS de_outro
    FROM pedidos_acesso p LEFT JOIN usuarios u ON u.id = p.usuario_id LEFT JOIN especialistas e ON e.usuario_id = u.id WHERE p.status = 'pendente'
      AND NOT EXISTS (SELECT 1 FROM pedidos_acesso n WHERE n.criado_em > p.criado_em AND ${reenvio("p", "n")}) ORDER BY p.criado_em`;
  return rows.map(({ telefone_cadastro, de_outro, ...p }) => ({ ...p, repetido: (de_outro ?? 0) > 0,
    whatsapp: !telefone_cadastro ? "sem_cadastro" : mesmoTelefone(telefone_cadastro, p.telefone) ? "confere" : "diferente" })) as (Row & { id: string; repetido: boolean; whatsapp: string })[];
};

cadastroEquipeRoutes.get("/", async (c) => c.json({ link: linkDe(await codigoAtual()), pedidos: await pendentes() }));

/** liga, troca (o link antigo para de funcionar) ou desliga */
cadastroEquipeRoutes.post("/link", async (c) => {
  const b = await body(c, z.object({ ligado: z.boolean() }));
  const codigo = b.ligado ? newToken(12) : null;
  await sql`INSERT INTO config (chave, valor) VALUES (${CHAVE}, ${sql.json({ codigo })}) ON CONFLICT (chave) DO UPDATE SET valor = EXCLUDED.valor`;
  await audit(sql, { userId: c.get("viewer").userId, entidade: "config", acao: b.ligado ? "cadastro-equipe:novo-link" : "cadastro-equipe:desligar" });
  return c.json({ link: linkDe(codigo) });
});

async function aprovar(v: Viewer, id: string, tipo?: string | null) {
  await sql.begin(async (tx) => {
    const [p] = await tx<Row[]>`SELECT * FROM pedidos_acesso WHERE id = ${id} AND status = 'pendente' FOR UPDATE`;
    if (!p) throw conflict("Este pedido já foi decidido.");
    const [dono] = await tx<Row[]>`SELECT id FROM usuarios WHERE email = ${p.email}`;
    if (dono && dono.id !== p.usuario_id) throw conflict(`O e-mail ${p.email} já é de outro login. Recuse e peça para ${p.nome} usar outro e-mail ou escolher o nome certo na lista.`);
    let uid = p.usuario_id as string | null;
    if (uid) {
      const r = await tx`UPDATE usuarios SET senha_hash = ${p.senha_hash}, email = ${p.email}, tentativas_erradas = 0, bloqueado_ate = NULL WHERE id = ${uid} AND ativo AND papel <> ALL(${FORA})`;
      if (!r.count) throw conflict("Esta pessoa foi desativada ou mudou de perfil. Recuse o pedido.");
      await tx`UPDATE especialistas SET telefone = ${p.telefone} WHERE usuario_id = ${uid} AND coalesce(telefone, '') = ''`;
      await tx`DELETE FROM sessoes WHERE usuario_id = ${uid}`; // senha nova: quem estava dentro entra de novo
      await tx`UPDATE pedidos_acesso SET status = 'recusado', senha_hash = NULL, decidido_em = now(), decidido_por = ${v.userId} WHERE usuario_id = ${uid} AND status = 'pendente' AND id <> ${id}`;
    } else {
      await conferirLimite("equipe");
      const [u] = await tx<Row[]>`INSERT INTO usuarios (email, nome, senha_hash, papel, tipo_uso) VALUES (${p.email}, ${p.nome}, ${p.senha_hash}, 'especialista', ${tipo ?? null}) RETURNING id`;
      uid = u!.id as string;
      await tx`INSERT INTO especialistas (usuario_id, nome, email_google, telefone) VALUES (${uid}, ${p.nome}, ${p.email}, ${p.telefone})`;
    }
    await tx`UPDATE pedidos_acesso o SET status = 'recusado', senha_hash = NULL, decidido_em = now(), decidido_por = ${v.userId} FROM pedidos_acesso p WHERE p.id = ${id} AND o.id <> p.id AND ${reenvio("p", "o")}`;
    await tx`UPDATE pedidos_acesso SET status = 'aprovado', usuario_id = ${uid}, senha_hash = NULL, decidido_em = now(), decidido_por = ${v.userId} WHERE id = ${id}`;
    await audit(tx, { userId: v.userId, entidade: "usuario", entidadeId: uid, acao: "acesso-aprovado", depois: { email: p.email, novo: !p.usuario_id } });
  });
}

cadastroEquipeRoutes.post("/pedidos/:id/aprovar", async (c) => {
  const b = await body(c, z.object({ tipo_uso: z.string().refine((t) => TU.ehTipo(t) && t !== "diretoria", "Tipo de usuário inválido.").nullable().optional() }));
  await aprovar(c.get("viewer"), c.req.param("id"), b.tipo_uso);
  return c.json({ ok: true });
});
cadastroEquipeRoutes.post("/pedidos/:id/recusar", async (c) => {
  const v = c.get("viewer");
  await sql`UPDATE pedidos_acesso o SET status = 'recusado', senha_hash = NULL, decidido_em = now(), decidido_por = ${v.userId} FROM pedidos_acesso p WHERE p.id = ${c.req.param("id")} AND o.id <> p.id AND ${reenvio("p", "o")}`;
  const [p] = await sql<Row[]>`UPDATE pedidos_acesso SET status = 'recusado', senha_hash = NULL, decidido_em = now(), decidido_por = ${v.userId} WHERE id = ${c.req.param("id")} AND status = 'pendente' RETURNING usuario_id, email`;
  if (!p) throw conflict("Este pedido já foi decidido.");
  await audit(sql, { userId: v.userId, entidade: "usuario", entidadeId: p.usuario_id, acao: "acesso-recusado", depois: { email: p.email } });
  return c.json({ ok: true });
});
/** de uma vez: quem está na lista, com o WhatsApp igual ao do cadastro e um pedido só */
cadastroEquipeRoutes.post("/aprovar-conferidos", async (c) => {
  const v = c.get("viewer"); await body(c, z.object({}));
  let aprovados = 0; const falhas: string[] = [];
  for (const p of (await pendentes()).filter((x) => x.usuario_id && x.whatsapp === "confere" && !x.repetido))
    await aprovar(v, p.id).then(() => aprovados++, (e) => { if (!(e instanceof AppError)) throw e; falhas.push(e.message); });
  return c.json({ aprovados, falhas });
});
