import { describe, expect, it } from "vitest";
import { alvoDoLinkCRM, lerFechamentoHeuristico, montarEnviosCRM, objecoesNaFala, roteiroCoberto } from "./crm.ts";

const D = "0f1e2d3c-1111-4222-8333-444455556666";
describe("fechamento → CRM", () => {
  it("lê o link do negócio ou do lead", () => {
    expect(alvoDoLinkCRM(`https://crm.place2u.com.br/deal/${D}`)).toEqual({ deal_id: D });
    expect(alvoDoLinkCRM(`https://crm.place2u.com.br/lead/${D.toUpperCase()}?tab=1`)).toEqual({ lead_id: D });
    expect(alvoDoLinkCRM(D)).toEqual({ deal_id: D });
    expect(alvoDoLinkCRM("crm.place2u.com.br/kanban")).toBeNull();
  });
  it("roteiro e objeções saem da fala", () => {
    const t = "Hoje vendo uns 80 mil por mês no Mercado Livre e na Shopee. Achei caro, vou pensar e falar com meu sócio.";
    expect([...roteiroCoberto(t)].sort()).toEqual(["canais", "decisor", "faturamento"]);
    expect(objecoesNaFala(t).map((o) => o.id)).toEqual(["preco", "pensar", "socio"]);
    const l = lerFechamentoHeuristico(t);
    expect(l.sugestao.startsWith("Decide com outra pessoa")).toBe(true);
    expect(l.falta).toContain("Investimento apresentado");
  });
  it("monta nota + retorno + etapa, com chave estável por versão", () => {
    const c = { evento_id: "ev1", versao: 2, alvo: { deal_id: D }, closer: "Ana", inicio: "2026-12-07T17:00:00Z", fim: "2026-12-07T17:45:00Z", leitura: { nota: 71, leitura: "vendendo", objecoes: ["Preço"] } };
    const e = montarEnviosCRM(c, { resultado: "proposta", proximo_passo: "Mandar proposta", retorno_em: "2026-12-09T13:00:00-03:00", stage_id: "st1" });
    expect(e.map((x) => x.acao)).toEqual(["nota", "atividade", "etapa"]);
    expect(e[0]!.chave).toBe("p2u:ev1:v2:nota");
    expect(String(e[0]!.corpo.content)).toContain("Resultado: Proposta enviada");
    expect(String(e[0]!.corpo.content)).toContain("Termômetro do coach: 71/100");
    // lead da Caixa: sem etapa; perdido: sem atividade de retorno
    expect(montarEnviosCRM({ ...c, alvo: { lead_id: D } }, { resultado: "perdido", motivo: "Sem verba", retorno_em: "2026-12-09T13:00:00Z", stage_id: "st1" }).map((x) => x.acao)).toEqual(["nota"]);
  });
});
