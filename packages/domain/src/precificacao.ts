/**
 * Calculadora de preços por canal (Shopee, Mercado Livre, Amazon). Absorve as três calculadoras da Place2u
 * (shopee-price-pro, ml-preci-guru, amazona-calc) com o mesmo cálculo de tarifas, e corrige o que nelas não fechava:
 * - a meta é sempre o LUCRO LÍQUIDO sobre o preço (depois de imposto, despesas e custos fixos);
 * - o preço para a meta é procurado na curva real (tarifas sobem em degraus), então o resultado sempre bate a meta;
 * - no Mercado Livre o frete do Mercado Envios entra na conta do preço sugerido;
 * - na Amazon DBA não há buraco de centavos entre as faixas abaixo de R$ 79.
 * Tudo puro: o painel do cliente, a ficha e a planilha usam a mesma conta.
 */
import { TABELAS } from "./precificacao-tabelas.ts";

export const CANAIS = ["SHO", "ML", "AMZ"] as const;
export type Canal = (typeof CANAIS)[number];
export const NOME_CANAL: Record<Canal, string> = { SHO: "Shopee", ML: "Mercado Livre", AMZ: "Amazon" };
/** de quando são as tarifas de cada canal (o que as calculadoras de origem informavam) */
export const VIGENCIA: Record<Canal, string> = { SHO: "regras de março/2026", ML: "tabela da calculadora Mercado Livre da Place2u (sem data informada)", AMZ: "tarifas válidas a partir de 01/08/2025" };

export interface Shopee { vendedor: "CPF" | "CNPJ"; mais450: boolean; destaque: boolean }
export const ENVIOS_ML = { mercado_envios: "Mercado Envios", flex_proximo: "Flex (região próxima)", flex_medio: "Flex (média distância)", flex_distante: "Flex (distante)" } as const;
export const REPUTACOES_ML = { verde_ou_sem: "Verde, MercadoLíder ou sem reputação", amarela: "Amarela", laranja_ou_vermelha: "Laranja ou vermelha" } as const;
export const TAXA_ML = { geral: "Geral", livros: "Livros", supermercado: "Supermercado (Full Super)" } as const;
export const COMISSOES_ML = { classico: [10, 11, 12, 12.5, 13, 14], premium: [15, 16, 17, 18, 19] } as const;
export interface MercadoLivre { tipo: "classico" | "premium"; comissao_pct: number; envio: keyof typeof ENVIOS_ML; taxa: keyof typeof TAXA_ML; reputacao: keyof typeof REPUTACOES_ML; pet: boolean; peso_kg: number }
export const PROGRAMAS_AMZ = { FBA: "FBA (estoque na Amazon)", DBA: "DBA (Amazon coleta na sua casa)" } as const;
export interface Amazon { categoria: string; programa: keyof typeof PROGRAMAS_AMZ; peso_kg: number; c: number; l: number; a: number }
export const CATEGORIAS_AMZ = TABELAS.amz.categorias as Record<string, string>;

export interface Entrada {
  canal: Canal;
  nome: string;
  custo: number;           // custo do produto (R$ por unidade)
  custo_variavel: number;  // embalagem, etiqueta, brinde (R$ por unidade)
  nf_pct: number;          // imposto da nota, % do preço
  despesas_pct: number;    // despesas fixas e operacionais, % do preço (aluguel, equipe, ferramentas)
  custo_fixo: number;      // rateio fixo em R$ por unidade (opcional)
  meta_pct: number;        // lucro líquido desejado, % do preço
  preco_atual?: number | null;
  sho?: Shopee; ml?: MercadoLivre; amz?: Amazon;
}
export const PADRAO: Omit<Entrada, "canal"> = { nome: "", custo: 0, custo_variavel: 0, nf_pct: 6, despesas_pct: 0, custo_fixo: 0, meta_pct: 15, preco_atual: null };
export const PADRAO_SHO: Shopee = { vendedor: "CNPJ", mais450: false, destaque: false };
export const PADRAO_ML: MercadoLivre = { tipo: "classico", comissao_pct: 12, envio: "mercado_envios", taxa: "geral", reputacao: "verde_ou_sem", pet: false, peso_kg: 0.3 };
export const PADRAO_AMZ: Amazon = { categoria: "demais_categorias", programa: "FBA", peso_kg: 0.3, c: 20, l: 15, a: 5 };
export function novaEntrada(canal: Canal): Entrada {
  return { ...PADRAO, canal, ...(canal === "SHO" ? { sho: { ...PADRAO_SHO } } : canal === "ML" ? { ml: { ...PADRAO_ML } } : { amz: { ...PADRAO_AMZ } }) };
}

