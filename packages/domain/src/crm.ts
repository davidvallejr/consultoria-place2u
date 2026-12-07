/**
 * Reunião de FECHAMENTO (closer × lead) na sala PlaceMeet com o coach ao vivo, e o que vai para o CRM da Place2u
 * (crm.place2u.com.br, API "SDR IA": sdr-ai-add-note / sdr-ai-create-activity / sdr-ai-move-stage, header x-api-key).
 * Aqui só regras puras: ler o link do negócio, o roteiro do fechamento, respostas a objeções e a montagem dos envios.
 */
import { lerAoVivoHeuristico } from "./temas.ts";

const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;
/** "https://crm.place2u.com.br/deal/<uuid>" | ".../lead/<uuid>" | "<uuid>" (= negócio) → alvo no CRM. */
export function alvoDoLinkCRM(texto: string | null | undefined): { deal_id?: string; lead_id?: string } | null {
  const t = (texto ?? "").trim();
  const id = t.match(UUID)?.[0]?.toLowerCase();
  if (!id) return null;
  return /\/lead\//i.test(t) ? { lead_id: id } : { deal_id: id };
}
export const linkCRM = (base: string, a: { deal_id?: string; lead_id?: string }) => (a.deal_id ? `${base}/deal/${a.deal_id}` : a.lead_id ? `${base}/lead/${a.lead_id}` : null);

/** Roteiro do fechamento: o que precisa ter saído na conversa antes de pedir o "sim". O coach marca sozinho pelo que ouve. */
export const ROTEIRO_FECHAMENTO = [
  { id: "faturamento", titulo: "Faturamento mensal hoje", pergunta: "Quanto a loja fatura por mês hoje, somando os canais?", re: /fatur|por m[eê]s|mil (reais )?por|vend[eo] (uns|cerca|em torno|quase)/i },
  { id: "canais", titulo: "Canais em que vende", pergunta: "Em quais marketplaces você vende hoje? Mercado Livre, Shopee, Amazon, TikTok?", re: /mercado ?livre|shopee|amazon|tiktok|magalu|marketplace/i },
  { id: "dor", titulo: "O que trava o crescimento", pergunta: "O que mais te trava hoje: anúncio, preço, reputação, estoque ou tempo?", re: /problema|dificuldade|trav|n[aã]o (consigo|vende|sei)|caiu|queda|parad/i },
  { id: "decisor", titulo: "Quem decide junto", pergunta: "Além de você, mais alguém participa da decisão?", re: /s[oó]ci[oa]|decid|meu marido|minha esposa|diretor|eu mesmo decido|sou o dono|sou a dona/i },
  { id: "investimento", titulo: "Investimento apresentado", pergunta: "Posso te mostrar como fica o investimento e o que você recebe em cada mês?", re: /investimento|mensalidade|parcel|R\$ ?\d|\d+ ?reais|valor do plano/i },
  { id: "inicio", titulo: "Data de início combinada", pergunta: "Se fizer sentido, a gente já começa na segunda? Te mando o contrato hoje.", re: /come[cç]ar|in[ií]cio|semana que vem|segunda|assin|contrato|fechad|bora/i },
] as const;
export type EtapaRoteiro = (typeof ROTEIRO_FECHAMENTO)[number]["id"];
export const roteiroCoberto = (texto: string): Set<EtapaRoteiro> => new Set(ROTEIRO_FECHAMENTO.filter((e) => e.re.test(texto)).map((e) => e.id));

/** Objeções mais comuns na venda da assessoria/consultoria e a resposta curta que o coach sopra. */
export const OBJECOES_VENDA = [
  { id: "preco", re: /caro|muito alto|n[aã]o cabe|sem dinheiro|n[aã]o tenho dinheiro|or[cç]amento/i, titulo: "Preço", resposta: "Compare com o que a loja deixa de vender por mês. Pergunte: quanto 10% a mais de vendas representa para você?" },
  { id: "pensar", re: /vou pensar|pensar melhor|deixa eu ver|te retorno|depois eu (vejo|falo)/i, titulo: "Vou pensar", resposta: "Pergunte o que exatamente falta para decidir hoje e trate esse ponto. Se for outra pessoa, marque a conversa com ela agora." },
  { id: "socio", re: /s[oó]ci[oa]|meu marido|minha esposa|falar com/i, titulo: "Decide com outra pessoa", resposta: "Ofereça uma conversa rápida com a pessoa ainda esta semana e já marque o horário antes de desligar." },
  { id: "agencia", re: /outra (empresa|ag[eê]ncia|assessoria)|j[aá] tenho (algu[eé]m|ag[eê]ncia|assessoria)|concorrente/i, titulo: "Já tem outra empresa", resposta: "Pergunte o que essa empresa entrega por mês e mostre a Jornada de Entregáveis: Setup no mês 1, Calibragem no mês 2." },
  { id: "tempo", re: /sem tempo|n[aã]o tenho tempo|correria|agora n[aã]o/i, titulo: "Sem tempo", resposta: "Mostre que o trabalho pesado é do time Place2u; do cliente só pedimos aprovações e as margens." },
  { id: "confianca", re: /n[aã]o confio|j[aá] fui enganad|n[aã]o deu certo antes|garantia|resultado garantido/i, titulo: "Desconfiança", resposta: "Traga um caso parecido do mesmo nicho e explique o ritmo: ronda diária R.A.D.A.R. e reunião de acompanhamento." },
] as const;
export const objecoesNaFala = (texto: string) => OBJECOES_VENDA.filter((o) => o.re.test(texto.slice(-4000)));

