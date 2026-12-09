import { describe, expect, it } from "vitest";
import { alertaDoMes, devido, ehPublicacao, ehReuniao, lerEntregavel, mesesDecorridos, pendencias, promessaProibida } from "./entregaveis.ts";

describe("entregáveis do contrato", () => {
  it("lê a linha do contrato", () => {
    expect(lerEntregavel("4 reuniões por mês")).toEqual({ titulo: "Reuniões", quantidade: 4, periodo: "mes" });
    expect(lerEntregavel("1 pesquisa de mercado")).toEqual({ titulo: "Pesquisa de mercado", quantidade: 1, periodo: "contrato" });
    expect(lerEntregavel("10 cadastros")).toEqual({ titulo: "Cadastros", quantidade: 10, periodo: "contrato" });
    expect(lerEntregavel("Plano de ação mensal")).toEqual({ titulo: "Plano de ação", quantidade: 1, periodo: "mes" });
    expect(lerEntregavel("- Diagnóstico da conta")).toEqual({ titulo: "Diagnóstico da conta", quantidade: 1, periodo: "contrato" });
    expect(lerEntregavel("1 reunião semanal")).toMatchObject({ quantidade: 4, periodo: "mes" });
    expect(lerEntregavel("duas otimizações / mês")).toEqual({ titulo: "Otimizações", quantidade: 2, periodo: "mes" });
    expect(ehReuniao("Reuniões")).toBe(true);
    expect(ehReuniao("Pesquisa de mercado")).toBe(false);
  });
  it("devido, pendências e aviso do mês", () => {
    expect(mesesDecorridos("2026-10-15", "2026-12-09")).toBe(3);
    const plano = { titulo: "Plano de ação", quantidade: 1, periodo: "mes" as const };
    const pesquisa = { titulo: "Pesquisa de mercado", quantidade: 1, periodo: "contrato" as const };
    expect(devido(plano, "2026-10-15", "2027-01-14", "2026-12-09")).toBe(3);
    expect(devido(plano, "2026-07-01", "2026-09-30", "2026-12-09")).toBe(3); // contrato acabou: conta até o fim
    expect(pendencias([{ ...plano, feito_total: 2 }, { ...pesquisa, feito_total: 1 }], "2026-10-15", "2027-01-14", "2026-12-09")).toEqual([{ titulo: "Plano de ação", faltam: 1 }]);
    expect(alertaDoMes([{ ...plano, feito_mes: 0 }], "2026-12-26")).toEqual({ faltam: 1, dias: 5, itens: ["Plano de ação"] });
    expect(alertaDoMes([{ ...plano, feito_mes: 0 }], "2026-12-09")).toBeNull();
    expect(alertaDoMes([{ ...plano, feito_mes: 1 }], "2026-12-30")).toBeNull();
  });
  it("garantia de vendas não se vende", () => {
    expect(promessaProibida("Assessoria com garantia de vendas em 30 dias")).toBe(true);
    expect(promessaProibida("Resultado garantido")).toBe(true);
    expect(promessaProibida("Garantia de 7 dias para cancelar")).toBe(false);
  });
});

describe("publicação com dupla checagem (PR-03)", () => {
  it("cadastro, preço e imagem pedem checklist; reunião e plano não", () => {
    expect(ehPublicacao("Cadastro de anúncios")).toBe(true);
    expect(ehPublicacao("Revisão de preços")).toBe(true);
    expect(ehPublicacao("Plano de ação")).toBe(false);
  });
});

