import { Hono } from "hono";
import { sql } from "../db.ts";
import { rateLimit } from "../lib/ratelimit.ts";

/** O navegador avisa quando uma tela quebra (o usuário veria tela branca). Fica no banco para o raio-x. */
export const errosFrontRoutes = new Hono();
const corta = (v: unknown, n: number) => (typeof v === "string" ? v.slice(0, n) : null);

errosFrontRoutes.post("/erro-front", rateLimit("erro-front", 30, 10 * 60_000), async (c) => {
  const b = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
  const tipo = ["render", "chunk", "js", "promessa"].includes(String(b.tipo)) ? String(b.tipo) : "js";
  const mensagem = corta(b.mensagem, 500);
  if (!mensagem) return c.json({ ok: false }, 400);
  await sql`INSERT INTO erros_front (tipo, rota, mensagem, detalhe, versao, navegador)
    VALUES (${tipo}, ${corta(b.rota, 300)}, ${mensagem}, ${corta(b.detalhe, 2000)}, ${corta(b.versao, 80)}, ${corta(c.req.header("user-agent"), 200)})`;
  // guarda só os últimos 30 dias
  if (Math.random() < 0.05) await sql`DELETE FROM erros_front WHERE ocorrido_em < now() - interval '30 days'`;
  console.warn(`[tela] ${tipo} ${b.rota ?? ""}: ${mensagem}`);
  return c.json({ ok: true });
});

/** Resumo para o /api/health: quantos erros de tela nas últimas 24 h. */
export async function errosFront24h(): Promise<number> {
  const [r] = await sql<{ n: number }[]>`SELECT count(*)::int AS n FROM erros_front WHERE ocorrido_em > now() - interval '24 hours'`.catch(() => [{ n: -1 }]);
  return r?.n ?? -1;
}
