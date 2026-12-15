/**
 * /api/central — Central de atendimento: grupos de clientes e conversas diretas numa lista só, a conversa no meio,
 * ações embaixo (responder, agendar, modelos, sugestão da IA) e o contexto do cliente na lateral (recolhida).
 *  - grupo ligado a cliente: todas as mensagens (do cliente, da equipe e do número da Place2u) ficam em mensagens_grupo;
 *  - quem vê: a gestão e o Sucesso do cliente veem tudo; o resto da equipe, os clientes da própria carteira (contrato ou equipe);
 *  - agendar: escolhe o dia e aparecem o consultor e o CS do cliente com os horários livres; tocar marca de verdade.
 */
import { Hono } from "hono";
import { z } from "zod";
import { addDaysIso, horaSP, slotsLivres, todaySP, type Janelas } from "@place2u/domain";
import { sql } from "../db.ts";
import type { Viewer } from "../lib/auth.ts";
import { AppError, body, notFound, query } from "../lib/http.ts";
import { audit } from "../lib/audit.ts";
import { veTodosClientes, linkPublico } from "./clientes.routes.ts";
import { ocupadosDe } from "./agenda.routes.ts";
import { feriados } from "./datas-importantes.service.ts";
import { lerCaso } from "./selo.routes.ts";

type Row = Record<string, any>;
export const centralRoutes = new Hono<{ Variables: { viewer: Viewer } }>();
const r = centralRoutes;
r.use("*", async (c, next) => {
  const v = c.get("viewer");
  if (!["admin", "head", "especialista"].includes(v.papel)) throw new AppError(403, "A central de atendimento é da equipe que atende os clientes.");
  if (c.req.method !== "GET" && v.verComo) throw new AppError(403, "Vendo como outra pessoa: só leitura.");
  await next();
});

const tudo = (v: Viewer) => veTodosClientes(v);
const MEUS = (v: Viewer) => sql`(SELECT k.cliente_id FROM contratos k WHERE k.especialista_id = ${v.especialistaId} UNION SELECT ce.cliente_id FROM cliente_equipe ce WHERE ce.especialista_id = ${v.especialistaId})`;
const id2 = (id: string) => (id.startsWith("g:") ? { tipo: "grupo" as const, chave: id.slice(2) } : id.startsWith("c:") ? { tipo: "conversa" as const, chave: id.slice(2) } : null);

async function podeCliente(v: Viewer, clienteId: string | null) {
  if (tudo(v)) return true;
  if (!clienteId) return false;
  const [m] = await sql`SELECT 1 FROM ${MEUS(v)} m(cliente_id) WHERE m.cliente_id = ${clienteId}`;
  return !!m;
}

