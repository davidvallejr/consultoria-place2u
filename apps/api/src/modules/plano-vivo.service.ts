/**
 * O plano ao vivo guardado CIFRADO no banco (AES-256-GCM, mesma chave do cofre das integrações: data/segredo.key).
 * Em eventos.plano_vivo fica só {"c":"v1:…"}; quem lê o banco direto não vê o que o cliente aprovou ou recusou.
 * Lê também o formato antigo (JSON aberto) para não perder nada.
 */
import { planoVivo as PV } from "@place2u/domain";
import { sql } from "../db.ts";
import { cifrar, decifrar } from "./integracoes.service.ts";

export async function lerPlano(bruto: unknown): Promise<PV.PlanoVivo> {
  const c = (bruto as { c?: unknown } | null)?.c;
  if (typeof c === "string") { const t = await decifrar(c); return t ? PV.planoDe(JSON.parse(t)) : PV.planoVazio(); }
  return PV.planoDe(bruto);
}
export async function guardarPlano(sala: string, plano: PV.PlanoVivo) {
  await sql`UPDATE eventos SET plano_vivo = ${sql.json({ c: await cifrar(JSON.stringify(plano)) })} WHERE sala = ${sala}`;
}
