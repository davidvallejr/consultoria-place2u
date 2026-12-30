/** Fluxos visuais: a diretoria e os heads guardam uma página animada e apresentam em tela cheia. A tela abre o HTML isolado, sem script. */
import { Hono } from "hono";
import { z } from "zod";
import { sql } from "../db.ts";
import { AppError, body, notFound } from "../lib/http.ts";
import { audit } from "../lib/audit.ts";

export const fluxosRoutes = new Hono();
fluxosRoutes.use("*", async (c, next) => { if (!["admin", "head"].includes(c.get("viewer").papel)) throw new AppError(403, "Só a diretoria e os heads veem os fluxos."); await next(); });
const idDe = (id: string) => { if (!z.string().uuid().safeParse(id).success) throw notFound("Fluxo não encontrado."); return id; };

fluxosRoutes.get("/", async (c) => c.json({ itens: await sql`SELECT id, titulo, por_nome, criado_em FROM fluxos ORDER BY criado_em DESC` }));
fluxosRoutes.post("/", async (c) => {
  const v = c.get("viewer"), b = await body(c, z.object({ titulo: z.string().trim().min(3, "Dê um nome ao fluxo.").max(160), html: z.string().min(20, "O arquivo está vazio.").max(3_000_000, "O arquivo passa de 3 MB.") }));
  const [n] = await sql<{ id: string }[]>`INSERT INTO fluxos (titulo, html, por, por_nome) VALUES (${b.titulo}, ${b.html}, ${v.userId}, ${v.nome}) RETURNING id`;
  await audit(sql, { userId: v.userId, entidade: "fluxo", entidadeId: n!.id, acao: "criar", depois: { titulo: b.titulo } });
  return c.json({ id: n!.id }, 201);
});
fluxosRoutes.get("/:id", async (c) => {
  const [f] = await sql`SELECT id, titulo, html FROM fluxos WHERE id = ${idDe(c.req.param("id"))}`; if (!f) throw notFound("Fluxo não encontrado.");
  return c.json(f);
});
fluxosRoutes.delete("/:id", async (c) => {
  const v = c.get("viewer"), [f] = await sql<{ id: string; titulo: string }[]>`DELETE FROM fluxos WHERE id = ${idDe(c.req.param("id"))} RETURNING id, titulo`; if (!f) throw notFound("Fluxo não encontrado.");
  await audit(sql, { userId: v.userId, entidade: "fluxo", entidadeId: f.id, acao: "apagar", antes: { titulo: f.titulo } });
  return c.json({ ok: true });
});