/** a lista: grupos (de cliente e, para quem vê tudo, os sem cliente) e conversas diretas */
r.get("/conversas", async (c) => {
  const v = c.get("viewer");
  const escopo = tudo(v) ? sql`` : sql`AND x.cliente_id IN ${MEUS(v)}`;
  const rows = await sql<Row[]>`
    SELECT * FROM (
      SELECT 'g:' || g.jid AS id, 'grupo' AS origem, g.nome, g.tipo, g.cliente_id, coalesce(cl.empresa, cl.nome) AS cliente,
        (SELECT m.texto FROM mensagens_grupo m WHERE m.grupo_jid = g.jid ORDER BY m.recebida_em DESC LIMIT 1) AS ultima,
        coalesce((SELECT max(m.recebida_em) FROM mensagens_grupo m WHERE m.grupo_jid = g.jid), g.atualizado_em) AS ultima_em, g.jid AS chat
      FROM whatsapp_grupos g LEFT JOIN clientes cl ON cl.id = g.cliente_id
      UNION ALL
      SELECT 'c:' || cv.id, 'conversa', cv.nome, CASE WHEN cv.cliente_id IS NOT NULL THEN 'cliente' WHEN cv.especialista_id IS NOT NULL THEN 'interno' ELSE 'contato' END, cv.cliente_id,
        coalesce(cl.empresa, cl.nome), cv.ultima_mensagem, cv.ultima_em, cv.id::text
      FROM conversas cv LEFT JOIN clientes cl ON cl.id = cv.cliente_id
    ) x WHERE true ${escopo}`;
  const abertos = await sql<Row[]>`SELECT a.chat, count(*)::int AS n, min(a.prazo_em) AS prazo, bool_or(a.tipo = 'urgente') AS urgente, (array_agg(e.nome))[1] AS dono
    FROM atendimentos a LEFT JOIN especialistas e ON e.id = a.dono_id WHERE a.status = 'aberto' GROUP BY a.chat`;
  const por = new Map(abertos.map((a) => [a.chat, a]));
  const respondidos = new Set((await sql<Row[]>`SELECT DISTINCT chat FROM atendimentos WHERE status = 'respondido'`).map((x) => x.chat));
  const consultores = await sql<Row[]>`SELECT DISTINCT ON (k.cliente_id) k.cliente_id, e.nome, k.tipo FROM contratos k JOIN especialistas e ON e.id = k.especialista_id WHERE k.status = 'ativo' ORDER BY k.cliente_id, k.inicio DESC`;
  const cons = new Map(consultores.map((k) => [k.cliente_id, k]));
  const items = rows.map((x) => {
    const a = por.get(x.chat), k = x.cliente_id ? cons.get(x.cliente_id) : null;
    return { id: x.id, origem: x.origem, nome: x.nome, tipo: x.tipo, cliente_id: x.cliente_id, cliente: x.cliente, ultima: x.ultima, ultima_em: x.ultima_em,
      pendentes: a?.n ?? 0, prazo: a?.prazo ?? null, urgente: !!a?.urgente, dono: a?.dono ?? k?.nome ?? null, contrato_tipo: k?.tipo ?? null, falta_resolver: respondidos.has(x.chat) };
  }).sort((a, b) => b.pendentes - a.pendentes || String(b.ultima_em ?? "").localeCompare(String(a.ultima_em ?? "")));
  return c.json({ items, tudo: tudo(v) });
});

/** contexto do cliente para a lateral: contrato, equipe, próxima reunião, plano, entregáveis, casos S.E.L.O. */
async function contexto(clienteId: string) {
  const [cl] = await sql<Row[]>`SELECT id, nome, empresa, telefone, token_publico, nivel, onde_paramos FROM clientes WHERE id = ${clienteId}`;
  if (!cl) return null;
  const contratos = await sql<Row[]>`SELECT k.id, k.tipo, k.inicio, k.fim, k.status, k.canais, k.produtos, k.reunioes_por_mes, k.duracao_min, e.nome AS consultor, k.especialista_id
    FROM contratos k JOIN especialistas e ON e.id = k.especialista_id WHERE k.cliente_id = ${clienteId} ORDER BY k.status = 'ativo' DESC, k.inicio DESC LIMIT 3`;
  const equipe = await sql<Row[]>`SELECT ce.funcao, e.id, e.nome FROM cliente_equipe ce JOIN especialistas e ON e.id = ce.especialista_id WHERE ce.cliente_id = ${clienteId} ORDER BY ce.funcao`;
  const [prox] = await sql<Row[]>`SELECT ev.id, ev.inicio, ev.tipo, e.nome AS com FROM eventos ev JOIN especialistas e ON e.id = ev.especialista_id WHERE ev.cliente_id = ${clienteId} AND ev.status = 'marcado' AND ev.inicio > now() ORDER BY ev.inicio LIMIT 1`;
  const ativo = contratos.find((k) => k.status === "ativo");
  const [plano] = ativo ? await sql<Row[]>`SELECT count(*) FILTER (WHERE status = 'aberta')::int AS abertas, count(*) FILTER (WHERE status = 'aberta' AND prazo < current_date)::int AS atrasadas,
    count(*) FILTER (WHERE status = 'aberta' AND responsavel = 'cliente')::int AS do_cliente, count(*) FILTER (WHERE status = 'feita')::int AS feitas FROM tarefas WHERE contrato_id = ${ativo.id}` : [];
  const casos = (await sql<Row[]>`SELECT * FROM selo_casos WHERE cliente_id = ${clienteId} AND NOT arquivado ORDER BY criado_em DESC LIMIT 10`).map((x) => lerCaso(x)).filter((x) => x.indice < 4)
    .map((x) => ({ id: x.id, titulo: x.ficha?.titulo || null, estado: x.estado, prazo: x.prazo, atrasado: x.atrasado }));
  return { cliente: { ...cl, link_painel: cl.token_publico ? linkPublico(cl.token_publico) : null, token_publico: undefined }, contratos, ativo: ativo?.id ?? null, equipe, proxima: prox ?? null, plano: plano ?? null, casos };
}

