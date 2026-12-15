/**
 * Reuniões realizadas (/api/reunioes): as calls de venda (fechamento, comercial, growth) que já aconteceram, com
 * a ficha do negócio (perguntas do CRM respondidas pelo copiloto e por quem conduziu), anotações, resultado, plano e PlacePay.
 *  GET  /realizadas?dias=&q=&resultado=   lista
 *  GET  /:id                              tudo da reunião
 *  PATCH /:id                             ficha (manual), anotações, resultado, link do negócio no CRM
 *  POST /:id/ficha/ia                     a IA lê a transcrição inteira e preenche o que falta (não sobrescreve o digitado)
 *  POST /:id/crm                          manda a ficha ao negócio do CRM agora (só campos vazios lá)
 *  GET  /:id/proposta[?montar=1]          a proposta desta reunião (salva; ou montada com a ficha + plano do copiloto)
 *  PUT  /:id/proposta                     salva a proposta ajustada
 */
import { auditMudanca, historicoDe } from "../lib/audit.ts";
import { Hono } from "hono";
import { z } from "zod";
import { crm as CRM, fichaNegocio as F, proposta as PR, todaySP } from "@place2u/domain";
import { sql } from "../db.ts";
import { env } from "../env.ts";
import { AppError, body, notFound } from "../lib/http.ts";
import { chamarJSON, gastoIAHoje, provedorVivo } from "./ao-vivo.service.ts";
import { crmUsuarioConfigurado, enviarFichaCRM } from "./crm-ficha.service.ts";
import { lerPlano } from "./plano-vivo.service.ts";
import { urlBase } from "../plataforma/consultorias.service.ts";

export const reunioesRoutes = new Hono();
type Row = Record<string, any>;
const TIPOS = ["fechamento", "comercial", "growth"];

/** quem vê: gestão/agenda de todos vê tudo; os outros, as reuniões em que estão */
const visivel = (v: any) => v.agendaDeTodos ? sql`TRUE` : sql`(ev.especialista_id = ${v.especialistaId ?? null}::uuid OR ev.criado_por = ${v.userId}::uuid OR ${v.especialistaId ?? null}::uuid = ANY(ev.participantes))`;

function nomeDe(r: Row) { return r.empresa || r.cliente_nome || r.contato?.empresa || r.contato?.nome || String(r.titulo ?? "").replace(/^(Comercial|Growth|Fechamento)\s+—\s+/, "").replace(/\s+×.*$/, ""); }

reunioesRoutes.get("/realizadas", async (c) => {
  const v = c.get("viewer");
  const dias = Math.min(365, Math.max(1, Number(c.req.query("dias") ?? 60) || 60));
  const q = c.req.query("q")?.trim() ? `%${c.req.query("q")!.trim()}%` : null;
  const res = c.req.query("resultado") || null;
  const linhas = await sql<Row[]>`
    SELECT ev.id, ev.tipo, ev.titulo, ev.inicio, ev.fim, ev.status, ev.resultado, ev.resultado_obs, ev.ficha, ev.contato, ev.cliente_id, ev.crm, ev.ficha_crm, ev.plano_vivo, ev.sala, ev.proposta IS NOT NULL AS tem_proposta,
      (ev.leitura_ao_vivo->>'nota')::int AS nota, length(coalesce(ev.anotacoes, '')) > 0 AS tem_anotacoes,
      cl.nome AS cliente_nome, cl.empresa, e.nome AS closer,
      (SELECT coalesce(sum(p.total_centavos), 0)::int FROM pp_pedidos p WHERE p.evento_id = ev.id AND p.status <> 'cancelado') AS vendido,
      EXISTS (SELECT 1 FROM gravacoes g WHERE g.evento_id = ev.id AND g.transcricao IS NOT NULL) AS tem_transcricao
    FROM eventos ev JOIN especialistas e ON e.id = ev.especialista_id LEFT JOIN clientes cl ON cl.id = ev.cliente_id
    WHERE ev.tipo IN ${sql(TIPOS)} AND ev.status <> 'cancelado' AND ev.inicio <= now() AND ev.inicio >= now() - make_interval(days => ${dias})
      AND ${visivel(v)} AND (${res}::text IS NULL OR ev.resultado = ${res})
      AND (${q}::text IS NULL OR ev.titulo ILIKE ${q} OR cl.nome ILIKE ${q} OR cl.empresa ILIKE ${q} OR ev.contato->>'nome' ILIKE ${q} OR ev.contato->>'empresa' ILIKE ${q} OR e.nome ILIKE ${q})
    ORDER BY ev.inicio DESC LIMIT 300`;
  const itens = await Promise.all(linhas.map(async ({ plano_vivo, ficha, ...r }) => {
    const plano = await lerPlano(plano_vivo).catch(() => null);
    const f = (ficha ?? {}) as F.Ficha;
    return { ...r, nome: nomeDe(r), tipo_cliente: r.cliente_id ? "Cliente da base" : "Lead", nicho: f.nicho?.valor ?? null, faturamento: f.faturamento?.valor ?? null,
      produto_ideal: f.produto_ideal?.valor ?? null, ficha_preenchida: F.preenchidos(f), ficha_total: F.CAMPOS_FICHA.length, plano_itens: plano?.itens.length ?? 0, crm_link: r.crm?.link ?? null };
  }));
  return c.json({ itens, resultados: F.RESULTADOS });
});