export interface Linha { rotulo: string; valor: number; detalhe?: string }
export interface Resultado {
  preco: number;
  comissao: number; comissao_pct: number; taxa_fixa: number; logistica: number; extras: number; // tarifas do canal
  tarifas: number;                      // soma do que o canal cobra
  imposto: number; despesas: number; custo: number; custo_variavel: number; custo_fixo: number;
  margem_contribuicao: number; mc_pct: number; lucro: number; lucro_pct: number;
  linhas: Linha[]; avisos: string[];
}

const r2 = (x: number) => Math.round(x * 100) / 100;
const pct = (x: number) => `${(Math.round(x * 100) / 100).toLocaleString("pt-BR")}%`;

// ── Shopee: comissão + taxa fixa por faixa de preço (regras de março/2026)
const FAIXAS_SHO = [
  { ate: 79.99, comissao: 0.2, fixa: 4.5, rotulo: "até R$ 79,99" },
  { ate: 99.99, comissao: 0.14, fixa: 16, rotulo: "R$ 80 a R$ 99,99" },
  { ate: 199.99, comissao: 0.14, fixa: 20, rotulo: "R$ 100 a R$ 199,99" },
  { ate: Infinity, comissao: 0.14, fixa: 26, rotulo: "acima de R$ 200" },
];
export const faixaShopee = (p: number) => FAIXAS_SHO.find((f) => r2(p) <= f.ate) ?? FAIXAS_SHO[3];
function shopee(p: number, s: Shopee) {
  const f = faixaShopee(p), linhas: Linha[] = [];
  const comissao = p * f.comissao, destaque = s.destaque ? p * 0.025 : 0, cpf = s.vendedor === "CPF" && s.mais450 ? 3 : 0;
  linhas.push({ rotulo: "Comissão Shopee", valor: comissao, detalhe: `${pct(f.comissao * 100)} na faixa ${f.rotulo}` }, { rotulo: "Taxa fixa por item", valor: f.fixa, detalhe: `faixa ${f.rotulo}` });
  if (destaque) linhas.push({ rotulo: "Campanha de destaque", valor: destaque, detalhe: "+2,5% do preço" });
  if (cpf) linhas.push({ rotulo: "Taxa CPF (mais de 450 pedidos)", valor: cpf });
  return { comissao, comissao_pct: f.comissao * 100, taxa_fixa: f.fixa, logistica: 0, extras: destaque + cpf, linhas, avisos: [] as string[] };
}

// ── Mercado Livre: comissão do anúncio; abaixo de R$ 79 taxa fixa, a partir de R$ 79 o frete (nunca os dois)
function taxaFixaML(p: number, t: MercadoLivre["taxa"]) {
  if (t === "livros") return p <= 6 ? p / 2 : p < 29 ? 3 : p < 50 ? 3.5 : 4;
  if (t === "supermercado") return p < 30 ? 1 : p < 50 ? 2 : 4;
  return p <= 12.5 ? p / 2 : p < 29 ? 6.25 : p < 50 ? 6.5 : 6.75;
}
function freteML(p: number, m: MercadoLivre) {
  const T = TABELAS.ml, i = T.pesos.findIndex((k) => (m.peso_kg || 0) <= k);
  const idx = i < 0 ? T.pesos.length - 1 : i;
  if (m.pet && m.reputacao === "verde_ou_sem" && p <= 200) return { valor: T.pet[idx], detalhe: "tabela de alimentos para animais (75% off)" };
  const faixa = p < 100 ? "_G" : p < 120 ? "AG" : p < 150 ? "PG" : p < 200 ? "NG" : "CG";
  return { valor: (T.faixas[faixa] as Record<string, readonly number[]>)[m.reputacao][idx], detalhe: `até ${T.pesos[idx] >= 1e5 ? "acima de 150" : String(T.pesos[idx]).replace(".", ",")} kg, reputação ${REPUTACOES_ML[m.reputacao].toLowerCase()}` };
}
function mercadoLivre(p: number, m: MercadoLivre) {
  const comissao = p * (m.comissao_pct / 100), linhas: Linha[] = [{ rotulo: "Comissão Mercado Livre", valor: comissao, detalhe: `${pct(m.comissao_pct)} (${m.tipo === "premium" ? "Premium" : "Clássico"})` }];
  let taxa = 0, logistica = 0;
  if (p < 79) { taxa = taxaFixaML(p, m.taxa); linhas.push({ rotulo: "Taxa fixa (abaixo de R$ 79)", valor: taxa, detalhe: TAXA_ML[m.taxa] }); }
  else if (m.envio === "mercado_envios") { const f = freteML(p, m); logistica = f.valor; linhas.push({ rotulo: "Frete Mercado Envios (sua parte)", valor: logistica, detalhe: f.detalhe }); }
  else { logistica = (TABELAS.ml.flex as Record<string, number>)[m.envio]; linhas.push({ rotulo: "Mercado Flex", valor: logistica, detalhe: ENVIOS_ML[m.envio] }); }
  return { comissao, comissao_pct: m.comissao_pct, taxa_fixa: taxa, logistica, extras: 0, linhas, avisos: [] as string[] };
}

