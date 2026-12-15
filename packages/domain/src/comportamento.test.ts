import { describe, expect, it } from "vitest";
import { ler, type Conta, type Medidas } from "./comportamento.ts";
const c = (de: number, total: number): Conta => ({ de, total }), zero = (): [Conta, Conta] => [c(0, 0), c(0, 0)];
const vazio: Medidas = { encontros: zero(), tarefas: zero(), aulas: zero(), mensagens: zero(), notas: zero(), nossas_atrasadas: 0, sem_resposta: 0, tem_meta: true, declarado: [] };

describe("comportamento do cliente", () => {
  it("sem dado é não avaliado, nunca nota baixa", () => {
    const l = ler(vazio); expect(l.indicadores.every((i) => i.agora === null && i.mudou === null)).toBe(true); expect(l).toMatchObject({ principal: null, confianca: "indeterminada" });
  });
  it("compara com ele mesmo: execução baixa, mas igual à de sempre, não é mudança", () => {
    expect(ler({ ...vazio, tarefas: [c(1, 4), c(1, 4)] }).principal).toBeNull();
    expect(ler({ ...vazio, tarefas: [c(1, 4), c(4, 4)] }).observado[0]).toContain("Execução caiu: 4 de 4");
  });
  it("uma falta só, sem base, não vira queda", () => expect(ler({ ...vazio, encontros: [c(0, 1), c(2, 2)] }).observado).toEqual([]));
  it("silêncio é fato; a causa fica como possível, com alternativas", () => {
    const l = ler({ ...vazio, mensagens: [c(1, 1), c(8, 8)] }); expect(l.confianca).toBe("possivel"); expect(l.hipoteses.length).toBeGreaterThan(2); expect(l.hipoteses.every((h) => h.confianca === "possivel")).toBe(true);
  });
  it("pendência nossa vem antes da reclamação dele", () => {
    const l = ler({ ...vazio, mensagens: [c(3, 5), c(5, 5)], nossas_atrasadas: 2 }); expect(l.principal).toBe("nossa"); expect(l.hipoteses.map((h) => h.k)).toContain("insatisfeito");
  });
  it("pendência nossa sozinha não vira problema de comportamento do cliente", () => expect(ler({ ...vazio, nossas_atrasadas: 3 }).principal).toBeNull());
  it("só o que ele disse é confirmado", () => expect(ler({ ...vazio, declarado: [{ motivo: "tempo", nota: null, em: "2026-12-01" }] })).toMatchObject({ principal: "tempo", confianca: "confirmada" }));
});
