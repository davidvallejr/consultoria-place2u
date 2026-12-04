import { describe, expect, it } from "vitest";
import { ocorrencias } from "./rituais.service.ts";

describe("ocorrencias", () => {
  it("semanal: toda segunda nas próximas 2 semanas", () => {
    expect(ocorrencias({ dia_semana: 1, periodicidade: "semanal", semanas_a_frente: 2, criado_em: "2026-03-01" }, "2026-03-03")).toEqual(["2026-03-09", "2026-03-16"]);
  });
  it("mensal: só a primeira segunda do mês", () => {
    expect(ocorrencias({ dia_semana: 1, periodicidade: "mensal", semanas_a_frente: 5, criado_em: "2026-03-01" }, "2026-03-03")).toEqual(["2026-04-06"]);
  });
});
