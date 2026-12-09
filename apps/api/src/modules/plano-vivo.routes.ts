/**
 * Plano ao vivo (/api/plano-vivo/:eventoId): o plano que a sala construiu (5W2H, confirmações) e a IA que sugere itens
 * a partir dos últimos minutos da conversa. A IA só SUGERE: quem conduz aceita (vira item) ou descarta.
 * IA econômica: OpenAI gpt-5-mini (raciocínio mínimo, JSON curto) com o mesmo teto diário do termômetro ao vivo.
 */
import { Hono } from "hono";
import { z } from "zod";
import { planoVivo as PV, todaySP } from "@place2u/domain";
import { sql } from "../db.ts";
import { env } from "../env.ts";
import { body, notFound, AppError } from "../lib/http.ts";
import { chaveOpenAI, gastoIAHoje, somarGasto } from "./ao-vivo.service.ts";
import { lerPlano } from "./plano-vivo.service.ts";

export const planoVivoRoutes = new Hono();
type Row = Record<string, any>;

async function eventoVisivel(c: { get: (k: "viewer") => any }, id: string) {
  const v = c.get("viewer");
  const [ev] = await sql<Row[]>`SELECT ev.id, ev.titulo, ev.tipo, ev.especialista_id, ev.participantes, ev.criado_por, ev.plano_vivo, cl.nome AS cliente_nome, cl.empresa
    FROM eventos ev LEFT JOIN clientes cl ON cl.id = ev.cliente_id WHERE ev.id = ${id}`;
  if (!ev) throw notFound("Reunião não encontrada.");
  const dentro = v.agendaDeTodos || v.especialistaId === ev.especialista_id || v.userId === ev.criado_por || (ev.participantes ?? []).includes(v.especialistaId);
  if (!dentro) throw new AppError(403, "Reunião de outra pessoa.");
  return { v, ev };
}

planoVivoRoutes.get("/:id", async (c) => {
  const { ev } = await eventoVisivel(c, c.req.param("id"));
  return c.json({ plano: await lerPlano(ev.plano_vivo) });
});

const SISTEMA = [
  "Você acompanha uma reunião e extrai do trecho da conversa os COMPROMISSOS que ficaram definidos, no formato 5W2H.",
  "Só o que foi realmente combinado ou decidido (não ideias soltas). Máximo 5 itens, sem repetir os que já estão no plano.",
  "natureza: \"entrega\" (alguém da equipe/parceiro faz), \"dever\" (o cliente ou o parceiro convidado faz — dever de casa), \"aprovado\" (proposta aceita), \"nao_aprovado\" (proposta recusada).",
  "etapa: \"proximo_passo\" (até o próximo encontro) ou \"proxima_etapa\" (depois disso).",
  "quando: data AAAA-MM-DD se foi dito um prazo (converta \"sexta\", \"semana que vem\" a partir da data de hoje); senão \"\".",
  "quem: nome ou papel de quem faz, se foi dito; senão \"\". Textos curtos, em português, sem inventar números.",
  "Devolva SOMENTE JSON: {\"itens\":[{\"o_que\":\"\",\"quem\":\"\",\"quando\":\"\",\"como\":\"\",\"por_que\":\"\",\"onde\":\"\",\"quanto\":\"\",\"etapa\":\"proximo_passo\",\"natureza\":\"entrega\"}]}",
].join("\n");

planoVivoRoutes.post("/:id/sugerir", async (c) => {
  const { ev } = await eventoVisivel(c, c.req.param("id"));
  const b = await body(c, z.object({ texto: z.string().trim().min(30, "A conversa ainda está curta para sugerir.").max(12_000) }));
  const chave = await chaveOpenAI();
  if (!chave) throw new AppError(422, "Ligue a IA econômica em Configurações › IA (chave da OpenAI) para sugerir itens.");
  const g = await gastoIAHoje();
  if (g.usd >= g.teto) throw new AppError(429, `Teto diário da IA atingido (US$ ${g.teto}). Monte o plano à mão; amanhã volta.`);
  const plano = await lerPlano(ev.plano_vivo);
  const user = [
    `Hoje: ${todaySP()}. Reunião: ${ev.titulo}${ev.cliente_nome ? ` · cliente ${ev.empresa || ev.cliente_nome}` : ""}.`,
    plano.itens.length ? `Já no plano: ${plano.itens.map((i) => `- ${i.o_que}`).join("\n")}` : "O plano está vazio.",
    `Conversa (mais recente por último):\n${b.texto.slice(-8000)}`,
  ].join("\n\n");
  const r = await fetch(`${env.OPENAI_BASE_URL}/chat/completions`, {
    method: "POST", headers: { authorization: `Bearer ${chave}`, "content-type": "application/json" }, signal: AbortSignal.timeout(30_000),
    body: JSON.stringify({ model: env.OPENAI_MODEL, reasoning_effort: "minimal", max_completion_tokens: 900, response_format: { type: "json_object" },
      messages: [{ role: "system", content: SISTEMA }, { role: "user", content: user }] }),
  }).catch((e) => { throw new AppError(503, `A IA não respondeu: ${(e as Error).message}`); });
  if (!r.ok) throw new AppError(503, `A IA recusou (${r.status}).`);
  const j = (await r.json()) as any;
  const u = j.usage ?? {}, cache = Number(u.prompt_tokens_details?.cached_tokens ?? 0);
  await somarGasto(((Number(u.prompt_tokens ?? 0) - cache) * env.OPENAI_PRECO_ENTRADA + cache * env.OPENAI_PRECO_CACHE + Number(u.completion_tokens ?? 0) * env.OPENAI_PRECO_SAIDA) / 1e6);
  let itens: unknown[] = [];
  try { itens = (JSON.parse(j.choices?.[0]?.message?.content ?? "{}").itens ?? []) as unknown[]; } catch { /* resposta torta = nada */ }
  // normaliza pelo mesmo leitor do plano (descarta lixo, datas inválidas, naturezas desconhecidas)
  const sugestoes = PV.planoDe({ itens: (Array.isArray(itens) ? itens : []).slice(0, 5).map((x, i) => ({ ...(x as object), id: `s${i}` })) }).itens
    .filter((i) => i.o_que && !plano.itens.some((p) => p.o_que.toLowerCase() === i.o_que.toLowerCase()))
    .map(({ id: _id, autor: _a, ...resto }) => resto);
  return c.json({ sugestoes });
});