// ── Amazon: comissão por categoria (mínimo R$ 1 ou 2) + tarifa logística FBA (peso de envio) ou DBA (peso real)
function comissaoAmazon(p: number, cat: string) {
  const c = (TABELAS.amz.comissao as Record<string, { minFee: number; type: string; rate?: number; tiers?: readonly { upTo: number | null; rate: number }[] }>)[cat] ?? TABELAS.amz.comissao.demais_categorias;
  const taxa = c.type === "progressive" ? (c.tiers!.find((t) => t.upTo === null || p <= t.upTo)!.rate) : c.rate!;
  const v = p * taxa;
  return { valor: Math.max(v, c.minFee), taxa: taxa * 100, minima: v < c.minFee, min: c.minFee };
}
export function pesoDeEnvio(a: Amazon) { return Math.max((a.c * a.l * a.a) / 6000, (a.peso_kg || 0) + 0.02); }
function fba(p: number, a: Amazon) {
  const w = pesoDeEnvio(a), b = p < 30 ? "30" : p <= 49.99 ? "49_99" : p <= 78.99 ? "78_99" : p <= 99.99 ? "99_99" : p <= 119.99 ? "119_99" : p <= 149.99 ? "149_99" : p <= 199.99 ? "199_99" : "200";
  const bandas = TABELAS.amz.fba_pesos, banda = w > 22 ? bandas[bandas.length - 1] : bandas.find((x) => w >= x.minKg && w < x.maxKg) ?? bandas[bandas.length - 1];
  const M = TABELAS.amz.fba as Record<string, Record<string, number>>, X = TABELAS.amz.fba_extra as Record<string, number>;
  return { valor: M[banda.id][b] + (w > 22 ? Math.ceil(w - 22) * X[b] : 0), detalhe: `peso de envio ${w.toLocaleString("pt-BR", { maximumFractionDigits: 2 })} kg` };
}
function dba(p: number, a: Amazon) {
  if (p < 79) { const f = p < 30 ? 4.5 : p < 50 ? 6.5 : 6.75; return { valor: f, detalhe: "taxa fixa abaixo de R$ 79" }; }
  const g = (a.peso_kg || 0) * 1000, P = TABELAS.amz.dba_precos, W = TABELAS.amz.dba_pesos;
  const pb = [...P].reverse().find((x) => p >= x.minPrice) ?? P[0], wb = W.find((x) => g >= x.minGrams && g < x.maxGrams) ?? W[W.length - 1];
  const M = TABELAS.amz.dba as Record<string, Record<string, number>>, X = TABELAS.amz.dba_extra as Record<string, number>;
  return { valor: M[wb.id][pb.id] + (g > 22000 ? Math.ceil((g - 22000) / 1000) * X[pb.id] : 0), detalhe: `peso real ${(a.peso_kg || 0).toLocaleString("pt-BR")} kg` };
}
export function limitesFBA(a: Amazon): string[] {
  const e: string[] = [], m = Math.max(a.c, a.l, a.a), s = a.c + a.l + a.a;
  if (a.programa !== "FBA") return (a.peso_kg || 0) > 22 ? ["Peso acima de 22 kg: a Amazon não coleta."] : [];
  if (m > 105) e.push(`Um lado tem ${m} cm: o FBA aceita até 105 cm.`);
  if (s > 200) e.push(`A soma dos lados dá ${s} cm: o FBA aceita até 200 cm.`);
  if ((a.peso_kg || 0) > 22) e.push("Peso acima de 22 kg: a Amazon não coleta.");
  return e;
}
function amazon(p: number, a: Amazon) {
  const c = comissaoAmazon(p, a.categoria), l = a.programa === "DBA" ? dba(p, a) : fba(p, a);
  const linhas: Linha[] = [{ rotulo: "Comissão Amazon", valor: c.valor, detalhe: c.minima ? `mínimo de R$ ${c.min} por venda` : `${pct(c.taxa)} em ${CATEGORIAS_AMZ[a.categoria] ?? "Demais categorias"}` },
    { rotulo: a.programa === "DBA" ? "Tarifa DBA" : "Tarifa FBA", valor: l.valor, detalhe: l.detalhe }];
  return { comissao: c.valor, comissao_pct: c.taxa, taxa_fixa: 0, logistica: l.valor, extras: 0, linhas, avisos: limitesFBA(a) };
}

