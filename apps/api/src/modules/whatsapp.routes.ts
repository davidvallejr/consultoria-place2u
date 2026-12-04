/** Painel do número (gestor): status/QR, conectar, desconectar, mensagem de teste. */
import { Hono } from "hono";
import { z } from "zod";
import { body, AppError } from "../lib/http.ts";
import { requireAdmin } from "../lib/auth.ts";
import { conectarWhatsApp, desconectarWhatsApp, enviarWhatsApp, statusWhatsApp } from "./whatsapp.service.ts";
import { telefoneWhats } from "./avisos.service.ts";

export const whatsappRoutes = new Hono();
whatsappRoutes.use("*", async (c, next) => { requireAdmin(c.get("viewer")); await next(); });

whatsappRoutes.get("/", (c) => c.json(statusWhatsApp()));
whatsappRoutes.post("/conectar", async (c) => { await conectarWhatsApp(); return c.json(statusWhatsApp()); });
whatsappRoutes.post("/desconectar", async (c) => { await desconectarWhatsApp(); return c.json(statusWhatsApp()); });
whatsappRoutes.post("/teste", async (c) => {
  const b = await body(c, z.object({ telefone: z.string().trim().min(8).max(30) }));
  const d = telefoneWhats(b.telefone);
  if (!d) throw new AppError(422, "Telefone inválido.");
  try { await enviarWhatsApp(d, "✅ Teste da Agenda Place2u: os avisos vão chegar por aqui."); }
  catch (e) { throw new AppError(409, (e as Error).message); }
  return c.json({ ok: true });
});
