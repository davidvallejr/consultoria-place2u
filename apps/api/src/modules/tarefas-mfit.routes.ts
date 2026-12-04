/** Tarefa estilo MFIT: detalhe com mídias, checklist de passos, frente/prioridade e passo a passo em imagens/vídeos (upload ou link). */
import { Hono } from "hono";
import { z } from "zod";
import { mkdir, writeFile, rm } from "node:fs/promises";
import { join, extname } from "node:path";
import { randomUUID } from "node:crypto";
import { temas as T } from "@place2u/domain";
import { sql } from "../db.ts";
import { env } from "../env.ts";
import { body, notFound, AppError } from "../lib/http.ts";
import type { Viewer } from "../lib/auth.ts";

export const tarefasMfitRoutes = new Hono();
type Row = Record<string, any>;
const passoSchema = z.object({ texto: z.string().trim().min(1).max(200), feito: z.boolean().default(false) });

async function tarefaDe(v: Viewer, id: string) {
  const [t] = await sql<Row[]>`SELECT t.*, k.especialista_id FROM tarefas t JOIN contratos k ON k.id = t.contrato_id WHERE t.id = ${id}`;
  if (!t) throw notFound("Tarefa não encontrada.");
  if (v.papel === "marketing") throw new AppError(403, "Sem acesso.");
  if (v.papel === "especialista" && v.especialistaId !== t.especialista_id) throw new AppError(403, "Tarefa de outro consultor.");
  return t;
}
export const midiasDe = (ids: string[]) => sql<Row[]>`SELECT id, tarefa_id, tipo, url, legenda, ordem FROM tarefa_midias WHERE tarefa_id = ANY(${ids}) ORDER BY ordem, criado_em`;

tarefasMfitRoutes.get("/frentes", (c) => c.json({ items: T.FRENTES }));
tarefasMfitRoutes.get("/:id", async (c) => {
  const t = await tarefaDe(c.get("viewer"), c.req.param("id"));
  return c.json({ ...t, midias: await midiasDe([t.id]) });
});
/** Checklist, frente, prioridade, descrição (o PATCH geral de status/título/prazo continua em /tarefas/:id do pos-reuniao). */
tarefasMfitRoutes.patch("/:id/mfit", async (c) => {
  const t = await tarefaDe(c.get("viewer"), c.req.param("id"));
  const b = await body(c, z.object({ passos: z.array(passoSchema).max(20).optional(), frente: z.string().trim().max(40).nullable().optional(), prioridade: z.number().int().min(1).max(3).optional(), descricao: z.string().trim().max(2000).nullable().optional(), tema_id: z.string().max(10).nullable().optional() }));
  const campos: Row = {};
  if (b.passos) campos.passos = sql.json(b.passos);
  if (b.frente !== undefined) campos.frente = b.frente || null;
  if (b.prioridade) campos.prioridade = b.prioridade;
  if (b.descricao !== undefined) campos.descricao = b.descricao || null;
  if (b.tema_id !== undefined) campos.tema_id = b.tema_id || null;
  if (!Object.keys(campos).length) throw new AppError(400, "Nada para alterar.");
  await sql`UPDATE tarefas SET ${sql(campos)} WHERE id = ${t.id}`;
  return c.json({ ok: true });
});
/** Mídia do passo a passo: multipart `arquivo` (imagem ou vídeo, até 300 MB) ou JSON { url, legenda } (YouTube, Drive, Loom…). */
tarefasMfitRoutes.post("/:id/midias", async (c) => {
  const t = await tarefaDe(c.get("viewer"), c.req.param("id"));
  const [{ n }] = await sql<{ n: number }[]>`SELECT count(*)::int AS n FROM tarefa_midias WHERE tarefa_id = ${t.id}`;
  if (n >= 20) throw new AppError(422, "Máximo de 20 mídias por tarefa.");
  const ct = c.req.header("content-type") ?? "";
  let tipo: "imagem" | "video" | "link", url: string, legenda: string | null;
  if (ct.includes("multipart/form-data")) {
    const form = await c.req.formData();
    const f = form.get("arquivo");
    if (!(f instanceof File) || !f.size) throw new AppError(422, "Envie um arquivo de imagem ou vídeo.");
    if (f.size > 300 * 1024 * 1024) throw new AppError(422, "Arquivo acima de 300 MB.");
    tipo = f.type.startsWith("video/") ? "video" : f.type.startsWith("image/") ? "imagem" : null as never;
    if (!tipo) throw new AppError(422, "Só imagem ou vídeo.");
    const nome = `${randomUUID()}${(extname(f.name) || (tipo === "video" ? ".mp4" : ".jpg")).toLowerCase().slice(0, 8)}`;
    const dir = join(env.UPLOAD_DIR, "tarefas", t.id);
    await mkdir(dir, { recursive: true });
    await writeFile(join(dir, nome), Buffer.from(await f.arrayBuffer()));
    url = `/files/tarefas/${t.id}/${nome}`; legenda = String(form.get("legenda") ?? "").trim() || null;
  } else {
    const b = await body(c, z.object({ url: z.string().url().max(500), legenda: z.string().trim().max(200).nullable().optional() }));
    tipo = "link"; url = b.url; legenda = b.legenda ?? null;
  }
  const [m] = await sql<Row[]>`INSERT INTO tarefa_midias (tarefa_id, tipo, url, legenda, ordem) VALUES (${t.id}, ${tipo}, ${url}, ${legenda}, ${n}) RETURNING *`;
  return c.json(m, 201);
});
tarefasMfitRoutes.delete("/:id/midias/:mid", async (c) => {
  const t = await tarefaDe(c.get("viewer"), c.req.param("id"));
  const [m] = await sql<Row[]>`DELETE FROM tarefa_midias WHERE id = ${c.req.param("mid")} AND tarefa_id = ${t.id} RETURNING url`;
  if (!m) throw notFound("Mídia não encontrada.");
  if (m.url.startsWith("/files/tarefas/")) await rm(join(env.UPLOAD_DIR, m.url.replace(/^\/files\//, "")), { force: true }).catch(() => undefined);
  return c.json({ ok: true });
});
