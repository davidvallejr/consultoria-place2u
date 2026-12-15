/**
 * Leitura de comportamento do CLIENTE: o que mudou no jeito dele de participar, comparado com ele mesmo, e o que investigar.
 * Comportamento é fato; causa é hipótese, com grau de confiança. Nada aqui rotula pessoa, diagnostica emoção ou dá nota de caráter,
 * e falta de dado é "não avaliado", nunca nota baixa.
 * Só cliente, de propósito: a equipe é de parceiros PJ, acompanhados pela entrega do contrato (ver desenvolvimento.ts e docs/NOMENCLATURA.md).
 * Funções puras; quem lê e grava é apps/api/src/modules/comportamento.service.ts.
 */
export const JANELA = 56; // 8 semanas: com dois encontros por mês, menos que isso é sorte
export const CONFIANCA = { confirmada: "Dito pelo cliente", provavel: "Provável", possivel: "Possível", indeterminada: "Sem informação suficiente" } as const;
export type Confianca = keyof typeof CONFIANCA;

/** quanto de quanto, na janela atual e na anterior. A porcentagem só sai com base mínima. */
export interface Conta { de: number; total: number }
export interface Medidas {
  encontros: [Conta, Conta]; tarefas: [Conta, Conta]; aulas: [Conta, Conta]; /** mensagens sem reclamação, do total */ mensagens: [Conta, Conta]; /** soma das notas (1 a 5) e quantas */ notas: [Conta, Conta];
  nossas_atrasadas: number; sem_resposta: number; tem_meta: boolean;
  /** o que a equipe registrou que ele disse, nas últimas 8 semanas */ declarado: { motivo: string; nota: string | null; em: string }[];
}
export const INDICADORES = {
  engajamento: { nome: "Participação", criterio: "encontros em que veio", base: 2 }, execucao: { nome: "Execução", criterio: "tarefas feitas, das que venceram", base: 3 }, aprendizado: { nome: "Aprendizado", criterio: "aulas feitas, das que venceram", base: 3 },
  comunicacao: { nome: "Comunicação", criterio: "mensagens dele", base: 4 }, relacionamento: { nome: "Relacionamento", criterio: "mensagens sem reclamação", base: 4 }, satisfacao: { nome: "Satisfação declarada", criterio: "nota média dos encontros", base: 1 },
  autonomia: { nome: "Autonomia", criterio: "o sistema ainda não registra quem precisou de ajuda", base: 1 }, expectativas: { nome: "Expectativas alinhadas", criterio: "só uma conversa confirma", base: 1 },
} as const;
export type IndicadorK = keyof typeof INDICADORES;
export interface Indicador { k: IndicadorK; agora: string | null; antes: string | null; mudou: "caiu" | "subiu" | null }

const QUEDA = 20; // pontos percentuais
function indicadores(m: Medidas): Indicador[] {
  const pct = (c: Conta, base: number) => (c.total >= base ? (100 * c.de) / c.total : null), dif = (a: number | null, b: number | null, min: number) => (a == null || b == null || Math.abs(a - b) < min ? null : a < b ? "caiu" as const : "subiu" as const);
  const razao = (k: IndicadorK, [a, b]: [Conta, Conta]): Indicador => { const base = INDICADORES[k].base, t = (c: Conta) => (c.total >= base ? `${c.de} de ${c.total}` : null); return { k, agora: t(a), antes: t(b), mudou: dif(pct(a, base), pct(b, base), QUEDA) }; };
  const media = (c: Conta) => (c.total ? c.de / c.total : null), nota = (c: Conta) => media(c)?.toLocaleString("pt-BR", { maximumFractionDigits: 1 }) ?? null, [na, nb] = m.notas, [ma, mb] = m.mensagens, vazio = (k: IndicadorK): Indicador => ({ k, agora: null, antes: null, mudou: null });
  const fala = Math.max(ma.total, mb.total) >= INDICADORES.comunicacao.base; // silêncio só conta para quem costumava falar
  return [razao("engajamento", m.encontros), razao("execucao", m.tarefas), razao("aprendizado", m.aulas),
    fala ? { k: "comunicacao", agora: String(ma.total), antes: String(mb.total), mudou: ma.total <= mb.total / 2 ? "caiu" : mb.total <= ma.total / 2 ? "subiu" : null } : vazio("comunicacao"),
    razao("relacionamento", m.mensagens), { k: "satisfacao", agora: na.total ? `${nota(na)} de 5` : null, antes: nb.total ? `${nota(nb)} de 5` : null, mudou: dif(media(na), media(nb), 1) }, vazio("autonomia"), vazio("expectativas")];
}

