/**
 * Método S.E.L.O. (Segurar → Encontrar a causa → Lacrar → Observar), trazido de github.com/davidvallejr/metodo-selo.
 * A etapa não é gravada: sai da ficha (`etapa()`), como no método. Prazos: Segurar no mesmo dia, causa em 2 dias úteis,
 * lacre em 5 dias úteis, observação nos dias 7, 15 e 30 depois da trava. Problema que volta exige mais; lacre quebrado
 * volta para a causa e "Avisa antes" deixa de valer; dois lacres quebrados sobem para a liderança.
 *
 * No Place Prime cada etapa tem quem conduz: o atendimento abre e segura, o consultor encontra a causa e lacra, o analista
 * executa a correção, o Sucesso do cliente confere com o cliente no Observar, e o head acompanha tudo e decide o nível 3.
 */

/** tipos de problema: nome, onde olhar primeiro, causas a testar, trava sugerida, prova no dia 30 */
export const TIPOS: [string, string, string, string, string][] = [
  ["Dado errado no anúncio", "O anúncio publicado, o pedido do cliente e a planilha de origem, lado a lado.", "O pedido foi dado como feito sem abrir o anúncio no ar; o mesmo SKU está em duas variações; a planilha veio sem o campo.", "O ticket só fecha com o link do anúncio no ar e os campos conferidos: SKU, categoria, medida, cor, material, voltagem, itens e prazo de preparo.", "Zero venda com dado errado em 30 dias."],
  ["Imagem reprovada pelo cliente", "A foto real, a imagem publicada e a mensagem de aprovação.", "A imagem foi gerada sem foto de referência; foi ao ar sem aprovação; o padrão da marca não está escrito.", "Sem foto real e aprovação escrita, a imagem não é publicada.", "Zero troca de imagem por erro em 30 dias."],
  ["Anúncio banido ou conta penalizada", "O motivo no painel do canal, o histórico de banimentos e os itens em comum.", "Marca ou personagem sem autorização; categoria incorreta; produto restrito; recadastro do mesmo item sem corrigir o motivo.", "Conferir marca, categoria e restrição antes de publicar. Proibido recadastrar sem causa provada.", "Zero novo banimento pelo mesmo motivo em 30 dias."],
  ["Ruptura ou venda sem estoque", "Saldo no ERP, saldo no canal, vínculo do SKU e data do último envio ao Full.", "Ponto de reposição não definido; vínculo errado no ERP; item vendido avulso sem ser enviado avulso.", "Alerta no ponto de reposição: venda média por dia × (dias de reposição + dias de segurança). Corrigir o vínculo, não só pausar.", "Zero dia sem estoque na curva A, cobrindo ao menos uma reposição."],
  ["Preço ou promoção com prejuízo", "Custo, taxas, frete, preço mínimo e preço final depois da promoção.", "Preço de custo usado como preço de venda; promoções somadas; preço mínimo nunca definido.", "Custo, preço de venda e preço mínimo em campos separados. Sem mínimo, não ativa promoção.", "Zero venda abaixo do mínimo em 30 dias."],
  ["Reputação caindo", "Reclamações, atrasos e cancelamentos, separados por motivo e por anúncio.", "Poucos anúncios concentram as reclamações; envio fora do Full sem estrutura; prazo de preparo incorreto.", "Pausar o anúncio que concentra o motivo até a correção. Alerta a 70% do limite do canal.", "Indicador abaixo da linha por 30 dias. A janela do canal pode ser maior."],
  ["Ads sem retorno", "Conversão, preço, estoque e termos da campanha antes de mexer no lance.", "Anúncio que não converte; produto sem margem para anunciar; verba acaba cedo no termo errado.", "ROAS mínimo por produto: 1 ÷ margem antes do Ads. Com margem de 20%, o mínimo é 5.", "ROAS acima do mínimo por 30 dias, com volume suficiente para comparar."],
  ["Queda de vendas", "Nesta ordem: penalidade, estoque, anúncio inativo, preço, Ads e sazonalidade.", "Queda concentrada em um produto da curva A; mudança brusca de preço; anúncio que saiu do ar.", "Alerta por produto da curva A, comparado ao mesmo dia da semana.", "Venda dos produtos afetados de volta à média anterior, ajustada pela época."],
  ["Acesso ou integração parada", "Quem precisa agir, o último passo concluído e a mensagem de erro exata.", "Validação depende do titular; permissão incompleta; produto sem saldo impede o teste da integração.", "Acesso completo antes de iniciar o prazo do projeto. Integração só fecha após teste com produto com saldo.", "Uma sincronização completa por dia, sem erro, por 30 dias."],
  // tipos do Place Prime (entram no fim: a posição é o tipo)
  ["Atendimento ou entrega fora do combinado", "O que foi combinado (contrato, plano, ata), o que foi entregue e quando o cliente cobrou.", "Pedido sem dono; prazo não escrito; entrega feita e não comunicada; o cliente esperava outra coisa.", "Todo pedido do cliente entra na fila com dono e prazo; entrega só fecha comunicada ao cliente.", "Zero cobrança do cliente pelo mesmo tema em 30 dias."],
];

