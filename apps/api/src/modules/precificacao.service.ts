/** Calculadora de preços do cliente: canais pelo contrato, produtos salvos e a planilha para baixar. */
import { z } from "zod";
import { precificacao as P, trilhaAulas as T } from "@place2u/domain";
import { sql } from "../db.ts";
import { AppError, notFound } from "../lib/http.ts";
import { planilha, type Celula } from "../lib/xlsx.ts";

type Row = Record<string, any>;
export const MAX_POR_CLIENTE = 300;

/** Canais da calculadora: os do contrato ativo (produtos e canais). Contrato sem canal definido (ex.: Place Prime) abre os três. */
export async function canaisDoCliente(clienteId: string): Promise<P.Canal[]> {
  const ks = await sql<Row[]>`SELECT produtos, canais FROM contratos WHERE cliente_id = ${clienteId} AND status = 'ativo'`;
  if (!ks.length) return [];
  const achados = new Set<string>();
  for (const k of ks) { for (const c of T.canaisDosProdutos(k.produtos)) achados.add(c); for (const c of (k.canais ?? []) as string[]) achados.add(c); }
  const daqui = P.CANAIS.filter((c) => achados.has(c));
  return daqui.length ? daqui : [...P.CANAIS];
}

const n = (max: number) => z.coerce.number().min(0).max(max).catch(0);
const entradaZ = z.object({
  canal: z.enum(P.CANAIS), nome: z.string().trim().min(1, "Dê um nome ao produto.").max(120),
  custo: n(1e6), custo_variavel: n(1e6), nf_pct: n(60), despesas_pct: n(80), custo_fixo: n(1e6), meta_pct: z.coerce.number().min(0).max(80),
  preco_atual: z.coerce.number().min(0).max(1e6).nullable().optional(),
  sho: z.object({ vendedor: z.enum(["CPF", "CNPJ"]), mais450: z.boolean(), destaque: z.boolean() }).optional(),
  ml: z.object({ tipo: z.enum(["classico", "premium"]), comissao_pct: z.coerce.number().min(0).max(40), envio: z.enum(Object.keys(P.ENVIOS_ML) as [keyof typeof P.ENVIOS_ML]),
    taxa: z.enum(Object.keys(P.TAXA_ML) as [keyof typeof P.TAXA_ML]), reputacao: z.enum(Object.keys(P.REPUTACOES_ML) as [keyof typeof P.REPUTACOES_ML]), pet: z.boolean(), peso_kg: n(500) }).optional(),
  amz: z.object({ categoria: z.string().refine((c) => c in P.CATEGORIAS_AMZ, "Categoria desconhecida."), programa: z.enum(["FBA", "DBA"]), peso_kg: n(500), c: n(1000), l: n(1000), a: n(1000) }).optional(),
}).transform((e) => {
  // o bloco do canal é obrigatório; os dos outros canais são descartados
  const base = P.novaEntrada(e.canal);
  return { ...e, sho: e.canal === "SHO" ? e.sho ?? base.sho : undefined, ml: e.canal === "ML" ? e.ml ?? base.ml : undefined, amz: e.canal === "AMZ" ? e.amz ?? base.amz : undefined } as P.Entrada;
});
export const lerEntrada = (x: unknown) => { const r = entradaZ.safeParse(x); if (!r.success) throw new AppError(422, r.error.issues[0]?.message ?? "Dados inválidos."); return r.data; };

export async function listar(clienteId: string) {
  return sql<Row[]>`SELECT id, canal, nome, entrada, criado_por, atualizado_por, atualizado_em FROM precificacoes WHERE cliente_id = ${clienteId} ORDER BY atualizado_em DESC`;
}
export async function salvar(clienteId: string, corpo: unknown, quem: string, id?: string) {
  const e = lerEntrada(corpo), canais = await canaisDoCliente(clienteId);
  if (!canais.includes(e.canal)) throw new AppError(403, "Este canal não faz parte do seu contrato.");
  if (id) {
    const [r] = await sql<Row[]>`UPDATE precificacoes SET canal = ${e.canal}, nome = ${e.nome}, entrada = ${sql.json(e as never)}, atualizado_por = ${quem}, atualizado_em = now() WHERE id = ${id} AND cliente_id = ${clienteId} RETURNING id`;
    if (!r) throw notFound("Produto não encontrado."); return { id: r.id as string };
  }
  const [{ total }] = await sql<Row[]>`SELECT count(*)::int AS total FROM precificacoes WHERE cliente_id = ${clienteId}`;
  if (total >= MAX_POR_CLIENTE) throw new AppError(422, `Limite de ${MAX_POR_CLIENTE} produtos. Apague os que não usa mais.`);
  const [r] = await sql<Row[]>`INSERT INTO precificacoes (cliente_id, canal, nome, entrada, criado_por, atualizado_por) VALUES (${clienteId}, ${e.canal}, ${e.nome}, ${sql.json(e as never)}, ${quem}, ${quem}) RETURNING id`;
  return { id: r.id as string };
}
export async function apagar(clienteId: string, id: string) {
  const [r] = await sql`DELETE FROM precificacoes WHERE id = ${id} AND cliente_id = ${clienteId} RETURNING 1`;
  if (!r) throw notFound("Produto não encontrado.");
}

