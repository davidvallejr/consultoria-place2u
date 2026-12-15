/**
 * Experiência do cliente.
 *  - Painel do cliente (link e login): POST /uso (eventos), GET /uso (o que medir) e POST /uso/esforco ("Foi fácil?").
 *    Equipe abrindo o painel de um cliente não conta.
 *  - Gestão (/api/experiencia): números, atrito por parte do painel, clientes com dificuldade, o que disseram e o plano de melhorias.
 */
import { Hono, type Context } from "hono";
import { getCookie } from "hono/cookie";
import { z } from "zod";
import { experiencia as X } from "@place2u/domain";
import { AppError, body, notFound } from "../lib/http.ts";
import { COOKIE, loadViewer, podeNoContrato, type Viewer } from "../lib/auth.ts";
import { rateLimit } from "../lib/ratelimit.ts";
import { contratoDoCliente } from "./decisoes.service.ts";
import { clarity, doCliente, gravarEventos, melhorias, momentosAbertos, painel, responderEsforco, salvarMelhoria, tratar } from "./experiencia.service.ts";

type Row = Record<string, any>;
const chaves = <T extends object>(o: T) => Object.keys(o) as [keyof T & string, ...(keyof T & string)[]];

/** quem é da equipe (ou a diretoria vendo como o cliente) não entra na medição */
async function ehEquipe(c: Context) {
  const v = c.get("viewer") as Viewer | undefined;
  if (v) return v.papel !== "cliente" || !!v.verComo;
  const tok = getCookie(c, COOKIE), eu = tok ? await loadViewer(tok).catch(() => null) : null;
  return !!eu && eu.papel !== "cliente";
}
const eventoSchema = z.object({ tela: z.string().max(200), eventos: z.array(z.object({ t: z.enum(X.TIPOS), area: z.string().max(60).nullish(), alvo: z.string().max(300).nullish() })).max(60) });

export function registrarUso(app: Hono, p: string, resolver: (c: Context) => Promise<{ cliente: Row }>) {
  app.get(`${p}/uso`, async (c) => {
    const r = await resolver(c);
    if (await ehEquipe(c)) return c.json({ medir: false, clarity: null, perguntar: [] });
    return c.json({ medir: true, clarity: clarity(), perguntar: await momentosAbertos(r.cliente.id) });
  });
  app.post(`${p}/uso`, rateLimit("uso", 90, 10 * 60_000), async (c) => {
    const r = await resolver(c), b = await body(c, eventoSchema);
    if (!(await ehEquipe(c))) await gravarEventos(r.cliente.id, b.tela, b.eventos);
    return c.json({ ok: true });
  });
  app.post(`${p}/uso/esforco`, rateLimit("esforco", 20, 10 * 60_000), async (c) => {
    const r = await resolver(c), b = await body(c, z.object({ momento: z.enum(chaves(X.MOMENTOS)), nota: z.number().int().min(1).max(5), texto: z.string().trim().max(600).nullish() }));
    if (await ehEquipe(c)) return c.json({ ok: true });
    return c.json({ ok: await responderEsforco(r.cliente.id, b) });
  });
}

/** a gestão e o Sucesso do cliente; quem cuida do cliente vê a ficha dele */
export const veExperiencia = (v: Viewer) => v.isAdmin || v.papel === "head" || v.tipo === "cs" || v.tipo === "head_cs";
export const experienciaRoutes = new Hono<{ Variables: { viewer: Viewer } }>();
const exigir = (v: Viewer) => { if (!veExperiencia(v)) throw new AppError(403, "Só a gestão e o Sucesso do cliente veem a experiência dos clientes."); };

experienciaRoutes.get("/", async (c) => { exigir(c.get("viewer")); return c.json(await painel(Math.min(180, Math.max(7, Number(c.req.query("dias")) || 30)))); });
export async function clienteDaFicha(c: Context) {
  const v = c.get("viewer") as Viewer, id = c.req.param("id") ?? "";
  if (!z.string().uuid().safeParse(id).success) throw notFound("Cliente não encontrado.");
  if (veExperiencia(v)) return id;
  const k = await contratoDoCliente(id);
  if (!k || v.papel !== "especialista" || !podeNoContrato(v, k.especialista_id)) throw new AppError(403, "Este cliente não é da sua carteira.");
  return id;
}
experienciaRoutes.get("/cliente/:id", async (c) => c.json(await doCliente(await clienteDaFicha(c))));
experienciaRoutes.post("/cliente/:id/tratar", async (c) => {
  const id = await clienteDaFicha(c), b = await body(c, z.object({ sinal: z.enum(chaves(X.SINAIS)), texto: z.string().trim().min(5, "Conte o que foi feito.").max(600) }));
  await tratar(id, b.sinal, b.texto, c.get("viewer").nome); return c.json(await doCliente(id));
});
const melhoriaSchema = z.object({ area: z.string().max(40).nullish(), problema: z.string().trim().min(5, "Descreva o problema.").max(600), mudanca: z.string().trim().min(5, "Descreva a mudança.").max(600), status: z.enum(chaves(X.STATUS_MELHORIA)).optional() });
experienciaRoutes.get("/melhorias", async (c) => { exigir(c.get("viewer")); return c.json({ items: await melhorias() }); });
experienciaRoutes.post("/melhorias", async (c) => {
  const v = c.get("viewer"); exigir(v); await salvarMelhoria(null, await body(c, melhoriaSchema), v.nome); return c.json({ items: await melhorias() }, 201);
});
experienciaRoutes.patch("/melhorias/:id", async (c) => {
  const v = c.get("viewer"); exigir(v);
  await salvarMelhoria(c.req.param("id"), await body(c, melhoriaSchema.partial().extend({ resultado: z.string().trim().max(600).nullish() })), v.nome); return c.json({ items: await melhorias() });
});
