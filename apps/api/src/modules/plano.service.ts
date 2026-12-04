/**
 * Plano de ação por IA (seção 7): transcrição + entregáveis padrão do contrato + tarefas abertas → Claude →
 * { resumo, decisoes[], proximos_passos[{titulo, responsavel, prazo_dias}] }. Grava em `planos`; tarefas só nascem
 * quando o especialista aprova (aprovarPlano).
 */
import Anthropic from "@anthropic-ai/sdk";
import { addDaysIso, todaySP } from "@place2u/domain";
import { sql } from "../db.ts";
import { env } from "../env.ts";
import { AppError } from "../lib/http.ts";
import { avisar } from "./avisos.service.ts";

type Row = Record<string, any>;
export interface Passo { titulo: string; responsavel: "especialista" | "cliente"; prazo_dias?: number }
export interface Termometro { nota: number; leitura: "vendendo" | "neutro" | "perdendo"; sinais: string[]; riscos: string[]; objecoes: string[] }
export interface PlanoIA { resumo: string; decisoes: string[]; proximos_passos: Passo[]; termometro: Termometro }

// ponytail: a spec pedia claude-sonnet-4-5, que foi aposentado em 30/11/2026; o Sonnet atual é o claude-sonnet-5-5. Troque por env se precisar.
const MODELO = process.env.ANTHROPIC_MODEL || "claude-sonnet-5-5";
const SYSTEM = `Você é o assistente da Place2u, assessoria de marketplaces (Mercado Livre, Shopee, Amazon). Recebe a transcrição de uma reunião entre um especialista da Place2u e um cliente e devolve um plano de ação curto, em português do Brasil.
Responda SOMENTE com JSON válido neste formato, sem markdown:
{"resumo": "2 a 4 frases", "decisoes": ["..."], "proximos_passos": [{"titulo": "...", "responsavel": "especialista"|"cliente", "prazo_dias": 7}],
 "termometro": {"nota": 0-100, "leitura": "vendendo"|"neutro"|"perdendo", "sinais": ["sinal positivo observado"], "riscos": ["sinal de que estamos perdendo o cliente"], "objecoes": ["objeção dita pelo cliente"]}}
Termômetro: avalie pelo que o cliente DISSE (engajamento, perguntas sobre próximos passos, elogios, compromisso com tarefas = vendendo; silêncio, reclamações de resultado, menção a preço/cancelamento/concorrente, adiamentos = perdendo). Nota 0 = vai cancelar, 100 = renovaria hoje. Cite trechos curtos.
Regras: no máximo 8 próximos passos, títulos de até 80 caracteres, verbos no infinitivo; não repita tarefas que já estão abertas; use os entregáveis padrão do contrato como referência do que a Place2u entrega.`;

function extrairJson(texto: string): PlanoIA {
  const m = texto.match(/\{[\s\S]*\}/);
  if (!m) throw new AppError(500, "A IA não devolveu um plano válido. Tente de novo.");
  const j = JSON.parse(m[0]) as Partial<PlanoIA>;
  const t = (j.termometro ?? {}) as Partial<Termometro>;
  const lista = (x: unknown) => (Array.isArray(x) ? x.map(String).filter(Boolean).slice(0, 10) : []);
  return {
    termometro: { nota: Math.max(0, Math.min(100, Math.round(Number(t.nota ?? 50)))), leitura: t.leitura === "vendendo" || t.leitura === "perdendo" ? t.leitura : "neutro", sinais: lista(t.sinais), riscos: lista(t.riscos), objecoes: lista(t.objecoes) },
    resumo: String(j.resumo ?? "").trim(),
    decisoes: (j.decisoes ?? []).map(String).filter(Boolean).slice(0, 20),
    proximos_passos: (j.proximos_passos ?? []).filter((p) => p && p.titulo).slice(0, 8)
      .map((p) => ({ titulo: String(p.titulo).slice(0, 120), responsavel: p.responsavel === "cliente" ? "cliente" : "especialista", prazo_dias: Number.isFinite(p.prazo_dias) ? Math.max(1, Math.min(90, Math.round(p.prazo_dias!))) : 7 })),
  };
}