/** Tudo o que sai de um preço: tarifas do canal, imposto, despesas, custos e o que sobra. */
export function calcular(e: Entrada, preco: number): Resultado {
  const p = Math.max(0, preco || 0);
  const t = e.canal === "SHO" ? shopee(p, e.sho ?? PADRAO_SHO) : e.canal === "ML" ? mercadoLivre(p, e.ml ?? PADRAO_ML) : amazon(p, e.amz ?? PADRAO_AMZ);
  const tarifas = t.comissao + t.taxa_fixa + t.logistica + t.extras;
  const imposto = p * (e.nf_pct || 0) / 100, despesas = p * (e.despesas_pct || 0) / 100;
  const mc = p - tarifas - imposto - (e.custo || 0) - (e.custo_variavel || 0);
  const lucro = mc - despesas - (e.custo_fixo || 0);
  const linhas: Linha[] = [...t.linhas, { rotulo: "Imposto da nota", valor: imposto, detalhe: pct(e.nf_pct || 0) }, { rotulo: "Custo do produto", valor: e.custo || 0 }];
  if (e.custo_variavel) linhas.push({ rotulo: "Embalagem e outros por unidade", valor: e.custo_variavel });
  if (despesas) linhas.push({ rotulo: "Despesas fixas e operacionais", valor: despesas, detalhe: pct(e.despesas_pct) });
  if (e.custo_fixo) linhas.push({ rotulo: "Custo fixo por unidade", valor: e.custo_fixo });
  return { preco: p, comissao: t.comissao, comissao_pct: t.comissao_pct, taxa_fixa: t.taxa_fixa, logistica: t.logistica, extras: t.extras, tarifas, imposto, despesas, custo: e.custo || 0, custo_variavel: e.custo_variavel || 0, custo_fixo: e.custo_fixo || 0,
    margem_contribuicao: mc, mc_pct: p ? (mc / p) * 100 : 0, lucro, lucro_pct: p ? (lucro / p) * 100 : 0, linhas, avisos: t.avisos };
}

const TETO = 50_000;
/** Menor preço (em centavos) que entrega o lucro líquido pedido. As tarifas sobem em degraus, então procura na curva:
 *  passos de R$ 0,50 (R$ 5 acima de R$ 1.000) até achar, e depois centavo a centavo no último passo. null = impossível. */
export function precoParaMeta(e: Entrada, meta = e.meta_pct): number | null {
  const ok = (p: number) => calcular(e, p).lucro_pct >= meta - 1e-9;
  let ant = 0;
  for (let p = 0.5; p <= TETO; p = r2(p + (p < 1000 ? 0.5 : 5))) {
    if (ok(p)) { for (let c = r2(ant + 0.01); c < p; c = r2(c + 0.01)) if (ok(c)) return c; return p; }
    ant = p;
  }
  return null;
}
/** O preço que não dá prejuízo (lucro líquido zero). */
export const precoMinimo = (e: Entrada) => precoParaMeta(e, 0);

