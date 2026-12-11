/**
 * /api/datas-importantes — datas da empresa acima do multicalendário.
 * Ver: toda a equipe. Criar, editar, ligar pessoas, "Enviar para todos", importar iCal: diretoria, heads, líderes, especialistas.
 * Rotas fixas (/calendarios, /discord, /ical, /comunicados) vêm ANTES de /:id.
 */
import { Hono } from "hono";
import { z } from "zod";
import type { Viewer } from "../lib/auth.ts";
import { AppError, body } from "../lib/http.ts";
import * as svc from "./datas-importantes.service.ts";

export const datasImportantesRoutes = new Hono<{ Variables: { viewer: Viewer } }>();
const r = datasImportantesRoutes;
type C = { get: (k: "viewer") => Viewer };

const gestor = (c: C) => { const v = c.get("viewer"); if (!svc.podeGerirDatas(v)) throw new AppError(403, "Só diretoria, heads e especialistas mexem nas datas importantes."); return v; };
const dataIso = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "data inválida (AAAA-MM-DD)");
const esquema = z.object({
  titulo: z.string().trim().min(1).max(200),
  descricao: z.string().max(2000).nullish(),
  data: dataIso,
  data_fim: dataIso.nullish(),
  tipo: z.enum(svc.TIPOS_DATA).optional(),
  cor: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  recorrente: z.enum(["anual", "mensal"]).nullish(),
});

// ── leitura (equipe toda)
r.get("/", async (c) => {
  const q = z.object({ de: dataIso, ate: dataIso }).parse(c.req.query());
  if (q.ate < q.de) throw new AppError(422, "Período inválido.");
  return c.json({ datas: await svc.listarDatas(q.de, q.ate), pode_gerir: svc.podeGerirDatas(c.get("viewer")) });
});
r.get("/ical", async (c) => c.json({ url: svc.urlFeedDatas(await svc.tokenFeedDatas()) }));

// ── configuração e calendários de fora (gestão)
r.get("/discord", async (c) => { gestor(c); return c.json(await svc.discordConfigurado()); });
r.put("/discord", async (c) => {
  const v = c.get("viewer");
  if (!v.isAdmin && v.papel !== "admin" && v.papel !== "head") throw new AppError(403, "Só diretoria e heads configuram o Discord.");
  const b = await body(c, z.object({ url: z.string().trim().max(300).nullable() }));
  await svc.configurarDiscord(b.url || null);
  return c.json(await svc.discordConfigurado());
});
r.get("/comunicados", async (c) => { gestor(c); return c.json(await svc.listarComunicados()); });
r.get("/calendarios", async (c) => { gestor(c); return c.json(await svc.listarCalendarios()); });
r.post("/calendarios", async (c) => {
  const v = gestor(c);
  const b = await body(c, z.object({ nome: z.string().trim().min(1).max(80), url: z.string().trim().min(8).max(2000), cor: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional() }));
  return c.json(await svc.adicionarCalendario(b, v.userId), 201);
});
r.post("/calendarios/:cid/sincronizar", async (c) => { gestor(c); return c.json(await svc.sincronizarCalendario(c.req.param("cid"))); });
r.delete("/calendarios/:cid", async (c) => { gestor(c); await svc.excluirCalendario(c.req.param("cid")); return c.json({ ok: true }); });

// ── datas (gestão)
r.post("/varejo", async (c) => { const v = gestor(c); return c.json(await svc.adicionarVarejo(v.userId)); });
r.post("/", async (c) => {
  const v = gestor(c);
  const b = await body(c, esquema.extend({ todos: z.boolean().default(true) }));
  const { todos, ...dados } = b;
  return c.json(await svc.criarData(dados, v.userId, todos), 201);
});
r.get("/:id", async (c) => c.json(await svc.buscarData(c.req.param("id"))));
r.patch("/:id", async (c) => { gestor(c); return c.json(await svc.atualizarData(c.req.param("id"), await body(c, esquema.partial()))); });
r.delete("/:id", async (c) => { gestor(c); await svc.excluirData(c.req.param("id")); return c.json({ ok: true }); });
r.get("/:id/texto-padrao", async (c) => { gestor(c); return c.json({ texto: svc.textoPadrao(await svc.buscarData(c.req.param("id"))) }); });

r.post("/:id/pessoas", async (c) => {
  gestor(c);
  const b = await body(c, z.object({ especialista_id: z.string().uuid(), papel: z.enum(["responsavel", "envolvido"]).default("envolvido") }));
  await svc.vincularPessoa(c.req.param("id"), b.especialista_id, b.papel);
  return c.json(await svc.buscarData(c.req.param("id")));
});
r.post("/:id/pessoas/todos", async (c) => { gestor(c); await svc.vincularTodos(c.req.param("id")); return c.json(await svc.buscarData(c.req.param("id"))); });
r.delete("/:id/pessoas/:eid", async (c) => { gestor(c); await svc.desvincularPessoa(c.req.param("id"), c.req.param("eid")); return c.json(await svc.buscarData(c.req.param("id"))); });

/** "Enviar para todos": Discord (Avisos) + sininho */
r.post("/:id/enviar", async (c) => {
  const v = gestor(c);
  const b = await body(c, z.object({ titulo: z.string().max(256).optional(), texto: z.string().max(3800).optional(), ocorrencia: dataIso.optional() }));
  return c.json(await svc.enviarParaTodos(c.req.param("id"), b, v.userId));
});