async function carregar(c: any, id: string) {
  const v = c.get("viewer");
  const [ev] = await sql<Row[]>`SELECT ev.*, cl.nome AS cliente_nome, cl.empresa, cl.email AS cliente_email, cl.telefone AS cliente_telefone, e.nome AS closer
    FROM eventos ev JOIN especialistas e ON e.id = ev.especialista_id LEFT JOIN clientes cl ON cl.id = ev.cliente_id WHERE ev.id = ${id} AND ${visivel(v)}`;
  if (!ev) throw notFound("Reunião não encontrada.");
  return ev;
}

reunioesRoutes.get("/:id", async (c) => {
  const ev = await carregar(c, c.req.param("id"));
  const plano = await lerPlano(ev.plano_vivo).catch(() => null);
  const pedidos = await sql<Row[]>`SELECT id, codigo, produto, total_centavos, status, forma FROM pp_pedidos WHERE evento_id = ${ev.id} ORDER BY criado_em`;
  const [g] = await sql<Row[]>`SELECT length(transcricao) AS len, drive_link FROM gravacoes WHERE evento_id = ${ev.id}`;
  return c.json({
    id: ev.id, tipo: ev.tipo, titulo: ev.titulo, inicio: ev.inicio, fim: ev.fim, status: ev.status, sala: ev.sala, closer: ev.closer, nome: nomeDe(ev),
    tipo_cliente: ev.cliente_id ? "Cliente da base" : "Lead", cliente_id: ev.cliente_id,
    contato: ev.cliente_id ? { nome: ev.cliente_nome, empresa: ev.empresa, email: ev.cliente_email, telefone: ev.cliente_telefone, ...Object.fromEntries(Object.entries(ev.contato ?? {}).filter(([, x]) => x)) } : ev.contato ?? null,
    descricao: ev.descricao, anotacoes: ev.anotacoes ?? "", ficha: ev.ficha ?? {}, campos: F.CAMPOS_FICHA, resultados: F.RESULTADOS,
    resultado: ev.resultado, resultado_obs: ev.resultado_obs, leitura: ev.leitura_ao_vivo ? (({ nota, objecoes, proximo_passo, sugestao, rotulo_objetivo, pilares, ia, leitura }: Row) => ({
      nota, objecoes: objecoes ?? ia?.objecoes ?? [], proximo_passo, sugestao, objetivo: rotulo_objetivo ?? null, estado: leitura ?? null,
      pilares: (pilares ?? []).map((x: Row) => ({ rotulo: x.rotulo ?? x.k, nota: x.nota, dica: x.dica ?? "" })),
      riscos: ia?.riscos ?? [], falta: ia?.falta ?? [], sinais: ia?.sinais ?? [], leitura_em: ev.leitura_em ?? null }))(ev.leitura_ao_vivo) : null,
    proposta: ev.proposta ? { dados: ev.proposta, em: ev.proposta_em, link: await linkDa(ev.id) } : null,
    plano, pedidos, transcricao: g?.len ? { tamanho: g.len, drive_link: g.drive_link } : null,
    crm: { link: ev.crm?.link ?? null, deal_id: ev.crm?.deal_id ?? null, usuario_configurado: crmUsuarioConfigurado(), envio: ev.ficha_crm ?? null },
  });
});