r.get("/conversas/:id", async (c) => {
  const v = c.get("viewer"), k = id2(c.req.param("id"));
  if (!k) throw notFound("Conversa não encontrada.");
  let cab: Row, msgs: Row[];
  if (k.tipo === "grupo") {
    const [g] = await sql<Row[]>`SELECT jid, nome, tipo, cliente_id FROM whatsapp_grupos WHERE jid = ${k.chave}`;
    if (!g) throw notFound("Grupo não encontrado.");
    if (!(await podeCliente(v, g.cliente_id))) throw new AppError(403, "Este cliente não está na sua carteira.");
    cab = { id: `g:${g.jid}`, origem: "grupo", nome: g.nome, tipo: g.tipo, cliente_id: g.cliente_id, chat: g.jid };
    msgs = (await sql<Row[]>`SELECT id::text, texto AS conteudo, autor_nome, CASE WHEN da_equipe THEN 'saida' ELSE 'entrada' END AS direcao, recebida_em AS criado_em
      FROM mensagens_grupo WHERE grupo_jid = ${g.jid} ORDER BY recebida_em DESC LIMIT 300`).reverse();
  } else {
    const [cv] = await sql<Row[]>`SELECT * FROM conversas WHERE id = ${k.chave}`;
    if (!cv) throw notFound("Conversa não encontrada.");
    if (!(await podeCliente(v, cv.cliente_id))) throw new AppError(403, "Este cliente não está na sua carteira.");
    await sql`UPDATE conversas SET nao_lidas = 0 WHERE id = ${cv.id}`;
    cab = { id: `c:${cv.id}`, origem: "conversa", nome: cv.nome, tipo: cv.cliente_id ? "cliente" : "contato", cliente_id: cv.cliente_id, chat: cv.id, telefone: cv.telefone };
    msgs = (await sql<Row[]>`SELECT id::text, conteudo, autor_nome, direcao, status, criado_em FROM mensagens WHERE conversa_id = ${cv.id} ORDER BY criado_em DESC LIMIT 300`).reverse();
  }
  // os pedidos abertos desta conversa (fila): aparecem como cartão no meio da conversa
  const pedidos = await sql<Row[]>`SELECT id, tipo, tema, resumo, status, recebida_em, prazo_em, roteiro, sinais FROM atendimentos WHERE chat = ${cab.chat} AND status IN ('aberto', 'respondido') ORDER BY recebida_em`;
  return c.json({ conversa: cab, mensagens: msgs, pedidos, contexto: cab.cliente_id ? await contexto(cab.cliente_id) : null, pode_vincular: tudo(v) });
});

