import { describe, expect, it } from "vitest";
import { TEMAS, detectarTemas, extrairSecoes, sintetizarHeuristico, sugerirProximos, sugerirTemas } from "./temas.ts";

describe("temas da consultoria", () => {
  it("catálogo com 3 níveis e canais ML/SHO/ambos", () => {
    expect(TEMAS.length).toBeGreaterThan(80);
    expect(new Set(TEMAS.map((t) => t.nivel))).toEqual(new Set(["iniciante", "intermediario", "avancado"]));
    expect(new Set(TEMAS.map((t) => t.id)).size).toBe(TEMAS.length);
  });
  it("sugere pelo nível e pelos canais, pulando os já feitos", () => {
    const s = sugerirTemas("intermediario", ["SHO"], { m05: "2026-01-01" }, 4);
    expect(s.every((t) => t.nivel === "intermediario" && (t.canal === null || t.canal === "SHO"))).toBe(true);
    expect(s.find((t) => t.id === "m05")).toBeUndefined();
  });
  it("detecta temas na fala pelo nível (ads → Mercado Ads fundamentos para intermediário ML)", () => {
    const t = detectarTemas("Vamos ligar o Mercado Ads e olhar o ACOS; a reputação caiu por atraso.", "intermediario", ["ML"]);
    expect(t.map((x) => x.id)).toContain("m07");
    expect(t.map((x) => x.id)).toContain("m13");
  });
  it("síntese sem IA lê um resumo estruturado", () => {
    const texto = "Resumo:\nRevisamos os anúncios principais e o preço do kit.\nLição de casa:\n- Subir fotos novas dos 10 anúncios\n- Cadastrar o kit com 3 unidades\nPróximos passos:\n- Montar a campanha de Mercado Ads\nPontos de atenção:\n- Reputação amarela por atraso de envio";
    const s = sintetizarHeuristico(texto, "intermediario", ["ML"]);
    expect(s.licao_de_casa).toHaveLength(2);
    expect(s.proximos_passos[0]).toMatch(/Mercado Ads/);
    expect(s.pontos_atencao[0]).toMatch(/Reputação/);
    expect(s.temas_abordados).toContain("m18");
    expect(s.temas_proxima.length).toBeGreaterThan(0);
    expect(s.onde_paramos.length).toBeGreaterThan(10);
    expect(extrairSecoes(texto).estruturado).toBe(true);
  });
  it("próximos: combinado vem antes do próximo do nível", () => {
    const p = sugerirProximos("iniciante", ["ML"], {}, ["Vamos montar a campanha de ads"], [], []);
    expect(p[0].motivo).toMatch(/^Combinado/);
  });
});
