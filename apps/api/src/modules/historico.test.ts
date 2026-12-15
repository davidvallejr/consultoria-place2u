import { describe, expect, it } from "vitest";
import { ehHistorico, linhaDoHistorico } from "./historico.service.ts";

const k = { id: "k", cliente_id: "c", especialista_id: "e" };
describe("histórico de reuniões", () => {
  it("entra como realizada, ao meio-dia de Brasília, sem sala e marcada", () => {
    const l = linhaDoHistorico({ contrato_id: "k", data: "2026-10-13", titulo: "1ª reunião", ref: "abc" }, k, "2026-12-15");
    expect(l).toMatchObject({ status: "realizado", sala: null, contrato_id: "k", cliente_id: "c", especialista_id: "e" });
    expect(new Date(l.inicio).toISOString()).toBe("2026-10-13T15:00:00.000Z");
    expect(ehHistorico(l)).toBe(true);
    expect(ehHistorico({ ical_uid: null })).toBe(false);
  });
  it("recusa hoje e o futuro", () => {
    expect(() => linhaDoHistorico({ contrato_id: "k", data: "2026-12-15", titulo: "x", ref: "a" }, k, "2026-12-15")).toThrow();
  });
});
