import { describe, expect, it } from "vitest";
import * as R from "./crm-reunioes.ts";

describe("reuniões comerciais com o CRM", () => {
  it("só vendedor em reunião de venda", () => {
    expect(R.ehReuniaoDeVenda("fechamento", { papel: "closer" })).toBe(true);
    expect(R.ehReuniaoDeVenda("comercial", { tipo_uso: "sdr" })).toBe(true);
    expect(R.ehReuniaoDeVenda("comercial", { cargo: "Closer" })).toBe(true);
    expect(R.ehReuniaoDeVenda("reuniao_cliente", { papel: "closer" })).toBe(false);
    expect(R.ehReuniaoDeVenda("fechamento", { papel: "especialista", cargo: "Consultor" })).toBe(false);
    expect(R.ehReuniaoDeVenda("comercial", { tipo_uso: "cs", cargo: "Sucesso do cliente" })).toBe(false);
  });
  it("lê o webhook em formatos diferentes", () => {
    const a = R.lerWebhook({ event: "reuniao.agendada", data: { deal: { id: "d1", title: "Loja X" }, meeting: { id: "m1", date_time: "2026-12-20T14:00:00-03:00", duration: 45, responsible: { email: "Ana@x.com", name: "Ana" } }, contact: { name: "Bia", phone: "11999990000" }, organization: { name: "X", cnpj: "1" } } });
    expect(a).toMatchObject({ evento: "reuniao.agendada", deal_id: "d1", reuniao_id: "m1", inicio: "2026-12-20T17:00:00.000Z", duracao_min: 45, titulo: "Loja X", responsavel: { email: "ana@x.com", nome: "Ana" }, contato: { telefone: "11999990000" } });
    const b = R.lerWebhook({ evento: "reuniao.cancelada", deal_id: "d2", reuniao: { id: "m2", inicio: "2026-12-21T10:00:00Z", fim: "2026-12-21T11:30:00Z" }, responsavel: "joao@x.com" });
    expect(b).toMatchObject({ evento: "reuniao.cancelada", deal_id: "d2", reuniao_id: "m2", duracao_min: 90, responsavel: { email: "joao@x.com" }, link: "https://crm.place2u.com.br/deal/d2" });
    expect(R.lerWebhook({ event: "outra.coisa" }).evento).toBeNull();
  });
  it("ficha vira campos do CRM com os nomes de lá; valor vira número", () => {
    expect(R.camposDaFicha({ dor: { valor: "Ads sem retorno" }, valor: { valor: "R$ 3.000,00" }, objecao: { valor: "  " }, faturamento: { valor: "R$ 40 mil" } }))
      .toEqual({ DOR: "Ads sem retorno", valor: 3000, "Faturamento mensal?": "R$ 40 mil" });
  });
  it("hash estável", () => { expect(R.hashCurto({ a: 1 })).toBe(R.hashCurto({ a: 1 })); expect(R.hashCurto({ a: 1 })).not.toBe(R.hashCurto({ a: 2 })); });
});
