/** Dúvidas frequentes (grupos do WhatsApp): grupos que entram, retenção, análise e ranking com o treino que já resolve. */
import { Hono } from "hono";
import { z } from "zod";
import { treinosDoTema } from "@place2u/domain";
import { sql } from "../db.ts";
import { body, AppError } from "../lib/http.ts";
import { requireAdmin } from "../lib/auth.ts";
import { gruposDoWhatsApp } from "./whatsapp.service.ts";
import { analisarDuvidas, configDuvidas, salvarRetencao, sincronizarGrupos } from "./duvidas.service.ts";
import { chaveIA } from "./plano.service.ts";

export const duvidasRoutes = new Hono();
type Row = Record<string, any>;
duvidasRoutes.use("*", async (c, next) => { if (["marketing", "cliente"].includes(c.get("viewer").papel)) throw new AppError(403, "Sem acesso."); await next(); });

duvidasRoutes.get("/", async (c) => {
  const [rk] = await sql<{ valor: Row }[]>`SELECT valor FROM config WHERE chave = 'duvidas_ranking'`;
  const treinos = await sql<{ id: string; titulo: string; erros: string[] }[]>`SELECT id, titulo, erros FROM treinos WHERE ativo`;
  const grupos = await sql<Row[]>`SELECT g.jid, g.nome, g.capturar, count(m.id)::int AS mensagens, max(m.recebida_em) AS ultima FROM whatsapp_grupos g LEFT JOIN mensagens_grupo m ON m.grupo_jid = g.jid GROUP BY g.jid ORDER BY g.capturar DESC, g.nome`;
  const ranking = rk?.valor ? { ...rk.valor, itens: (rk.valor.itens as Row[]).map((d) => ({ ...d, treinos: treinosDoTema(d.tema, [...treinos]).map((t) => ({ id: t.id, titulo: t.titulo })) })) } : null;
  return c.json({ ...(await configDuvidas()), ia: !!(await chaveIA()), grupos, ranking });
});

/** Busca os grupos em que o número da Place2u está (precisa do WhatsApp conectado). */
duvidasRoutes.post("/grupos/atualizar", async (c) => {
  requireAdmin(c.get("viewer"));
  try { await sincronizarGrupos(await gruposDoWhatsApp()); } catch (e) { throw new AppError(409, (e as Error).message); }
  return c.json({ ok: true });
});
duvidasRoutes.patch("/grupos/:jid", async (c) => {
  requireAdmin(c.get("viewer"));
  const b = await body(c, z.object({ capturar: z.boolean() }));
  const [r] = await sql<Row[]>`UPDATE whatsapp_grupos SET capturar = ${b.capturar}, atualizado_em = now() WHERE jid = ${c.req.param("jid")} RETURNING jid`;
  if (!r) throw new AppError(404, "Grupo não encontrado.");
  return c.json({ ok: true });
});
/** LGPD: apaga tudo o que foi guardado de um grupo. */
duvidasRoutes.delete("/grupos/:jid/mensagens", async (c) => {
  requireAdmin(c.get("viewer"));
  await sql`DELETE FROM mensagens_grupo WHERE grupo_jid = ${c.req.param("jid")}`;
  return c.json({ ok: true });
});
duvidasRoutes.put("/retencao", async (c) => {
  requireAdmin(c.get("viewer"));
  const b = await body(c, z.object({ retencao_dias: z.number().int().min(7).max(365) }));
  await salvarRetencao(b.retencao_dias);
  return c.json({ ok: true });
});
duvidasRoutes.post("/analisar", async (c) => {
  const b = await body(c, z.object({ dias: z.number().int().min(1).max(365).default(30) }));
  return c.json(await analisarDuvidas(b.dias));
});