/** as oito linhas de proteção: o consultor só age quando a conta cruza a linha */
export const LINHAS: [string, string, string][] = [
  ["Estoque da curva A", "Cobertura menor que dias de reposição + dias de segurança", "Pedir reposição ao cliente com quantidade e data"],
  ["Reclamações, atrasos e cancelamentos", "Qualquer um chega a 70% do limite do canal", "Achar o anúncio que concentra o motivo"],
  ["Anúncio da curva A", "Saiu do ar, foi moderado ou passou 2 dias sem vender o normal", "Ver penalidade, estoque e preço, nesta ordem"],
  ["Preço", "Preço final abaixo do mínimo combinado", "Pausar a promoção"],
  ["Ads", "ROAS abaixo do mínimo por 3 dias, ou verba esgotada antes do fim do dia", "Conferir conversão antes de mexer no lance"],
  ["Publicação", "Anúncio no ar sem conferência ou sem aprovação da imagem", "Conferir hoje ou tirar do ar"],
  ["Acesso e integração", "Parado há mais de 3 dias", "Marcar 15 minutos com quem precisa liberar"],
  ["Cliente", "5 dias úteis sem contato nosso, ou o mesmo tema duas vezes em 30 dias", "Ligar e abrir ficha"],
];

/** quem decide: 1 decide e faz · 2 pede o sim do cliente · 3 a liderança decide */
export const NIVEIS: { n: 1 | 2 | 3; titulo: string; exemplos: string }[] = [
  { n: 1, titulo: "Decide e faz", exemplos: "Pausar anúncio ou campanha que dá prejuízo. Corrigir dado, imagem já aprovada, categoria e estoque. Abrir chamado no marketplace. Redistribuir a tarefa com o analista. Instalar trava na própria carteira." },
  { n: 2, titulo: "Pede o sim do cliente", exemplos: "Preço abaixo do mínimo combinado. Aumento de verba. Imagem ou informação nova do produto. Compra ou envio de estoque. Mudança na operação dele." },
  { n: 3, titulo: "A liderança decide", exemplos: "Conta suspensa ou com risco imediato. Pedido de cancelamento, risco jurídico ou devolução de dinheiro. Causa que atinge outras carteiras ou exige mudar processo da empresa." },
];

