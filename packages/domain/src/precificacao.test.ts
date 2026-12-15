import { describe, expect, it } from "vitest";
import { ancora, calcular, cenarios, dicas, novaEntrada, precoMinimo, precoParaMeta, subirEDescontar, type Entrada } from "./precificacao.ts";

const sho = (o: Partial<Entrada> = {}): Entrada => ({ ...novaEntrada("SHO"), custo: 30, custo_variavel: 2, nf_pct: 6, ...o });
describe("Shopee (bate com a calculadora de origem)", () => {
  it("preço ideal por margem", () => {
    // a de origem arredonda para o centavo mais perto (57,03 dá 9,99%); aqui sobe o centavo para nunca ficar abaixo da meta
    expect([5, 10, 15, 20].map((m) => precoParaMeta(sho(), m))).toEqual([52.9, 57.04, 61.87, 67.6]);
    const e = sho({ custo: 60, custo_variavel: 3, despesas_pct: 5 }), p = precoParaMeta(e, 5)!;
    expect(p).toBe(118.58); expect(calcular(e, p).taxa_fixa).toBe(20); expect(calcular(e, p).margem_contribuicao).toBeCloseTo(11.86, 1);
  });
  it("CPF com mais de 450 pedidos e destaque somam", () => {
    const r = calcular(sho({ sho: { vendedor: "CPF", mais450: true, destaque: true } }), 100);
    expect(r.extras).toBeCloseTo(3 + 2.5, 5); expect(r.comissao).toBeCloseTo(14, 5);
  });
});
describe("Mercado Livre", () => {
  const ml = (o: Partial<Entrada> = {}): Entrada => ({ ...novaEntrada("ML"), custo: 40, nf_pct: 6, ...o, ml: { ...novaEntrada("ML").ml!, peso_kg: 0.5 } });
  it("preço atual com frete do Mercado Envios", () => {
    const r = calcular(ml(), 100); expect(r.logistica).toBe(15.02); expect(r.lucro).toBeCloseTo(26.98, 5);
  });
  it("abaixo de 79 usa a taxa fixa e bate a meta", () => {
    const p = precoParaMeta(ml())!; expect(p).toBe(69.78); expect(calcular(ml(), p).taxa_fixa).toBe(6.75);
  });
  it("acima de 79 o frete entra na conta (a calculadora antiga errava aqui)", () => {
    const e = ml({ custo: 60 }), p = precoParaMeta(e)!;
    expect(calcular(e, p).lucro_pct).toBeGreaterThanOrEqual(15); expect(calcular(e, p - 0.01).lucro_pct).toBeLessThan(15);
  });
  it("peso acima da última faixa usa a última", () => {
    const e = ml(); e.ml!.peso_kg = 200; expect(calcular(e, 100).logistica).toBe(174.62);
  });
});
describe("Amazon", () => {
  const amz = (o: Partial<Entrada> = {}): Entrada => ({ ...novaEntrada("AMZ"), custo: 40, nf_pct: 6, ...o, amz: { categoria: "demais_categorias", programa: "FBA", peso_kg: 0.5, c: 30, l: 20, a: 5 } });
  it("FBA no preço informado", () => {
    const r = calcular(amz(), 100); expect(r.comissao).toBe(15); expect(r.logistica).toBe(14.45); expect(r.lucro).toBeCloseTo(24.55, 5);
  });
  it("DBA usa o peso real e não tem buraco entre faixas", () => {
    const e = amz(); e.amz!.programa = "DBA"; expect(calcular(e, 100).logistica).toBe(15.7);
    expect(calcular(e, 29.995).logistica).toBe(4.5); expect(calcular(e, 78.995).logistica).toBe(6.75);
  });
  it("comissão mínima", () => { const r = calcular(amz(), 10); expect(r.comissao).toBe(2); });
});
describe("meta, âncora e dicas", () => {
  it("meta impossível devolve null; mínimo é o lucro zero", () => {
    expect(precoParaMeta(sho({ nf_pct: 50, despesas_pct: 40 }), 20)).toBeNull();
    const m = precoMinimo(sho())!; expect(calcular(sho(), m).lucro).toBeGreaterThanOrEqual(0); expect(calcular(sho(), m - 0.01).lucro).toBeLessThan(0);
  });
  it("âncora e subir-e-descontar", () => {
    expect(ancora(80, 20)).toBe(100);
    const s = subirEDescontar(sho(), 100, 25, 20); expect(s.cheio).toBe(125); expect(s.final).toBe(100);
  });
  it("cenários incluem a meta e avisam do degrau", () => {
    expect(cenarios(sho({ meta_pct: 12 })).map((c) => c.meta)).toEqual([5, 10, 12, 15, 20, 25]);
    expect(dicas(sho(), 82).some((d) => d.includes("muda de patamar"))).toBe(true);
  });
});
