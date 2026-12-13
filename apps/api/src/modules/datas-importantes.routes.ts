/**
 * /api/datas-importantes — datas da empresa e da equipe; a leitura traz também as pessoais que este login pode ver.
 * /api/minhas-datas — as datas pessoais: toda a equipe cria as suas, mesmo quem só consulta as da empresa.
 * Quem vê e quem edita cada data: datasVisiveis()/dataDe() no service. Rotas fixas vêm ANTES de /:id.
 */
import { Hono } from "hono";
import { z } from "zod";
import type { Viewer } from "../lib/auth.ts";
import { AppError, body } from "../lib/http.ts";
import * as svc from "./datas-importantes.service.ts";

export const datasImportantesRoutes = new Hono<{ Variables: { viewer: Viewer } }>();
export const minhasDatasRoutes = new Hono<{ Variables: { viewer: Viewer } }>();
const r = datasImportantesRoutes;
type C = { get: (k: "viewer") => Viewer };

const gestor = (c: C) => { const v = c.get("viewer"); if (!svc.podeGerirDatas(v)) throw new AppError(403, "Só diretoria, heads e especialistas mexem nas datas importantes."); return v; };
const dataIso = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "data inválida (AAAA-MM-DD)").refine((d) => !Number.isNaN(Date.parse(`${d}T12:00:00Z`)), "data inválida");
const hora = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "hora inválida (HH:MM)");
const esquema = z.object({
  titulo: z.string().trim().min(1).max(200),
  descricao: z.string().max(2000).nullish(),
  link: z.string().trim().max(500).url("Cole o endereço completo, com https://").regex(/^https?:\/\//i, "Cole o endereço completo, com https://").nullish(),
  data: dataIso,
  data_fim: dataIso.nullish(),
  tipo: z.enum(svc.TIPOS_DATA).optional(),
  cor: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  recorrente: z.enum(["anual", "mensal"]).nullish(),
  hora: hora.nullish(), hora_fim: hora.nullish(),
  /** fecha a agenda das pessoas da data (pessoal e equipe) */
  ocupa: z.boolean().optional(),
  lembretes: z.array(z.number().int().min(0).max(60)).max(6).optional(),
});

// ── leitura (equipe toda, cada um com o que pode ver)
r.get("/", async (c) => {
  const v = c.get("viewer");
  const q = z.object({ de: dataIso, ate: dataIso }).parse(c.req.query());
  if (q.ate < q.de) throw new AppError(422, "Período inválido.");
  return c.json({ ...(await svc.listarDatas(v, q.de, q.ate)), pode_gerir: svc.gereDatas(v), pode_criar: !!v.especialistaId });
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

// ── datas da empresa e da equipe
r.post("/varejo", async (c) => { const v = gestor(c); return c.json(await svc.adicionarVarejo(v.userId)); });
r.post("/", async (c) => {
  const v = gestor(c);
  const { todos, pessoas, alcance, ...dados } = await body(c, esquema.extend({ alcance: z.enum(["empresa", "equipe"]).default("empresa"), todos: z.boolean().default(true), pessoas: z.array(z.string().uuid()).max(200).default([]) }));
  // quem cria uma data da equipe entra nela, como responsável
  const ligadas = alcance === "equipe" && v.especialistaId ? [...new Set([v.especialistaId, ...pessoas])] : pessoas;
  const id = await svc.criarData(dados, v.userId, { alcance, todos: alcance === "empresa" && todos, pessoas: ligadas, responsavelId: alcance === "equipe" ? v.especialistaId : null });
  return c.json(await svc.dataDe(v, id), 201);
});
const id = (c: { req: { param: (k: string) => string | undefined } }) => { const x = c.req.param("id") ?? ""; if (!/^[0-9a-f-]{36}$/i.test(x)) throw new AppError(404, "Data não encontrada."); return x; };
/** data da empresa ou da equipe que este login pode alterar (a pessoal é em /minhas-datas) */
const editavel = async (c: C & { req: { param: (k: string) => string | undefined } }) => {
  const d = await svc.dataDe(c.get("viewer"), id(c), true);
  if (d.alcance === "pessoal") throw new AppError(409, "Data pessoal: altere em Minhas datas.");
  return d;
};
r.get("/:id", async (c) => c.json(await svc.dataDe(c.get("viewer"), id(c))));
r.patch("/:id", async (c) => { const d = await editavel(c); await svc.atualizarData(d.id, await body(c, esquema.partial())); return c.json(await svc.dataDe(c.get("viewer"), d.id)); });
r.delete("/:id", async (c) => { const d = await editavel(c); await svc.excluirData(d.id); return c.json({ ok: true }); });
r.get("/:id/texto-padrao", async (c) => { gestor(c); return c.json({ texto: svc.textoPadrao(await editavel(c)) }); });

r.post("/:id/pessoas", async (c) => {
  const d = await editavel(c);
  const b = await body(c, z.object({ especialista_id: z.string().uuid(), papel: z.enum(["responsavel", "envolvido"]).default("envolvido") }));
  await svc.vincularPessoa(d.id, b.especialista_id, b.papel);
  return c.json(await svc.dataDe(c.get("viewer"), d.id));
});
r.post("/:id/pessoas/todos", async (c) => { const d = await editavel(c); await svc.vincularTodos(d.id); return c.json(await svc.dataDe(c.get("viewer"), d.id)); });
r.delete("/:id/pessoas/:eid", async (c) => {
  const d = await editavel(c);
  await svc.desvincularPessoa(d.id, c.req.param("eid"));
  // quem tira a si mesmo de uma data da equipe pode deixar de vê-la
  return c.json({ ...d, pessoas: (d.pessoas as { id: string }[]).filter((p) => p.id !== c.req.param("eid")) });
});

/** "Enviar para todos": Discord (Avisos) + sininho; só datas da empresa */
r.post("/:id/enviar", async (c) => {
  const v = gestor(c), d = await editavel(c);
  const b = await body(c, z.object({ titulo: z.string().max(256).optional(), texto: z.string().max(3800).optional(), ocorrencia: dataIso.optional() }));
  return c.json(await svc.enviarParaTodos(d.id, b, v.userId));
});

// ═══════════════ /api/minhas-datas ═══════════════
const pessoal = esquema.extend({ reservada: z.boolean().optional() });
const minha = async (c: C & { req: { param: (k: string) => string | undefined } }) => {
  const d = await svc.dataDe(c.get("viewer"), id(c), true);
  if (d.alcance !== "pessoal") throw new AppError(409, "Esta data não é pessoal.");
  return d;
};
minhasDatasRoutes.get("/quem-ve", async (c) => c.json({ nomes: await svc.quemVeAsMinhas(c.get("viewer")) }));
minhasDatasRoutes.post("/", async (c) => {
  const v = c.get("viewer");
  if (!v.especialistaId) throw new AppError(409, "Seu login ainda não está ligado a uma pessoa da equipe. Peça à diretoria.");
  const nova = await svc.criarData(await body(c, pessoal), v.userId, { alcance: "pessoal", donoId: v.especialistaId });
  return c.json(await svc.dataDe(v, nova), 201);
});
minhasDatasRoutes.patch("/:id", async (c) => { const d = await minha(c); await svc.atualizarData(d.id, await body(c, pessoal.partial())); return c.json(await svc.dataDe(c.get("viewer"), d.id)); });
minhasDatasRoutes.delete("/:id", async (c) => { const d = await minha(c); await svc.excluirData(d.id); return c.json({ ok: true }); });
