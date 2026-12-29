/** Painel de integrações (só admin) + entrada pública dos canais externos (Meta, Calendly, Cal.com). Ver integracoes.service.ts. */
import { Hono } from "hono";
import { z } from "zod";
import { requireAdmin } from "../lib/auth.ts";
import { audit } from "../lib/audit.ts";
import { sql } from "../db.ts";
import { body } from "../lib/http.ts";
import { rateLimit } from "../lib/ratelimit.ts";
import { eventos, metaReceber, metaVerificar, painel, salvar, testar, webhookAgenda } from "./integracoes.service.ts";

export const integracoesRoutes = new Hono();
integracoesRoutes.use("*", async (c, next) => { requireAdmin(c.get("viewer")); await next(); });
integracoesRoutes.get("/", async (c) => c.json(await painel()));
integracoesRoutes.put("/:id", async (c) => {
  const v = c.get("viewer");
  const b = await body(c, z.object({ campos: z.record(z.string(), z.string().max(20_000).nullable()).default({}), gerar: z.array(z.string()).max(5).default([]) }));
  await salvar(c.req.param("id"), b.campos, v.nome, b.gerar);
  // auditoria sem o valor: só quais campos mudaram
  await audit(sql, { userId: v.userId, entidade: "integracao", entidadeId: c.req.param("id"), acao: "editar", depois: { campos: Object.keys(b.campos), gerar: b.gerar } });
  return c.json({ ok: true });
});
integracoesRoutes.post("/:id/testar", async (c) => c.json(await testar(c.req.param("id"))));
integracoesRoutes.get("/:id/eventos", async (c) => c.json({ itens: await eventos(c.req.param("id")) }));

export const webhooksPublicRoutes = new Hono();
webhooksPublicRoutes.use("*", rateLimit("webhooks", 600, 60_000));
webhooksPublicRoutes.get("/meta", async (c) => {
  const r = await metaVerificar(c.req.query("hub.mode"), c.req.query("hub.verify_token"), c.req.query("hub.challenge"));
  return r === null ? c.text("token inválido", 403) : c.text(r);
});
webhooksPublicRoutes.post("/meta", async (c) => { await metaReceber(await c.req.text(), c.req.header("x-hub-signature-256")); return c.text("ok"); });
// Autentique: o aviso só manda conferir o documento na API (o conteúdo dele não é tomado como verdade)
webhooksPublicRoutes.post("/autentique", async (c) => c.json(await (await import("./assinaturas.service.ts")).receberAviso(await c.req.text(), c.req.header("x-autentique-signature"))));
webhooksPublicRoutes.post("/:canal", async (c) => { await webhookAgenda(c.req.param("canal"), c.req.query("token") ?? c.req.header("x-webhook-token"), await c.req.json().catch(() => ({}))); return c.json({ ok: true }); });
