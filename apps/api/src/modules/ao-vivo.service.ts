/**
 * Leitura ao vivo da reunião pelo OBJETIVO (assessoria · consultoria · venda · sucesso do cliente) — modo econômico.
 *
 * Custo quase zero por desenho:
 *  - transcrição: cada participante transcreve a própria fala no navegador (Web Speech) → grátis, já sai "Consultor:"/"Cliente:";
 *  - rosto e voz: medidos no navegador do consultor (MediaPipe + Web Audio), chegam aqui só como números → grátis;
 *  - leitura por regras (@place2u/domain › reuniao + termômetro heurístico): a cada ~90 s → grátis;
 *  - IA (OpenAI gpt-5-mini, raciocínio mínimo, JSON curto, só o trecho recente): 1ª aos ~7 min, depois a cada 10 min, ou antes
 *    (mín. 4 min) se a nota cair 12+ pontos ou surgir objeção nova; no máximo 8 por reunião e teto diário em US$ (config).
 *    Entre uma chamada e outra, a última leitura da IA continua valendo e se mistura às regras.
 * Sem chave da OpenAI usa a Anthropic (mesma cadência); sem nenhuma, só regras.
 */
import Anthropic from "@anthropic-ai/sdk";
import { crm as CRM, fichaNegocio as F, reuniao as R, temas as T } from "@place2u/domain";
import { sql } from "../db.ts";
import { env } from "../env.ts";
import { avisar } from "./avisos.service.ts";
import { enviarFichaCRM } from "./crm-ficha.service.ts";
import { guiaDaReuniao, guiaEmTexto } from "./guia.service.ts";
import { chaveIA, type LeituraAoVivo } from "./plano.service.ts";
import { adaptar } from "../plataforma/consultorias.service.ts";

type Row = Record<string, any>;
export const MAX_IA_POR_REUNIAO = 8;
/** reuniões em que o copiloto responde as perguntas do CRM (ficha do negócio) */
export const COM_FICHA = new Set(["fechamento", "comercial", "growth"]);
const MIN_PRIMEIRA = 7, MIN_ENTRE = 10, MIN_GATILHO = 4, VALIDADE_IA_MIN = 12;

interface LeituraIA { ficha?: Record<string, unknown> | null; nota: number; sugestao: string; proximo_passo: string; sinais: string[]; riscos: string[]; objecoes: string[]; falta: string[]; percepcao: string[]; pilares: { k: string; nota: number; evidencia: string | null; dica: string }[]; gatilhos_usados: string[] }
export interface LeituraViva extends LeituraAoVivo {
  objetivo: R.Objetivo; rotulo_objetivo: string; formula: string; pilares: R.PilarLido[]; gatilhos?: R.LeituraObjetivo["gatilhos"]; percepcao: string[];
  /** estado da cadência (fica salvo no evento) */
  primeira_em: string; ia_em: string | null; ia_chamadas: number; ia?: LeituraIA | null; nota_regras: number;
}

// ── chave e gasto
export async function chaveOpenAI(): Promise<string | null> {
  const [r] = await sql<{ valor: { chave?: string } }[]>`SELECT valor FROM config WHERE chave = 'ia_openai'`;
  return r?.valor?.chave || env.OPENAI_API_KEY || null;
}
const hojeSP = () => new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 10);
export async function gastoIAHoje(): Promise<{ dia: string; usd: number; chamadas: number; teto: number }> {
  const [r] = await sql<{ valor: { dia?: string; usd?: number; chamadas?: number } }[]>`SELECT valor FROM config WHERE chave = 'ia_vivo_gasto'`;
  const dia = hojeSP(), v = r?.valor?.dia === dia ? r.valor : { usd: 0, chamadas: 0 };
  return { dia, usd: Number(v.usd ?? 0), chamadas: Number(v.chamadas ?? 0), teto: env.IA_VIVO_TETO_USD_DIA };
}
export async function somarGasto(usd: number) {
  const g = await gastoIAHoje();
  await sql`INSERT INTO config (chave, valor) VALUES ('ia_vivo_gasto', ${sql.json({ dia: g.dia, usd: +(g.usd + usd).toFixed(5), chamadas: g.chamadas + 1 })})
    ON CONFLICT (chave) DO UPDATE SET valor = EXCLUDED.valor, atualizado_em = now()`;
}
export async function provedorVivo(): Promise<{ tipo: "openai" | "anthropic"; chave: string } | null> {
  const o = await chaveOpenAI(); if (o) return { tipo: "openai", chave: o };
  const a = await chaveIA(); return a ? { tipo: "anthropic", chave: a.chave } : null;
}

