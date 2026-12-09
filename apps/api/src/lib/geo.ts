/**
 * De onde veio o acesso. O site passa pela Cloudflare: ela manda o país (CF-IPCountry) sempre e, com "Add visitor location
 * headers" ligado (Rules › Managed Transforms), também estado, cidade e coordenadas. Sem esses cabeçalhos: só o IP.
 */
import type { Context } from "hono";
import { sql } from "../db.ts";
import { clientIp } from "./auth.ts";

export interface Geo { ip: string | null; pais: string | null; regiao: string | null; cidade: string | null; lat: number | null; lon: number | null }
const dec = (s: string | undefined) => { if (!s) return null; try { return decodeURIComponent(s); } catch { return s; } };
export function geoDe(c: Context): Geo {
  const h = (n: string) => c.req.header(n) || undefined;
  const pais = h("cf-ipcountry"); const lat = Number(h("cf-iplatitude")), lon = Number(h("cf-iplongitude"));
  return { ip: h("cf-connecting-ip") ?? clientIp(c), pais: pais && pais !== "XX" ? pais : null, regiao: dec(h("cf-region") ?? h("cf-region-code")), cidade: dec(h("cf-ipcity")),
    lat: Number.isFinite(lat) && h("cf-iplatitude") ? lat : null, lon: Number.isFinite(lon) && h("cf-iplongitude") ? lon : null };
}
/** registra um acesso (login, código, Google ou o cliente abrindo o link). Link do cliente: no máximo 1 por hora. */
export async function registrarAcesso(c: Context, quem: { usuario_id?: string | null; cliente_id?: string | null; nome: string }, origem: "login" | "codigo" | "google" | "link_cliente") {
  try {
    if (origem === "link_cliente" && quem.cliente_id) {
      const [r] = await sql`SELECT 1 FROM acessos WHERE cliente_id = ${quem.cliente_id} AND origem = 'link_cliente' AND em > now() - interval '1 hour'`;
      if (r) return;
    }
    const g = geoDe(c);
    await sql`INSERT INTO acessos (usuario_id, cliente_id, nome, origem, ip, pais, regiao, cidade, lat, lon, user_agent)
      VALUES (${quem.usuario_id ?? null}, ${quem.cliente_id ?? null}, ${quem.nome.slice(0, 120)}, ${origem}, ${g.ip}, ${g.pais}, ${g.regiao}, ${g.cidade}, ${g.lat}, ${g.lon}, ${(c.req.header("user-agent") ?? "").slice(0, 300)})`;
  } catch (e) { console.error("[acessos]", (e as Error).message); }
}