/** Gera (ou regenera, versão+1) o plano do evento a partir da gravação pronta. */
export async function gerarPlano(eventoId: string): Promise<Row> {
  if (!env.ANTHROPIC_API_KEY) throw new AppError(503, "ANTHROPIC_API_KEY não configurada: o plano por IA fica indisponível.");
  const [ev] = await sql<Row[]>`SELECT ev.*, g.transcricao, g.status AS gravacao_status, k.entregaveis_padrao, cl.empresa, cl.nome AS cliente_nome
    FROM eventos ev LEFT JOIN gravacoes g ON g.evento_id = ev.id LEFT JOIN contratos k ON k.id = ev.contrato_id LEFT JOIN clientes cl ON cl.id = ev.cliente_id WHERE ev.id = ${eventoId}`;
  if (!ev) throw new AppError(404, "Evento não encontrado.");
  if (!ev.contrato_id) throw new AppError(422, "Esta reunião não está ligada a um contrato.");
  if (ev.gravacao_status !== "pronta" || !ev.transcricao) throw new AppError(422, "A transcrição ainda não está pronta.");
  const abertas = await sql<{ titulo: string }[]>`SELECT titulo FROM tarefas WHERE contrato_id = ${ev.contrato_id} AND status = 'aberta'`;
  const client = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY });
  const r = await client.messages.create({
    model: MODELO, max_tokens: 4096, system: SYSTEM,
    messages: [{ role: "user", content: `Cliente: ${ev.empresa || ev.cliente_nome}\nEntregáveis padrão do contrato: ${JSON.stringify(ev.entregaveis_padrao ?? [])}\nTarefas já abertas: ${JSON.stringify(abertas.map((t) => t.titulo))}\n\nTranscrição:\n${String(ev.transcricao).slice(0, 120_000)}` }],
  });
  const texto = r.content.filter((b) => b.type === "text").map((b) => (b as { text: string }).text).join("\n");
  const plano = extrairJson(texto);
  const [existente] = await sql<Row[]>`SELECT id, versao, aprovado_em FROM planos WHERE evento_id = ${eventoId}`;
  if (existente?.aprovado_em) throw new AppError(409, "Este plano já foi aprovado; edite as tarefas diretamente.");
  const [p] = existente
    ? await sql<Row[]>`UPDATE planos SET resumo = ${plano.resumo}, decisoes = ${sql.json(plano.decisoes)}, proximos_passos = ${sql.json(plano.proximos_passos as never)}, termometro = ${sql.json(plano.termometro as never)}, gerado_em = now(), versao = versao + 1 WHERE id = ${existente.id} RETURNING *`
    : await sql<Row[]>`INSERT INTO planos (evento_id, contrato_id, resumo, decisoes, proximos_passos, termometro) VALUES (${eventoId}, ${ev.contrato_id}, ${plano.resumo}, ${sql.json(plano.decisoes)}, ${sql.json(plano.proximos_passos as never)}, ${sql.json(plano.termometro as never)}) RETURNING *`;
  if (plano.termometro.leitura === "perdendo") void avisar(`perdendo:${eventoId}:${p.versao}`, `🚨 Termômetro ${plano.termometro.nota}/100 — risco de perder ${ev.empresa || ev.cliente_nome}: ${plano.termometro.riscos.slice(0, 3).join("; ")}`, { discord: true });
  return p;
}

/** Aprovar = os próximos passos viram tarefas do contrato (o cliente passa a ver no link dele). */
export async function aprovarPlano(planoId: string, usuarioId: string) {
  const [p] = await sql<Row[]>`SELECT * FROM planos WHERE id = ${planoId}`;
  if (!p) throw new AppError(404, "Plano não encontrado.");
  if (p.aprovado_em) throw new AppError(409, "Plano já aprovado.");
  const hoje = todaySP();
  await sql.begin(async (tx) => {
    for (const passo of p.proximos_passos as Passo[]) {
      await tx`INSERT INTO tarefas (contrato_id, plano_id, titulo, responsavel, prazo) VALUES (${p.contrato_id}, ${p.id}, ${passo.titulo}, ${passo.responsavel}, ${addDaysIso(hoje, passo.prazo_dias ?? 7)})`;
    }
    await tx`UPDATE planos SET aprovado_em = now(), aprovado_por = ${usuarioId} WHERE id = ${p.id}`;
  });
  return (p.proximos_passos as Passo[]).length;
}

// ── copiloto ao vivo: a cada poucos minutos a tela manda a transcrição parcial e recebe o termômetro + o que falar agora
export interface LeituraAoVivo extends Termometro { sugestao: string; proximo_passo: string }
const SYSTEM_VIVO = `Você acompanha AO VIVO uma reunião entre um especialista da Place2u (assessoria de marketplaces) e um cliente. Recebe a transcrição parcial (feita pelo navegador, pode ter erros) e devolve SOMENTE JSON:
{"nota": 0-100, "leitura": "vendendo"|"neutro"|"perdendo", "sinais": ["..."], "riscos": ["..."], "objecoes": ["..."], "sugestao": "1 frase: o que o especialista deve falar/fazer AGORA", "proximo_passo": "1 frase: como fechar a reunião com compromisso"}
Nota 0 = vai cancelar, 100 = renovaria hoje. Seja direto, português do Brasil, no máximo 4 itens por lista, sem markdown.`;
export async function lerAoVivo(eventoId: string, texto: string): Promise<LeituraAoVivo> {
  if (!env.ANTHROPIC_API_KEY) throw new AppError(503, "ANTHROPIC_API_KEY não configurada: o copiloto fica indisponível.");
  const [ev] = await sql<Row[]>`SELECT ev.titulo, cl.empresa, cl.nome AS cliente_nome, k.tipo, k.entregaveis_padrao FROM eventos ev LEFT JOIN clientes cl ON cl.id = ev.cliente_id LEFT JOIN contratos k ON k.id = ev.contrato_id WHERE ev.id = ${eventoId}`;
  const client = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY });
  const r = await client.messages.create({
    model: MODELO, max_tokens: 1024, system: SYSTEM_VIVO,
    messages: [{ role: "user", content: `Cliente: ${ev?.empresa || ev?.cliente_nome || "?"} (${ev?.tipo ?? "reunião"})\nEntregáveis do contrato: ${JSON.stringify(ev?.entregaveis_padrao ?? [])}\n\nTranscrição até agora (últimos minutos por último):\n${texto.slice(-12_000)}` }],
  });
  const t = r.content.filter((b) => b.type === "text").map((b) => (b as { text: string }).text).join("\n");
  const m = t.match(/\{[\s\S]*\}/);
  if (!m) throw new AppError(500, "A IA não devolveu uma leitura válida.");
  const j = JSON.parse(m[0]) as Partial<LeituraAoVivo>;
  const lista = (x: unknown) => (Array.isArray(x) ? x.map(String).filter(Boolean).slice(0, 6) : []);
  return { nota: Math.max(0, Math.min(100, Math.round(Number(j.nota ?? 50)))), leitura: j.leitura === "vendendo" || j.leitura === "perdendo" ? j.leitura : "neutro",
    sinais: lista(j.sinais), riscos: lista(j.riscos), objecoes: lista(j.objecoes), sugestao: String(j.sugestao ?? "").trim(), proximo_passo: String(j.proximo_passo ?? "").trim() };
}
