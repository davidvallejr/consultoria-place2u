/**
 * Contrato vira checklist de entregáveis (processo PR-02 de docs/processos-had.md): tudo o que foi vendido vira uma linha
 * com quantidade e período ("4 reuniões por mês", "1 pesquisa de mercado", "10 cadastros"), o cliente vê feito/combinado,
 * e o que ficou devendo no contrato anterior trava a renovação até ser entregue ou acordado por escrito.
 */
const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

export type Periodo = "mes" | "contrato";
export interface Entregavel { titulo: string; quantidade: number; periodo: Periodo }

const NUM: Record<string, number> = { um: 1, uma: 1, dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5, seis: 6, sete: 7, oito: 8, nove: 9, dez: 10, doze: 12, quinze: 15, vinte: 20, trinta: 30 };
const PERIODO = /\s*(\(?\s*(por|ao|no|a cada|cada|todo|toda)\s+(mes|semana)\s*\)?|\/\s*(mes|semana)|\b(mensal|mensais|semanal|semanais)\b)\s*/;

/** Uma linha do contrato ("4 reuniões por mês", "Pesquisa de mercado", "10x cadastros") → item com quantidade e período. */
export function lerEntregavel(linha: string): Entregavel {
  const limpa = linha.replace(/\s+/g, " ").trim().replace(/^[-•*]\s*/, "");
  const n = norm(limpa);
  const m = n.match(/^(\d{1,4}|um|uma|dois|duas|tres|quatro|cinco|seis|sete|oito|nove|dez|doze|quinze|vinte|trinta)\s*x?\s+/);
  let quantidade = m ? Number(m[1]) || NUM[m[1]!]! : 1;
  const per = n.match(PERIODO);
  const semanal = !!per && /semana/.test(per[0]);
  if (semanal) quantidade *= 4; // ponytail: semana = 4 por mês; o contrato que pedir 5 escreve "5 por mês"
  // tira número e período do título, preservando acentos e maiúsculas do original
  let titulo = m ? limpa.slice(m[0].length) : limpa;
  if (per) { const i = norm(titulo).search(PERIODO); if (i >= 0) titulo = (titulo.slice(0, i) + " " + titulo.slice(i + per[0].length)).trim(); }
  titulo = titulo.replace(/\s+/g, " ").replace(/[.,;:]$/, "").trim() || limpa;
  return { titulo: titulo.charAt(0).toUpperCase() + titulo.slice(1), quantidade: Math.max(1, quantidade), periodo: per ? "mes" : "contrato" };
}

/** Reunião é contada pela agenda (reunioes_por_mes do contrato), não pela lista. */
export const ehReuniao = (titulo: string) => /\breuni|\bencontro|\bcall\b|\bmentoria(s)? (ao vivo|semanal|mensal)/.test(norm(titulo));

/** Meses começados entre o início e a data (o mês do início conta inteiro). */
export function mesesDecorridos(inicio: string, ate: string): number {
  const [y1, m1] = inicio.slice(0, 7).split("-").map(Number), [y2, m2] = ate.slice(0, 7).split("-").map(Number);
  return Math.max(0, (y2! - y1!) * 12 + (m2! - m1!) + 1);
}

/** Quanto deveria estar entregue até hoje (o contrato inteiro, se já acabou). */
export function devido(e: Entregavel, inicio: string, fim: string, hoje: string): number {
  return e.periodo === "contrato" ? e.quantidade : e.quantidade * mesesDecorridos(inicio, hoje < fim ? hoje : fim);
}

/** O que ficou faltando (trava a renovação). */
export function pendencias(itens: (Entregavel & { feito_total: number })[], inicio: string, fim: string, hoje: string) {
  return itens.map((i) => ({ titulo: i.titulo, faltam: devido(i, inicio, fim, hoje) - i.feito_total })).filter((p) => p.faltam > 0);
}

/** Faltam entregas do mês e o mês acaba em até 7 dias → aviso. */
export function alertaDoMes(itens: (Entregavel & { feito_mes: number })[], hoje: string): { faltam: number; dias: number; itens: string[] } | null {
  const [y, m, d] = hoje.split("-").map(Number);
  const dias = new Date(Date.UTC(y!, m!, 0)).getUTCDate() - d!;
  const devendo = itens.filter((i) => i.periodo === "mes" && i.feito_mes < i.quantidade);
  if (dias > 7 || !devendo.length) return null;
  return { faltam: devendo.reduce((s, i) => s + i.quantidade - i.feito_mes, 0), dias, itens: devendo.map((i) => i.titulo) };
}

/** Promessa que não se pode vender (vira dívida do CS): garantia de vendas, resultado ou faturamento. */
export const promessaProibida = (texto: string) => /garant\w*\s+(de\s+|das?\s+|dos?\s+)?(vendas?|resultados?|faturamento|lucro|retorno|roi)\b|\b(vendas?|resultados?|faturamento)\s+garantid/.test(norm(texto));

/** PR-03: cadastro, preço, promoção e imagem passam pelo checklist e por uma 2ª pessoa antes de valer como entregue. */
export const ehPublicacao = (titulo: string) => /cadastr|anuncio|preco|precific|promoc|imagem|imagens|foto|kit/.test(norm(titulo));
export const CHECK_PUBLICACAO = [
  "SKU e variação iguais à planilha do cliente",
  "Dado fiscal (NCM, origem, EAN) conferido",
  "Categoria certa",
  "Preço e promoção conferidos com a margem do cliente",
  "Imagem feita por IA aprovada pelo cliente",
  "Nitidez testada no app",
] as const;
