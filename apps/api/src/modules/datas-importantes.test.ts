import { describe, it, expect } from "vitest";
import { ical as ICS } from "@place2u/domain";
import { ocorrencias, podeGerirDatas } from "./datas-importantes.service.ts";
import { datasImportantesRoutes } from "./datas-importantes.routes.ts";

describe("datas importantes", () => {
  it("data única: entra só se cruza o período (inclusive com 'até')", () => {
    expect(ocorrencias({ data: "2026-11-27", data_fim: null, recorrente: null }, "2026-11-01", "2026-11-30")).toEqual([{ data: "2026-11-27", data_fim: null }]);
    expect(ocorrencias({ data: "2026-10-28", data_fim: "2026-11-02", recorrente: null }, "2026-11-01", "2026-11-30")).toHaveLength(1);
    expect(ocorrencias({ data: "2026-12-01", data_fim: null, recorrente: null }, "2026-11-01", "2026-11-30")).toEqual([]);
  });
  it("anual repete no ano certo (inclusive virando o ano) e nunca antes da data-base", () => {
    expect(ocorrencias({ data: "2026-12-25", data_fim: null, recorrente: "anual" }, "2027-12-01", "2028-01-31")).toEqual([{ data: "2027-12-25", data_fim: null }]);
    expect(ocorrencias({ data: "2026-01-01", data_fim: null, recorrente: "anual" }, "2026-12-01", "2027-02-28")).toEqual([{ data: "2027-01-01", data_fim: null }]);
    expect(ocorrencias({ data: "2027-05-09", data_fim: null, recorrente: "anual" }, "2026-05-01", "2026-05-31")).toEqual([]);
    // dura 3 dias: leva o "até" junto
    expect(ocorrencias({ data: "2026-03-14", data_fim: "2026-03-16", recorrente: "anual" }, "2027-03-01", "2027-03-31")).toEqual([{ data: "2027-03-14", data_fim: "2027-03-16" }]);
  });
  it("mensal pula meses sem o dia (31)", () => {
    const l = ocorrencias({ data: "2026-01-31", data_fim: null, recorrente: "mensal" }, "2026-01-01", "2026-04-30").map((o) => o.data);
    expect(l).toEqual(["2026-01-31", "2026-03-31"]);
  });
  it("quem gere: diretoria, head, líder, especialista; consultor comum não", () => {
    const base = { userId: "u", email: "", nome: "", especialistaId: "e", clienteId: null, sessionId: "s", isAdmin: false, agendaDeTodos: false, setores: [], coordena: [], cargo: "Consultor", lider: false } as any;
    expect(podeGerirDatas({ ...base, papel: "especialista" })).toBe(false);
    expect(podeGerirDatas({ ...base, papel: "head" })).toBe(true);
    expect(podeGerirDatas({ ...base, papel: "especialista", lider: true })).toBe(true);
    expect(podeGerirDatas({ ...base, papel: "especialista", cargo: "Especialista Shopee" })).toBe(true);
    expect(podeGerirDatas({ ...base, papel: "admin", isAdmin: true })).toBe(true);
  });
  it("rotas fixas vêm antes de /:id (senão /calendarios cairia em /:id)", () => {
    const gets = datasImportantesRoutes.routes.filter((r) => r.method === "GET").map((r) => r.path);
    const id = gets.indexOf("/:id");
    for (const p of ["/calendarios", "/discord", "/ical", "/comunicados"]) expect(gets.indexOf(p)).toBeGreaterThanOrEqual(0), expect(gets.indexOf(p)).toBeLessThan(id);
  });
  it("iCal: data de dia inteiro sai como VALUE=DATE e não ocupa horário", () => {
    const t = ICS.gerarIcs({ nome: "x", agora: new Date("2026-12-10T12:00:00Z"), eventos: [{ uid: "data-1@placeprime", inicio: "2026-11-27", fim: "2026-11-28", diaInteiro: true, titulo: "⭐ Black Friday" }] });
    expect(t).toContain("DTSTART;VALUE=DATE:20261127");
    expect(t).toContain("DTEND;VALUE=DATE:20261128");
    expect(t).toContain("TRANSP:TRANSPARENT");
    // e o leitor (com dia inteiro ligado) devolve o mesmo dia
    const lido = ICS.lerOcupados(t, "2026-11-01T00:00:00Z", "2026-12-01T00:00:00Z", { incluirDiaInteiro: true, incluirLivres: true });
    expect(lido).toHaveLength(1);
    expect(lido[0]!.titulo).toBe("⭐ Black Friday");
  });
});

import { pascoa } from "./datas-importantes.service.ts";
it("Páscoa de 2026 a 2030", () => expect([2026, 2027, 2028, 2029, 2030].map(pascoa)).toEqual(["2026-04-05", "2027-03-28", "2028-04-16", "2029-04-01", "2030-04-21"]));