export const HIPOTESES = {
  nossa: { nome: "Está esperando algo nosso", necessidade: "Resolver a nossa pendência", abordagem: "Encaminhar", acao: "Entregar o que está atrasado antes de pedir qualquer coisa a ele.", quem: "Consultor", sucesso: "A pendência fechou e ele foi avisado.", fala: "Vi que ficou uma pendência do nosso lado. Estou resolvendo e te dou retorno com a data certa." },
  insatisfeito: { nome: "Está insatisfeito com o andamento", necessidade: "Confiança e expectativa alinhada", abordagem: "Realinhar", acao: "Ouvir primeiro. Depois revisar junto o que foi feito e o que já dá para medir.", quem: "Sucesso do cliente", sucesso: "Ele disse o que esperava e aceitou o próximo passo.", fala: "Entendo a sua preocupação. Quero revisar com você o que foi feito, o que já conseguimos medir e o que ainda está travando." },
  tempo: { nome: "Está sem tempo", necessidade: "Tempo e prioridade", abordagem: "Simplificar", acao: "Reduzir para uma tarefa, a mais importante, com data combinada.", quem: "Consultor", sucesso: "A tarefa combinada foi feita na data.", fala: "Sei que a rotina aperta. Vamos ficar só com uma coisa esta semana. Qual dia funciona melhor para você?" },
  compreensao: { nome: "Não entendeu o que fazer", necessidade: "Conhecimento e clareza", abordagem: "Ensinar", acao: "Fazer o primeiro passo junto e conferir se ficou claro.", quem: "Consultor", sucesso: "Ele explicou com as palavras dele ou fez sozinho na vez seguinte.", fala: "Pode ser que eu não tenha explicado bem essa parte. Quer que a gente faça o primeiro passo junto?" },
  expectativa: { nome: "Esperava outra coisa", necessidade: "Alinhamento de expectativas", abordagem: "Esclarecer", acao: "Perguntar o que ele esperava ter agora e registrar a meta no contrato.", quem: "Consultor", sucesso: "A meta está registrada no contrato.", fala: "Queria entender uma coisa: o que você esperava já ter conseguido até aqui?" },
  operacional: { nome: "Tem um problema na operação", necessidade: "Recurso ou solução técnica", abordagem: "Acompanhar", acao: "Perguntar o que mudou na operação dele.", quem: "Consultor", sucesso: "O impedimento está registrado, com dono e data.", fala: "Mudou alguma coisa aí na operação que esteja dificultando?" },
  outro_canal: { nome: "Está falando por outro canal", necessidade: "Informação", abordagem: "Esclarecer", acao: "Conferir com a equipe se ele falou por telefone ou outro número.", quem: "Sucesso do cliente", sucesso: "O canal preferido está anotado.", fala: "Qual é o melhor canal para falar com você?" },
} as const;
export type HipoteseK = keyof typeof HIPOTESES;
export interface Hipotese { k: HipoteseK; confianca: Confianca; base: string | null }
/** motivo registrado pela equipe no contato → o que o cliente disse */
const DITO: Record<string, HipoteseK> = { insatisfeito: "insatisfeito", tempo: "tempo", passo: "compreensao", acesso: "operacional", consultor: "nossa" };

