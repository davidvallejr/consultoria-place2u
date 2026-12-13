/**
 * Conversa da equipe dentro do sistema (docs/comunicacao-interna.md): uma conversa por cliente + assuntos fixos.
 * Quem vê: gestão, financeiro, administrativo e CS, todos os clientes; consultor, a própria carteira; e quem recebeu ou
 * fez um pedido enxerga aquela conversa. Cliente, prestador e closer avulso nem chegam aqui (requireAuth).
 */
import { Hono } from "hono";
import { z } from "zod";
import { canais as C, permissoes as PM } from "@place2u/domain";
import { sql } from "../db.ts";
import { body, notFound, AppError } from "../lib/http.ts";
import { audit } from "../lib/audit.ts";
import type { Viewer } from "../lib/auth.ts";
import { notificarUsuarios } from "./avisos-internos.service.ts";
import { linkCanal } from "./canais.service.ts";

export const canaisRoutes = new Hono();
type Row = Record<string, any>;
const gestao = (v: Viewer) => v.isAdmin || v.papel === "head";

/** condição sobre `cl` (clientes): os que a pessoa pode ler aqui */
const visiveis = (v: Viewer) => v.agendaDeTodos || PM.veTudo(v.papel, "clientes") ? sql`true` : sql`(
  EXISTS (SELECT 1 FROM contratos k WHERE k.cliente_id = cl.id AND k.especialista_id = ${v.especialistaId})
  OR EXISTS (SELECT 1 FROM canal_mensagens p WHERE p.cliente_id = cl.id AND p.tipo = 'pedido' AND (p.dono_id = ${v.userId} OR p.autor_id = ${v.userId})))`;

/** o canal da URL (assunto ou id do cliente), já conferido se a pessoa pode ler */
async function abrir(v: Viewer, canal: string) {
  if (C.ehAssunto(canal)) return { cliente_id: null, assunto: canal, nome: C.ASSUNTOS.find((a) => a.id === canal)!.label };
  const [cl] = await sql<Row[]>`SELECT cl.id, coalesce(cl.empresa, cl.nome) AS nome FROM clientes cl WHERE cl.id = ${canal} AND ${visiveis(v)}`;
  if (!cl) throw notFound("Conversa não encontrada.");
  return { cliente_id: cl.id as string, assunto: null, nome: cl.nome as string };
}
const doCanal = (k: { cliente_id: string | null; assunto: string | null }) => k.cliente_id ? sql`m.cliente_id = ${k.cliente_id}` : sql`m.assunto = ${k.assunto}`;
const MSG = sql`m.id, m.cliente_id, m.assunto, m.autor_id, m.autor_nome, m.tipo, m.texto, m.dono_id, u.nome AS dono_nome, m.prazo, m.resposta, m.resolvido_em, m.resolvido_por, m.criado_em`;

canaisRoutes.get("/", async (c) => {
  const v = c.get("viewer");
  const resumo = (onde: ReturnType<typeof sql>, canal: ReturnType<typeof sql>) => sql`
    (SELECT max(m.criado_em) FROM canal_mensagens m WHERE ${onde}) AS ultima,
    (SELECT count(*)::int FROM canal_mensagens m WHERE ${onde} AND m.tipo = 'pedido' AND m.resolvido_em IS NULL) AS abertos,
    (SELECT count(*)::int FROM canal_mensagens m WHERE ${onde} AND m.autor_id IS DISTINCT FROM ${v.userId}
       AND m.criado_em > greatest(now() - interval '30 days', (SELECT l.lido_em FROM canal_leituras l WHERE l.usuario_id = ${v.userId} AND l.canal = ${canal}))) AS novas`;
  const clientes = await sql<Row[]>`SELECT cl.id AS canal, coalesce(cl.empresa, cl.nome) AS nome, ${resumo(sql`m.cliente_id = cl.id`, sql`cl.id::text`)}
    FROM clientes cl WHERE ${visiveis(v)} AND (EXISTS (SELECT 1 FROM contratos k WHERE k.cliente_id = cl.id AND k.status IN ('ativo','pendente','pausado')) OR EXISTS (SELECT 1 FROM canal_mensagens m WHERE m.cliente_id = cl.id))
    ORDER BY ultima DESC NULLS LAST, nome`;
  const ids = C.ASSUNTOS.map((a) => a.id as string);
  const assuntos = await sql<Row[]>`SELECT a AS canal, ${resumo(sql`m.assunto = a`, sql`a`)} FROM unnest(${ids}::text[]) WITH ORDINALITY t(a, n) ORDER BY n`;
  // a minha lista: o que espera por mim e o que pedi e ainda não voltou
  const pedidos = await sql<Row[]>`SELECT ${MSG}, coalesce(cl.empresa, cl.nome) AS cliente FROM canal_mensagens m LEFT JOIN usuarios u ON u.id = m.dono_id LEFT JOIN clientes cl ON cl.id = m.cliente_id
    WHERE m.tipo = 'pedido' AND m.resolvido_em IS NULL AND (m.dono_id = ${v.userId} OR m.autor_id = ${v.userId} ${gestao(v) ? sql`OR m.prazo < now()` : sql``}) ORDER BY m.prazo LIMIT 200`;
  return c.json({ eu: v.userId, assuntos: assuntos.map((a) => ({ ...a, ...C.ASSUNTOS.find((x) => x.id === a.canal) })), clientes, pedidos });
});

