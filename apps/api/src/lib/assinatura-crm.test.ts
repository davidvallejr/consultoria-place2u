import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { assinaturaValida } from "./assinatura-crm.ts";

const S = "segredo-de-teste", corpo = JSON.stringify({ event: "reuniao.agendada", deal: { id: "d1" } });
const hex = createHmac("sha256", S).update(corpo).digest("hex"), b64 = createHmac("sha256", S).update(corpo).digest("base64");
describe("assinatura do webhook do CRM", () => {
  it("aceita hex, sha256=hex e base64", () => {
    expect(assinaturaValida(corpo, hex, S)).toBe(true); expect(assinaturaValida(corpo, `sha256=${hex}`, S)).toBe(true); expect(assinaturaValida(corpo, b64, S)).toBe(true);
  });
  it("recusa corpo mexido, segredo errado ou sem cabeçalho", () => {
    expect(assinaturaValida(corpo + " ", hex, S)).toBe(false); expect(assinaturaValida(corpo, hex, "outro")).toBe(false); expect(assinaturaValida(corpo, null, S)).toBe(false); expect(assinaturaValida(corpo, hex, "")).toBe(false);
  });
  it("t=,v1=: assina ts.corpo e recusa velho", () => {
    const t = Math.floor(Date.now() / 1000), v1 = createHmac("sha256", S).update(`${t}.${corpo}`).digest("hex");
    expect(assinaturaValida(corpo, `t=${t},v1=${v1}`, S)).toBe(true);
    expect(assinaturaValida(corpo, `t=${t},v1=${v1}`, S, Date.now() + 11 * 60_000)).toBe(false);
  });
});
