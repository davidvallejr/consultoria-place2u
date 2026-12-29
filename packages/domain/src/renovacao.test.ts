import { describe, expect, it } from "vitest";
import { marcoDe, oferta, prazoTxt, textoAviso } from "./renovacao.ts";

describe("renovação", () => {
  it("prazos: 60 preparar, 30 conversar, 15 decidir, vencido só depois do fim", () => {
    const h = "2026-12-23";
    expect([["2027-02-22", null], ["2027-02-21", "preparar"], ["2027-01-23", "preparar"], ["2027-01-22", "conversar"], ["2027-01-08", "conversar"], ["2027-01-07", "decidir"], [h, "decidir"], ["2026-12-22", "vencido"]].map(([f]) => marcoDe(f as string, h)))
      .toEqual([null, "preparar", "preparar", "conversar", "conversar", "decidir", "decidir", "vencido"]);
    expect([prazoTxt(-1), prazoTxt(0), prazoTxt(1), prazoTxt(20)]).toEqual(["venceu há 1 dia", "termina hoje", "termina em 1 dia", "termina em 20 dias"]);
  });
  it("benefício com custo só é oferecido depois de aprovado", () => {
    expect(oferta({ tem_custo: false, decisao: null })).toBe("livre");
    expect((["aberta", "revisao", null, "aprovada", "modificada", "rejeitada"] as const).map((decisao) => oferta({ tem_custo: true, decisao }))).toEqual(["esperando", "esperando", "esperando", "aprovado", "aprovado", "negado"]);
  });
  it("um aviso por pessoa, o mais urgente primeiro, e pede o registro que falta", () => {
    const a = { cliente: "Loja A", marco: "preparar" as const, dias: 50, registros: 0 }, b = { cliente: "Loja B", marco: "decidir" as const, dias: 9, registros: 2 };
    expect(textoAviso([a]).titulo).toBe("Renovação: Loja A termina em 50 dias");
    expect(textoAviso([a]).texto).toMatch(/Nada registrado/);
    expect(textoAviso([a, b])).toEqual({ titulo: "Renovação: 2 contratos pedem ação", texto: "Loja B termina em 9 dias; Loja A termina em 50 dias. 1 sem nada registrado na ficha." });
  });
});