/** quem pode ser dono de um pedido */
canaisRoutes.get("/pessoas", async (c) => c.json({ items: await sql`SELECT u.id, u.nome, e.cargo FROM usuarios u LEFT JOIN especialistas e ON e.usuario_id = u.id WHERE u.ativo AND u.papel NOT IN ('cliente','prestador','closer') ORDER BY u.nome` }));

canaisRoutes.get("/:canal/mensagens", async (c) => {
  const v = c.get("viewer"), k = await abrir(v, c.req.param("canal"));
  const { antes } = z.object({ antes: z.string().datetime({ offset: true }).optional() }).parse(c.req.query());
  const items = await sql<Row[]>`SELECT ${MSG} FROM canal_mensagens m LEFT JOIN usuarios u ON u.id = m.dono_id WHERE ${doCanal(k)} ${antes ? sql`AND m.criado_em < ${antes}` : sql``} ORDER BY m.criado_em DESC LIMIT 100`;
  // o que ficou combinado e o que falta, mesmo que a conversa já tenha rolado
  const fixos = await sql<Row[]>`SELECT ${MSG} FROM canal_mensagens m LEFT JOIN usuarios u ON u.id = m.dono_id WHERE ${doCanal(k)} AND (m.tipo = 'decisao' OR (m.tipo = 'pedido' AND m.resolvido_em IS NULL)) ORDER BY m.criado_em DESC LIMIT 50`;
  return c.json({ nome: k.nome, cliente_id: k.cliente_id, items: items.reverse(), fixos, mais: items.length === 100 });
});
canaisRoutes.post("/:canal/lido", async (c) => {
  const v = c.get("viewer"); await abrir(v, c.req.param("canal"));
  await sql`INSERT INTO canal_leituras (usuario_id, canal) VALUES (${v.userId}, ${c.req.param("canal")}) ON CONFLICT (usuario_id, canal) DO UPDATE SET lido_em = now()`;
  return c.json({ ok: true });
});

const texto = z.string().trim().min(1, "escreva a mensagem").max(4000);
const semSenha = (t: string) => { if (C.temSenha(t)) throw new AppError(422, "Isto parece conter uma senha. Guarde no cofre de acessos (ficha do cliente, aba Acesso) e escreva aqui só que está lá.", "senha"); };
const prazoDe = z.number().refine((h) => C.PRAZOS.some((p) => p.horas === h), "escolha um prazo da lista");
async function donoAtivo(id: string) {
  const [u] = await sql<{ id: string; nome: string }[]>`SELECT id, nome FROM usuarios WHERE id = ${id} AND ativo AND papel NOT IN ('cliente','prestador','closer')`;
  if (!u) throw new AppError(422, "Escolha alguém da equipe para ser dono do pedido.");
  return u;
}

