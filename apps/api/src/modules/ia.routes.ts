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
import { gastoIAHoje, MAX_IA_POR_REUNIAO } from "./ao-vivo.service.ts";
import { env } from "../env.ts";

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

// ── OpenAI: liga a IA econômica do termômetro ao vivo (gpt-5-mini, poucas chamadas por reunião, teto diário)
async function chaveOpenAI(): Promise<{ chave: string; origem: "banco" | "env" } | null> {
  const [r] = await sql<{ valor: { chave?: string } }[]>`SELECT valor FROM config WHERE chave = 'ia_openai'`;
  if (r?.valor?.chave) return { chave: r.valor.chave, origem: "banco" };
  return env.OPENAI_API_KEY ? { chave: env.OPENAI_API_KEY, origem: "env" } : null;
}
/** Testa listando os modelos (não gasta nada); devolve o erro legível ou null. */
async function testarOpenAI(chave: string): Promise<string | null> {
  try {
    const r = await fetch(`${env.OPENAI_BASE_URL}/models`, { headers: { authorization: `Bearer ${chave}` }, signal: AbortSignal.timeout(15_000) });
    if (r.status === 401) return "Chave inválida (a OpenAI recusou).";
    if (r.status === 429) return "A OpenAI recusou por limite/créditos (429). Confira o saldo e o limite do projeto.";
    if (!r.ok) return `A OpenAI respondeu ${r.status}.`;
    return null;
  } catch { return "Não consegui falar com a OpenAI agora. Tente de novo em instantes."; }
}
iaRoutes.get("/openai", async (c) => {
  const k = await chaveOpenAI(), g = await gastoIAHoje();
  return c.json({ configurada: !!k, origem: k?.origem ?? null, final: k ? k.chave.slice(-4) : null, modelo: env.OPENAI_MODEL, max_por_reuniao: MAX_IA_POR_REUNIAO, gasto_hoje_usd: g.usd, chamadas_hoje: g.chamadas, teto_usd: g.teto });
});
iaRoutes.put("/openai", async (c) => {
  const v = c.get("viewer");
  const b = await body(c, z.object({ chave: z.string().trim().min(20).max(300).regex(/^sk-/, "A chave da OpenAI começa com sk-").refine((k) => !k.startsWith("sk-ant-"), "Essa é uma chave da Anthropic — ela vai no bloco de baixo.") }));
  const erro = await testarOpenAI(b.chave);
  if (erro) throw new AppError(422, erro);
  await sql`INSERT INTO config (chave, valor) VALUES ('ia_openai', ${sql.json({ chave: b.chave })}) ON CONFLICT (chave) DO UPDATE SET valor = EXCLUDED.valor, atualizado_em = now()`;
  await audit(sql, { userId: v.userId, entidade: "config", entidadeId: "ia_openai", acao: "editar", depois: { final: b.chave.slice(-4) } });
  return c.json({ ok: true, final: b.chave.slice(-4) });
});
iaRoutes.post("/openai/testar", async (c) => {
  const k = await chaveOpenAI();
  if (!k) throw new AppError(404, "Nenhuma chave da OpenAI configurada.");
  const erro = await testarOpenAI(k.chave);
  if (erro) throw new AppError(422, erro);
  return c.json({ ok: true, origem: k.origem });
});
iaRoutes.delete("/openai", async (c) => {
  const v = c.get("viewer");
  await sql`DELETE FROM config WHERE chave = 'ia_openai'`;
  await audit(sql, { userId: v.userId, entidade: "config", entidadeId: "ia_openai", acao: "remover" });
  return c.json({ ok: true });
});