export type Forca = "" | "Elimina" | "Bloqueia" | "Avisa antes" | "x";
export type Marca = "" | "Fato" | "Dito pelo cliente" | "Hipótese";
export interface Ficha {
  titulo?: string; volta?: string; tipo?: number; fato?: string; cont?: string; avisou?: boolean;
  pqs?: string; causa?: string; marca?: Marca; falta?: string; prova?: string; t1?: boolean; t2?: boolean; t3?: boolean;
  corr?: string; iguais?: string; trava?: string; forca?: Forca; teste?: string;
  data?: string; num?: string; d7?: boolean; d15?: boolean; d30?: boolean;
}
export const CAMPOS: (keyof Ficha)[] = ["titulo", "volta", "tipo", "fato", "cont", "avisou", "pqs", "causa", "marca", "falta", "prova", "t1", "t2", "t3", "corr", "iguais", "trava", "forca", "teste", "data", "num", "d7", "d15", "d30"];
export interface Caso { ficha: Ficha; ocorrencias: number; quebras: number; inicio: string; conta?: string }

export const ESTADOS = ["Aberto", "Contido, sem causa provada", "Causa provada, sem trava", "Lacrado, em observação", "Selado"] as const;
export type Estado = (typeof ESTADOS)[number];
export type Etapa = "Segurar" | "Encontrar a causa" | "Lacrar" | "Observar";
export const ETAPAS: Etapa[] = ["Segurar", "Encontrar a causa", "Lacrar", "Observar"];
/** quem conduz cada etapa no Place Prime */
export const QUEM_CONDUZ: Record<Etapa | "Selado", string> = {
  Segurar: "Atendimento ou consultor: para o prejuízo e avisa o cliente",
  "Encontrar a causa": "Consultor: três porquês e prova",
  Lacrar: "Consultor com o analista: corrige, procura casos iguais e instala a trava",
  Observar: "Sucesso do cliente e consultor: conferem o número nos dias 7, 15 e 30",
  Selado: "Head: confere a prova (cinco selos por consultor por mês)",
};

/** causa que descreve quem errou, não o que permitiu o erro */
export const CULPA = /falta de aten|desaten|esquec|algoritmo|seller n[ãa]o|cliente n[ãa]o|erro humano|erro do analista|falha de comunica/i;
const s = (x: unknown) => (typeof x === "string" ? x.trim() : "");

function addDias(dia: string, n: number) { const [a, m, d] = dia.split("-").map(Number); return new Date(Date.UTC(a!, m! - 1, d! + n)).toISOString().slice(0, 10); }
/** soma dias úteis (pula sábado e domingo; feriado ainda conta, como no método) */
export function uteis(dia: string, n: number) {
  let d = dia;
  while (n > 0) { d = addDias(d, 1); const w = new Date(`${d}T12:00:00Z`).getUTCDay(); if (w % 6) n--; }
  return d;
}

/** em que etapa o caso está e o que falta para avançar. `hoje` (AAAA-MM-DD) decide se os dias 7, 15 e 30 já chegaram */
export function etapa(c: Caso, hoje: string): { estado: Estado; etapa: Etapa | null; falta: string[]; indice: number } {
  const q = c.ficha, rep = c.ocorrencias > 1 || c.quebras > 0;
  const S: string[] = [], E: string[] = [], L: string[] = [], O: string[] = [];
  if (!s(c.conta)) S.push("a conta");
  if (!/\d/.test(s(q.fato))) S.push("o fato com número");
  if (!s(q.cont)) S.push("a contenção");
  if (!q.avisou) S.push("o aviso ao cliente");
  if (rep && !s(q.volta)) E.push("por que a correção anterior não segurou");
  if (s(q.pqs).split("\n").filter((x) => x.trim()).length < 3) E.push("três porquês");
  if (!s(q.causa) || CULPA.test(s(q.causa))) E.push("uma causa que dê para mudar");
  if (q.marca !== "Fato") E.push("uma causa confirmada como fato");
  if (!s(q.prova)) E.push("a prova da causa");
  if (!(q.t1 && q.t2 && q.t3)) E.push("os três testes");
  if (!s(q.corr)) L.push("a correção");
  if (!s(q.iguais)) L.push("a busca por casos iguais");
  if (!s(q.trava)) L.push("a trava");
  if (!q.forca || q.forca === "x") L.push("uma trava que não dependa de memória");
  else if (c.quebras && q.forca === "Avisa antes") L.push("uma trava que elimine ou bloqueie, porque a anterior quebrou");
  if (!s(q.teste)) L.push("o teste da trava");
  if (!s(q.data)) O.push("a data da trava");
  if (!s(q.num)) O.push("o número de controle");
  for (const n of [7, 15, 30] as const) {
    const d = s(q.data) ? addDias(s(q.data), n) : null;
    if (!q[`d${n}`]) O.push(`a conferência do dia ${n}`);
    else if (!d || d > hoje) O.push(`chegar ao dia ${n}`);
  }
  const ordem: [string[], Estado, Etapa][] = [[S, "Aberto", "Segurar"], [E, "Contido, sem causa provada", "Encontrar a causa"], [L, "Causa provada, sem trava", "Lacrar"], [O, "Lacrado, em observação", "Observar"]];
  for (const [i, [a, estado, et]] of ordem.entries()) if (a.length) return { estado, etapa: et, falta: a, indice: i };
  return { estado: "Selado", etapa: null, falta: [], indice: 4 };
}

