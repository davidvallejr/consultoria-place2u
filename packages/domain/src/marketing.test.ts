import { describe, expect, it } from "vitest";
import { camadas, criaCiclo, duracaoGravacao, esperando, periodoDe, progresso, RITMO_PADRAO } from "./marketing.ts";

describe("marketing", () => {
  it("gravação: preparo + quantidade × ritmo, arredondado de 5 em 5", () => {
    const giovanna = { ...RITMO_PADRAO, curto_min: 2, preparo_min: 5 };
    expect(duracaoGravacao(giovanna, "instagram", 8)).toEqual({ minutos: 25, ritmo: 2 }); // 5 + 16 = 21 → 25
    expect(duracaoGravacao(giovanna, "instagram", 1)!.minutos).toBe(15); // mínimo
    expect(duracaoGravacao(RITMO_PADRAO, "youtube", 2)).toEqual({ minutos: 100, ritmo: 45 });
    expect(duracaoGravacao(RITMO_PADRAO, "youtube", 20)!.minutos).toBe(480);
    expect(duracaoGravacao({ ...RITMO_PADRAO, grava_longo: false }, "youtube", 1)).toBeNull();
  });
  it("dependências: espera o que não está feito, recusa ciclo e ordena em camadas", () => {
    const ts = [{ id: "a", status: "feita", depende: [] }, { id: "b", status: "a_fazer", depende: ["a"] }, { id: "c", status: "a_fazer", depende: ["a", "b"] }];
    const m = new Map(ts.map((t) => [t.id, t]));
    expect(esperando(ts[1]!, m)).toEqual([]);
    expect(esperando(ts[2]!, m)).toEqual(["b"]);
    const arestas = [{ tarefa_id: "b", depende_de: "a" }, { tarefa_id: "c", depende_de: "b" }];
    expect(criaCiclo(arestas, "a", "c")).toBe(true);
    expect(criaCiclo(arestas, "c", "a")).toBe(false);
    expect(camadas(ts)).toEqual([["a"], ["b"], ["c"]]);
  });
  it("projeto só chega a 100% com tudo feito", () => {
    expect(progresso([])).toBe(0);
    expect(progresso([...Array(199).fill({ status: "feita" }), { status: "revisao" }])).toBe(99);
    expect(progresso([{ status: "feita" }])).toBe(100);
  });
  it("período da rotina", () => {
    expect(periodoDe("diaria", "2026-12-17")).toBe("2026-12-17");
    expect(periodoDe("semanal", "2026-12-17")).toBe("2026-12-14");
    expect(periodoDe("semanal", "2026-12-14")).toBe("2026-12-14");
    expect(periodoDe("semanal", "2026-12-20")).toBe("2026-12-14");
    expect(periodoDe("mensal", "2026-12-17")).toBe("2026-12");
  });
});
