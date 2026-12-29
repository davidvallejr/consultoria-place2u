import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { corpoCriacao, idsDoWebhook, lerDocumento, situacao, webhookValido } from "./autentique.ts";

const doc = (assinaturas: any[]) => lerDocumento({ id: "abc123def456", name: "Contrato", files: { signed: "https://x.test/s.pdf", original: null }, signatures: assinaturas });
const s = (email: string, x: any = {}) => ({ public_id: `p-${email}`, name: null, email, action: { name: "SIGN" }, link: { short_link: `https://assina.test/${email}` }, signed: null, rejected: null, ...x });

describe("pedido de criação", () => {
  it("monta operations e map no formato do multipart, com o modo de teste", () => {
    const c = corpoCriacao("Contrato — Ana", [{ nome: "Ana", email: " Ana@Exemplo.test " }, { nome: "Empresa", email: "rh@empresa.test" }], { sandbox: true });
    const op = JSON.parse(c.operations);
    expect(op.query).toContain("createDocument(document: $document, signers: $signers, file: $file, sandbox: true)");
    expect(JSON.parse(corpoCriacao("x", [{ nome: "Ana", email: "a@x.test" }], { sandbox: false }).operations).query).toContain("file: $file) {"); // valendo: sem o modo de teste
    expect(op.variables).toMatchObject({ document: { name: "Contrato — Ana", refusable: true }, signers: [{ email: "ana@exemplo.test", action: "SIGN" }, { email: "rh@empresa.test", action: "SIGN" }], file: null });
    expect(JSON.parse(c.map)).toEqual({ file: ["variables.file"] });
  });
  it("recusa lista vazia, e-mail inválido e e-mail repetido", () => {
    expect(() => corpoCriacao("x", [], { sandbox: true })).toThrow(/pelo menos um/);
    expect(() => corpoCriacao("x", [{ nome: "Ana", email: "ana" }], { sandbox: true })).toThrow(/E-mail inválido para Ana/);
    expect(() => corpoCriacao("x", [{ nome: "A", email: "a@x.test" }, { nome: "B", email: "A@x.test" }], { sandbox: true })).toThrow(/dois signatários/);
  });
});

describe("situação do documento", () => {
  it("pendente até todos assinarem; quem só acompanha (sem papel) não conta", () => {
    expect(situacao(doc([s("a@x.test"), s("b@x.test")]))).toBe("pendente");
    expect(situacao(doc([s("a@x.test", { signed: { created_at: "2027-01-05T10:00:00Z" } }), s("b@x.test")]))).toBe("pendente");
    const dois = [s("a@x.test", { signed: { created_at: "2027-01-05T10:00:00Z" } }), s("b@x.test", { signed: { created_at: "2027-01-06T10:00:00Z" } })];
    expect(situacao(doc(dois))).toBe("assinado");
    expect(situacao(doc([...dois, s("dono@x.test", { action: null })]))).toBe("assinado");
    expect(situacao(doc([s("dono@x.test", { action: null })]))).toBe("pendente"); // ninguém com papel: nunca "assinado"
  });
  it("uma recusa vale mais que as assinaturas", () => {
    const d = doc([s("a@x.test", { signed: { created_at: "2027-01-05T10:00:00Z" } }), s("b@x.test", { rejected: { created_at: "2027-01-06T10:00:00Z", reason: "valor errado" } })]);
    expect(situacao(d)).toBe("recusado"); expect(d.assinaturas[1]).toMatchObject({ motivo: "valor errado", link: "https://assina.test/b@x.test" });
  });
  it("resposta sem documento é erro, não documento vazio", () => expect(() => lerDocumento(null)).toThrow(/não devolveu/));
});

describe("aviso (webhook)", () => {
  it("só vale com o HMAC do corpo bruto", () => {
    const corpo = '{"event":{"type":"document.finished"}}', ok = createHmac("sha256", "segredo").update(corpo).digest("hex");
    expect(webhookValido(corpo, ok, "segredo")).toBe(true); expect(webhookValido(corpo, `sha256=${ok}`, "segredo")).toBe(true);
    expect(webhookValido(corpo + " ", ok, "segredo")).toBe(false); expect(webhookValido(corpo, ok, "outro")).toBe(false);
    expect(webhookValido(corpo, null, "segredo")).toBe(false); expect(webhookValido(corpo, ok, "")).toBe(false); expect(webhookValido(corpo, "curto", "segredo")).toBe(false);
  });
  it("acha o id do documento nos dois formatos e ignora o que não parece id", () => {
    expect(idsDoWebhook({ event: { data: { id: "0a1b2c3d4e5f" } } })).toEqual(["0a1b2c3d4e5f"]);
    expect(idsDoWebhook({ event: { data: { object: { id: "aaaa1111", document: "bbbb2222-cccc" } } } })).toEqual(["aaaa1111", "bbbb2222-cccc"]);
    expect(idsDoWebhook({ event: { data: { id: "'; DROP TABLE" } } })).toEqual([]); expect(idsDoWebhook(null)).toEqual([]);
  });
});
