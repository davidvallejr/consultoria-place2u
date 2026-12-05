import { describe, expect, it } from "vitest";
import { FASES, TREINOS_PADRAO, faixaFaturamento, faseDoContrato, normalizarNicho, regiaoDe, treinoServe } from "./treinos.ts";

describe("biblioteca de treinos", () => {
  it("ids únicos, passos e frente em todos", () => {
    const ids = new Set<string>();
    for (const t of TREINOS_PADRAO) { expect(ids.has(t.id), t.id).toBe(false); ids.add(t.id); expect(t.passos.length).toBeGreaterThan(0); expect(t.frente).toBeTruthy(); expect(t.prazo_dias).toBeGreaterThan(0); }
    expect(TREINOS_PADRAO.length).toBeGreaterThan(140);
    for (const t of TREINOS_PADRAO) if (t.fase) expect(FASES.some((f) => f.id === t.fase), `${t.id}: fase ${t.fase}`).toBe(true);
  });
  it("faixa de faturamento e região", () => {
    expect(faixaFaturamento(0)).toBe("zero"); expect(faixaFaturamento(9_999)).toBe("ate_10k"); expect(faixaFaturamento(50_000)).toBe("50k_200k"); expect(faixaFaturamento(600_000)).toBe("acima_200k"); expect(faixaFaturamento(null)).toBeNull();
    expect(regiaoDe("sc")).toBe("SUL"); expect(regiaoDe("BA")).toBe("NORDESTE"); expect(regiaoDe(null)).toBeNull();
  });
  it("nicho livre do Notion/CRM vira nicho canônico", () => {
    expect(normalizarNicho("Eletrônicos Smartwatch")).toBe("Eletrônicos e Celulares");
    expect(normalizarNicho("Moda Intima/ Moda Infantil")).toBe("Moda Íntima");
    expect(normalizarNicho("Capas de Porca de Roda de Caminhão")).toBe("Automotivo");
    expect(normalizarNicho("Acessorios Roçadeiras e motosserras e produtos Hidráulicos")).toBe("Material de Construção");
    expect(normalizarNicho("Multinicho")).toBe("Multinicho"); expect(normalizarNicho("Não informado")).toBe("Multinicho"); expect(normalizarNicho(null)).toBeNull();
  });
  it("treino serve pelo perfil: nicho, UF/região, faixa e canal", () => {
    const sul = { nicho: "MDF", uf: "SC", faturamento_medio: 20_000, canais: ["ML"] };
    expect(treinoServe({ ufs: ["SUL", "NORDESTE"], faixas: ["10k_50k"], canal: "ML" }, sul)).toBe(true);
    expect(treinoServe({ ufs: ["SP"] }, sul)).toBe(false);
    expect(treinoServe({ nichos: ["Móveis e MDF"] }, sul)).toBe(true);
    expect(treinoServe({ nichos: ["Pet"] }, sul)).toBe(false);
    expect(treinoServe({ faixas: ["zero"] }, sul)).toBe(false);
    expect(treinoServe({ canal: "SHO" }, sul)).toBe(false);
    expect(treinoServe({}, { nicho: null, uf: null })).toBe(true); // sem segmentação = todos
    expect(treinoServe({ faixas: ["zero"] }, { faturamento_medio: null })).toBe(false); // sem faturamento informado não entra em treino por faixa
  });
  it("fase pelo tempo de contrato", () => {
    expect(faseDoContrato("2026-12-04", "2026-12-04")).toBe("kickoff"); expect(faseDoContrato("2026-12-01", "2026-12-04")).toBe("implantacao");
    expect(faseDoContrato("2026-11-10", "2026-12-04")).toBe("mes1"); expect(faseDoContrato("2026-10-20", "2026-12-04")).toBe("mes2"); expect(faseDoContrato("2026-06-01", "2026-12-04")).toBe("continuo");
  });
});
