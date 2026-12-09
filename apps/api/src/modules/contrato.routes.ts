/** Assinatura do contrato: público (/api/public/assinar/:token, /api/public/verificar/:codigo) e painel (/api/contratos/:id/assinatura, /api/contratos/config). */
import { Hono } from "hono";
import { z } from "zod";
import { sql } from "../db.ts";
import { body, notFound, AppError } from "../lib/http.ts";
import { clientIp, requirePode } from "../lib/auth.ts";
import { rateLimit } from "../lib/ratelimit.ts";
import { assinar, assinaturasDoContrato, configContrato, enviarCodigo, pedirAssinatura, prepararContrato, salvarConfigContrato, sessaoPublica, verificacaoPublica, verificarOtp } from "./contrato.service.ts";

export const contratoPublicRoutes = new Hono();
export const contratoRoutes = new Hono();
type Row = Record<string, any>;
const meta = (c: any) => ({ ip: clientIp(c), userAgent: c.req.header("user-agent") ?? null });

contratoPublicRoutes.use("/assinar/*", rateLimit("assinar", 120, 60_000));
contratoPublicRoutes.get("/assinar/:token", async (c) => c.json(await sessaoPublica(c.req.param("token"), meta(c))));
contratoPublicRoutes.post("/assinar/:token/codigo", rateLimit("assinar-codigo", 6, 10 * 60_000), async (c) => c.json(await enviarCodigo(c.req.param("token"), { ip: clientIp(c) })));
contratoPublicRoutes.post("/assinar/:token/verificar", rateLimit("assinar-verificar", 15, 10 * 60_000), async (c) => {
  const b = await body(c, z.object({ codigo: z.string().trim().min(4).max(12) }));
  return c.json(await verificarOtp(c.req.param("token"), b.codigo, meta(c)));
});
contratoPublicRoutes.post("/assinar/:token/assinar", async (c) => {
  const b = await body(c, z.object({ sessao: z.string().min(10), metodo: z.enum(["desenho", "digitada"]), nome: z.string().trim().min(3).max(80), fonte: z.string().max(30).nullable().optional(), imagem: z.string().max(400_000).nullable().optional(), aceite: z.boolean(),
    geo: z.object({ lat: z.number(), lng: z.number(), precisao: z.number().nullable().optional() }).nullable().optional(), fuso: z.string().max(60).nullable().optional(), tela: z.string().max(40).nullable().optional() }));
  return c.json(await assinar(c.req.param("token"), b, meta(c)));
});
contratoPublicRoutes.get("/verificar/:codigo", rateLimit("verificar", 60, 60_000), async (c) => c.json(await verificacaoPublica(c.req.param("codigo"))));

// ── painel
contratoRoutes.get("/config", async (c) => { requirePode(c.get("viewer"), "contratos"); return c.json(await configContrato()); });
contratoRoutes.put("/config", async (c) => {
  requirePode(c.get("viewer"), "contratos");
  const b = await body(c, z.object({ empresa: z.object({ nome: z.string().trim().min(2).max(120), documento: z.string().trim().max(30).nullable(), endereco: z.string().trim().max(200).nullable(), cidade: z.string().trim().max(80).nullable() }),
    clausulas: z.array(z.object({ titulo: z.string().trim().max(120), texto: z.string().trim().max(4000), substitui: z.string().max(40).nullable().optional() })).max(30), forma_pagamento: z.string().trim().max(200).nullable(), exigir: z.boolean() }));
  await salvarConfigContrato(b);
  return c.json({ ok: true });
});
async function contratoDe(c: any) {
  const v = c.get("viewer");
  if (v.papel === "marketing") throw new AppError(403, "Sem acesso.");
  const [k] = await sql<Row[]>`SELECT id, especialista_id FROM contratos WHERE id = ${c.req.param("id")}`;
  if (!k) throw notFound("Contrato não encontrado.");
  if (v.papel === "especialista" && v.especialistaId !== k.especialista_id) throw new AppError(403, "Contrato de outro consultor.");
  return k;
}
contratoRoutes.get("/:id/assinatura", async (c) => { const k = await contratoDe(c); return c.json({ items: await assinaturasDoContrato(k.id) }); });
contratoRoutes.post("/:id/assinatura/pedir", async (c) => { const k = await contratoDe(c); return c.json(await pedirAssinatura(k.id, c.get("viewer").userId), 201); });
contratoRoutes.post("/:id/assinatura/nova", async (c) => {
  const k = await contratoDe(c); requirePode(c.get("viewer"), "contratos");
  const { doc } = await prepararContrato(k.id, { por: c.get("viewer").userId, forcar: true });
  return c.json({ id: doc.id, codigo: doc.dados.codigo, versao: doc.dados.versao }, 201);
});
