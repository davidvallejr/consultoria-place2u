/**
 * Gerenciador de cobranças do PlacePay (regras puras):
 *  - plano personalizado montado em blocos (avulsas em datas fixas + séries semanais/quinzenais/mensais), como as
 *    "modalidades excepcionais" da call: entrada Pix + cartão, depois toda sexta; ou entradas em datas marcadas + semanais;
 *  - modalidades (até 3 opções com o mesmo total; o cliente escolhe no checkout);
 *  - aprovação da entrada pelo gestor (abaixo do mínimo do produto);
 *  - tarifas (multa/juros de atraso, taxa de cada meio → valor líquido) e situação da cobrança no extrato;
 *  - liberação progressiva dos encontros pelo valor pago e recebível do consultor proporcional ao liquidado.
 * Dinheiro sempre em centavos inteiros.
 */
import { addDaysIso } from "./dates.ts";
import { addMonthsIso, diasEntre, reais, type Parcela } from "./placepay.ts";

export type MeioBloco = "pix" | "cartao" | "livre";
export type Bloco =
  | { tipo: "avulsa"; centavos: number; vencimento: string; meio?: MeioBloco; descricao?: string | null }
  | { tipo: "serie"; n: number; inicio: string; a_cada: "semana" | "quinzena" | "mes"; total_centavos?: number | null; centavos_cada?: number | null; meio?: MeioBloco; descricao?: string | null;
      /** pula as datas que já têm um pagamento avulso (ex.: os R$ 500 de janeiro e fevereiro no lugar da semanal) */
      pular_ocupadas?: boolean };

export interface ParcelaPlano extends Parcela { meio_fixo: "pix" | "cartao" | null; descricao: string | null }

export const MAX_COBRANCAS = 60;

/** Divide em n partes iguais no centavo; a diferença de arredondamento vai na 1ª (como "1ª de R$ 256,89, demais R$ 256,88"). */
export function dividirExato(cent: number, n: number): number[] {
  if (n <= 0) return [];
  const base = Math.floor(cent / n);
  return Array.from({ length: n }, (_, i) => (i === 0 ? cent - base * (n - 1) : base));
}

/** Próxima data (depois de `de`) que cai no dia da semana `dow` (0 = domingo … 5 = sexta). */
export function proximoDiaSemana(de: string, dow: number): string {
  const atual = new Date(`${de}T12:00:00Z`).getUTCDay();
  const d = ((dow - atual + 7) % 7) || 7;
  return addDaysIso(de, d);
}

const passo = (inicio: string, a: "semana" | "quinzena" | "mes", i: number) =>
  a === "mes" ? addMonthsIso(inicio, i) : addDaysIso(inicio, (a === "semana" ? 7 : 14) * i);

/**
 * Plano personalizado: expande os blocos em cobranças, ordena por data (no mesmo dia, na ordem em que foram montados)
 * e confere que a soma bate com o total. A 1ª data é a entrada (todas as partes dela: ex. R$ 400 Pix + R$ 600 cartão).
 */
