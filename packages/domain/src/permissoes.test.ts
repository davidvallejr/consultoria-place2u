import { describe, expect, it } from "vitest";
import { AREAS, MATRIZ, PERFIS, bloqueio, gere, nivel, ve, veTudo } from "./permissoes.ts";

describe("permissões por perfil", () => {
  it("diretoria gere todas as áreas", () => { for (const a of AREAS) expect(gere("admin", a.id)).toBe(true); });
  it("todo perfil listado tem linha na matriz", () => { for (const p of PERFIS) expect(MATRIZ[p.value]).toBeDefined(); });
  it("consultor fica na própria carteira", () => {
    expect(nivel("especialista", "clientes")).toBe("carteira");
    expect(veTudo("especialista", "clientes")).toBe(false);
    expect(ve("especialista", "configuracoes")).toBe(false);
  });
  it("financeiro gere cobranças e só vê contratos", () => {
    expect(gere("financeiro", "cobrancas")).toBe(true);
    expect(bloqueio("financeiro", "/api/contratos/1", "GET")).toBeNull();
    expect(bloqueio("financeiro", "/api/contratos/1/assinatura/pedir", "POST")).toMatch(/consulta/);
    expect(bloqueio("financeiro", "/api/whatsapp/status", "GET")).toMatch(/não faz parte/);
  });
  it("administrativo gere prestadores, contratos e equipe", () => {
    for (const a of ["prestadores", "contratos", "equipe"] as const) expect(gere("administrativo", a)).toBe(true);
    expect(bloqueio("administrativo", "/api/placepay/pedidos", "POST")).toMatch(/consulta/);
  });
  it("prestador avulso só usa a própria área", () => {
    expect(bloqueio("prestador", "/api/minha-pj", "GET")).toBeNull();
    expect(bloqueio("prestador", "/api/clientes", "GET")).toMatch(/notas/);
  });
  it("perfis antigos seguem com as travas de cada rota", () => {
    expect(bloqueio("especialista", "/api/integracoes", "GET")).toBeNull();
    expect(bloqueio("head", "/api/placepay/x", "POST")).toBeNull();
  });
});