/** responder: grupo ou conversa direta, pelo número da Place2u. Conta como resposta da equipe na fila. */
r.post("/conversas/:id/mensagens", async (c) => {
  const v = c.get("viewer"), k = id2(c.req.param("id"));
  if (!k) throw notFound("Conversa não encontrada.");
  const b = await body(c, z.object({ texto: z.string().trim().min(1).max(4000) }));
  const { enviarWhatsApp } = await import("./whatsapp.service.ts");
  const { aoRespostaEquipe } = await import("./atendimento.service.ts");
  if (k.tipo === "grupo") {
    const [g] = await sql<Row[]>`SELECT jid, cliente_id, tipo FROM whatsapp_grupos WHERE jid = ${k.chave}`;
    if (!g) throw notFound("Grupo não encontrado.");
    if (!(await podeCliente(v, g.cliente_id))) throw new AppError(403, "Este cliente não está na sua carteira.");
    if (!g.cliente_id && g.tipo === "cliente") throw new AppError(422, "Ligue o grupo a um cliente antes de responder por aqui.");
    let waId: string | null = null;
    try { waId = await enviarWhatsApp(g.jid, b.texto); } catch (e) { throw new AppError(409, (e as Error).message); }
    await sql`INSERT INTO mensagens_grupo (grupo_jid, wa_id, autor_nome, da_equipe, texto, autor_usuario) VALUES (${g.jid}, ${waId}, ${v.nome}, true, ${b.texto}, ${v.userId}) ON CONFLICT (wa_id) DO NOTHING`;
    await aoRespostaEquipe(g.jid, v.nome);
  } else {
    const [cv] = await sql<Row[]>`SELECT * FROM conversas WHERE id = ${k.chave}`;
    if (!cv) throw notFound("Conversa não encontrada.");
    if (!(await podeCliente(v, cv.cliente_id))) throw new AppError(403, "Este cliente não está na sua carteira.");
    let waId: string | null = null;
    try { waId = await enviarWhatsApp(cv.telefone, b.texto); } catch (e) { throw new AppError(409, (e as Error).message); }
    const { registrarMensagem } = await import("./conversas.service.ts");
    await registrarMensagem(cv.id, { direcao: "saida", conteudo: b.texto, status: "enviada", autor_nome: v.nome, wa_id: waId });
    await aoRespostaEquipe(cv.id, v.nome);
  }
  return c.json({ ok: true }, 201);
});

/** grupos sincronizados do número (para ligar pela ficha do cliente ou pela central) */
r.get("/grupos", async (c) => {
  const q = query(c, z.object({ cliente: z.string().uuid().optional() }));
  const v = c.get("viewer");
  if (q.cliente && !(await podeCliente(v, q.cliente))) throw new AppError(403, "Este cliente não está na sua carteira.");
  const items = await sql<Row[]>`SELECT g.jid, g.nome, g.tipo, g.cliente_id, coalesce(cl.empresa, cl.nome) AS cliente FROM whatsapp_grupos g LEFT JOIN clientes cl ON cl.id = g.cliente_id
    ${q.cliente ? sql`WHERE g.cliente_id = ${q.cliente}` : tudo(v) ? sql`` : sql`WHERE false`} ORDER BY g.cliente_id IS NOT NULL, g.nome`;
  return c.json({ items, pode: tudo(v) });
});
/** liga (ou desliga) o grupo a um cliente e define o tipo; vale nas duas telas (ficha e central) */
r.patch("/grupos/:jid", async (c) => {
  const v = c.get("viewer");
  if (!tudo(v)) throw new AppError(403, "Quem liga grupos é a gestão ou o Sucesso do cliente.");
  const b = await body(c, z.object({ cliente_id: z.string().uuid().nullable().optional(), tipo: z.enum(["cliente", "comunidade", "interno", "teste"]).optional() }));
  const [g] = await sql<Row[]>`SELECT * FROM whatsapp_grupos WHERE jid = ${c.req.param("jid")}`;
  if (!g) throw notFound("Grupo não encontrado.");
  const tipo = b.tipo ?? (b.cliente_id ? "cliente" : g.tipo), cliente = tipo === "cliente" ? (b.cliente_id === undefined ? g.cliente_id : b.cliente_id) : null;
  await sql`UPDATE whatsapp_grupos SET cliente_id = ${cliente}, tipo = ${tipo}, atualizado_em = now() WHERE jid = ${g.jid}`;
  await audit(sql, { userId: v.userId, entidade: "whatsapp_grupo", entidadeId: null, acao: "vincular", antes: { jid: g.jid, cliente_id: g.cliente_id, tipo: g.tipo }, depois: { cliente_id: cliente, tipo } });
  return c.json({ ok: true });
});