// ── chamada à IA
const lista = (x: unknown, n = 4) => (Array.isArray(x) ? x.map((s) => String(s ?? "").trim()).filter(Boolean).slice(0, n) : []);
function normalizar(j: any): LeituraIA {
  return {
    nota: Math.max(0, Math.min(100, Math.round(Number(j?.nota ?? 50)))), sugestao: String(j?.sugestao ?? "").trim(), proximo_passo: String(j?.proximo_passo ?? "").trim(),
    sinais: lista(j?.sinais), riscos: lista(j?.riscos), objecoes: lista(j?.objecoes), falta: lista(j?.falta), percepcao: lista(j?.percepcao),
    pilares: Array.isArray(j?.pilares) ? j.pilares.slice(0, 6).map((p: any) => ({ k: String(p?.k ?? ""), nota: Math.max(0, Math.min(100, Math.round(Number(p?.nota ?? 50)))), evidencia: p?.evidencia ? String(p.evidencia).slice(0, 200) : null, dica: String(p?.dica ?? "").slice(0, 240) })) : [],
    gatilhos_usados: lista(j?.gatilhos_usados, 8),
  };
}
/** Chama a IA e devolve o JSON da resposta. gpt-5-mini gasta parte do limite pensando: com pouco limite a resposta vinha
 * VAZIA ("Unexpected end of JSON input" em todas as chamadas de 10/12) — por isso o limite maior e o erro claro. */
export async function chamarJSON(p: { tipo: "openai" | "anthropic"; chave: string }, system: string, user: string, max = 1800): Promise<any> {
  if (p.tipo === "openai") {
    const r = await fetch(`${env.OPENAI_BASE_URL}/chat/completions`, {
      method: "POST", headers: { authorization: `Bearer ${p.chave}`, "content-type": "application/json" }, signal: AbortSignal.timeout(45_000),
      body: JSON.stringify({ model: env.OPENAI_MODEL, reasoning_effort: "minimal", max_completion_tokens: max, response_format: { type: "json_object" },
        messages: [{ role: "system", content: system }, { role: "user", content: user }] }),
    });
    if (!r.ok) throw new Error(`OpenAI ${r.status}: ${(await r.text()).slice(0, 160)}`);
    const j = await r.json() as any;
    const u = j.usage ?? {}, cache = Number(u.prompt_tokens_details?.cached_tokens ?? 0);
    await somarGasto(((Number(u.prompt_tokens ?? 0) - cache) * env.OPENAI_PRECO_ENTRADA + cache * env.OPENAI_PRECO_CACHE + Number(u.completion_tokens ?? 0) * env.OPENAI_PRECO_SAIDA) / 1e6);
    const txt = String(j.choices?.[0]?.message?.content ?? "").trim();
    if (!txt) throw new Error(`resposta vazia da OpenAI (fim: ${j.choices?.[0]?.finish_reason ?? "?"}, saída ${u.completion_tokens ?? "?"} tokens)`);
    try { return JSON.parse(txt); } catch { const m = txt.match(/\{[\s\S]*\}/); if (m) return JSON.parse(m[0]); throw new Error("a IA não devolveu JSON"); }
  }
  const r = await new Anthropic({ apiKey: p.chave }).messages.create({ model: process.env.ANTHROPIC_MODEL_VIVO || process.env.ANTHROPIC_MODEL || "claude-sonnet-5-5", max_tokens: Math.max(900, max), system, messages: [{ role: "user", content: user }] });
  await somarGasto(0); // conta a chamada; o valor da Anthropic não é estimado aqui
  const t = r.content.filter((b) => b.type === "text").map((b) => (b as { text: string }).text).join("\n");
  return JSON.parse(t.match(/\{[\s\S]*\}/)?.[0] ?? "{}");
}
async function chamarIA(p: { tipo: "openai" | "anthropic"; chave: string }, system: string, user: string): Promise<LeituraIA> {
  const j = await chamarJSON(p, system, user);
  return { ...normalizar(j), ficha: j?.ficha && typeof j.ficha === "object" ? j.ficha : null };
}
/** prefixo fixo por objetivo (igual entre chamadas → cache de prompt da OpenAI barateia a entrada) */
const sistema = (o: R.Objetivo, comFicha = false) => adaptar([
  `Você é o coach que acompanha AO VIVO uma reunião da Place2u (consultoria e assessoria de marketplaces: Mercado Livre, Shopee, Amazon, TikTok Shop). Recebe o contexto, os sinais não verbais medidos (números) e o trecho mais recente da transcrição (feita pelo navegador, pode ter erros; linhas "Consultor:"/"Cliente:"). Não invente preço, prazo ou garantia de resultado.`,
  R.instrucoesParaIA(o),
  ...(comFicha ? [F.INSTRUCAO_FICHA] : []),
  `Devolva SOMENTE JSON: {"nota":0-100,"sugestao":"1 frase: o que falar/fazer AGORA","proximo_passo":"1 frase: como sair com compromisso","sinais":[],"riscos":[],"objecoes":[],"falta":[],"pilares":[...],"percepcao":[]${o === "venda" ? ',"gatilhos_usados":[]' : ""}${comFicha ? ',"ficha":{}' : ""}}. Português do Brasil, direto, no máximo 4 itens por lista, sem markdown.`,
].join("\n\n"));

