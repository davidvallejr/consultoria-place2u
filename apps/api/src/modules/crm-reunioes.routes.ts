/** Reuniões comerciais com o CRM: webhook público (assinado) e a tela da gestão com o que chegou e o que saiu. */
import { Hono } from "hono";
import { AppError } from "../lib/http.ts";
import type { Viewer } from "../lib/auth.ts";
import { rateLimit } from "../lib/ratelimit.ts";
import { painelReunioesCRM, receberWebhook, reprocessar } from "./crm-reunioes.service.ts";

/** POST /api/public/crm/reunioes — o CRM avisa reunião agendada/alterada/concluída/cancelada (header x-crm-signature) */
export const crmWebhookRoutes = new Hono();
crmWebhookRoutes.post("/reunioes", rateLimit("crm-reunioes", 600, 60_000), async (c) => {
  const cru = await c.req.text();
  if (cru.length > 2_000_000) return c.json({ error: "corpo grande demais" }, 413);
  const r = await receberWebhook(cru, c.req.header("x-crm-signature") ?? null);
  return c.json({ ok: r.http === 200, status: r.status, detalhe: r.detalhe }, r.http as 200);
});

export const crmReunioesRoutes = new Hono<{ Variables: { viewer: Viewer } }>();
const gestao = (v: Viewer) => { if (!(v.isAdmin || v.papel === "head")) throw new AppError(403, "Só a gestão vê a integração com o CRM."); };
crmReunioesRoutes.get("/", async (c) => { gestao(c.get("viewer")); return c.json(await painelReunioesCRM()); });
crmReunioesRoutes.post("/fila/:id/reprocessar", async (c) => {
  gestao(c.get("viewer"));
  if (!(await reprocessar(c.req.param("id")))) throw new AppError(404, "Envio não encontrado.");
  return c.json({ ok: true });
});
