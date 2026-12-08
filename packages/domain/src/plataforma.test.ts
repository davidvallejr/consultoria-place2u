import { describe, expect, it } from "vitest";
import { dentroDoLimite, eventoDaVallePay, normalizarSlug, planoQueLibera, podeEntrar, problemaNoSlug, proximoStatus, schemaDoSlug, temModulo } from "./plataforma.ts";

describe("plataforma white label", () => {
  it("endereço da consultoria", () => {
    expect(normalizarSlug("Consultoria Ágil Ltda.")).toBe("consultoria-agil");
    expect(normalizarSlug("  Mentoria do João & Cia ")).toBe("mentoria-do-joao-cia");
    expect(problemaNoSlug("ab")).not.toBeNull();
    expect(problemaNoSlug("www")).toContain("reservado");
    expect(problemaNoSlug("minha--consultoria")).not.toBeNull();
    expect(problemaNoSlug("gestao-financeira-sp")).toBeNull();
    expect(schemaDoSlug("gestao-financeira")).toBe("t_gestao_financeira");
  });
  it("módulos e limites por plano", () => {
    expect(temModulo(["*"], "ia")).toBe(true);
    expect(temModulo(["base"], "whatsapp")).toBe(false);
    const planos = [{ id: "esc", nome: "Escala", modulos: ["base", "whatsapp", "setores"], ordem: 3 }, { id: "pro", nome: "Profissional", modulos: ["base", "whatsapp"], ordem: 2 }];
    expect(planoQueLibera(planos, "whatsapp")?.id).toBe("pro");
    expect(planoQueLibera(planos, "setores")?.id).toBe("esc");
    expect(dentroDoLimite(3, 3)).toBe(false); expect(dentroDoLimite(2, 3)).toBe(true); expect(dentroDoLimite(999, null)).toBe(true);
  });
  it("estados e eventos de pagamento", () => {
    expect(proximoStatus("aguardando", "pago")).toBe("ativa");
    expect(proximoStatus("ativa", "cancelado")).toBe("suspensa");
    expect(proximoStatus("suspensa", "pago")).toBe("ativa");
    expect(proximoStatus("ativa", "atrasado")).toBe("ativa");
    expect(eventoDaVallePay("pedido.pago")).toBe("pago");
    expect(eventoDaVallePay("pedido.reembolsado")).toBe("cancelado");
    expect(eventoDaVallePay("pedido.atrasado")).toBe("atrasado");
    expect(eventoDaVallePay("carne.entrada_paga")).toBeNull();
    expect(podeEntrar("aguardando", "2026-12-20", "2026-12-07")).toBe(true);
    expect(podeEntrar("suspensa", null, "2026-12-07")).toBe(false);
  });
});

import { adaptarTexto, MODELOS_SEGMENTO } from "./plataforma.ts";
describe("espaço em branco", () => {
  it("texto da Place2u vira texto da consultoria", () => {
    const t = "Você é o coach da Place2u (assessoria e consultoria de marketplaces: Mercado Livre, Shopee). A Place2u vende pela Jornada de Entregáveis (mês 1 Setup). Não invente preço.";
    expect(adaptarTexto(t, { nome: "Gestão Ágil", segmento: "gestao", casa: false })).toBe("Você é o coach da Gestão Ágil. Não invente preço.");
    expect(adaptarTexto(t, { nome: "X", segmento: null, casa: true })).toBe(t);
    expect(adaptarTexto("Código para entrar no painel da Place2u.", { nome: "Mentoria Y", segmento: "mentoria", casa: false })).toBe("Código para entrar no painel da Mentoria Y.");
  });
  it("todo segmento tem modelo inicial", () => {
    for (const ms of Object.values(MODELOS_SEGMENTO)) expect(ms.length).toBe(3);
  });
});

import { cnameConfere, menuDoUso, normalizarDominio, problemaNoDominio } from "./plataforma.ts";
describe("modo de uso e domínio próprio", () => {
  it("só equipe esconde o que é de cliente", () => {
    expect(menuDoUso(["equipe"], "/contratos")).toBe(false);
    expect(menuDoUso(["equipe"], "/clientes/123")).toBe(false);
    expect(menuDoUso(["equipe"], "/aprender")).toBe(true);
    expect(menuDoUso(["clientes", "equipe"], "/contratos")).toBe(true);
    expect(menuDoUso(undefined, "/duvidas")).toBe(true);
  });
  it("domínio do cliente", () => {
    expect(normalizarDominio("https://Treinamentos.Empresa.com.br/painel")).toBe("treinamentos.empresa.com.br");
    expect(problemaNoDominio("treinamentos.empresa.com.br", "consultoria.platedigital.com.br")).toBeNull();
    expect(problemaNoDominio("empresa.com", "consultoria.platedigital.com.br")).toContain("subdomínio");
    expect(problemaNoDominio("x.consultoria.platedigital.com.br", "consultoria.platedigital.com.br")).toContain("plataforma");
    expect(problemaNoDominio("não é domínio", "consultoria.platedigital.com.br")).not.toBeNull();
    expect(cnameConfere(["entrada.consultoria.platedigital.com.br."], "consultoria.platedigital.com.br")).toBe(true);
    expect(cnameConfere(["outra.coisa.com"], "consultoria.platedigital.com.br")).toBe(false);
  });
});
