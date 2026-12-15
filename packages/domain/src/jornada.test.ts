import { describe, expect, it } from "vitest";
import { aptoCertificado, estadoEtapa, etapaDoItem, etapasLiberadas, horasTxt, resumoJornada, textoCertificado } from "./jornada.ts";

describe("jornada do cliente", () => {
  it("mínimo necessário conta só os obrigatórios", () => {
    const r = resumoJornada([{ obrigatorio: true, cumprido: true, fase: "mes1" }, { obrigatorio: true, cumprido: false, fase: "mes2", titulo: "Ads" }, { obrigatorio: true, cumprido: false, fase: "mes1", titulo: "Fotos" }, { obrigatorio: false, cumprido: false, fase: "mes1" }]);
    expect(r).toEqual({ obrigatorios: 3, cumpridos: 1, faltam: 2, pct: 33, proximo: "Fotos" });
  });
  it("etapa do item e estado das etapas", () => {
    expect(etapaDoItem("mes2", "mes1")).toBe("mes2");
    expect(etapaDoItem("churn", "mes1")).toBe("mes1");
    expect(etapaDoItem(null, "implantacao")).toBe("implantacao");
    expect([estadoEtapa("kickoff", "mes1"), estadoEtapa("mes1", "mes1"), estadoEtapa("mes2", "mes1")]).toEqual(["passada", "atual", "futura"]);
  });
  it("certificado: mínimo cumprido + consultoria no fim", () => {
    const ok = { obrigatorios: 4, faltam: 0 };
    expect(aptoCertificado({ resumo: ok, fim: "2026-12-01", status: "ativo", hoje: "2026-12-07" }).apto).toBe(true);
    expect(aptoCertificado({ resumo: ok, fim: "2027-02-01", status: "ativo", hoje: "2026-12-07" }).motivo).toContain("01/02/2027");
    expect(aptoCertificado({ resumo: ok, fim: "2027-02-01", status: "encerrado", hoje: "2026-12-07" }).apto).toBe(true);
    expect(aptoCertificado({ resumo: { obrigatorios: 4, faltam: 1 }, fim: "2026-12-01", status: "encerrado", hoje: "2026-12-07" }).motivo).toContain("Faltam 1");
  });
  it("texto do certificado", () => {
    expect(textoCertificado("{CLIENTE} · {EMPRESA} · {NAO_EXISTE}", { CLIENTE: "Geraldo", EMPRESA: "Bonde" })).toBe("Geraldo · Bonde · {NAO_EXISTE}");
    expect(horasTxt(5400)).toBe("1 h 30 min"); expect(horasTxt(600)).toBe("10 min");
  });
});

import { statusConsumo } from "./jornada.ts";
describe("relatório de consumo", () => {
  it("quatro estados", () => {
    expect(statusConsumo({ aberto: false, pct: null, n_videos: 1, concluido: false })).toBe("nao_abriu");
    expect(statusConsumo({ aberto: true, pct: 0, n_videos: 1, concluido: false })).toBe("abriu");
    expect(statusConsumo({ aberto: true, pct: 13, n_videos: 1, concluido: false })).toBe("assistindo");
    expect(statusConsumo({ aberto: true, pct: 90, n_videos: 1, concluido: true })).toBe("concluido");
  });
});

describe("cursos por etapa", () => {
  const ob = (cumprido: boolean) => ({ obrigatorio: true, cumprido });
  it("começo: só a primeira etapa, a próxima abre pela data", () => expect(etapasLiberadas([], "kickoff")).toEqual({ liberadas: ["kickoff"], proxima: { id: "implantacao", label: "Implantação", faltam: 0 } }));
  it("tarefa obrigatória pendente segura a etapa seguinte, mesmo com a data passada", () =>
    expect(etapasLiberadas([{ id: "kickoff", itens: [ob(true)] }, { id: "implantacao", itens: [ob(false), ob(false), { obrigatorio: false, cumprido: false }] }], "continuo"))
      .toEqual({ liberadas: ["kickoff", "implantacao"], proxima: { id: "mes1", label: "Mês 1", faltam: 2 } }));
  it("entregou tudo: abre antes da data", () => expect(etapasLiberadas([{ id: "kickoff", itens: [ob(true)] }], "kickoff").liberadas).toEqual(["kickoff", "implantacao"]));
  it("tudo entregue e tempo passado: todas abertas", () => expect(etapasLiberadas([{ id: "mes1", itens: [ob(true)] }], "continuo")).toEqual({ liberadas: ["kickoff", "implantacao", "mes1", "mes2", "continuo"], proxima: null }));
});
describe("cursos por etapa: etapa vazia", () => {
  it("etapa anterior sem obrigatório não adianta a seguinte", () => expect(etapasLiberadas([{ id: "kickoff", itens: [{ obrigatorio: true, cumprido: true }] }], "implantacao").liberadas).toEqual(["kickoff", "implantacao"]));
});
