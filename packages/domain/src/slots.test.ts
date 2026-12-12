import { describe, expect, it } from "vitest";
import { horaSP, slotsLivres } from "./slots.ts";

// 2026-03-09 é segunda-feira
const SEG = "2026-03-09";
const janelas = { seg: [{ ini: "09:00", fim: "12:00", tipos: ["reuniao_cliente" as const, "gravacao" as const] }] };

describe("slotsLivres", () => {
  it("janela seg 09–12, ocupado 10:00–10:30, duração 60 → 09:00–10:00 e 11:00–12:00", () => {
    const r = slotsLivres({ janelas, tipo: "reuniao_cliente", duracaoMin: 60, de: SEG, ate: SEG, agora: horaSP("2026-03-01", "08:00"),
      ocupados: [{ inicio: horaSP(SEG, "10:00"), fim: horaSP(SEG, "10:30") }] });
    expect(r).toEqual([
      { inicio: horaSP(SEG, "09:00"), fim: horaSP(SEG, "10:00") },
      { inicio: horaSP(SEG, "11:00"), fim: horaSP(SEG, "12:00") },
    ]);
  });
  it("gravação não tem buffer: 10:30–11:30 cabe", () => {
    const r = slotsLivres({ janelas, tipo: "gravacao", duracaoMin: 60, de: SEG, ate: SEG, agora: horaSP("2026-03-01", "08:00"),
      ocupados: [{ inicio: horaSP(SEG, "10:00"), fim: horaSP(SEG, "10:30") }] });
    expect(r.map((x) => x.inicio)).toContain(horaSP(SEG, "10:30"));
  });
  it("respeita a antecedência mínima e o tipo da janela", () => {
    expect(slotsLivres({ janelas, tipo: "reuniao_cliente", duracaoMin: 60, de: SEG, ate: SEG, agora: horaSP(SEG, "08:30"), ocupados: [] })).toEqual([]);
    expect(slotsLivres({ janelas, tipo: "assessoria", duracaoMin: 60, de: SEG, ate: SEG, agora: horaSP("2026-03-01", "08:00"), ocupados: [] })).toEqual([]);
    // terça não tem janela
    expect(slotsLivres({ janelas, tipo: "reuniao_cliente", duracaoMin: 60, de: "2026-03-10", ate: "2026-03-10", agora: horaSP("2026-03-01", "08:00"), ocupados: [] })).toEqual([]);
  });
  it("feriado fecha o dia inteiro e não mexe nos outros", () => {
    const base = { janelas, tipo: "reuniao_cliente" as const, duracaoMin: 60, de: SEG, ate: "2026-03-16", agora: horaSP("2026-03-01", "08:00"), ocupados: [] };
    const r = slotsLivres({ ...base, feriados: [SEG] });
    expect(r.length).toBeGreaterThan(0);
    expect(r.length).toBe(slotsLivres(base).length / 2);
    expect(r.every((s) => s.inicio >= horaSP("2026-03-16", "00:00"))).toBe(true);
  });
});
