/** Painel do número (gestor): status/QR, conectar, desconectar, mensagem de teste. */
import { Hono } from "hono";
import { z } from "zod";
import { body, AppError } from "../lib/http.ts";
import { requireAdmin } from "../lib/auth.ts";
import { sql } from "../db.ts";
import { audit } from "../lib/audit.ts";
import { descartarAtrasados, mensagensLigadas } from "../lib/mensagens.ts";
import { modoAutomacoes } from "./automacao.service.ts";
import { conectarWhatsApp, desconectarWhatsApp, enviarWhatsApp, statusWhatsApp } from "./whatsapp.service.ts";
import { telefoneWhats } from "./avisos.service.ts";

export const whatsappRoutes = new Hono();
whatsappRoutes.use("*", async (c, next) => { requireAdmin(c.get("viewer")); await next(); });

whatsappRoutes.get("/", async (c) => {
  const [a] = await sql<{ n: number }[]>`SELECT count(*)::int AS n FROM automacoes WHERE ativo`;
  return c.json({ ...statusWhatsApp(), modulo: { ativo: await mensagensLigadas(), envio_real: (await modoAutomacoes()) === "real", automacoes: a?.n ?? 0 } });
});
/** liga ou desliga o módulo Mensagens para todos (só a diretoria) */
whatsappRoutes.put("/modulo", async (c) => {
  const v = c.get("viewer"), { ativo } = await body(c, z.object({ ativo: z.boolean() })), antes = await mensagensLigadas();
  const descartados = ativo && !antes ? await descartarAtrasados() : 0;
  await sql`INSERT INTO config (chave, valor) VALUES ('modulo_mensagens', ${sql.json({ ativo })}) ON CONFLICT (chave) DO UPDATE SET valor = EXCLUDED.valor, atualizado_em = now()`;
  if (antes !== ativo) await audit(sql, { userId: v.userId, entidade: "config", entidadeId: "modulo_mensagens", acao: "editar", antes: { ativo: antes }, depois: { ativo, descartados } });
  return c.json({ ok: true, ativo, descartados });
});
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