/** agendar pela conversa: no dia escolhido, o consultor e o CS do cliente com os horários livres */
r.get("/agenda", async (c) => {
  const v = c.get("viewer");
  const q = query(c, z.object({ cliente: z.string().uuid(), dia: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) }));
  if (!(await podeCliente(v, q.cliente))) throw new AppError(403, "Este cliente não está na sua carteira.");
  const [k] = await sql<Row[]>`SELECT id, tipo, duracao_min FROM contratos WHERE cliente_id = ${q.cliente} AND status = 'ativo' ORDER BY inicio DESC LIMIT 1`;
  if (!k) return c.json({ contrato: null, pessoas: [] });
  const { equipeDoContrato } = await import("./distribuicao.routes.ts");
  const equipe = await equipeDoContrato(k.id), dur = Number(k.duracao_min) || 60, fer = await feriados(q.dia, q.dia);
  const pessoas = [];
  for (const p of equipe) {
    const [esp] = await sql<{ id: string; email_google: string | null; janelas: Janelas }[]>`SELECT id, email_google, janelas FROM especialistas WHERE id = ${p.id}`;
    const ocupados = await ocupadosDe(esp!, horaSP(q.dia, "00:00"), horaSP(addDaysIso(q.dia, 1), "00:00"));
    const slots = slotsLivres({ janelas: esp!.janelas ?? {}, tipo: "encontro_consultoria", duracaoMin: dur, de: q.dia, ate: q.dia, ocupados, feriados: fer.keys(), agora: new Date().toISOString(), antecedenciaMinH: 0 });
    pessoas.push({ id: p.id, nome: p.nome, funcao: p.funcao, slots });
  }
  return c.json({ contrato: { id: k.id, tipo: k.tipo, duracao_min: dur }, pessoas, hoje: todaySP() });
});

/** sugestão de resposta pela IA barata (o operador confere e envia) */
r.post("/conversas/:id/sugerir", async (c) => {
  const v = c.get("viewer"), k = id2(c.req.param("id"));
  if (!k) throw notFound("Conversa não encontrada.");
  const { chamarJSON, gastoIAHoje, provedorVivo } = await import("./ao-vivo.service.ts");
  const p = await provedorVivo(), g = await gastoIAHoje();
  if (!p) throw new AppError(503, "Sem chave de IA configurada em Integrações.");
  if (g.usd >= g.teto) throw new AppError(429, "O limite diário de IA foi atingido. Amanhã volta.");
  const ult = k.tipo === "grupo"
    ? await sql<Row[]>`SELECT m.texto AS t, m.da_equipe AS eq, g.cliente_id FROM mensagens_grupo m JOIN whatsapp_grupos g ON g.jid = m.grupo_jid WHERE m.grupo_jid = ${k.chave} ORDER BY m.recebida_em DESC LIMIT 15`
    : await sql<Row[]>`SELECT m.conteudo AS t, m.direcao <> 'entrada' AS eq, cv.cliente_id FROM mensagens m JOIN conversas cv ON cv.id = m.conversa_id WHERE m.conversa_id = ${k.chave} ORDER BY m.criado_em DESC LIMIT 15`;
  if (!(await podeCliente(v, ult[0]?.cliente_id ?? null))) throw new AppError(403, "Este cliente não está na sua carteira.");
  if (!ult.length) throw new AppError(422, "Ainda não há mensagens para responder.");
  const conversa = ult.reverse().map((m) => `${m.eq ? "Place2u" : "Cliente"}: ${String(m.t).slice(0, 500)}`).join("\n");
  const j = await chamarJSON(p, `Você escreve respostas de WhatsApp da equipe da Place2u (consultoria de e-commerce e marketplaces) para clientes. Tom cordial, direto, em português do Brasil, sem prometer prazo ou preço que não esteja na conversa, sem inventar dados. Até 3 frases. Responda em JSON: {"resposta": "..."}`, `Conversa (mais recente por último):\n${conversa}`, 1200);
  const resposta = String(j?.resposta ?? "").trim();
  if (!resposta) throw new AppError(503, "A IA não devolveu resposta. Tente de novo.");
  return c.json({ resposta });
});