/** o prazo da etapa atual: Segurar no dia, causa em 2 úteis, lacre em 5 úteis; Observar no próximo dia de conferência */
export function prazo(c: Caso, hoje: string): string | null {
  const e = etapa(c, hoje);
  if (e.indice > 3) return null;
  if (e.indice < 3) return uteis(c.inicio, [0, 2, 5][e.indice]!);
  const n = ([7, 15, 30] as const).find((x) => !c.ficha[`d${x}`]) ?? 30;
  return s(c.ficha.data) ? addDias(s(c.ficha.data), n) : uteis(c.inicio, 5);
}

/** campos que voltam em branco quando o caso reabre (fica o Segurar) */
export const LIMPA_AO_REABRIR: (keyof Ficha)[] = ["causa", "marca", "prova", "t1", "t2", "t3", "corr", "iguais", "trava", "forca", "teste", "data", "num", "d7", "d15", "d30"];
export function reabrir(f: Ficha): Ficha { const o: Ficha = { ...f }; for (const k of LIMPA_AO_REABRIR) delete o[k]; return o; }
export const textoReabertura = (f: Ficha, motivo: string) => `${motivo} Causa anterior: ${s(f.causa) || "não registrada"}. Trava anterior: ${s(f.trava) || "não registrada"}.`;

/** o texto para o cliente, conforme a etapa (o mesmo do método) */
export function textoCliente(c: Caso, hoje: string): string {
  const k = etapa(c, hoje).indice, q = c.ficha;
  let t = `Olá! Passando a situação do caso.\n\nO que aconteceu: ${s(q.fato)}`;
  if (s(q.cont)) t += `\n\nO que já fizemos: ${s(q.cont)}`;
  t += k >= 2 ? `\n\nCausa encontrada: ${s(q.causa)}` : "\n\nAinda estamos confirmando a causa. Volto com a resposta assim que ela estiver comprovada.";
  if (k >= 3) t += `\n\nO que corrigimos: ${s(q.corr)}\n\nO que impede de repetir: ${s(q.trava)}`;
  if (k === 3 && s(q.data)) { const d = addDias(s(q.data), 30); t += `\n\nVamos acompanhar por 30 dias, até ${d.split("-").reverse().join("/")}, e te mostro o resultado.`; }
  if (k === 4) t += `\n\nCompletamos 30 dias sem repetição. Resultado: ${s(q.num)}`;
  return t;
}

/** a pergunta do método para a etapa */
export const PERGUNTA: Record<Etapa | "Selado", string> = {
  Segurar: "O que é fato, o que o cliente disse e o que ainda não sabemos?",
  "Encontrar a causa": "Se você corrigir só isto, o problema para? Que prova mostra isso?",
  Lacrar: "O que impede o erro quando ninguém estiver olhando? Onde mais ele pode existir?",
  Observar: "Qual número mudou? A tarefa feita ainda não prova o resultado.",
  Selado: "Esta trava serve para outras carteiras? Proponha como critério no DNA Estratégico.",
};