export const MARGENS_PADRAO = [5, 10, 15, 20, 25] as const;
export function cenarios(e: Entrada, margens: readonly number[] = MARGENS_PADRAO) {
  const lista = [...new Set([...margens, e.meta_pct])].sort((a, b) => a - b);
  return lista.map((m) => { const p = precoParaMeta(e, m); return { meta: m, preco: p, resultado: p === null ? null : calcular(e, p) }; });
}

/** Âncora: o preço cheio que, com o desconto, chega no preço que você quer cobrar. */
export function ancora(precoFinal: number, desconto_pct: number) { return desconto_pct >= 100 ? null : r2(precoFinal / (1 - desconto_pct / 100)); }
/** Subir X% e dar Y% de desconto: onde o preço termina e quanto sobra. */
export function subirEDescontar(e: Entrada, base: number, subir_pct: number, desconto_pct: number) {
  const cheio = r2(base * (1 + subir_pct / 100)), final = r2(cheio * (1 - desconto_pct / 100));
  return { cheio, final, variacao_pct: base ? ((final - base) / base) * 100 : 0, resultado: calcular(e, final), base: calcular(e, base) };
}
/** Para cada desconto comum, o preço cheio que entrega a meta depois do desconto. */
export function tabelaAncora(e: Entrada, descontos = [10, 15, 20, 30, 40]) {
  const alvo = precoParaMeta(e); if (alvo === null) return [];
  return descontos.map((d) => ({ desconto: d, cheio: ancora(alvo, d)!, final: alvo }));
}

/** Os degraus do canal: onde a tarifa muda de patamar. Serve para avisar quando um centavo a menos vale a pena. */
export function degraus(canal: Canal): number[] {
  if (canal === "SHO") return [80, 100, 200];
  if (canal === "ML") return [12.5, 29, 50, 79, 100, 120, 150, 200];
  return [30, 50, 79, 100, 120, 150, 200];
}

/** O que o Empresário diz sobre o preço: dicas a partir da conta, sem achismo. */
export function dicas(e: Entrada, preco: number): string[] {
  const d: string[] = [], r = calcular(e, preco), brl = (v: number) => `R$ ${v.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  if (!preco) return d;
  if (r.lucro < 0) d.push(`Neste preço você paga para vender: cada venda deixa ${brl(-r.lucro)} de prejuízo.`);
  // degrau logo acima: se o preço passou pouco de um degrau, ficar um centavo abaixo pode render mais
  const acima = degraus(e.canal).filter((x) => x <= preco && preco - x <= x * 0.12).pop();
  if (acima) {
    const antes = r2(acima - 0.01), ra = calcular(e, antes);
    if (ra.lucro > r.lucro) d.push(`A partir de ${brl(acima)} a tarifa muda de patamar. Vendendo a ${brl(antes)} você ganha ${brl(ra.lucro)} por venda, ${brl(ra.lucro - r.lucro)} a mais que em ${brl(preco)}.`);
  }
  if (e.canal === "ML" && preco >= 79 && (e.ml?.peso_kg ?? 0) <= 0) d.push("Informe o peso: a partir de R$ 79 o frete do Mercado Envios depende dele.");
  if (e.canal === "ML" && preco >= 79 && e.ml?.reputacao !== "verde_ou_sem") d.push("Com reputação verde o frete fica bem mais barato. Cuidar da reputação também é cuidar da margem.");
  if (e.canal === "SHO" && e.sho?.destaque) d.push("A campanha de destaque come 2,5% do preço. Confira se o volume extra paga isso.");
  if (r.tarifas / preco > 0.3) d.push(`O canal leva ${pct((r.tarifas / preco) * 100)} do preço. Kit ou produto de valor maior dilui a taxa fixa e o frete.`);
  if ((e.nf_pct || 0) === 0) d.push("Imposto zerado? Confirme com o seu contador. No Simples Nacional, o comércio começa em 4% sobre a venda.");
  return d;
}

/** Resumo de uma linha para a planilha e para a lista. */
export function resumo(e: Entrada) {
  const ideal = precoParaMeta(e), min = precoMinimo(e), atual = e.preco_atual ? calcular(e, e.preco_atual) : null;
  return { ideal, minimo: min, resultado: ideal === null ? null : calcular(e, ideal), atual };
}
