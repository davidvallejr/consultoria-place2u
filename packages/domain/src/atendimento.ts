/**
 * Fila de atendimento (processo PR-04 de docs/processos-had.md): toda mensagem de cliente tem tipo, dono e prazo.
 * Aqui fica o que não depende de banco: a classificação por palavras-chave (a IA refina quando há chave),
 * o relógio de horário útil e a régua de escalonamento.
 */
import { pareceDuvida } from "./duvidas.ts";

const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

export const TIPOS = ["urgente", "pedido", "duvida", "financeiro", "social", "automatica"] as const;
export type Tipo = (typeof TIPOS)[number];
export const TIPO_TXT: Record<Tipo, string> = { urgente: "Urgente", pedido: "Pedido", duvida: "Dúvida", financeiro: "Financeiro", social: "Conversa", automatica: "Automática" };
/** minutos úteis até a 1ª resposta; social e automática não entram na fila */
export const SLA_MIN: Record<Tipo, number | null> = { urgente: 30, pedido: 120, duvida: 120, financeiro: 120, social: null, automatica: null };
export const entraNaFila = (t: Tipo) => SLA_MIN[t] !== null;

export const SENTIMENTOS = ["positivo", "neutro", "frustrado", "irritado"] as const;
export type Sentimento = (typeof SENTIMENTOS)[number];
export const SINAIS = ["risco_churn", "pede_dono", "contem_senha", "internalizar"] as const;
export type Sinal = (typeof SINAIS)[number];
export const SINAL_TXT: Record<Sinal, string> = { risco_churn: "Risco de cancelamento", pede_dono: "Pede alguém acima", contem_senha: "Mandou senha", internalizar: "Vai internalizar" };

export interface Classificacao { tipo: Tipo; tema: string; sentimento: Sentimento; sinais: Sinal[]; resumo: string }

const TEMAS: [RegExp, string][] = [
  [/suspens|bloquead|penaliz|infrac|advertenc|moderac/, "Conta suspensa ou bloqueada"],
  [/anuncio.*(inativ|pausad|caiu|exclu)|(inativ|pausad).*anuncio/, "Anúncio pausado ou inativo"],
  [/\bfull\b|coleta|etiqueta|envio|logistic|fulfillment/, "Logística e Full"],
  [/nota fiscal|\bnfe?\b|nf-e|certificado|cfop|icms|regime|tributa|inscricao estadual|cnpj/, "Fiscal e documentos"],
  [/bling|tiny|\berp\b|integrac|estoque/, "Integração e estoque"],
  [/preco|promoc|desconto|cupom|margem/, "Preço e promoção"],
  [/foto|imagem|video|banner/, "Imagens"],
  [/cadastr|anuncio|titulo|descricao|variac|sku/, "Cadastro de anúncio"],
  [/\bads\b|acos|roas|campanha|publicidade|patrocin/, "Publicidade"],
  [/boleto|pix|pagamento|cobranc|fatura|parcela|vencimento|reembolso/, "Pagamento à Place2u"],
  [/contrato|renova|cancelar|encerr|plano/, "Contrato e renovação"],
  [/reuniao|call|agenda|horario|link do meet/, "Reunião e agenda"],
  [/resultado|venda|faturamento|retorno|roi/, "Resultado e vendas"],
  [/senha|acesso|login|subconta|usuario/, "Acessos"],
];

const RE = {
  automatica: /mensagem automatica|agradece (o )?seu contato|horario de (atendimento|funcionamento)|nao estamos disponiveis|retornaremos (a )?sua mensagem|como podemos ajudar\?|assim que (possivel|eu ver)/,
  urgente: /urgen|suspens|bloquead|fora do ar|prejuizo|(vendas?|conta|loja) (parad|caiu|travad)|parou de vender|nao (esta|ta) vendendo|anuncios? (cair|caiu|caindo|inativ)|full (parad|nao funciona)|nao consigo (acessar|entrar|logar)|insustentavel/,
  financeiro: /boleto|\bpix\b|pagamento|cobranc|fatura|parcela|vencimento|reembolso|link de pagamento|nota fiscal (do|da|desse) (pagamento|mensalidade)|cartao/,
  pedido: /(pode|podem|consegue|conseguem|poderia|preciso que|quero que|gostaria que|favor|por gentileza|pfv|pf)\b.{0,40}\b(alter|mud|troc|sub|coloc|cri|ajust|envi|mand|inclu|tir|remov|atualiz|corrig|verific|configur|marc|agend|cadastr)|\b(solicitei|pedi|ja pedi|ainda nao (fizeram|alteraram|subiram|colocaram))\b/,
  irritado: /absurd|descaso|horrivel|pessim|decepcion|insatisfeit|joguei dinheiro|arrepend|nao aguento|ninguem (me )?(responde|ajuda|chamou)|contato do dono|vou (cancelar|processar)|sem palavras/,
  frustrado: /nao (vejo|estou vendo|tive) (resultado|retorno|mudanca)|preocupad|frustrad|esperava (mais|um resultado)|fraco|muito devagar|demora|superficial|generico|ansios/,
  positivo: /obrigad|otimo|excelente|maravilh|gostei|parabens|show|perfeito|top\b/,
  churn: /cancelar|encerrar (o )?contrato|nao (vou|vamos) (renovar|continuar)|nao renovar|formalizar (o )?encerramento|vou parar|pausar a (assessoria|consultoria)/,
  dono: /\b(dono|supervisor(a)?|gerente|diretor(ia)?|responsavel)\b|alguem (com quem|que) (eu )?possa falar/,
  senha: /\b(senha|password)\b\s*[:=\-]?\s*\S{4,}/,
  internalizar: /assessoria gratuita|(minha|nossa) (equipe|filha|filho|funcionari).{0,40}(assum|continu|cuidar|tocar)|vamos internalizar/,
};