export function planoPersonalizado(o: { blocos: Bloco[]; totalCent: number; hoje: string; limite?: string | null }): ParcelaPlano[] | { erro: string } {
  if (!o.blocos.length) return { erro: "Monte pelo menos um pagamento." };
  const itens: { centavos: number; vencimento: string; meio: MeioBloco; descricao: string | null; ordem: number }[] = [];
  const ocupadas = new Set(o.blocos.flatMap((b) => (b.tipo === "avulsa" ? [b.vencimento] : [])));
  for (const [bi, b] of o.blocos.entries()) {
    const meio = b.meio ?? "livre";
    if (b.tipo === "avulsa") {
      itens.push({ centavos: Math.round(b.centavos), vencimento: b.vencimento, meio, descricao: b.descricao?.trim() || null, ordem: bi * 1000 });
    } else {
      const n = Math.floor(b.n);
      if (n < 1 || n > MAX_COBRANCAS) return { erro: `Série com ${b.n} pagamentos: use de 1 a ${MAX_COBRANCAS}.` };
      const valores = b.centavos_cada ? Array(n).fill(Math.round(b.centavos_cada)) : b.total_centavos ? dividirExato(Math.round(b.total_centavos), n) : [];
      if (!valores.length) return { erro: "Informe o valor de cada pagamento da série (ou o total dela)." };
      const datas: string[] = [];
      for (let i = 0; datas.length < n && i < n + 60; i++) { const d = passo(b.inicio, b.a_cada, i); if (!(b.pular_ocupadas && ocupadas.has(d))) datas.push(d); }
      valores.forEach((v, i) => itens.push({ centavos: v, vencimento: datas[i], meio, descricao: b.descricao?.trim() || null, ordem: bi * 1000 + i }));
    }
  }
  if (itens.length > MAX_COBRANCAS) return { erro: `No máximo ${MAX_COBRANCAS} pagamentos por pedido.` };
  for (const x of itens) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(x.vencimento)) return { erro: "Data de vencimento inválida." };
    if (x.vencimento < o.hoje) return { erro: `Vencimento ${br(x.vencimento)} já passou.` };
    if (!(x.centavos >= 100)) return { erro: "Cada pagamento precisa ser de pelo menos R$ 1,00." };
  }
  const soma = itens.reduce((t, x) => t + x.centavos, 0), total = Math.round(o.totalCent);
  if (soma !== total) return { erro: `A soma dos pagamentos (${reais(soma)}) não bate com o total (${reais(total)}): ${soma > total ? "sobram" : "faltam"} ${reais(Math.abs(total - soma))}.` };
  itens.sort((a, b) => (a.vencimento < b.vencimento ? -1 : a.vencimento > b.vencimento ? 1 : a.ordem - b.ordem));
  const ultimo = itens[itens.length - 1].vencimento;
  if (o.limite && ultimo > o.limite) return { erro: `A quitação (${br(ultimo)}) passa da data-limite ${br(o.limite)} (7 dias antes do último encontro).` };
  const primeira = itens[0].vencimento;
  return itens.map((x, i) => ({
    n: i + 1, vencimento: x.vencimento, centavos: x.centavos,
    tipo: itens.length === 1 ? "unica" : x.vencimento === primeira ? "entrada" : "parcela",
    forma: x.meio === "cartao" ? "cartao" : "pix", meio_fixo: x.meio === "livre" ? null : x.meio, descricao: x.descricao,
  }));
}
const br = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;

/** A entrada de um plano = tudo o que vence na 1ª data. */
export function entradaDoPlano(p: { vencimento: string; centavos: number }[]): number {
  if (!p.length) return 0;
  const d = p.reduce((m, x) => (x.vencimento < m ? x.vencimento : m), p[0].vencimento);
  return p.filter((x) => x.vencimento === d).reduce((t, x) => t + x.centavos, 0);
}

/* ═══════════════ Aprovação do gestor ═══════════════ */

export interface PrecoProduto { preco_centavos?: number | null; preco_minimo_centavos?: number | null; entrada_minima_centavos?: number | null }
/**
 * Quem manda no preço de entrada é o gestor: abaixo da entrada mínima (ou do preço mínimo) do produto, pede aprovação.
 * Produto sem mínimo cadastrado → pede aprovação também, se a configuração mandar (padrão).
 */
export function analisarAprovacao(o: { produto: PrecoProduto | null; totalCent: number; entradaCent: number; semMinimoPede: boolean }): { precisa: boolean; motivos: string[] } {
  const m: string[] = [];
  const p = o.produto;
  const temMin = !!(p?.entrada_minima_centavos || p?.preco_minimo_centavos);
  if (p?.preco_minimo_centavos && o.totalCent < p.preco_minimo_centavos) m.push(`Total ${reais(o.totalCent)} abaixo do mínimo ${reais(p.preco_minimo_centavos)}`);
  if (p?.entrada_minima_centavos && o.entradaCent < p.entrada_minima_centavos) m.push(`Entrada ${reais(o.entradaCent)} abaixo da mínima ${reais(p.entrada_minima_centavos)}`);
  if (!temMin && o.semMinimoPede && o.entradaCent < o.totalCent) m.push("Produto sem entrada mínima cadastrada");
  return { precisa: m.length > 0, motivos: m };
}

