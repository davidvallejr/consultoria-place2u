import { describe, expect, it } from "vitest";
import { CIDADES, ceuDe, lerPrevisao } from "./clima.ts";
const agora = new Date("2026-12-13T15:20:00Z");
const s = (h: number, t: number, c: string) => ({ time: `2026-12-13T${String(h).padStart(2, "0")}:00:00Z`, data: { instant: { details: { air_temperature: t } }, next_1_hours: { summary: { symbol_code: c } } } });
describe("previsão do dia", () => {
  it("lê agora, máxima, mínima e a hora em que começa a chover", () => {
    expect(lerPrevisao({ properties: { timeseries: [s(15, 27.4, "partlycloudy_day"), s(17, 30.2, "fair_day"), s(19, 24, "lightrainshowers_day"), s(20, 22.6, "rainandthunder")] } }, agora)).toEqual({ ceu: "nuvens", texto: "sol entre nuvens", agora: 27, min: 23, max: 30, chuva_as: "16h" });
  });
  it("resposta estranha ou velha não vira previsão", () => {
    for (const x of [null, {}, { properties: { timeseries: [] } }, { properties: { timeseries: [s(1, 20, "cloudy")] } }]) expect(lerPrevisao(x, agora)).toBeNull();
  });
  it("símbolos e cidades", () => {
    expect([ceuDe("clearsky_night"), ceuDe("cloudy"), ceuDe("fog"), ceuDe("heavyrainandthunder"), ceuDe("rain")]).toEqual(["limpo", "nublado", "neblina", "tempestade", "chuva"]);
    expect(new Set(CIDADES.map((c) => c.id)).size).toBe(CIDADES.length);
  });
});
