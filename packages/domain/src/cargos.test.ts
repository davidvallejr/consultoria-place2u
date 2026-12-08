import { describe, expect, it } from "vitest";
import { CARGOS, funcaoDoCargo } from "./slots.ts";

describe("funcaoDoCargo", () => {
  it("só Consultor atende cliente; os demais cargos ficam como especialista", () => {
    expect(funcaoDoCargo("Consultor")).toBe("consultor");
    expect(funcaoDoCargo("Consultor Especialista")).toBe("consultor"); // cargo antigo do CRM
    for (const c of CARGOS.filter((x) => x !== "Consultor")) expect(funcaoDoCargo(c)).toBe("especialista");
  });
  it("tem os cargos da equipe", () => {
    expect(CARGOS).toEqual(expect.arrayContaining(["Diretor", "Head", "Supervisor técnico", "Financeiro", "Administrativo", "RH", "Marketing"]));
  });
});