/** Resposta do gestor no WhatsApp: "SIM 4821", "aprovo", "não 4821"… */
export function lerRespostaAprovacao(texto: string): { decisao: "aprovado" | "recusado"; codigo: string | null } | null {
  const t = texto.normalize("NFD").replace(/[̀-ͯ]/g, "").trim().toLowerCase();
  const m = /^(sim|s|ok|aprovo|aprovado|aprova|pode|nao|n|recuso|recusado|recusa)\b[\s.!,:-]*(\d{4})?\s*$/.exec(t);
  if (!m) return null;
  return { decisao: /^(nao|n|recus)/.test(m[1]) ? "recusado" : "aprovado", codigo: m[2] ?? null };
}

/** Resposta do jurídico no WhatsApp: "OK 4821" libera a assinatura; "AJUSTE 4821 cláusula 5 …" devolve para correção. */
export function lerRespostaJuridico(texto: string): { decisao: "ok" | "ajuste"; codigo: string; obs: string | null } | null {
  const t = texto.trim();
  const sem = t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  const ok = /^(ok|validado|valido|aprovado|aprovo|liberado|liberar|pode liberar|sim)\b[\s.!,:-]*(\d{4})\s*$/.exec(sem);
  if (ok) return { decisao: "ok", codigo: ok[2], obs: null };
  const aj = /^(ajuste|ajustar|corrigir|correcao|nao|recusado)\b[\s.!,:-]*(\d{4})\b[\s.!,:-]*/.exec(sem);
  if (aj) return { decisao: "ajuste", codigo: aj[2], obs: t.slice(aj[0].length).trim() || null };
  return null;
}

/* ═══════════════ Tarifas ═══════════════ */

export interface Tarifas {
  /** tarifa do cartão e juros do parcelamento por conta do cliente (menos nas parcelas que o vendedor combinou sem juros) */
  repassar_cartao: boolean;
  cobrar_atraso: boolean; multa_pct: number; juros_mes_pct: number;
  /** custo de cada meio (para o líquido do extrato) */
  taxa_pix_chave_pct: number; taxa_pix_mp_pct: number; taxa_cartao_pct: number; taxa_cartao_parcelado_pct: number; /** valor fixo por boleto pago, em centavos */ taxa_boleto_centavos: number;
  /** % padrão do consultor sobre o valor recebido (o produto pode ter o seu) */
  consultor_pct: number;
}
export const TARIFAS_PADRAO: Tarifas = { repassar_cartao: true, taxa_boleto_centavos: 349, cobrar_atraso: false, multa_pct: 2, juros_mes_pct: 1, taxa_pix_chave_pct: 0, taxa_pix_mp_pct: 0.99, taxa_cartao_pct: 4.98, taxa_cartao_parcelado_pct: 5.31, consultor_pct: 30 };
const num = (v: unknown, d: number, max: number) => { const n = Number(v); return Number.isFinite(n) && n >= 0 ? Math.min(max, n) : d; };
export function normalizarTarifas(t: Partial<Tarifas> | null | undefined): Tarifas {
  const p = TARIFAS_PADRAO;
  return {
    repassar_cartao: t?.repassar_cartao ?? p.repassar_cartao, taxa_boleto_centavos: Math.round(num(t?.taxa_boleto_centavos, p.taxa_boleto_centavos, 5000)),
    cobrar_atraso: t?.cobrar_atraso ?? p.cobrar_atraso, multa_pct: num(t?.multa_pct, p.multa_pct, 2), juros_mes_pct: num(t?.juros_mes_pct, p.juros_mes_pct, 1),
    taxa_pix_chave_pct: num(t?.taxa_pix_chave_pct, p.taxa_pix_chave_pct, 20), taxa_pix_mp_pct: num(t?.taxa_pix_mp_pct, p.taxa_pix_mp_pct, 20),
    taxa_cartao_pct: num(t?.taxa_cartao_pct, p.taxa_cartao_pct, 20), taxa_cartao_parcelado_pct: num(t?.taxa_cartao_parcelado_pct, p.taxa_cartao_parcelado_pct, 20),
    consultor_pct: num(t?.consultor_pct, p.consultor_pct, 100),
  };
}

