/**
 * Assinatura do webhook do CRM (header x-crm-signature). A documentação pública do CRM não diz o formato, então aceitamos os
 * usuais de HMAC-SHA256 do corpo cru com o segredo: hex ou base64, com ou sem "sha256=", e o estilo "t=<ts>,v1=<hex>" (assina
 * "<ts>.<corpo>", recusa se o ts tiver mais de 10 min). Comparação em tempo constante.
 */
import { createHmac, timingSafeEqual } from "node:crypto";

const igual = (a: string, b: string) => { const x = Buffer.from(a), y = Buffer.from(b); return x.length === y.length && timingSafeEqual(x, y); };
const hmac = (segredo: string, texto: string) => createHmac("sha256", segredo).update(texto, "utf8").digest();

export function assinaturaValida(corpo: string, cabecalho: string | null | undefined, segredo: string, agoraMs = Date.now()): boolean {
  if (!cabecalho || !segredo) return false;
  const h = cabecalho.trim();
  const partes = Object.fromEntries(h.split(",").map((p) => p.trim().split("=")).filter((p) => p.length === 2).map(([k, v]) => [k!.trim(), v!.trim()]));
  if (partes.t && partes.v1) {
    const ts = Number(partes.t), ms = ts > 1e12 ? ts : ts * 1000;
    if (!Number.isFinite(ms) || Math.abs(agoraMs - ms) > 10 * 60_000) return false;
    return igual(hmac(segredo, `${partes.t}.${corpo}`).toString("hex"), partes.v1.toLowerCase());
  }
  const v = h.replace(/^sha256=/i, ""), d = hmac(segredo, corpo);
  return igual(d.toString("hex"), v.toLowerCase()) || igual(d.toString("base64"), v) || igual(d.toString("base64url"), v);
}