/** A planilha de precificação: resumo, cenários por margem, âncora de desconto, detalhe das tarifas e como usar. */
export async function planilhaDoCliente(clienteId: string) {
  const [cl] = await sql<Row[]>`SELECT nome, empresa FROM clientes WHERE id = ${clienteId}`;
  const itens = (await listar(clienteId)).map((i) => { try { return { ...i, e: lerEntrada(i.entrada) }; } catch { return null; } }).filter(Boolean) as (Row & { e: P.Entrada })[];
  const brl = (v: number | null | undefined): Celula => (v === null || v === undefined ? "—" : { v: Math.round(v * 100) / 100, f: "brl" });
  const pc = (v: number | null | undefined): Celula => (v === null || v === undefined ? "—" : { v: Math.round(v * 100) / 100, f: "pct" });
  const h = (xs: string[]): Celula[] => xs.map((v) => ({ v, f: "negrito" as const }));
  const resumo: Celula[][] = [h(["Produto", "Canal", "Custo do produto", "Embalagem e outros", "Imposto", "Despesas", "Custo fixo/un.", "Meta de lucro", "Preço mínimo (sem prejuízo)", "Preço ideal (meta)", "Lucro no ideal", "Lucro % no ideal", "Tarifas do canal no ideal", "Preço atual", "Lucro no atual", "Lucro % no atual"])];
  const cen: Celula[][] = [h(["Produto", "Canal", "Lucro desejado", "Preço de venda", "Tarifas do canal", "Imposto", "Custos do produto", "Despesas e fixos", "Lucro por venda", "Lucro %"])];
  const anc: Celula[][] = [h(["Produto", "Canal", "Preço que você quer receber", "Desconto", "Preço cheio (âncora)", "Lucro por venda no final", "Lucro %"])];
  const det: Celula[][] = [h(["Produto", "Canal", "Preço", "Item", "Valor", "Como foi calculado"])];
  for (const i of itens) {
    const e = i.e, s = P.resumo(e), canal = P.NOME_CANAL[e.canal];
    resumo.push([e.nome, canal, brl(e.custo), brl(e.custo_variavel), pc(e.nf_pct), pc(e.despesas_pct), brl(e.custo_fixo), pc(e.meta_pct), brl(s.minimo), brl(s.ideal), brl(s.resultado?.lucro), pc(s.resultado?.lucro_pct), brl(s.resultado?.tarifas),
      e.preco_atual ? brl(e.preco_atual) : "—", s.atual ? brl(s.atual.lucro) : "—", s.atual ? pc(s.atual.lucro_pct) : "—"]);
    for (const c of P.cenarios(e)) cen.push([e.nome, canal, pc(c.meta), c.resultado ? brl(c.preco) : "inviável", brl(c.resultado?.tarifas), brl(c.resultado?.imposto), c.resultado ? brl(c.resultado.custo + c.resultado.custo_variavel) : "—",
      c.resultado ? brl(c.resultado.despesas + c.resultado.custo_fixo) : "—", brl(c.resultado?.lucro), pc(c.resultado?.lucro_pct)]);
    for (const a of P.tabelaAncora(e)) { const r = P.calcular(e, a.final); anc.push([e.nome, canal, brl(a.final), pc(a.desconto), brl(a.cheio), brl(r.lucro), pc(r.lucro_pct)]); }
    if (s.resultado) for (const l of s.resultado.linhas) det.push([e.nome, canal, brl(s.ideal), l.rotulo, brl(l.valor), l.detalhe ?? ""]);
    if (s.resultado) det.push([e.nome, canal, brl(s.ideal), { v: "Lucro por venda", f: "negrito" }, brl(s.resultado.lucro), `${s.resultado.lucro_pct.toFixed(2).replace(".", ",")}% do preço`]);
  }
  const hoje = new Date().toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });
  const como: Celula[][] = [[{ v: "Planilha de precificação", f: "titulo" }], [`${cl?.empresa || cl?.nome || ""} · gerada em ${hoje}`], [],
    [{ v: "Como ler", f: "negrito" }],
    ["Preço mínimo: abaixo dele cada venda dá prejuízo."],
    ["Preço ideal: o menor preço que entrega o lucro que você pediu, depois de tarifas do canal, imposto, custos e despesas."],
    ["Cenários: o preço para cada lucro desejado. Use para decidir onde brigar por preço e onde ganhar margem."],
    ["Âncora: o preço cheio que, com o desconto, chega no preço ideal. O preço cheio precisa ser um preço que você realmente pratica: aumentar só para dar desconto é propaganda enganosa (Código de Defesa do Consumidor) e as plataformas podem barrar a promoção."],
    [], [{ v: "Tarifas usadas", f: "negrito" }], ...P.CANAIS.map((c) => [`${P.NOME_CANAL[c]}: ${P.VIGENCIA[c]}.`]),
    ["As plataformas mudam tarifas com frequência. Confira no painel do canal antes de mudar preço e fale com o seu consultor se algo não bater."]];
  return planilha([
    { nome: "Resumo", larguras: [30, 14, 14, 14, 10, 10, 12, 12, 18, 16, 14, 12, 16, 12, 14, 12], linhas: resumo },
    { nome: "Cenários", larguras: [30, 14, 14, 14, 14, 12, 16, 16, 14, 10], linhas: cen },
    { nome: "Âncora e desconto", larguras: [30, 14, 22, 10, 20, 20, 10], linhas: anc },
    { nome: "Detalhe das tarifas", larguras: [30, 14, 12, 32, 12, 50], linhas: det },
    { nome: "Como usar", larguras: [120], linhas: como },
  ]);
}

/** resposta de download da planilha, com nome de arquivo e sem cache */
export function planilhaResposta(c: { body: (b: Uint8Array, s: number, h: Record<string, string>) => Response }, b: Buffer) {
  const dia = new Date().toISOString().slice(0, 10);
  return c.body(new Uint8Array(b), 200, { "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "content-disposition": `attachment; filename="precificacao-${dia}.xlsx"`, "cache-control": "no-store" });
}
