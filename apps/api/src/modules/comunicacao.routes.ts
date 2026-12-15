/** /api/comunicacoes — "Enviar para o cliente": prévia, envio (agora ou agendado), histórico e o que foi feito e o cliente ainda não sabe. */
import { Hono } from "hono";
import { z } from "zod";
import { comunicacao as C } from "@place2u/domain";
import type { Viewer } from "../lib/auth.ts";
import { AppError, body, query } from "../lib/http.ts";
import { cancelarEnvio, dispensar, exigirCliente, historicoDoCliente, pedirEnvio, pendencias, previa, situacoes } from "./comunicacao.service.ts";

export const comunicacaoRoutes = new Hono<{ Variables: { viewer: Viewer } }>();
const r = comunicacaoRoutes, uuid = z.string().uuid(), item = { tipo: z.enum(C.TIPOS), ref: uuid };
r.use("*", async (c, next) => {
  if (!["admin", "head", "especialista"].includes(c.get("viewer").papel)) throw new AppError(403, "Quem fala com o cliente por aqui é a equipe que atende ele.");
  await next();
});

r.get("/previa", async (c) => { const q = query(c, z.object(item)); return c.json(await previa(c.get("viewer"), q.tipo, q.ref)); });
r.get("/situacoes", async (c) => {
  const q = query(c, z.object({ tipo: z.enum(C.TIPOS), refs: z.string().max(4000).transform((s) => s.split(",").filter(Boolean)).pipe(z.array(uuid).min(1).max(100)) }));
  return c.json(await situacoes(c.get("viewer"), q.tipo, q.refs));
});
r.get("/pendencias", async (c) => {
  const v = c.get("viewer"), { cliente } = query(c, z.object({ cliente: uuid.optional() }));
  if (cliente) await exigirCliente(v, cliente);
  return c.json({ items: await pendencias(v, cliente) });
});
r.get("/cliente/:id", async (c) => {
  const id = uuid.safeParse(c.req.param("id"));
  if (!id.success) throw new AppError(404, "Cliente não encontrado.");
  await exigirCliente(c.get("viewer"), id.data);
  return c.json({ items: await historicoDoCliente(id.data) });
});
r.post("/", async (c) => {
  const b = await body(c, z.object({ ...item, destino: z.string().min(3).max(120), texto: z.string().trim().min(5).max(6000), agendado_para: z.string().datetime({ offset: true }).nullable().optional(), reenviar: z.boolean().optional() }));
  return c.json(await pedirEnvio(c.get("viewer"), b), 201);
});
r.post("/dispensar", async (c) => { const b = await body(c, z.object(item)); await dispensar(c.get("viewer"), b.tipo, b.ref); return c.json({ ok: true }); });
r.post("/:id/cancelar", async (c) => {
  const id = uuid.safeParse(c.req.param("id"));
  if (!id.success) throw new AppError(404, "Envio não encontrado.");
  await cancelarEnvio(c.get("viewer"), id.data); return c.json({ ok: true });
});
