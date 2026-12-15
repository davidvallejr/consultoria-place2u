/** Rotas públicas que o APP Place2u usa para arquivar as gravações no Drive (ver app-place2u.service.ts). */
import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { join } from "node:path";
import { Readable } from "node:stream";
import { Hono } from "hono";
import { z } from "zod";
import { sql } from "../db.ts";
import { AppError, body, notFound } from "../lib/http.ts";
import { rateLimit } from "../lib/ratelimit.ts";
import { audit } from "../lib/audit.ts";
import { pastaUploads } from "../plataforma/consultorias.service.ts";
import { confirmar, conferirLink, conferirToken } from "./app-place2u.service.ts";

export const gravacoesPublicRoutes = new Hono();
gravacoesPublicRoutes.use("*", rateLimit("gravacoes-app", 120, 60_000));
const uuid = z.string().uuid();

/** baixar o áudio: só com o link assinado que foi no aviso (vale 7 dias) */
gravacoesPublicRoutes.get("/:evento/arquivo", async (c) => {
  const id = c.req.param("evento");
  if (!uuid.safeParse(id).success || !(await conferirLink(id, c.req.query("exp"), c.req.query("sig")))) throw new AppError(403, "Link inválido ou vencido.");
  const [g] = await sql<{ arquivo_url: string | null; local_apagado_em: string | null }[]>`SELECT arquivo_url, local_apagado_em FROM gravacoes WHERE evento_id = ${id}`;
  if (!g?.arquivo_url?.startsWith("/files/") || g.local_apagado_em) throw notFound("Arquivo não está mais no servidor.");
  const caminho = join(pastaUploads(), g.arquivo_url.replace(/^\/files\//, ""));
  const st = await stat(caminho).catch(() => null);
  if (!st) throw notFound("Arquivo não está mais no servidor.");
  const ext = caminho.split(".").pop();
  return new Response(Readable.toWeb(createReadStream(caminho)) as ReadableStream, { headers: { "content-type": ext === "webm" ? "audio/webm" : ext === "mp4" ? "video/mp4" : "application/octet-stream", "content-length": String(st.size), "cache-control": "no-store" } });
});

/** o APP confirma que o arquivo está no Drive */
gravacoesPublicRoutes.post("/:evento/drive", async (c) => {
  const id = c.req.param("evento");
  if (!(await conferirToken(c.req.header("authorization")))) throw new AppError(401, "Token inválido.");
  if (!uuid.safeParse(id).success) throw notFound("Gravação não encontrada.");
  const b = await body(c, z.object({ drive_file_id: z.string().regex(/^[\w-]{10,200}$/), drive_link: z.string().url().max(500).optional() }));
  if (!(await confirmar(id, b.drive_file_id, b.drive_link ?? null))) throw notFound("Gravação não encontrada.");
  await audit(sql, { origem: "app_place2u", entidade: "gravacao", entidadeId: id, acao: "drive", depois: b });
  return c.json({ ok: true });
});
