/** Primeiros passos de quem está começando: o que já marcou e o que o sistema percebe sozinho. O conteúdo mora em apps/web/src/lib/primeiros-passos.ts. */
import { Hono } from "hono";
import { z } from "zod";
import { sql } from "../db.ts";
import { body } from "../lib/http.ts";

export const primeirosPassosRoutes = new Hono();

primeirosPassosRoutes.get("/", async (c) => {
  const v = c.get("viewer");
  const [u] = await sql<{ feitos: string[] }[]>`SELECT primeiros_passos AS feitos FROM usuarios WHERE id = ${v.userId}`;
  const [a] = v.especialistaId ? await sql<Record<string, boolean>[]>`SELECT
      (EXISTS (SELECT 1 FROM agendas_externas WHERE especialista_id = e.id) OR e.google_oauth IS NOT NULL) AS "trazer-agenda",
      EXISTS (SELECT 1 FROM jsonb_each(e.janelas) j WHERE jsonb_typeof(j.value) = 'array' AND jsonb_array_length(j.value) > 0) AS "janelas",
      EXISTS (SELECT 1 FROM eventos ev WHERE ev.tipo = 'escalacao' AND e.id = ANY(ev.participantes)) AS "pedir-ajuda"
    FROM especialistas e WHERE e.id = ${v.especialistaId}` : [];
  return c.json({ feitos: [...new Set([...(u?.feitos ?? []), ...Object.entries(a ?? {}).filter(([, ok]) => ok).map(([id]) => id)])] });
});

primeirosPassosRoutes.put("/", async (c) => {
  const b = await body(c, z.object({ id: z.string().regex(/^[a-z-]{3,40}$/), feito: z.boolean() }));
  await sql`UPDATE usuarios SET primeiros_passos = array_remove(primeiros_passos, ${b.id}) ${b.feito ? sql`|| ${[b.id]}::text[]` : sql``}
    WHERE id = ${c.get("viewer").userId} AND (cardinality(primeiros_passos) < 60 OR NOT ${b.feito})`;
  return c.json({ ok: true });
});