// ── a leitura
export async function lerAoVivoPorObjetivo(eventoId: string, texto: string, nv?: R.NaoVerbal | null): Promise<LeituraViva> {
  const [ev] = await sql<Row[]>`SELECT ev.titulo, ev.tipo AS evento_tipo, ev.objetivo, ev.leitura_ao_vivo, cl.empresa, cl.nome AS cliente_nome, k.tipo AS contrato_tipo, k.entregaveis_padrao
    FROM eventos ev LEFT JOIN clientes cl ON cl.id = ev.cliente_id LEFT JOIN contratos k ON k.id = ev.contrato_id WHERE ev.id = ${eventoId}`;
  const objetivo = R.objetivoDaReuniao({ objetivo: ev?.objetivo, evento_tipo: ev?.evento_tipo, contrato_tipo: ev?.contrato_tipo, titulo: ev?.titulo });
  const venda = objetivo === "venda";
  const comFicha = venda || COM_FICHA.has(ev?.evento_tipo);
  const guia = venda ? null : await guiaDaReuniao(eventoId);
  const textoRegras = texto.replace(/^(\s*(?:Cliente|Consultor|Closer|Lead))\s*\([^)]*\)\s*:/gim, "$1:"); // "Cliente (Ana):" → "Cliente:" para as regras antigas
  const heur = venda ? CRM.lerFechamentoHeuristico(textoRegras) : T.lerAoVivoHeuristico(textoRegras, guia ? { temas: guia.temas_sugeridos.map((t) => ({ id: t.id, titulo: t.tema!.titulo })), licoes: guia.tarefas.filter((t) => t.responsavel === "cliente" && t.status === "aberta").map((t) => t.titulo), nivel: guia.cliente?.nivel, canais: guia.cliente?.canais ?? [] } : {});
  const lo = R.lerPeloObjetivo(texto, objetivo, nv);
  const notaRegras = R.notaFinal(heur.nota, lo);
  const prev = (ev?.leitura_ao_vivo ?? null) as Partial<LeituraViva> | null;
  const agora = Date.now(), min = (iso?: string | null) => (iso ? (agora - Date.parse(iso)) / 60_000 : Infinity);
  const primeira_em = prev?.primeira_em && min(prev.primeira_em) < 240 ? prev.primeira_em : new Date().toISOString();
  let ia_em = prev?.primeira_em === primeira_em ? prev?.ia_em ?? null : null, chamadas = prev?.primeira_em === primeira_em ? prev?.ia_chamadas ?? 0 : 0, ia = prev?.primeira_em === primeira_em ? prev?.ia ?? null : null;

  // cadência econômica da IA
  const objecaoNova = heur.objecoes.some((o) => !(prev?.objecoes ?? []).includes(o));
  const caiu = prev?.nota_regras != null && prev.nota_regras - notaRegras >= 12;
  const p = chamadas < MAX_IA_POR_REUNIAO && texto.length >= 600 ? await provedorVivo() : null;
  const g = p ? await gastoIAHoje() : null;
  const hora = p && g && g.usd < g.teto && (
    (chamadas === 0 && min(primeira_em) >= MIN_PRIMEIRA) || min(ia_em) >= MIN_ENTRE || ((objecaoNova || caiu) && min(ia_em ?? primeira_em) >= MIN_GATILHO));
  if (hora) {
    const contexto = venda
      ? `Reunião: ${String(ev?.titulo ?? "").replace(/^\[[^\]]*\]\s*/, "")}\nRoteiro do fechamento:\n${CRM.ROTEIRO_FECHAMENTO.map((e) => `- ${e.titulo}`).join("\n")}`
      : `Cliente: ${ev?.empresa || ev?.cliente_nome || "?"}\nEntregáveis: ${JSON.stringify(ev?.entregaveis_padrao ?? []).slice(0, 400)}\nGuia:\n${guiaEmTexto(guia!).slice(0, 1500)}`;
    try {
      ia = await chamarIA(p!, sistema(objetivo, comFicha), `${contexto}\n\nSinais não verbais (últimos minutos): ${JSON.stringify(nv ?? {})}\nLeitura por regras: nota ${notaRegras}, pilar mais fraco ${lo.pior?.rotulo ?? "-"}.\n\nTranscrição recente:\n${texto.slice(-6000)}`);
      ia_em = new Date().toISOString(); chamadas++;
      if (comFicha && ia.ficha) {
        const daIA = ia.ficha, em = ia_em; // relê na hora de gravar: quem conduz pode ter digitado durante a chamada da IA
        const mudou = await sql.begin(async (tx) => { const [r] = await tx<Row[]>`SELECT ficha FROM eventos WHERE id = ${eventoId} FOR UPDATE`; const m = F.mesclarIA((r?.ficha ?? {}) as F.Ficha, daIA, em); if (m.mudou.length) await tx`UPDATE eventos SET ficha = ${tx.json(m.ficha as never)} WHERE id = ${eventoId}`; return m.mudou.length; });
        if (mudou) void enviarFichaCRM(eventoId).catch(() => undefined);
      }
    } catch (e) { console.warn("[ao-vivo] IA:", (e as Error).message); }
  }

  // mistura: regras sempre; IA enquanto for recente
  const iaValida = ia && min(ia_em) <= VALIDADE_IA_MIN ? ia : null;
  const pilares = lo.pilares.map((pl) => { const x = iaValida?.pilares.find((q) => q.k === pl.k); return x ? { ...pl, nota: Math.round((pl.nota + x.nota) / 2), evidencia: x.evidencia ?? pl.evidencia, dica: x.dica || pl.dica } : pl; });
  const nota = iaValida ? Math.round((notaRegras + iaValida.nota) / 2) : notaRegras;
  const pior = [...pilares].sort((a, b) => a.nota - b.nota)[0];
  const sugestaoRegras = heur.objecoes.length ? heur.sugestao : lo.ajuste_nao_verbal <= -8 && lo.percepcao[0] ? lo.percepcao[0] : pior && pior.nota < 45 ? pior.dica : heur.sugestao;
  const uniq = (l: string[], n = 4) => [...new Set(l.filter(Boolean))].slice(0, n);
  const leitura: LeituraViva = {
    nota, leitura: nota >= 62 ? "vendendo" : nota <= 38 ? "perdendo" : "neutro",
    sinais: uniq([...(iaValida?.sinais ?? []), ...heur.sinais]), riscos: uniq([...(iaValida?.riscos ?? []), ...heur.riscos]), objecoes: uniq([...(iaValida?.objecoes ?? []), ...heur.objecoes]),
    sugestao: iaValida?.sugestao || sugestaoRegras, proximo_passo: iaValida?.proximo_passo || heur.proximo_passo,
    cumprindo_objetivo: pilares.every((x) => x.nota >= 45), falta: uniq([...pilares.filter((x) => x.nota < 45).map((x) => x.rotulo), ...(iaValida?.falta ?? []), ...heur.falta]),
    origem: iaValida ? "ia" : "heuristica",
    objetivo, rotulo_objetivo: lo.rotulo, formula: lo.formula, pilares,
    gatilhos: lo.gatilhos && iaValida?.gatilhos_usados.length ? { ...lo.gatilhos, usados: uniq([...lo.gatilhos.usados, ...iaValida.gatilhos_usados], 8) } : lo.gatilhos,
    percepcao: uniq([...(iaValida?.percepcao ?? []), ...lo.percepcao], 6),
    primeira_em, ia_em, ia_chamadas: chamadas, ia, nota_regras: notaRegras,
  };
  await sql`UPDATE eventos SET leitura_ao_vivo = ${sql.json(leitura as never)}, leitura_em = now() WHERE id = ${eventoId}`;
  if (leitura.leitura === "perdendo" && prev?.leitura !== "perdendo") void avisar(`vivo-perdendo:${eventoId}:${new Date().toISOString().slice(0, 13)}`, `🚨 Agora: a reunião com ${ev?.empresa || ev?.cliente_nome || ev?.titulo} está esfriando (${lo.rotulo}: ${nota}/100). ${leitura.sugestao}`, { discord: true });
  return leitura;
}
