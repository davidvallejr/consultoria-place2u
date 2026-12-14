import { describe, expect, it } from "vitest";
import { distribuir, escolherConsultor, horarioPermitido, type Candidato } from "./distribuicao.ts";
import { caminhosDrive } from "./drive-pastas.ts";
import { horaSP, type Janelas } from "./slots.ts";

const util: Janelas = Object.fromEntries(["seg", "ter", "qua", "qui", "sex"].map((d) => [d, [{ ini: "08:00", fim: "21:00", tipos: [] }]]));
const c = (id: string, nivel: Candidato["nivel"], extra: Partial<Candidato> = {}): Candidato => ({ id, nome: id, nivel, janelas: util, ocupados: [], no_mes: 0, cota: null, ...extra });
const dia = "2026-12-10"; // quinta
const slot = (h: string, min = 60) => { const i = horaSP(dia, h); return [i, new Date(new Date(i).getTime() + min * 60_000).toISOString()] as const; };

describe("distribuição das consultorias", () => {
  it("contrato novo: nível da vez com vaga, menos carregado primeiro, externo nunca", () => {
    const g = (id: string, nivel: Candidato["nivel"], por_mes = 0, cota: number | null = null, janelas: Janelas | null = util) => ({ id, nome: id, nivel, janelas, por_mes, cota });
    expect(escolherConsultor([g("esp", "especialista"), g("a", "consultoria", 6), g("b", "consultoria", 4)], 2)).toBe("b");
    expect(escolherConsultor([g("esp", "especialista"), g("a", "consultoria", 7, 8)], 2)).toBe("esp");
    expect(escolherConsultor([g("x", "externo"), g("s", null), g("j", "consultoria", 0, null, {})], 2)).toBeNull();
  });
  it("consultor de consultoria tem prioridade em qualquer horário", () => {
    const [i, f] = slot("10:00");
    const r = distribuir([c("esp", "especialista"), c("cons", "consultoria")], i, f);
    expect(r.nivel_da_vez).toBe("consultoria"); expect(r.sugeridos.map((x) => x.id)).toEqual(["cons"]);
  });
  it("especialista e assessoria só antes das 09h ou a partir das 16h", () => {
    expect(horarioPermitido("especialista", ...slot("08:00"))).toBe(true);
    expect(horarioPermitido("especialista", ...slot("08:30"))).toBe(false);
    expect(horarioPermitido("assessoria", ...slot("16:00"))).toBe(true);
    expect(horarioPermitido("assessoria", ...slot("15:30"))).toBe(false);
    expect(horarioPermitido("head", ...slot("11:00"))).toBe(true);
  });
  it("cadência: consultoria cheia → especialista → assessoria → head → analista → externo", () => {
    const [i, f] = slot("17:00");
    const ocupado = [{ inicio: i, fim: f }];
    const pessoas = [c("cons", "consultoria", { ocupados: ocupado }), c("esp", "especialista", { no_mes: 4, cota: 4 }), c("ass", "assessoria"), c("head", "head"), c("ana", "analista")];
    expect(distribuir(pessoas, i, f).nivel_da_vez).toBe("assessoria");
    const [i2, f2] = slot("11:00");
    const r2 = distribuir([c("cons", "consultoria", { ocupados: [{ inicio: i2, fim: f2 }] }), c("esp", "especialista"), c("ass", "assessoria"), c("head", "head", { janelas: {} }), c("ana", "analista")], i2, f2);
    expect(r2.nivel_da_vez).toBe("analista");
    expect(r2.porNivel.find((p) => p.nivel === "especialista")!.pessoas[0]!.motivo).toBe("fora_do_horario");
    const r3 = distribuir([c("ana", "analista", { ocupados: [{ inicio: i2, fim: f2 }] })], i2, f2);
    expect(r3.nivel_da_vez).toBeNull(); expect(r3.oferecer_externo).toBe(true);
  });
  it("entre os livres, quem tem menos consultorias no mês vem primeiro; sábado não tem disponibilidade", () => {
    const [i, f] = slot("10:00");
    expect(distribuir([c("a", "consultoria", { no_mes: 5 }), c("b", "consultoria", { no_mes: 1 })], i, f).sugeridos.map((x) => x.id)).toEqual(["b", "a"]);
    const sab = horaSP("2026-12-12", "10:00");
    expect(distribuir([c("a", "consultoria")], sab, new Date(new Date(sab).getTime() + 3600_000).toISOString()).nivel_da_vez).toBeNull();
  });
});

describe("pastas do Drive", () => {
  it("tipo / ano / mês / empresa, com atalhos do prestador e do cliente", () => {
    const p = caminhosDrive({ id: "e", tipo: "encontro_consultoria", inicio: horaSP("2026-12-10", "17:30"), titulo: "[Place2u] Encontro de consultoria", pessoa: "Ana Souza", participantes: ["Beto"], cliente: { id: "1234567890", nome: "Joana", empresa: "Loja/Azul" } });
    expect(p.principal).toEqual(["Reuniões", "Consultorias", "2026", "12 - Dezembro", "Loja Azul · 12345678"]);
    expect(p.arquivo).toBe("2026-12-10 17h30 · Ana Souza · Encontro de consultoria");
    expect(p.atalhos).toEqual([["Prestadores", "Ana Souza", "2026", "12 - Dezembro"], ["Prestadores", "Beto", "2026", "12 - Dezembro"], ["Clientes", "Loja Azul · 12345678", "Reuniões"]]);
    expect(caminhosDrive({ id: "e", tipo: "fechamento", inicio: horaSP("2026-01-05", "09:00"), titulo: "Call", pessoa: "Ana", cliente: null }).principal).toEqual(["Reuniões", "Comercial", "2026", "01 - Janeiro", "Equipe"]);
  });
});
