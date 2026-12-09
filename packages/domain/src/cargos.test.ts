import { describe, expect, it } from "vitest";
import { CARGOS, funcaoDoCargo } from "./slots.ts";

describe("funcaoDoCargo", () => {
  it("só os consultores atendem cliente; os demais cargos ficam como especialista", () => {
    expect(funcaoDoCargo("Consultor")).toBe("consultor");
    expect(funcaoDoCargo("Consultor Especialista")).toBe("consultor"); // cargo antigo do CRM
    const CONSULTORES = ["Consultor", "Consultor Especialista", "Consultor de consultoria", "Consultor externo"];
    for (const c of CONSULTORES) expect(funcaoDoCargo(c)).toBe("consultor");
    for (const c of CARGOS.filter((x) => !CONSULTORES.includes(x))) expect(funcaoDoCargo(c)).toBe("especialista");
  });
  it("tem os cargos da equipe", () => {
    expect(CARGOS).toEqual(expect.arrayContaining(["Diretor", "Head", "Supervisor técnico", "Financeiro", "Administrativo", "RH", "Marketing"]));
  });
});