/** Multa (uma vez) + juros pro rata dia depois do vencimento. Limites do CDC: multa até 2%, juros até 1% a.m. */
export function encargosAtraso(centavos: number, vencimento: string, hoje: string, t: Tarifas): { dias: number; multa: number; juros: number; total: number } {
  const dias = Math.max(0, diasEntre(vencimento, hoje));
  if (!t.cobrar_atraso || dias <= 0) return { dias, multa: 0, juros: 0, total: centavos };
  const multa = Math.round((centavos * t.multa_pct) / 100);
  const juros = Math.round((centavos * t.juros_mes_pct * dias) / 3000);
  return { dias, multa, juros, total: centavos + multa + juros };
}

/** Taxa estimada do meio de pagamento (centavos). */
export function taxaDoMeio(centavos: number, meio: string | null | undefined, parcelasCartao: number | null | undefined, t: Tarifas): number {
  if (meio === "boleto_mp") return Math.min(centavos, t.taxa_boleto_centavos);
  const pct = meio === "pix_mp" ? t.taxa_pix_mp_pct : meio === "cartao_mp" ? ((parcelasCartao ?? 1) > 1 ? t.taxa_cartao_parcelado_pct : t.taxa_cartao_pct) : t.taxa_pix_chave_pct;
  return Math.round((centavos * pct) / 100);
}

/* ═══════════════ Situação do cliente (o que o consultor vê, sem valores) ═══════════════ */

export type SituacaoCliente = "ativo" | "pendente" | "suspenso";
export const SITUACAO_CLIENTE_TXT: Record<SituacaoCliente, string> = { ativo: "Ativo", pendente: "Pagamento pendente", suspenso: "Suspenso" };
/** com quantos dias de atraso o cliente passa a suspenso */
export const DIAS_SUSPENDE = 5;
/** `atraso`: dias da parcela vencida há mais tempo (0 = nada vencido) */
export const situacaoCliente = (atraso: number): SituacaoCliente => (atraso >= DIAS_SUSPENDE ? "suspenso" : atraso > 0 ? "pendente" : "ativo");

/* ═══════════════ Extrato ═══════════════ */

export type Situacao = "paga" | "em_analise" | "vence_hoje" | "a_vencer" | "vencida" | "cancelada";
export function situacaoCobranca(status: string, vencimento: string, hoje: string): Situacao {
  if (status === "pago") return "paga";
  if (status === "cancelado") return "cancelada";
  if (status === "em_analise") return "em_analise";
  return vencimento < hoje ? "vencida" : vencimento === hoje ? "vence_hoje" : "a_vencer";
}

/* ═══════════════ Liberação progressiva e recebível do consultor ═══════════════ */

/**
 * Cada encontro é liberado quando o valor pago acumulado chega à fração proporcional do contrato
 * (encontro k de N precisa de k/N do total, arredondado para cima no centavo).
 */
export function liberacaoEncontros(o: { totalCent: number; pagoCent: number; encontros: number }) {
  const n = Math.max(0, Math.floor(o.encontros));
  const marcos = Array.from({ length: n }, (_, i) => {
    const necessario = i === n - 1 ? o.totalCent : Math.ceil((o.totalCent * (i + 1)) / n);
    return { encontro: i + 1, necessario, pct: Math.round(((i + 1) * 100) / n), liberado: o.pagoCent >= necessario, falta: Math.max(0, necessario - o.pagoCent) };
  });
  return { liberados: marcos.filter((m) => m.liberado).length, marcos, proximo: marcos.find((m) => !m.liberado) ?? null };
}

/** Recebível do consultor: % contratual sobre o valor efetivamente recebido (bruto, antes de taxas e impostos). */
export function recebivelConsultor(recebidoCent: number, pct: number) {
  const consultor = Math.round((recebidoCent * Math.max(0, Math.min(100, pct))) / 100);
  return { consultor, place2u: recebidoCent - consultor };
}
