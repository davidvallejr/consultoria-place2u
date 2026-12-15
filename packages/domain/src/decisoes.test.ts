import { describe, expect, it } from "vitest";
import { analisarCancelamento, auditar, indicios, MOTIVOS, type Fatos, type Motivo } from "./decisoes.ts";

const bom: Fatos = { inicio: "2026-06-01", fim: "2026-12-01", consultor: "Ana", meta: "R$ 50 mil por mês", objetivo: "Vender mais", encontros: { feitos: 6, faltas: 0, ultimo: "2026-10-20" }, cliente: { feitas: 8, atrasadas: 0 }, nossas: { feitas: 5, atrasadas: 0 },
  faltam: [], vendas: [{ canal: "ML", antes: 10_000, agora: 30_000 }], mensagens: { atrasadas: 0, irritadas: 0 }, nota: { media: 5, quantas: 3 }, cobrancas: { vencidas: 0, a_vencer: 2 } };

describe("central de decisões", () => {
  it("conta saudável não tem indício contra ninguém", () => expect(indicios(bom)).toEqual({}));
  it("o que falta aparece como falta, não como zero", () => {
    const a = auditar({ ...bom, vendas: [], nota: null, cobrancas: null, meta: null, objetivo: null }, "Quero sair.");
    expect(a.filter((x) => x.marca === "ausente")).toHaveLength(5);
    expect(a[0]).toEqual({ marca: "declarado", texto: "Quero sair." });
  });
  it("falha nossa comprovada muda a recomendação, mesmo se o motivo declarado é outro", () => {
    const f = { ...bom, nossas: { feitas: 1, atrasadas: 3 } };
    expect(analisarCancelamento("resultados", "x", f)).toMatchObject({ recomendada: "recuperacao", risco: "alto", prazo_dias: 1 });
    expect(analisarCancelamento("resultados", "x", f).por_que).toContain("A nossa parte vem primeiro");
    expect(analisarCancelamento("resultados", "x", bom)).toMatchObject({ recomendada: "realinhamento", risco: "medio" });
  });
  it("quem decidiu sair só tem um caminho: encerrar, sem insistir, mesmo com falha nossa", () => {
    const a = analisarCancelamento("definitiva", "x", { ...bom, nossas: { feitas: 0, atrasadas: 9 } });
    expect(a.alternativas).toEqual(["encerramento"]); expect(a.recomendada).toBe("encerramento"); expect(a.prazo_dias).toBe(1);
  });
  it("encerrar está sempre entre as opções e toda análise exige aprovação", () => {
    for (const m of Object.keys(MOTIVOS) as Motivo[]) { const a = analisarCancelamento(m, "x", null); expect(a.alternativas).toContain("encerramento"); expect(a.precisa_aprovar).toBe(true); }
  });
  it("motivo declarado que os registros contradizem é avisado", () => expect(analisarCancelamento("resultados", "x", bom).por_que).toContain("vendas maiores"));
});
