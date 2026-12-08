import { describe, expect, it } from "vitest";

process.env.PLATAFORMA_DOMINIO = "consultoria.platedigital.com.br";
process.env.DATABASE_URL ??= "postgres://x:x@127.0.0.1:1/x";
const { verificarCname } = await import("./consultorias.service.ts");

describe("verificação do domínio próprio", () => {
  it("só passa quando o CNAME aponta para a entrada da plataforma", async () => {
    expect(await verificarCname("treinamentos.acme.com.br", async () => ["entrada.consultoria.platedigital.com.br."])).toBe(true);
    expect(await verificarCname("treinamentos.acme.com.br", async () => ["outro.host.com"])).toBe(false);
    expect(await verificarCname("treinamentos.acme.com.br", async () => { throw new Error("ENOTFOUND"); })).toBe(false);
  });
});
