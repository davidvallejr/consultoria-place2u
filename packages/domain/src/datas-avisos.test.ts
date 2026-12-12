import { describe, expect, it } from "vitest";
import { avisosAntes, avisosPorDia } from "./datas.ts";
const d = (titulo: string, tipo: string, data: string, mais: object = {}) => ({ titulo, tipo, data, alcance: "empresa" as const, ...mais });
describe("avisos antecipados no calendário", () => {
  it("90, 60, 30, 20 e 15 dias antes; virada de ano e mês certos", () => {
    const m = avisosPorDia([d("Dia do Consumidor", "campanha", "2027-03-15")], "2026-12-01", "2027-03-31");
    expect([...m].map(([dia, a]) => [dia, a[0]!.faltam])).toEqual([["2026-12-15", 90], ["2027-01-14", 60], ["2027-02-13", 30], ["2027-02-23", 20], ["2027-02-28", 15]]);
  });
  it("feriado que não vende avisa só uma vez; o que vende avisa sempre; mensal, equipe e pessoal não avisam", () => {
    expect(avisosAntes(d("Tiradentes", "feriado", ""))).toEqual([15]);
    expect(avisosAntes(d("Dia das Crianças", "feriado", ""))).toHaveLength(5);
    expect(avisosAntes(d("Fechamento", "evento", "", { recorrente: "mensal" }))).toEqual([]);
    expect(avisosAntes({ ...d("Médico", "medico", ""), alcance: "pessoal" })).toEqual([]);
  });
  it("respeita o período e põe o evento mais perto primeiro", () => {
    const m = avisosPorDia([d("Longe", "evento", "2027-03-31"), d("Perto", "evento", "2027-01-15")], "2026-12-31", "2026-12-31");
    expect([...m.keys()]).toEqual(["2026-12-31"]);
    expect(m.get("2026-12-31")!.map((a) => `${a.d.titulo} ${a.faltam}`)).toEqual(["Perto 15", "Longe 90"]);
  });
});