export interface Leitura { indicadores: Indicador[]; observado: string[]; hipoteses: Hipotese[]; /** a primeira a investigar; null = nada pede ação */ principal: HipoteseK | null; confianca: Confianca; falta_saber: string[] }
export function ler(m: Medidas): Leitura {
  const ind = indicadores(m), caiu = ind.filter((i) => i.mudou === "caiu"), [msg] = m.mensagens, irritadas = msg.total - msg.de, [nt] = m.notas, baixa = nt.total > 0 && nt.de / nt.total < 4;
  const dito = m.declarado.find((d) => DITO[d.motivo]); // o mais recente primeiro
  const observado = [...caiu.map((i) => `${INDICADORES[i.k].nome} caiu: ${i.antes} nas 8 semanas anteriores, ${i.agora} agora (${INDICADORES[i.k].criterio}).`),
    ...(irritadas ? [`${irritadas} ${irritadas === 1 ? "mensagem com reclamação" : "mensagens com reclamação"} nas últimas 8 semanas.`] : []), ...(baixa ? [`Nota média ${(nt.de / nt.total).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} de 5.`] : []),
    ...(dito ? [`A equipe registrou: ${dito.nota || HIPOTESES[DITO[dito.motivo]!].nome}`] : [])];
  const falta_saber = ind.filter((i) => i.agora == null).map((i) => INDICADORES[i.k].nome);
  if (!observado.length) return { indicadores: ind, observado, hipoteses: [], principal: null, confianca: ind.some((i) => i.agora != null) ? "possivel" : "indeterminada", falta_saber };
  const h = new Map<HipoteseK, Hipotese>(), por = (k: HipoteseK, confianca: Confianca, base: string | null) => { if (!h.has(k)) h.set(k, { k, confianca, base }); };
  if (dito) por(DITO[dito.motivo]!, "confirmada", "Foi o que ele disse à equipe.");
  if (m.nossas_atrasadas || m.sem_resposta) por("nossa", "provavel", [m.nossas_atrasadas && `${m.nossas_atrasadas} ${m.nossas_atrasadas === 1 ? "tarefa nossa atrasada" : "tarefas nossas atrasadas"}`, m.sem_resposta && `${m.sem_resposta} ${m.sem_resposta === 1 ? "mensagem sem resposta" : "mensagens sem resposta"} no prazo`].filter(Boolean).join(" e ") + ".");
  if (irritadas || baixa) por("insatisfeito", "provavel", "Há reclamação ou nota baixa.");
  if (!m.tem_meta) por("expectativa", "possivel", "Não há meta registrada no contrato.");
  if (ind.some((i) => i.k === "aprendizado" && i.mudou === "caiu")) por("compreensao", "possivel", "As aulas pararam.");
  for (const k of ["tempo", "compreensao", "operacional", "outro_canal"] as const) por(k, "possivel", null);
  // a nossa parte vem primeiro, mesmo quando ele reclama de outra coisa: cobrar ou explicar antes de entregar piora
  const hipoteses = [...h.values()], principal = h.get("nossa") ?? hipoteses[0]!;
  return { indicadores: ind, observado, hipoteses, principal: principal.k, confianca: principal.confianca, falta_saber };
}

/** jeitos de conduzir. Tendência observada neste contrato, com evidência e data; várias ao mesmo tempo; a equipe tira quando muda. */
export const TENDENCIAS = {
  resultados: { nome: "Quer ver resultado", conduzir: "Abra com o número e o próximo passo." }, analitico: { nome: "Pede dados e motivos", conduzir: "Leve evidência, relatório e comparação." },
  aprendizado: { nome: "Está aprendendo", conduzir: "Ensine um passo por vez, com exemplo, e confira se ficou claro." }, sem_tempo: { nome: "Tem pouco tempo", conduzir: "Uma prioridade por vez, em mensagem curta." },
  proximidade: { nome: "Valoriza proximidade", conduzir: "Mantenha contato frequente e avise antes." }, cauteloso: { nome: "Se preocupa com risco", conduzir: "Mostre cenários, limites e alternativas." },
  velocidade: { nome: "Quer rapidez", conduzir: "Combine prazo realista e mostre conquistas no caminho." }, autonomo: { nome: "Prefere fazer sozinho", conduzir: "Dê a direção e como conferir. Não acompanhe de perto." },
} as const;
export type Tendencia = keyof typeof TENDENCIAS;
