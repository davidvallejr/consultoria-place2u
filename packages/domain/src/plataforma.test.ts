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
