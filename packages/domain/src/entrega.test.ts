import { describe, expect, it } from "vitest";
import { horaSP } from "./slots.ts";
import { buracosDaAgenda, convite, cotaNoPeriodo, lerCliente, lerPrestador } from "./entrega.ts";

// 2026-03-09 é segunda-feira
const SEG = "2026-03-09";
const janelas = { seg: [{ ini: "09:00", fim: "12:00", tipos: ["reuniao_cliente" as const] }, { ini: "14:00", fim: "15:00", tipos: ["gravacao" as const] }] };
const antes = horaSP("2026-03-01", "08:00");

describe("buracosDaAgenda", () => {
  it("janela 09–12, ocupado 10:00–10:30 → 3h de janela, 2,5h livres, buracos 09–10 e 10:30–12", () => {
    const r = buracosDaAgenda({ janelas, de: SEG, ate: SEG, agora: antes, ocupados: [{ inicio: horaSP(SEG, "10:00"), fim: horaSP(SEG, "10:30") }] });
    expect(r.horas_janela).toBe(3); expect(r.horas_livres).toBe(2.5); expect(r.horas_ocupadas).toBe(0.5);
    expect(r.buracos).toEqual([{ inicio: horaSP(SEG, "09:00"), fim: horaSP(SEG, "10:00") }, { inicio: horaSP(SEG, "10:30"), fim: horaSP(SEG, "12:00") }]);
    expect(r.ocupacao).toBe(0.17);
  });
  it("ignora faixa só de gravação e trecho livre menor que 60 min", () => {
    const r = buracosDaAgenda({ janelas, de: SEG, ate: SEG, agora: antes, ocupados: [{ inicio: horaSP(SEG, "09:00"), fim: horaSP(SEG, "11:15") }] });
    expect(r.horas_janela).toBe(3); expect(r.buracos).toEqual([]); expect(r.horas_livres).toBe(0.8);
  });
  it("só conta daqui para a frente", () => {
    const r = buracosDaAgenda({ janelas, de: SEG, ate: SEG, agora: horaSP(SEG, "11:00"), ocupados: [] });
    expect(r.horas_janela).toBe(1); expect(r.buracos.length).toBe(1);
  });
  it("sem janela → ocupação nula", () => {
    expect(buracosDaAgenda({ janelas: {}, de: SEG, ate: SEG, agora: antes, ocupados: [] }).ocupacao).toBeNull();
  });
});

describe("cotaNoPeriodo", () => {
  it("2/mês em 30 dias = 2; contrato que começou na metade = 1", () => {
    expect(cotaNoPeriodo({ reunioes_por_mes: 2, inicio: "2026-01-01", fim: "2026-12-31" }, "2026-03-01", "2026-03-30")).toBe(2);
    expect(cotaNoPeriodo({ reunioes_por_mes: 2, inicio: "2026-03-16", fim: "2026-12-31" }, "2026-03-01", "2026-03-30")).toBe(1);
    expect(cotaNoPeriodo({ reunioes_por_mes: 2, inicio: "2026-05-01", fim: null }, "2026-03-01", "2026-03-30")).toBe(0);
  });
});

describe("lerCliente", () => {
  const base = { hoje: "2026-03-30", inicio_contrato: "2026-01-01", cota: 2, realizadas: 0, marcadas: 0, faltas: 0, ultimo: null as string | null, proximo: null as string | null };
  it("consome demais", () => expect(lerCliente({ ...base, realizadas: 3, marcadas: 1, ultimo: "2026-03-20" }).situacao).toBe("consome_demais"));
  it("1 a mais numa cota de 2 ainda não é excesso (precisa 25 %)", () => expect(lerCliente({ ...base, realizadas: 2, marcadas: 0, ultimo: "2026-03-20" }).situacao).toBe("em_dia"));
  it("30 dias sem encontro e nada marcado → estimular", () => {
    const r = lerCliente({ ...base, realizadas: 1, ultimo: "2026-02-20" });
    expect(r.situacao).toBe("estimular"); expect(r.dias_sem_encontro).toBe(38);
  });
  it("com próximo marcado não precisa de estímulo", () => expect(lerCliente({ ...base, ultimo: "2026-01-20", proximo: "2026-04-02" }).situacao).toBe("em_dia"));
  it("contrato novo sem encontro ainda → novo", () => expect(lerCliente({ ...base, inicio_contrato: "2026-03-25" }).situacao).toBe("novo"));
  it("contrato novo com 2 encontros de partida não é excesso", () => expect(lerCliente({ ...base, inicio_contrato: "2026-03-20", cota: 0.7, realizadas: 2, ultimo: "2026-03-25" }).situacao).toBe("novo"));
  it("cota proporcional pequena compara com 1 encontro", () => expect(lerCliente({ ...base, inicio_contrato: "2026-03-01", cota: 0.3, realizadas: 1, ultimo: "2026-03-25" }).situacao).toBe("em_dia"));
  it("faltou 2 vezes → estimular", () => expect(lerCliente({ ...base, realizadas: 1, faltas: 2, ultimo: "2026-03-25" }).motivo).toMatch(/faltou 2/));
});

describe("lerPrestador", () => {
  it("entrega < 50 % → vermelho", () => expect(lerPrestador({ carteira: 5, cota: 10, realizadas: 4, registradas: 4, parados: 0, tem_janela: true, ocupacao: 0.6 }).sinal).toBe("vermelho"));
  it("tudo certo → verde", () => expect(lerPrestador({ carteira: 5, cota: 10, realizadas: 9, registradas: 8, parados: 0, tem_janela: true, ocupacao: 0.6 }).sinal).toBe("verde"));
  it("sem janela com carteira → amarelo", () => {
    const r = lerPrestador({ carteira: 5, cota: 10, realizadas: 10, registradas: 10, parados: 0, tem_janela: false, ocupacao: null });
    expect(r.sinal).toBe("amarelo"); expect(r.motivos[0]).toMatch(/janela/);
  });
  it("sem carteira → cinza", () => expect(lerPrestador({ carteira: 0, cota: 0, realizadas: 0, registradas: 0, parados: 0, tem_janela: false, ocupacao: null }).sinal).toBe("cinza"));
});

describe("convite", () => {
  it("usa primeiros nomes", () => expect(convite({ cliente: "Maria Souza", consultor: "João Lima", link: "https://x/c/1" })).toBe("Oi Maria! Tudo bem? Seu próximo encontro com João ainda não está marcado. É só escolher o melhor horário por aqui: https://x/c/1"));
});
