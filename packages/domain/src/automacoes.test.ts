import { describe, expect, it } from "vitest";
import { dentroDaJanela, interpretarResposta, preencher } from "./automacoes.ts";

describe("automações", () => {
  it("preenche variáveis e limpa linhas vazias", () => {
    expect(preencher("Oi {{cliente}}!\n{{vazio}}\n\n\nLink: {{link}}", { cliente: "Ana", link: "x" })).toBe("Oi Ana!\n\nLink: x");
  });
  it("janela 08–20 SP: 22h vai para 08h do dia seguinte, 14h fica", () => {
    expect(dentroDaJanela(new Date("2026-03-09T22:30:00-03:00")).toISOString()).toBe(new Date("2026-03-10T08:00:00-03:00").toISOString());
    expect(dentroDaJanela(new Date("2026-03-09T14:00:00-03:00")).toISOString()).toBe(new Date("2026-03-09T14:00:00-03:00").toISOString());
  });
  it("lê respostas", () => {
    expect(interpretarResposta("Sim, confirmado!")).toBe("confirmar");
    expect(interpretarResposta("dá pra remarcar?")).toBe("remarcar");
    expect(interpretarResposta("vou precisar cancelar")).toBe("cancelar");
    expect(interpretarResposta("bom dia")).toBeNull();
  });
});
