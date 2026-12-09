import { describe, expect, it } from "vitest";
import { d7Vencido, diaDeCobrar, faltam, situacao } from "./implantacao.ts";

describe("implantação D0–D7", () => {
  it("pré-requisitos: aponta o que falta", () => {
    expect(faltam({})).toHaveLength(7);
    expect(faltam({ cnpj: "12.345.678/0001-90", inscricao_estadual: "123", certificado_a1: "vencido", regime: "simples", subconta: true, decisor: "Ana", quem_paga: "Ana" })).toEqual(["Certificado digital A1"]);
    expect(faltam({ cnpj: "123", inscricao_estadual: "isento", certificado_a1: "tem", regime: "mei", subconta: true, decisor: "Ana", quem_paga: "Rui" })).toEqual(["CNPJ"]);
  });
  it("prazos e atrasos por dia", () => {
    const s = situacao({ grupo: true }, "2026-12-01", "2026-12-04"); // D3
    expect(s.dia).toBe(3);
    expect(s.passos.find((p) => p.chave === "boas_vindas")!.atrasado).toBe(true);
    expect(s.passos.find((p) => p.chave === "kickoff")!.atrasado).toBe(false); // vence hoje
    expect(s.passos.find((p) => p.chave === "kickoff")!.vence).toBe("2026-12-04");
    expect(d7Vencido(s)).toBe(false);
    expect(d7Vencido(situacao({ diagnostico: true }, "2026-12-01", "2026-12-09"))).toBe(true); // falta o plano
  });
  it("cobra o cliente só em D2 e D4, e só se faltar algo", () => {
    expect(diaDeCobrar(2, ["CNPJ"])).toBe("D2");
    expect(diaDeCobrar(3, ["CNPJ"])).toBeNull();
    expect(diaDeCobrar(4, [])).toBeNull();
  });
});