/** Classificação por palavras-chave (sem IA). A IA, quando ligada, sobrescreve com a leitura dela. */
export function classificar(texto: string): Classificacao {
  const t = norm(texto).replace(/\s+/g, " ").trim();
  const soLink = /^(https?:\/\/\S+\s*)+$/.test(t);
  const sinais: Sinal[] = [];
  const irritado = RE.irritado.test(t);
  if (irritado || RE.churn.test(t)) sinais.push("risco_churn");
  if (RE.dono.test(t)) sinais.push("pede_dono");
  if (RE.senha.test(t)) sinais.push("contem_senha");
  if (RE.internalizar.test(t)) sinais.push("internalizar");
  const sentimento: Sentimento = irritado ? "irritado" : RE.frustrado.test(t) ? "frustrado" : RE.positivo.test(t) ? "positivo" : "neutro";
  const tipo: Tipo = RE.automatica.test(t) ? "automatica"
    : RE.urgente.test(t) || irritado ? "urgente"
    : RE.financeiro.test(t) ? "financeiro"
    : RE.pedido.test(t) ? "pedido"
    : pareceDuvida(texto) || sinais.length ? "duvida"
    : soLink || t.length < 25 ? "social" : "duvida"; // texto longo sem pista clara: melhor alguém olhar
  const tema = TEMAS.find(([re]) => re.test(t))?.[1] ?? "Outros";
  return { tipo, tema, sentimento, sinais, resumo: texto.replace(/\s+/g, " ").trim().slice(0, 140) };
}

/** Tira a senha do texto antes de guardar (o resto já passa por mascararDados). */
export const mascararSenha = (texto: string) => texto.replace(/\b(senha|password)(\s*[:=\-]?\s*)\S+/gi, "$1$2[senha]");

// ── relógio de horário útil: seg–sex, 9h–18h, horário de Brasília (UTC−3, sem horário de verão desde 2019)
// ponytail: feriados não contam; entram numa lista aqui se o prazo começar a vencer em feriado
const H_INI = 9, H_FIM = 18, FUSO = -3 * 3600_000;
const diaUtil = (d: Date) => d.getUTCDay() !== 0 && d.getUTCDay() !== 6;
const limite = (d: Date, h: number, maisDias = 0) => Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + maisDias, h);

/** Data em que vencem `minutos` úteis contados de `inicio`. */
export function somarMinutosUteis(inicio: Date, minutos: number): Date {
  let t = inicio.getTime() + FUSO, resta = minutos;
  for (;;) {
    const d = new Date(t), ini = limite(d, H_INI), fim = limite(d, H_FIM);
    if (!diaUtil(d) || t >= fim) { t = limite(d, H_INI, 1); continue; }
    if (t < ini) t = ini;
    const cabe = (fim - t) / 60_000;
    if (resta <= cabe) return new Date(t + resta * 60_000 - FUSO);
    resta -= cabe; t = limite(d, H_INI, 1);
  }
}

/** Minutos úteis entre duas datas (0 se b ≤ a). */
export function minutosUteisEntre(a: Date, b: Date): number {
  let t = a.getTime() + FUSO, total = 0;
  const alvo = b.getTime() + FUSO;
  while (t < alvo) {
    const d = new Date(t), ini = limite(d, H_INI), fim = limite(d, H_FIM);
    if (diaUtil(d) && t < fim) total += Math.max(0, Math.min(fim, alvo) - Math.max(t, ini)) / 60_000;
    t = limite(d, H_INI, 1);
  }
  return Math.round(total);
}

/** Quem precisa ver: 0 ninguém além do dono · 1 venceu (dono) · 2 venceu 2× (head) · 3 urgente há 1 h útil (diretoria). */
export const NIVEL_TXT = ["No prazo", "Atrasado", "Com o head", "Com a diretoria"] as const;
export function nivelEscalonamento(i: { tipo: Tipo; recebida_em: Date; respondida_em: Date | null }, agora: Date): 0 | 1 | 2 | 3 {
  const sla = SLA_MIN[i.tipo];
  if (i.respondida_em || sla === null) return 0;
  const passou = minutosUteisEntre(i.recebida_em, agora);
  if (i.tipo === "urgente" && passou >= 60) return 3;
  return passou >= 2 * sla ? 2 : passou >= sla ? 1 : 0;
}

/** Mediana de uma lista (0 se vazia). */
export const mediana = (xs: number[]) => { if (!xs.length) return 0; const s = [...xs].sort((a, b) => a - b), m = s.length >> 1; return s.length % 2 ? s[m]! : Math.round((s[m - 1]! + s[m]!) / 2); };
