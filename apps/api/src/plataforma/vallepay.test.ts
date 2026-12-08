import { describe, expect, it } from "vitest";
import { assinar, assinaturaValida, consultoriaDoPayload, ofertaDoPayload } from "./vallepay.ts";

describe("webhook VallePay", () => {
  const segredo = "segredo-de-teste", corpo = JSON.stringify({ id: "d1", evento: "pedido.pago", payload: { origem_id: "6F1E2D3C-0000-4000-8000-000000000001" } });
  it("aceita só a assinatura certa do corpo cru", () => {
    expect(assinaturaValida(segredo, corpo, assinar(segredo, corpo))).toBe(true);
    expect(assinaturaValida(segredo, corpo + " ", assinar(segredo, corpo))).toBe(false);
    expect(assinaturaValida("outro", corpo, assinar(segredo, corpo))).toBe(false);
    expect(assinaturaValida(segredo, corpo, "sha256=zz")).toBe(false);
    expect(assinaturaValida(segredo, corpo, undefined)).toBe(false);
    expect(assinaturaValida("", corpo, assinar("", corpo))).toBe(false); // sem segredo configurado, nada passa
  });
  it("acha a consultoria e a oferta no payload", () => {
    expect(consultoriaDoPayload({ origem_id: "6F1E2D3C-0000-4000-8000-000000000001" })).toBe("6f1e2d3c-0000-4000-8000-000000000001");
    expect(consultoriaDoPayload({ pedido: { origem_id: "6f1e2d3c-0000-4000-8000-000000000001" } })).toBe("6f1e2d3c-0000-4000-8000-000000000001");
    expect(consultoriaDoPayload({ ref: "nao-e-uuid" })).toBeNull();
    expect(ofertaDoPayload({ oferta_id: 42 })).toBe("42");
  });
});