/** Leitura ao vivo do fechamento sem IA: termômetro da heurística geral + roteiro + objeções de venda. */
export function lerFechamentoHeuristico(texto: string) {
  const base = lerAoVivoHeuristico(texto, {});
  const feito = roteiroCoberto(texto);
  const falta = ROTEIRO_FECHAMENTO.filter((e) => !feito.has(e.id));
  const obj = objecoesNaFala(texto);
  const sugestao = obj.length ? `${obj[obj.length - 1]!.titulo}: ${obj[obj.length - 1]!.resposta}` : falta.length ? `Pergunte agora: ${falta[0]!.pergunta}` : "Peça o sim: confirme a data de início e diga que manda o contrato hoje.";
  const proximo_passo = feito.has("inicio") ? "Confirme a data de início e quem assina; envie o contrato antes de desligar." : "Não saia sem data: proposta enviada com retorno marcado na agenda.";
  return { ...base, objecoes: unicos([...obj.map((o) => o.titulo), ...base.objecoes]).slice(0, 4), sugestao, proximo_passo, cumprindo_objetivo: feito.size >= 3, falta: falta.map((e) => e.titulo) };
}
const unicos = (l: string[]) => [...new Set(l)];

// ── o que vai para o CRM ao encerrar
export const RESULTADOS_FECHAMENTO = { ganho: "Fechou (ganho)", proposta: "Proposta enviada", retorno: "Retorno marcado", perdido: "Perdido" } as const;
export type ResultadoFechamento = keyof typeof RESULTADOS_FECHAMENTO;
export interface Fechamento {
  resultado: ResultadoFechamento; motivo?: string | null; proximo_passo?: string | null; retorno_em?: string | null; stage_id?: string | null; valor?: number | null;
}
export interface ContextoFechamento {
  evento_id: string; versao: number; alvo: { deal_id?: string; lead_id?: string };
  closer: string; inicio: string; fim: string; lead?: string | null;
  leitura?: { nota: number; leitura: string; objecoes?: string[]; sinais?: string[]; riscos?: string[]; falta?: string[] } | null;
  link_gravacao?: string | null;
}
export type AcaoCRM = "nota" | "atividade" | "etapa";
export interface EnvioCRM { acao: AcaoCRM; endpoint: string; corpo: Record<string, unknown>; chave: string }

const dataHora = (iso: string) => new Date(iso).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
/** Texto da anotação no negócio: o que o closer leria no CRM antes do próximo contato. */
export function notaFechamento(c: ContextoFechamento, f: Fechamento): string {
  const l = c.leitura, lista = (t: string, x?: string[]) => (x?.length ? [`${t}: ${x.join("; ")}`] : []);
  return [
    `Reunião de fechamento na sala PlaceMeet · ${dataHora(c.inicio)}–${dataHora(c.fim).slice(-5)} · closer ${c.closer}`,
    `Resultado: ${RESULTADOS_FECHAMENTO[f.resultado]}${f.valor ? ` · R$ ${f.valor.toLocaleString("pt-BR")}` : ""}`,
    ...(f.motivo ? [`Motivo: ${f.motivo}`] : []),
    ...(l ? [`Termômetro do coach: ${l.nota}/100 (${l.leitura})`] : []),
    ...lista("Objeções", l?.objecoes), ...lista("Sinais de compra", l?.sinais), ...lista("Riscos", l?.riscos), ...lista("Ficou sem falar", l?.falta),
    ...(f.proximo_passo ? [`Próximo passo: ${f.proximo_passo}${f.retorno_em ? ` (${dataHora(f.retorno_em)})` : ""}`] : []),
    ...(c.link_gravacao ? [`Gravação: ${c.link_gravacao}`] : []),
  ].join("\n");
}

/** As chamadas à API do CRM, na ordem. `chave` vai no x-idempotency-key: reenviar nunca duplica; encerrar de novo gera versão nova. */
export function montarEnviosCRM(c: ContextoFechamento, f: Fechamento): EnvioCRM[] {
  const alvo = c.alvo.deal_id ? { deal_id: c.alvo.deal_id } : { lead_id: c.alvo.lead_id };
  const k = (a: AcaoCRM) => `p2u:${c.evento_id}:v${c.versao}:${a}`;
  const out: EnvioCRM[] = [{ acao: "nota", endpoint: "/functions/v1/sdr-ai-add-note", corpo: { ...alvo, content: notaFechamento(c, f) }, chave: k("nota") }];
  if (f.retorno_em && f.resultado !== "ganho" && f.resultado !== "perdido")
    out.push({ acao: "atividade", endpoint: "/functions/v1/sdr-ai-create-activity", corpo: { ...alvo, type: "follow_up", title: `Retorno: ${(f.proximo_passo || RESULTADOS_FECHAMENTO[f.resultado]).slice(0, 120)}`, date_time: f.retorno_em, notes: `Combinado na reunião de fechamento de ${dataHora(c.inicio)}.` }, chave: k("atividade") });
  // ponytail: a API do CRM só move etapa de NEGÓCIO (lead da Caixa não tem etapa) e não marca ganho/perdido — isso fica com o closer no CRM
  if (f.stage_id && c.alvo.deal_id) out.push({ acao: "etapa", endpoint: "/functions/v1/sdr-ai-move-stage", corpo: { deal_id: c.alvo.deal_id, stage_id: f.stage_id }, chave: k("etapa") });
  return out;
}
