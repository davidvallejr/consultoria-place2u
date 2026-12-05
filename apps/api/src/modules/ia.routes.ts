/**
 * Configurações › Inteligência artificial (gestor): a chave da Anthropic que liga o copiloto ao vivo e o plano por IA.
 * Guardada na tabela config (chave "ia"); sem ela o sistema segue com a síntese e a leitura heurísticas.
 */
import { Hono } from "hono";
import { z } from "zod";
import { sql } from "../db.ts";
import { body, AppError } from "../lib/http.ts";
import { requireAdmin } from "../lib/auth.ts";
import { audit } from "../lib/audit.ts";
import { chaveIA, testarChaveIA } from "./plano.service.ts";

export const iaRoutes = new Hono();
iaRoutes.use("*", async (c, next) => { requireAdmin(c.get("viewer")); await next(); });

iaRoutes.get("/", async (c) => {
  const ia = await chaveIA();
  return c.json({ configurada: !!ia, origem: ia?.origem ?? null, final: ia ? ia.chave.slice(-4) : null, modelo: process.env.ANTHROPIC_MODEL || "claude-sonnet-5-5" });
});
/** Salva depois de testar: chave que não passa no teste não entra. */
iaRoutes.put("/", async (c) => {
  const v = c.get("viewer");
  const b = await body(c, z.object({ chave: z.string().trim().min(20).max(300) }));
  const erro = await testarChaveIA(b.chave);
  if (erro) throw new AppError(422, erro);
  await sql`INSERT INTO config (chave, valor) VALUES ('ia', ${sql.json({ chave: b.chave })}) ON CONFLICT (chave) DO UPDATE SET valor = EXCLUDED.valor, atualizado_em = now()`;
  await audit(sql, { userId: v.userId, entidade: "config", entidadeId: "ia", acao: "editar", depois: { final: b.chave.slice(-4) } });
  return c.json({ ok: true, final: b.chave.slice(-4) });
});
iaRoutes.delete("/", async (c) => {
  const v = c.get("viewer");
  await sql`DELETE FROM config WHERE chave = 'ia'`;
  await audit(sql, { userId: v.userId, entidade: "config", entidadeId: "ia", acao: "remover" });
  return c.json({ ok: true });
});
/** Testa a chave em uso (banco ou .env) sem salvar nada. */
iaRoutes.post("/testar", async (c) => {
  const ia = await chaveIA();
  if (!ia) throw new AppError(404, "Nenhuma chave configurada.");
  const erro = await testarChaveIA(ia.chave);
  if (erro) throw new AppError(422, erro);
  return c.json({ ok: true, origem: ia.origem });
});
