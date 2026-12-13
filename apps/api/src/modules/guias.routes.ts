/** Guia de cada tela: o que a pessoa já viu. O texto mora em apps/web/src/lib/guia-telas.ts e a regra em packages/domain/src/guia.ts. */
import { Hono } from "hono";
import { z } from "zod";
import { guia as G } from "@place2u/domain";
import { sql } from "../db.ts";
import { body } from "../lib/http.ts";

export const guiasRoutes = new Hono();

guiasRoutes.get("/", async (c) => {
  const [u] = await sql<{ guias: unknown }[]>`SELECT guias FROM usuarios WHERE id = ${c.get("viewer").userId}`;
  return c.json(G.lerGuias(u?.guias));
});

guiasRoutes.put("/", async (c) => {
  const b = await body(c, z.object({ tela: z.string().regex(/^[a-z0-9-]{2,40}$/), parar: z.boolean().default(false) }));
  const id = c.get("viewer").userId;
  const novo = await sql.begin(async (tx) => {
    const [u] = await tx<{ guias: unknown }[]>`SELECT guias FROM usuarios WHERE id = ${id} FOR UPDATE`;
    const e = G.lerGuias(u?.guias);
    if (!e.telas[b.tela] && Object.keys(e.telas).length >= 100) return e;
    const n = G.marcarGuia(e, b.tela, b.parar);
    await tx`UPDATE usuarios SET guias = ${tx.json(n as never)} WHERE id = ${id}`;
    return n;
  });
  return c.json(novo);
});
