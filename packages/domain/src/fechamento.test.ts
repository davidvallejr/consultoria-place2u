import { describe, expect, it } from "vitest";
import { cnpjValido, cpfValido, dataLimiteParcelas, enderecoEmLinha, etapaContrato, idade, validarDadosContrato } from "./fechamento.ts";
import { planoSemanal } from "./placepay.ts";

const soma = (l: { centavos: number }[]) => l.reduce((s, p) => s + p.centavos, 0);
const HOJE = "2026-12-08";
// documentos de teste gerados pela regra dos dígitos verificadores (não pertencem a ninguém)
const CPF = "529.982.247-25", CNPJ = "11.222.333/0001-81";
const BASE = { tem_cnpj: true, cnpj: CNPJ, razao_social: "Loja Exemplo Ltda", nome: "Maria  da Silva", cpf: CPF, nascimento: "1990-05-20", email: "Maria@Exemplo.com ", estado_civil: "casado",
  endereco: { cep: "01310-100", logradouro: "Av. Paulista", numero: "1000", complemento: "", bairro: "Bela Vista", cidade: "São Paulo", uf: "sp" } };

describe("documentos", () => {
  it("CPF e CNPJ pelos dígitos verificadores", () => {
    expect(cpfValido(CPF)).toBe(true); expect(cpfValido("529.982.247-24")).toBe(false); expect(cpfValido("111.111.111-11")).toBe(false);
    expect(cnpjValido(CNPJ)).toBe(true); expect(cnpjValido("11.222.333/0001-80")).toBe(false); expect(cnpjValido("00000000000000")).toBe(false);
  });
  it("idade completa respeita o aniversário", () => {
    expect(idade("2008-12-09", HOJE)).toBe(17); expect(idade("2008-12-08", HOJE)).toBe(18);
  });
});

describe("dados do contrato", () => {
  it("normaliza: documentos só dígitos, e-mail minúsculo, UF maiúscula, espaços", () => {
    const r = validarDadosContrato(BASE, HOJE);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.dados).toMatchObject({ cnpj: "11222333000181", cpf: "52998224725", nome: "Maria da Silva", email: "maria@exemplo.com", endereco: { cep: "01310100", uf: "SP", complemento: null } });
    expect(enderecoEmLinha(r.dados.endereco)).toBe("Av. Paulista, 1000 — Bela Vista, São Paulo/SP, CEP 01310-100");
  });
  it("aponta cada campo errado com a frase da tela", () => {
    const r = validarDadosContrato({ ...BASE, cnpj: "123", nome: "Maria", cpf: "000", nascimento: "2010-01-01", email: "x@", estado_civil: "?", endereco: { cep: "1", uf: "ZZ" } }, HOJE);
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(Object.keys(r.erros).sort()).toEqual(["bairro", "cep", "cidade", "cnpj", "cpf", "email", "estado_civil", "logradouro", "nascimento", "nome", "numero", "uf"].sort());
    expect(r.erros.nascimento).toMatch(/18 anos/);
  });
  it("contrato no CPF dispensa CNPJ e razão social", () => {
    const r = validarDadosContrato({ ...BASE, tem_cnpj: false, cnpj: "", razao_social: "" }, HOJE);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.dados).toMatchObject({ tem_cnpj: false, cnpj: null, razao_social: null });
  });
});

describe("entrada em reais + parcelas semanais", () => {
  it("R$ 3.000 com R$ 300 de entrada até 7 dias antes do último encontro: semanais, soma ao centavo", () => {
    const limite = dataLimiteParcelas({ ultimoEncontro: "2027-01-26" }); // último encontro 26/01 → até 19/01
    expect(limite).toBe("2027-01-19");
    const p = planoSemanal({ totalCent: 300000, entradaCent: 30000, hoje: HOJE, dataLimite: limite! });
    if ("erro" in p) throw new Error(p.erro);
    expect(p[0]).toMatchObject({ n: 1, tipo: "entrada", vencimento: HOJE, centavos: 30000 });
    expect(p.slice(1).map((x) => x.vencimento)).toEqual(["2026-12-15", "2026-12-22", "2026-12-29", "2027-01-05", "2027-01-12", "2027-01-19"]); // 42 dias = 6 semanas: a última cai no limite
    expect(p.slice(1).map((x) => x.centavos)).toEqual([45000, 45000, 45000, 45000, 45000, 45000]);
    expect(soma(p)).toBe(300000);
    expect(p.every((x) => x.vencimento <= limite!)).toBe(true);
  });
  it("parcela mínima de R$ 100 limita a quantidade", () => {
    const p = planoSemanal({ totalCent: 50000, entradaCent: 30000, hoje: HOJE, dataLimite: "2027-06-01" });
    if ("erro" in p) throw new Error(p.erro);
    expect(p.length).toBe(3); // saldo R$ 200 → 2× R$ 100
    expect(soma(p)).toBe(50000);
  });
  it("recusa entrada zero, entrada ≥ total e prazo menor que uma semana", () => {
    expect(planoSemanal({ totalCent: 100000, entradaCent: 0, hoje: HOJE, dataLimite: "2027-02-01" })).toMatchObject({ erro: expect.stringMatching(/entrada/) });
    expect(planoSemanal({ totalCent: 100000, entradaCent: 100000, hoje: HOJE, dataLimite: "2027-02-01" })).toMatchObject({ erro: expect.stringMatching(/menor que o total/) });
    expect(planoSemanal({ totalCent: 100000, entradaCent: 30000, hoje: HOJE, dataLimite: "2026-12-12" })).toMatchObject({ erro: expect.stringMatching(/7 dias/) });
  });
  it("sem último encontro usa o fim do contrato; sem nenhum dos dois, não inventa data", () => {
    expect(dataLimiteParcelas({ fimContrato: "2027-03-31" })).toBe("2027-03-24");
    expect(dataLimiteParcelas({})).toBeNull();
  });
});

describe("etapa do contrato na tela", () => {
  it("segue dados → pagamento → preparando → assinatura → assinado", () => {
    expect(etapaContrato({ exigir_dados: false, tem_dados: false, algum_pago: true })).toBe("sem_contrato");
    expect(etapaContrato({ exigir_dados: true, tem_dados: false, algum_pago: false })).toBe("aguardando_dados");
    expect(etapaContrato({ exigir_dados: true, tem_dados: true, algum_pago: false })).toBe("aguardando_pagamento");
    expect(etapaContrato({ exigir_dados: true, tem_dados: true, algum_pago: true, contrato_status: null })).toBe("preparando");
    expect(etapaContrato({ exigir_dados: true, tem_dados: true, algum_pago: true, contrato_status: "aguardando_assinatura" })).toBe("aguardando_assinatura");
    expect(etapaContrato({ exigir_dados: true, tem_dados: true, algum_pago: true, contrato_status: "assinado" })).toBe("assinado");
  });
});
