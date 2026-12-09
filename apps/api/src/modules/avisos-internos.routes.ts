/** Sininho de avisos da pessoa logada (ex.: CS fica sabendo do que o cliente marcou sozinho). */
import { Hono } from "hono";
import { sql } from "../db.ts";
import type { Viewer } from "../lib/auth.ts";

export const avisosInternosRoutes = new Hono<{ Variables: { viewer: Viewer } }>();
avisosInternosRoutes.get("/", async (c) => {
  const v = c.get("viewer"); if (!v.especialistaId) return c.json({ items: [], naoLidas: 0 });
  const items = await sql`SELECT id, tipo, titulo, texto, link, lida_em, criado_em FROM notificacoes WHERE especialista_id = ${v.especialistaId} ORDER BY criado_em DESC LIMIT 30`;
  const [n] = await sql<{ n: number }[]>`SELECT count(*)::int AS n FROM notificacoes WHERE especialista_id = ${v.especialistaId} AND lida_em IS NULL`;
  return c.json({ items, naoLidas: n?.n ?? 0 });
});
avisosInternosRoutes.post("/lidas", async (c) => {
  const v = c.get("viewer"); if (v.especialistaId) await sql`UPDATE notificacoes SET lida_em = now() WHERE especialista_id = ${v.especialistaId} AND lida_em IS NULL`;
  return c.json({ ok: true });
});
