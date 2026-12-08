/** VallePay → plataforma: assinatura HMAC-SHA256 do corpo cru (cabeçalho X-Litoral-Signature: sha256=<hex>), como o webhook-dispatch do Litoral envia. */
import { createHmac, timingSafeEqual } from "node:crypto";

export function assinaturaValida(segredo: string, corpo: string, cabecalho: string | null | undefined): boolean {
  if (!segredo || !cabecalho) return false;
  const recebida = cabecalho.replace(/^sha256=/i, "").trim().toLowerCase();
  const esperada = createHmac("sha256", segredo).update(corpo, "utf8").digest("hex");
  if (!/^[0-9a-f]{64}$/.test(recebida)) return false;
  return timingSafeEqual(Buffer.from(recebida, "hex"), Buffer.from(esperada, "hex"));
}
export const assinar = (segredo: string, corpo: string) => `sha256=${createHmac("sha256", segredo).update(corpo, "utf8").digest("hex")}`;

/** a consultoria do pedido: origem_id (pedido criado com origem 'place2u-consultoria') ou ref/referencia */
export function consultoriaDoPayload(p: Record<string, any> | null | undefined): string | null {
  const v = p?.origem_id ?? p?.pedido?.origem_id ?? p?.ref ?? p?.referencia ?? p?.metadata?.ref ?? null;
  return typeof v === "string" && /^[0-9a-f-]{36}$/i.test(v) ? v.toLowerCase() : null;
}
export const ofertaDoPayload = (p: Record<string, any> | null | undefined): string | null => {
  const v = p?.oferta_id ?? p?.pedido?.oferta_id ?? p?.oferta ?? null;
  return v == null ? null : String(v);
};