const patch = z.object({
  ficha: z.record(z.string(), z.string().max(2000).nullable()).optional(),
  anotacoes: z.string().max(20_000).nullable().optional(),
  resultado: z.enum(["fechou", "proposta", "follow_up", "remarcar", "nao_fechou", "no_show"]).nullable().optional(),
  resultado_obs: z.string().trim().max(1000).nullable().optional(),
  crm_link: z.string().trim().max(300).nullable().optional(),
  /** dados do negócio pelo "+" da sala: quem é o cliente (lead) */
  contato: z.object({ nome: z.string().trim().max(160), empresa: z.string().trim().max(160), telefone: z.string().trim().max(40), email: z.string().trim().max(160) }).partial().optional(),
});
reunioesRoutes.patch("/:id", async (c) => {
  const ev = await carregar(c, c.req.param("id"));
  const b = await body(c, patch);
  const agora = new Date().toISOString();
  // ficha: relê na hora (o copiloto pode ter escrito entre a tela abrir e salvar) e só mexe nas chaves enviadas
  if (b.ficha) await sql.begin(async (tx) => {
    const [{ ficha }] = await tx<Row[]>`SELECT ficha FROM eventos WHERE id = ${ev.id} FOR UPDATE`;
    await tx`UPDATE eventos SET ficha = ${tx.json(F.mesclarManual((ficha ?? {}) as F.Ficha, b.ficha!, agora) as never)} WHERE id = ${ev.id}`;
  });
  if (b.contato) {
    const limpo = Object.fromEntries(Object.entries(b.contato).filter(([, x]) => x !== undefined));
    await sql`UPDATE eventos SET contato = coalesce(contato, '{}'::jsonb) || ${sql.json(limpo as never)} WHERE id = ${ev.id}`;
  }
  if (b.anotacoes !== undefined) await sql`UPDATE eventos SET anotacoes = ${b.anotacoes || null} WHERE id = ${ev.id}`;
  if (b.resultado !== undefined) await sql`UPDATE eventos SET resultado = ${b.resultado}, resultado_em = ${b.resultado ? sql`now()` : null}, status = CASE WHEN ${b.resultado}::text = 'no_show' THEN 'faltou' WHEN ${b.resultado}::text IS NOT NULL AND status = 'marcado' THEN 'realizado' ELSE status END WHERE id = ${ev.id}`;
  if (b.resultado) void import("./crm-reunioes.service.ts").then((m) => m.mandarAoCRM(ev.id, "copiloto", `resultado-${b.resultado}-${Date.now()}`)).catch((e) => console.error("[crm-reunioes]", (e as Error).message));
  if (b.resultado_obs !== undefined) await sql`UPDATE eventos SET resultado_obs = ${b.resultado_obs || null} WHERE id = ${ev.id}`;
  if (b.crm_link !== undefined) {
    const alvo = b.crm_link ? CRM.alvoDoLinkCRM(b.crm_link) : null;
    if (b.crm_link && !alvo?.deal_id) throw new AppError(422, "Cole o link do NEGÓCIO no CRM (…/deal/<id>).");
    await sql`UPDATE eventos SET crm = ${sql.json({ ...(ev.crm ?? {}), deal_id: alvo?.deal_id ?? undefined, lead_id: undefined, link: alvo ? CRM.linkCRM(env.CRM_URL, alvo) : undefined } as never)} WHERE id = ${ev.id}`;
  }
  const rotulo = (id: string) => F.CAMPOS_FICHA.find((x) => x.k === id)?.rotulo ?? id, daFicha = (ler: (id: string) => unknown) => Object.fromEntries(Object.keys(b.ficha ?? {}).map((id) => [rotulo(id), ler(id) || null]));
  await auditMudanca(sql, { userId: c.get("viewer").userId, entidade: "reuniao", entidadeId: ev.id,
    antes: { ...ev, contato: b.contato && Object.fromEntries(Object.keys(b.contato).map((x) => [x, ev.contato?.[x] ?? ""])), crm_link: ev.crm?.link ?? null, ...daFicha((id) => ev.ficha?.[id]?.valor) },
    depois: { resultado: b.resultado, resultado_obs: b.resultado_obs, anotacoes: b.anotacoes, contato: b.contato, crm_link: b.crm_link, ...daFicha((id) => b.ficha![id]) } });
  if (b.ficha || b.resultado || b.crm_link) void enviarFichaCRM(ev.id, { forcar: !!(b.resultado || b.crm_link) }).catch(() => undefined);
  return c.json({ ok: true });
});

/** Quem mudou resultado, ficha, anotações e proposta desta venda. */
reunioesRoutes.get("/:id/historico", async (c) => { const ev = await carregar(c, c.req.param("id")); return c.json({ items: await historicoDe([{ entidade: "reuniao", ids: [ev.id] }]) }); });

