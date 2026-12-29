import { describe, expect, it } from "vitest";
import { smtpUrl } from "./smtp-url.ts";

describe("endereço SMTP pelos campos do painel", () => {
  it("465 é smtps, 587 é smtp; login e senha vão codificados", () => {
    expect(smtpUrl({ servidor: "smtp.exemplo.test", porta: "465", usuario: "rh@exemplo.test", senha: "a@b:c/d e" })).toBe("smtps://rh%40exemplo.test:a%40b%3Ac%2Fd%20e@smtp.exemplo.test:465");
    expect(smtpUrl({ servidor: "smtp.exemplo.test", porta: "587", usuario: "rh@exemplo.test", senha: "x" })).toBe("smtp://rh%40exemplo.test:x@smtp.exemplo.test:587");
    expect(smtpUrl({ servidor: " smtps://smtp.exemplo.test:465/ ", usuario: "u", senha: "x" })).toBe("smtps://u:x@smtp.exemplo.test:465"); // colou com protocolo e porta: limpa
  });
  it("sem login, senha ou servidor válido não monta nada", () => {
    expect(smtpUrl({ servidor: "smtp.exemplo.test", usuario: "u", senha: "" })).toBeNull();
    expect(smtpUrl({ servidor: "smtp.exemplo.test", usuario: " ", senha: "x" })).toBeNull();
    expect(smtpUrl({ servidor: "", usuario: "u", senha: "x" })).toBeNull();
    expect(smtpUrl({ servidor: "smtp.exemplo.test", porta: "abc", usuario: "u", senha: "x" })).toBeNull();
    expect(smtpUrl({ servidor: "smtp exemplo", usuario: "u", senha: "x" })).toBeNull();
  });
});
