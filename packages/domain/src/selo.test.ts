// os mesmos casos de testes/regras.test.js do repositório metodo-selo
import { describe, expect, it } from "vitest";
import { etapa, prazo, reabrir, textoReabertura, uteis, type Caso, type Ficha } from "./selo.ts";

const hoje = "2027-02-01", dia = (n: number) => new Date(Date.parse(`${hoje}T12:00:00Z`) + n * 864e5).toISOString().slice(0, 10);
const S: Ficha = { fato: "3 vendas", cont: "pausado", avisou: true };
const E: Ficha = { ...S, pqs: "a\nb\nc", causa: "SKU repetido", marca: "Fato", prova: "link", t1: true, t2: true, t3: true };
const L: Ficha = { ...E, corr: "ok", iguais: "0", trava: "campo único", forca: "Bloqueia", teste: "ok" };
const O: Ficha = { ...L, data: dia(-31), num: "0", d7: true, d15: true, d30: true };
const caso = (ficha: Ficha, x: Partial<Caso> = {}): Caso => ({ ficha, ocorrencias: 1, quebras: 0, inicio: "2026-12-18", conta: "Loja Exemplo", ...x });
const est = (c: Caso) => etapa(c, hoje).estado;

describe("S.E.L.O.", () => {
  it("cada etapa só avança com prova", () => {
    expect(est(caso({}, { conta: "" }))).toBe("Aberto");
    expect(est(caso({}))).toBe("Aberto");
    expect(est(caso(S))).toBe("Contido, sem causa provada");
    expect(est(caso(E))).toBe("Causa provada, sem trava");
    expect(est(caso(L))).toBe("Lacrado, em observação");
    expect(est(caso(O))).toBe("Selado");
  });
  it("barra culpa, hipótese, memória e selo antes de 30 dias", () => {
    expect(est(caso({ ...E, causa: "falta de atenção" }))).toBe("Contido, sem causa provada");
    expect(est(caso({ ...E, marca: "Hipótese" }))).toBe("Contido, sem causa provada");
    expect(est(caso({ ...L, forca: "x" }))).toBe("Causa provada, sem trava");
    expect(est(caso({ ...O, data: dia(-10) }))).toBe("Lacrado, em observação");
  });
  it("problema que volta exige mais", () => {
    expect(est(caso(L, { ocorrencias: 2 }))).toBe("Contido, sem causa provada");
    expect(est(caso({ ...L, volta: "não testamos", forca: "Avisa antes" }, { ocorrencias: 2 }))).toBe("Lacrado, em observação");
    expect(est(caso({ ...L, volta: "não testamos", forca: "Avisa antes" }, { ocorrencias: 2, quebras: 1 }))).toBe("Causa provada, sem trava");
  });
  it("reabrir volta para a causa e guarda o que falhou", () => {
    expect(est(caso(reabrir(O)))).toBe("Contido, sem causa provada");
    expect(textoReabertura(O, "Lacre quebrado.")).toMatch(/SKU repetido.*campo único/);
  });
  it("prazos pulam o fim de semana e seguem os dias 7, 15 e 30", () => {
    const p = (c: Caso) => prazo(c, hoje);
    expect(uteis("2026-12-18", 1)).toBe("2026-12-21");
    expect(p(caso({}))).toBe("2026-12-18");
    expect(p(caso(S))).toBe("2026-12-22");
    expect(p(caso(E))).toBe("2026-12-25");
    expect(p(caso({ ...L, data: "2026-12-01", d7: true }))).toBe("2026-12-16");
    expect(p(caso(O))).toBeNull();
  });
});
