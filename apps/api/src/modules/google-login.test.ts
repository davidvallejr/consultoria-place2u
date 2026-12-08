import { describe, expect, it } from "vitest";
import { destinoAposLogin, voltaSegura } from "./google-login.service.ts";

describe("voltaSegura", () => {
  it("aceita só caminhos do próprio site", () => {
    expect(voltaSegura("/agenda?dia=2026-12-08")).toBe("/agenda?dia=2026-12-08");
    expect(voltaSegura("https://evil.com")).toBeNull();
    expect(voltaSegura("//evil.com")).toBeNull();
    expect(voltaSegura("/\\evil.com")).toBeNull();
    expect(voltaSegura("")).toBeNull();
    expect(voltaSegura(null)).toBeNull();
  });
  it("nunca volta para o login", () => {
    expect(voltaSegura("/entrar?erro=google-erro")).toBeNull();
  });
});

describe("destinoAposLogin", () => {
  it("cliente vai para a área dele, equipe volta para onde estava ou Hoje", () => {
    expect(destinoAposLogin("cliente", "/agenda")).toBe("/meu");
    expect(destinoAposLogin("admin", "/agenda")).toBe("/agenda");
    expect(destinoAposLogin("especialista", null)).toBe("/hoje");
    expect(destinoAposLogin("head", "//evil.com")).toBe("/hoje");
  });
});
