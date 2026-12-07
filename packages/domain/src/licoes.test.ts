import { describe, expect, it } from "vitest";
import { licoesParaLembrar, listaLicoes } from "./automacoes.ts";

const t = (id: string, prazo: string | null, o: Partial<{ status: string; responsavel: string }> = {}) => ({ id, titulo: `T${id}`, prazo, status: "aberta", responsavel: "cliente", ...o });
describe("deveres de casa no WhatsApp", () => {
  it("lembra só do cliente, aberto, vencendo em até 2 dias ou atrasado", () => {
    const ts = [t("1", "2026-12-01"), t("2", "2026-12-09"), t("3", "2026-12-10"), t("4", null), t("5", "2026-12-08", { status: "feita" }), t("6", "2026-12-08", { responsavel: "especialista" })];
    expect(licoesParaLembrar(ts, "2026-12-07").map((x) => x.id)).toEqual(["1", "2"]);
  });
  it("lista com prazo, atraso e link", () => {
    expect(listaLicoes([t("1", "2026-12-01"), t("2", "2026-12-09")], (id) => `L/${id}`, "2026-12-07")).toBe("1. T1 (atrasado desde 01/12)\n   L/1\n2. T2 (até 09/12)\n   L/2");
  });
});
