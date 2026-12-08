import { describe, expect, it } from "vitest";
import * as C from "./cobranca.ts";

const hoje = "2026-12-08"; // terça
describe("plano personalizado (as modalidades da call de 08/12/2026)", () => {
  const sexta = C.proximoDiaSemana(hoje, 5);
  it("próxima sexta", () => expect(C.proximoDiaSemana(hoje, 5)).toBe("2026-12-11"));
  it("Modalidade 1: R$ 400 Pix + R$ 600 cartão hoje, 11× R$ 255,63 toda sexta a partir de 18/12", () => {
    const p = C.planoPersonalizado({ hoje, totalCent: 381193, limite: "2027-02-26", blocos: [
      { tipo: "avulsa", centavos: 40000, vencimento: hoje, meio: "pix" },
      { tipo: "avulsa", centavos: 60000, vencimento: hoje, meio: "cartao" },
      { tipo: "serie", n: 11, inicio: "2026-12-18", a_cada: "semana", centavos_cada: 25563 },
    ] });
    if ("erro" in p) throw new Error(p.erro);
    expect(p).toHaveLength(13);
    expect(p.slice(0, 2).map((x) => [x.tipo, x.meio_fixo, x.centavos])).toEqual([["entrada", "pix", 40000], ["entrada", "cartao", 60000]]);
    expect(C.entradaDoPlano(p)).toBe(100000);
    expect(p.at(-1)!.vencimento).toBe("2027-02-26");
    expect(sexta).toBe("2026-12-11");
  });
  it("Modalidade 2: R$ 500 hoje, R$ 500 em 01/01 e 05/02, 9 semanais (1ª R$ 256,89, demais R$ 256,88) pulando essas datas", () => {
    const p = C.planoPersonalizado({ hoje, totalCent: 381193, blocos: [
      { tipo: "avulsa", centavos: 50000, vencimento: hoje, meio: "pix" },
      { tipo: "avulsa", centavos: 50000, vencimento: "2027-01-01", meio: "pix" },
      { tipo: "avulsa", centavos: 50000, vencimento: "2027-02-05", meio: "pix" },
      { tipo: "serie", n: 9, inicio: "2026-12-18", a_cada: "semana", total_centavos: 231193, pular_ocupadas: true },
    ] });
    if ("erro" in p) throw new Error(p.erro);
    expect(p.map((x) => `${x.vencimento.slice(5)}=${x.centavos}`)).toEqual([
      "12-08=50000", "12-18=25689", "12-25=25688", "01-01=50000", "01-08=25688", "01-15=25688", "01-22=25688", "01-29=25688", "02-05=50000", "02-12=25688", "02-19=25688", "02-26=25688",
    ]);
  });
  it("recusa soma diferente do total e quitação depois do limite", () => {
    expect(C.planoPersonalizado({ hoje, totalCent: 100000, blocos: [{ tipo: "avulsa", centavos: 90000, vencimento: hoje }] })).toHaveProperty("erro");
    expect(C.planoPersonalizado({ hoje, totalCent: 100000, limite: "2026-12-20", blocos: [{ tipo: "serie", n: 4, inicio: hoje, a_cada: "semana", total_centavos: 100000 }] })).toHaveProperty("erro");
  });
});

describe("aprovação da entrada", () => {
  const produto = { preco_centavos: 600000, preco_minimo_centavos: 381193, entrada_minima_centavos: 100000 };
  it("Modalidade 1 (entrada R$ 1.000) passa direto; Modalidade 2 (R$ 500) pede aprovação", () => {
    expect(C.analisarAprovacao({ produto, totalCent: 381193, entradaCent: 100000, semMinimoPede: true }).precisa).toBe(false);
    expect(C.analisarAprovacao({ produto, totalCent: 381193, entradaCent: 50000, semMinimoPede: true }).motivos[0]).toMatch(/Entrada R\$\s?500,00 abaixo/);
  });
  it("sem mínimo cadastrado pede aprovação (se configurado); à vista não", () => {
    expect(C.analisarAprovacao({ produto: null, totalCent: 300000, entradaCent: 30000, semMinimoPede: true }).precisa).toBe(true);
    expect(C.analisarAprovacao({ produto: null, totalCent: 300000, entradaCent: 300000, semMinimoPede: true }).precisa).toBe(false);
    expect(C.analisarAprovacao({ produto: null, totalCent: 300000, entradaCent: 30000, semMinimoPede: false }).precisa).toBe(false);
  });
  it("lê a resposta do jurídico", () => {
    expect(C.lerRespostaJuridico("OK 4821")).toEqual({ decisao: "ok", codigo: "4821", obs: null });
    expect(C.lerRespostaJuridico("Ajuste 4821: trocar o foro para São Paulo")).toEqual({ decisao: "ajuste", codigo: "4821", obs: "trocar o foro para São Paulo" });
    expect(C.lerRespostaJuridico("ok")).toBeNull();
  });
  it("lê a resposta do WhatsApp", () => {
    expect(C.lerRespostaAprovacao("SIM 4821")).toEqual({ decisao: "aprovado", codigo: "4821" });
    expect(C.lerRespostaAprovacao("Não")).toEqual({ decisao: "recusado", codigo: null });
    expect(C.lerRespostaAprovacao("sim, mas liga pra ele")).toBeNull();
  });
});

describe("tarifas, extrato, liberação e recebível", () => {
  const t = C.normalizarTarifas({ cobrar_atraso: true });
  it("multa 2% + juros 1% a.m. pro rata", () => expect(C.encargosAtraso(100000, "2026-12-01", "2026-12-31", t)).toEqual({ dias: 30, multa: 2000, juros: 1000, total: 103000 }));
  it("limites legais", () => expect(C.normalizarTarifas({ multa_pct: 10, juros_mes_pct: 5 })).toMatchObject({ multa_pct: 2, juros_mes_pct: 1 }));
  it("situação", () => {
    expect(C.situacaoCobranca("pendente", "2026-12-07", hoje)).toBe("vencida");
    expect(C.situacaoCobranca("pendente", hoje, hoje)).toBe("vence_hoje");
    expect(C.situacaoCobranca("pago", "2026-12-01", hoje)).toBe("paga");
  });
  it("6 encontros de R$ 3.811,93: marcos 635,32 / 1.270,65 … e o 6º só quitado", () => {
    const l = C.liberacaoEncontros({ totalCent: 381193, pagoCent: 100000, encontros: 6 });
    expect(l.marcos.map((m) => m.necessario)).toEqual([63533, 127065, 190597, 254129, 317661, 381193]);
    expect(l.liberados).toBe(1);
    expect(l.proximo?.falta).toBe(27065);
  });
  it("recebível do consultor (30% de R$ 1.000)", () => expect(C.recebivelConsultor(100000, 30)).toEqual({ consultor: 30000, place2u: 70000 }));
});