canaisRoutes.post("/:canal/mensagens", async (c) => {
  const v = c.get("viewer"), k = await abrir(v, c.req.param("canal"));
  const b = await body(c, z.discriminatedUnion("tipo", [
    z.object({ tipo: z.enum(["mensagem"]), texto }), z.object({ tipo: z.enum(["decisao"]), texto }),
    z.object({ tipo: z.literal("pedido"), texto, dono_id: z.string().uuid("escolha quem faz"), horas: prazoDe }),
  ]));
  semSenha(b.texto);
  const dono = b.tipo === "pedido" ? await donoAtivo(b.dono_id) : null;
  const prazo = b.tipo === "pedido" ? C.vencimento(new Date(), b.horas) : null;
  const [m] = await sql<Row[]>`INSERT INTO canal_mensagens (cliente_id, assunto, autor_id, autor_nome, tipo, texto, dono_id, prazo)
    VALUES (${k.cliente_id}, ${k.assunto}, ${v.userId}, ${v.nome}, ${b.tipo}, ${b.texto}, ${dono?.id ?? null}, ${prazo}) RETURNING id`;
  if (dono && dono.id !== v.userId) await notificarUsuarios([dono.id], { tipo: "pedido", titulo: `${v.nome.split(" ")[0]} pediu: ${k.nome}`, texto: b.texto, link: linkCanal(k) });
  return c.json({ id: m!.id }, 201);
});

/** resolver (com a resposta), reabrir ou passar o pedido para outra pessoa */
canaisRoutes.patch("/mensagens/:id", async (c) => {
  const v = c.get("viewer");
  const b = await body(c, z.object({ resolvido: z.boolean().optional(), resposta: z.string().trim().max(4000).optional(), dono_id: z.string().uuid().optional(), horas: prazoDe.optional() }));
  const [m] = await sql<Row[]>`SELECT m.*, coalesce(cl.empresa, cl.nome, m.assunto) AS nome FROM canal_mensagens m LEFT JOIN clientes cl ON cl.id = m.cliente_id WHERE m.id = ${c.req.param("id")} AND m.tipo = 'pedido'`;
  if (!m) throw notFound("Pedido não encontrado.");
  if (!gestao(v) && m.dono_id !== v.userId && m.autor_id !== v.userId) throw new AppError(403, "Só quem pediu, quem recebeu ou a gestão mexe neste pedido.");
  if (b.resposta) semSenha(b.resposta);
  if (b.dono_id) {
    const dono = await donoAtivo(b.dono_id);
    // quem recebe ganha um prazo novo, a partir de agora
    await sql`UPDATE canal_mensagens SET dono_id = ${dono.id}, prazo = ${C.vencimento(new Date(), b.horas ?? 9)}, cobrado = 0 WHERE id = ${m.id}`;
    await notificarUsuarios([dono.id, m.autor_id].filter((i) => i !== v.userId), { tipo: "pedido", titulo: `Pedido agora com ${dono.nome}`, texto: `${m.nome} · ${m.texto}`, link: linkCanal(m as never) });
  }
  if (b.resolvido != null) {
    await sql`UPDATE canal_mensagens SET resolvido_em = ${b.resolvido ? sql`now()` : null}, resolvido_por = ${b.resolvido ? v.nome : null}, resposta = ${b.resolvido ? b.resposta || null : m.resposta} WHERE id = ${m.id}`;
    await notificarUsuarios([m.autor_id, m.dono_id].filter((i) => i !== v.userId), { tipo: "pedido", titulo: b.resolvido ? `${v.nome.split(" ")[0]} resolveu o pedido` : "Pedido reaberto", texto: `${m.nome} · ${b.resposta || m.texto}`, link: linkCanal(m as never) });
  }
  return c.json({ ok: true });
});

/** apagar: quem escreveu ou a diretoria (fica no histórico quem apagou, sem o texto) */
canaisRoutes.delete("/mensagens/:id", async (c) => {
  const v = c.get("viewer");
  const [m] = await sql<Row[]>`DELETE FROM canal_mensagens WHERE id = ${c.req.param("id")} ${v.isAdmin ? sql`` : sql`AND autor_id = ${v.userId}`} RETURNING id, tipo, criado_em`;
  if (!m) throw notFound("Mensagem não encontrada ou escrita por outra pessoa.");
  await audit(sql, { userId: v.userId, entidade: "canal_mensagem", entidadeId: m.id, acao: "apagar", antes: { tipo: m.tipo, criado_em: m.criado_em } });
  return c.json({ ok: true });
});