const SISTEMA_FICHA = `Você lê a transcrição de uma reunião de venda da Place2u (consultoria/assessoria de marketplaces) e responde as perguntas do CRM sobre o CLIENTE. ${F.INSTRUCAO_FICHA} Não invente: se não foi dito, omita. Devolva SOMENTE JSON: {"ficha":{}}`;
reunioesRoutes.post("/:id/ficha/ia", async (c) => {
  const ev = await carregar(c, c.req.param("id"));
  const b = await body(c, z.object({ texto: z.string().max(200_000).optional() }));
  const [g] = await sql<Row[]>`SELECT transcricao FROM gravacoes WHERE evento_id = ${ev.id}`;
  const texto = (b.texto?.trim() || g?.transcricao || "").trim();
  if (texto.length < 300) throw new AppError(422, "Ainda não há conversa suficiente (transcrição) para a IA ler.");
  const p = await provedorVivo(); if (!p) throw new AppError(503, "IA não configurada.");
  const gasto = await gastoIAHoje(); if (gasto.usd >= gasto.teto) throw new AppError(429, "Teto diário da IA atingido. Amanhã libera de novo.");
  // começo + fim da conversa (perfil costuma vir no começo; fechamento, no fim)
  const trecho = texto.length > 24_000 ? `${texto.slice(0, 12_000)}\n[…]\n${texto.slice(-12_000)}` : texto;
  const j = await chamarJSON(p, SISTEMA_FICHA, `Cliente: ${nomeDe(ev)}\n\nTranscrição:\n${trecho}`, 2200);
  const agora = new Date().toISOString();
  const r = await sql.begin(async (tx) => {
    const [{ ficha }] = await tx<Row[]>`SELECT ficha FROM eventos WHERE id = ${ev.id} FOR UPDATE`;
    const m = F.mesclarIA((ficha ?? {}) as F.Ficha, j?.ficha ?? {}, agora);
    if (m.mudou.length) await tx`UPDATE eventos SET ficha = ${tx.json(m.ficha as never)} WHERE id = ${ev.id}`;
    return m;
  });
  if (r.mudou.length) void enviarFichaCRM(ev.id).catch(() => undefined);
  return c.json({ preenchidos: r.mudou.length, ficha: r.ficha });
});

reunioesRoutes.post("/:id/crm", async (c) => {
  const ev = await carregar(c, c.req.param("id"));
  return c.json(await enviarFichaCRM(ev.id, { forcar: true }));
});

/** o link público da proposta desta reunião (se já foi gerado) */
async function linkDa(eventoId: string) {
  const [l] = await sql<Row[]>`SELECT token, vistas, visto_em FROM propostas_links WHERE evento_id = ${eventoId} AND NOT desativado`;
  return l ? { url: `${urlBase()}/proposta/${l.token}`, vistas: l.vistas, visto_em: l.visto_em } : null;
}
/** a proposta montada com o que a reunião sabe do cliente (ficha + plano do copiloto) */
async function montarProposta(ev: Row): Promise<PR.DadosProposta> {
  const plano = await lerPlano(ev.plano_vivo).catch(() => null);
  const ficha = Object.fromEntries(Object.entries((ev.ficha ?? {}) as F.Ficha).map(([k, v]) => [k, v?.valor ?? ""]));
  const contato = ev.cliente_id ? { nome: ev.contato?.nome || ev.cliente_nome, empresa: ev.contato?.empresa || ev.empresa } : (ev.contato ?? {});
  return PR.propostaDaReuniao({
    nome: contato.nome || nomeDe(ev), empresa: contato.empresa ?? null, closer: ev.closer ?? "",
    ficha, plano: plano?.itens.map((i: Row) => i.o_que) ?? [], hoje: todaySP(),
  });
}
reunioesRoutes.get("/:id/proposta", async (c) => {
  const ev = await carregar(c, c.req.param("id"));
  const link = await linkDa(ev.id);
  if (ev.proposta && !c.req.query("montar")) return c.json({ dados: ev.proposta, salva: true, em: ev.proposta_em, link });
  return c.json({ dados: await montarProposta(ev), salva: false, em: null, link });
});
reunioesRoutes.put("/:id/proposta", async (c) => {
  const ev = await carregar(c, c.req.param("id"));
  const b = await body(c, z.object({ dados: z.record(z.string(), z.unknown()).nullable() }));
  if (b.dados && JSON.stringify(b.dados).length > 60_000) throw new AppError(400, "Proposta grande demais.");
  await sql`UPDATE eventos SET proposta = ${b.dados ? sql.json(b.dados as never) : null}, proposta_em = ${b.dados ? sql`now()` : null} WHERE id = ${ev.id}`;
  await auditMudanca(sql, { userId: c.get("viewer").userId, entidade: "reuniao", entidadeId: ev.id, antes: { proposta: ev.proposta }, depois: { proposta: b.dados } });
  return c.json({ ok: true });
});
