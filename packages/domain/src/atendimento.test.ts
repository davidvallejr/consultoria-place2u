import { describe, expect, it } from "vitest";
import { classificar, mascararSenha, mediana, minutosUteisEntre, nivelEscalonamento, somarMinutosUteis } from "./atendimento.ts";

// 09/12/2026 é quarta-feira; horário de Brasília = UTC−3
const br = (dia: number, h: number, m = 0) => new Date(Date.UTC(2026, 11, dia, h + 3, m));

describe("fila de atendimento: classificação", () => {
  it("tipo pelo texto", () => {
    expect(classificar("Acabei de ver que minha conta foi suspensa até 24/11").tipo).toBe("urgente");
    expect(classificar("Recebemos um boleto de vocês com vencimento pra hoje").tipo).toBe("financeiro");
    expect(classificar("Pode alterar o endereço que está no contrato por favor").tipo).toBe("pedido");
    expect(classificar("Qual é o link para eu entrar na shopee mesmo?").tipo).toBe("duvida");
    expect(classificar("ok").tipo).toBe("social");
    expect(classificar("*Essa é uma mensagem automática* Olá, obrigado pelo contato. Nosso horário de funcionamento é das 9h às 19h").tipo).toBe("automatica");
  });
  it("sentimento e sinais", () => {
    const c = classificar("Sem palavras, estou muito insatisfeito, quero cancelar o contrato");
    expect(c).toMatchObject({ tipo: "urgente", sentimento: "irritado" });
    expect(c.sinais).toContain("risco_churn");
    expect(classificar("Me passa o contato do dono por favor").sinais).toContain("pede_dono");
    expect(classificar("Shopee login loja@x.com senha: Abc12345").sinais).toContain("contem_senha");
    expect(classificar("Conseguimos uma assessoria gratuita com o próprio mercado livre").sinais).toContain("internalizar");
    expect(classificar("Minha conta foi suspensa").tema).toBe("Conta suspensa ou bloqueada");
  });
  it("senha nunca é guardada", () => {
    expect(mascararSenha("login loja@x.com senha: Abc12345 ok")).toBe("login loja@x.com senha: [senha] ok");
  });
});

describe("fila de atendimento: horário útil e escalonamento", () => {
  it("soma minutos só no horário útil", () => {
    expect(somarMinutosUteis(br(9, 17, 30), 60).toISOString()).toBe(br(10, 9, 30).toISOString()); // qua 17h30 → qui 9h30
    expect(somarMinutosUteis(br(11, 17), 120).toISOString()).toBe(br(14, 10).toISOString()); // sex 17h → seg 10h
    expect(somarMinutosUteis(br(9, 7), 30).toISOString()).toBe(br(9, 9, 30).toISOString()); // antes das 9h
    expect(minutosUteisEntre(br(9, 17, 30), br(10, 9, 30))).toBe(60);
    expect(minutosUteisEntre(br(12, 10), br(13, 20))).toBe(0); // fim de semana
  });
  it("régua: dono, head, diretoria", () => {
    const urg = { tipo: "urgente" as const, recebida_em: br(9, 10), respondida_em: null };
    expect(nivelEscalonamento(urg, br(9, 10, 20))).toBe(0);
    expect(nivelEscalonamento(urg, br(9, 10, 45))).toBe(1);
    expect(nivelEscalonamento(urg, br(9, 11))).toBe(3);
    const duv = { tipo: "duvida" as const, recebida_em: br(9, 10), respondida_em: null };
    expect(nivelEscalonamento(duv, br(9, 13, 59))).toBe(0); // 4 h úteis para responder
    expect(nivelEscalonamento(duv, br(9, 14))).toBe(1);
    expect(nivelEscalonamento(duv, br(9, 18))).toBe(2);
    expect(nivelEscalonamento({ ...duv, respondida_em: br(9, 15) }, br(9, 16))).toBe(0);
    expect(mediana([5, 1, 3])).toBe(3);
  });
});
