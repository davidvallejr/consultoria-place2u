/** Tarefa estilo MFIT: detalhe com mídias, checklist de passos, frente/prioridade e passo a passo em imagens/vídeos (upload ou link). */
import { Hono } from "hono";
import { z } from "zod";
import { mkdir, writeFile, rm } from "node:fs/promises";
import { join, extname } from "node:path";
import { randomUUID } from "node:crypto";
import { historico as H, temas as T } from "@place2u/domain";
import { sql } from "../db.ts";
import { env } from "../env.ts";
import { body, notFound, AppError } from "../lib/http.ts";
import { podeNoContrato, type Viewer, exigirConduzPlano } from "../lib/auth.ts";
import { pastaUploads } from "../plataforma/consultorias.service.ts";
import { autorDe, hashConteudo, registrarSemFalhar, registrosDaTarefa } from "./evidencias.service.ts";

export const tarefasMfitRoutes = new Hono();
type Row = Record<string, any>;
const passoSchema = z.object({ texto: z.string().trim().min(1).max(200), feito: z.boolean().default(false) });
/** bloco da página estilo Notion */
export const blocoSchema = z.object({ id: z.string().max(40), tipo: z.enum(["texto", "titulo", "passo", "imagem", "video", "audio", "arquivo", "link", "aviso"]), texto: z.string().max(5000).optional(), url: z.string().max(500).optional(), legenda: z.string().max(200).nullable().optional(),
  capa: z.string().max(500).nullable().optional(),          // capa do vídeo (imagem) — fica claro do que se trata antes de dar play
  transcricao: z.string().max(60_000).nullable().optional() }); // transcrição do vídeo (base do passo a passo)
export const blocosSchema = z.array(blocoSchema).max(80).refine((bs) => JSON.stringify(bs).length < 400_000, "Conteúdo grande demais.");
const ultimoConteudo = new Map<string, number>(); // ponytail: debounce em memória (1 registro de conteúdo por tarefa/minuto); some no restart, o que só gera um elo a mais

const AUDIO_EXT = [".mp3", ".m4a", ".ogg", ".oga", ".wav", ".aac"], DOC_EXT = [".pdf", ".xlsx", ".docx", ".csv", ".zip"];
const MB = 1024 * 1024, LIMITE = { imagem: 300 * MB, video: 300 * MB, audio: 200 * MB, arquivo: 50 * MB };
/** grava o arquivo (imagem/vídeo até 300 MB, áudio até 200 MB, PDF/planilha/documento/zip até 50 MB) e devolve tipo + url pública + nome original */
export async function salvarArquivo(f: unknown, pasta: string, id: string) {
  if (!(f instanceof File) || !f.size) throw new AppError(422, "Envie um arquivo.");
  const ext = extname(f.name).toLowerCase();
  // áudio e documento pela extensão (o navegador manda MIME variado: .m4a vira audio/x-m4a ou audio/mp4)
  const tipo = AUDIO_EXT.includes(ext) ? "audio" as const : DOC_EXT.includes(ext) ? "arquivo" as const
    : f.type.startsWith("video/") ? "video" as const : f.type.startsWith("image/") ? "imagem" as const : null;
  if (!tipo) throw new AppError(422, "Tipo não aceito: envie imagem, vídeo, áudio (mp3, m4a, ogg, wav) ou documento (pdf, xlsx, docx, csv, zip).");
  if (f.size > LIMITE[tipo]) throw new AppError(422, `Arquivo acima de ${LIMITE[tipo] / MB} MB.`);
  const nome = `${randomUUID()}${(ext || (tipo === "video" ? ".mp4" : ".jpg")).slice(0, 8)}`;
  const dir = join(pastaUploads(), pasta, id);
  await mkdir(dir, { recursive: true });
  await writeFile(join(dir, nome), Buffer.from(await f.arrayBuffer()));
  return { tipo, url: `/files/${pasta}/${id}/${nome}`, nome: f.name.slice(0, 200) };
}

async function tarefaDe(v: Viewer, id: string) {
  const [t] = await sql<Row[]>`SELECT t.*, k.especialista_id FROM tarefas t JOIN contratos k ON k.id = t.contrato_id WHERE t.id = ${id}`;
  if (!t) throw notFound("Tarefa não encontrada.");
  if (v.papel === "marketing") throw new AppError(403, "Sem acesso.");
  if (!podeNoContrato(v, t.especialista_id)) throw new AppError(403, "Tarefa de outro consultor.");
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
  exigirConduzPlano(c.get("viewer"), t.especialista_id);
  const b = await body(c, z.object({ passos: z.array(passoSchema).max(20).optional(), frente: z.string().trim().max(40).nullable().optional(), prioridade: z.number().int().min(1).max(3).optional(), descricao: z.string().trim().max(2000).nullable().optional(), tema_id: z.string().max(10).nullable().optional(), blocos: blocosSchema.optional(), andamento: z.enum(["a_fazer", "fazendo", "revisar"]).optional() }));
  const campos: Row = {};
  if (b.passos) campos.passos = sql.json(b.passos);
  if (b.frente !== undefined) campos.frente = b.frente || null;
  if (b.prioridade) campos.prioridade = b.prioridade;
  if (b.descricao !== undefined) campos.descricao = b.descricao || null;
  if (b.tema_id !== undefined) campos.tema_id = b.tema_id || null;
  if (b.blocos) campos.blocos = sql.json(b.blocos as never);
  if (b.andamento) campos.andamento = b.andamento;
  if (!Object.keys(campos).length) throw new AppError(400, "Nada para alterar.");
  const [novo] = await sql<Row[]>`UPDATE tarefas SET ${sql(campos)} WHERE id = ${t.id} RETURNING *`;
  // quem mudou o quê (marcar um item do checklist como feito não é edição)
  const textos = (ps: Row[] | undefined) => ps?.map((p) => p.texto);
  const mudou = H.mudancas({ ...t, passos: textos(t.passos ?? []) }, { frente: b.frente, prioridade: b.prioridade, descricao: b.descricao, passos: textos(b.passos) });
  if (mudou.length) await registrarSemFalhar(t.id, "editada", autorDe(c.get("viewer")), { mudou });
  // a orientação mudou → prova do novo conteúdo (hash), no máximo uma por minuto
  if ((b.blocos || b.passos || b.descricao !== undefined) && hashConteudo(novo) !== hashConteudo(t) && Date.now() - (ultimoConteudo.get(t.id) ?? 0) > 60_000) {
    ultimoConteudo.set(t.id, Date.now());
    void registrarSemFalhar(t.id, "conteudo", autorDe(c.get("viewer")), { hash_conteudo: hashConteudo(novo), blocos: (b.blocos ?? novo.blocos).length, passos: (novo.passos ?? []).length });
  }
  return c.json({ ok: true });
});
/** Mídia do passo a passo: multipart `arquivo` (imagem ou vídeo, até 300 MB) ou JSON { url, legenda } (YouTube, Drive, Loom…). */
tarefasMfitRoutes.post("/:id/midias", async (c) => {
  const t = await tarefaDe(c.get("viewer"), c.req.param("id"));
  exigirConduzPlano(c.get("viewer"), t.especialista_id);
  const [{ n }] = await sql<{ n: number }[]>`SELECT count(*)::int AS n FROM tarefa_midias WHERE tarefa_id = ${t.id}`;
  if (n >= 20) throw new AppError(422, "Máximo de 20 mídias por tarefa.");
  const ct = c.req.header("content-type") ?? "";
  let tipo: "imagem" | "video" | "link", url: string, legenda: string | null;
  if (ct.includes("multipart/form-data")) {
    const form = await c.req.formData();
    const r = await salvarArquivo(form.get("arquivo"), "tarefas", t.id);
    if (r.tipo !== "imagem" && r.tipo !== "video") throw new AppError(422, "Anexo da tarefa: só imagem ou vídeo. Áudio e arquivo entram como bloco do passo a passo.");
    ({ tipo, url } = r);
    legenda = String(form.get("legenda") ?? "").trim() || null;
  } else {
    const b = await body(c, z.object({ url: z.string().url().max(500), legenda: z.string().trim().max(200).nullable().optional() }));
    tipo = "link"; url = b.url; legenda = b.legenda ?? null;
  }
  const [m] = await sql<Row[]>`INSERT INTO tarefa_midias (tarefa_id, tipo, url, legenda, ordem) VALUES (${t.id}, ${tipo}, ${url}, ${legenda}, ${n}) RETURNING *`;
  return c.json(m, 201);
});
tarefasMfitRoutes.delete("/:id/midias/:mid", async (c) => {
  const t = await tarefaDe(c.get("viewer"), c.req.param("id"));
  exigirConduzPlano(c.get("viewer"), t.especialista_id);
  const [m] = await sql<Row[]>`DELETE FROM tarefa_midias WHERE id = ${c.req.param("mid")} AND tarefa_id = ${t.id} RETURNING url`;
  if (!m) throw notFound("Mídia não encontrada.");
  if (m.url.startsWith("/files/tarefas/")) await rm(join(pastaUploads(), m.url.replace(/^\/files\//, "")), { force: true }).catch(() => undefined);
  return c.json({ ok: true });
});

/** Arquivo de um bloco da página (imagem, vídeo, áudio ou documento): só grava e devolve a url; o bloco guarda a url. */
tarefasMfitRoutes.post("/:id/arquivo", async (c) => {
  const t = await tarefaDe(c.get("viewer"), c.req.param("id"));
  const form = await c.req.formData();
  return c.json(await salvarArquivo(form.get("arquivo"), "tarefas", t.id), 201);
});
/** Revisão no encontro: o consultor bate o checklist da lição de casa (feito · parcial · não fez · revisitar) — vira prova. */
tarefasMfitRoutes.post("/:id/revisao", async (c) => {
  const v = c.get("viewer");
  const t = await tarefaDe(v, c.req.param("id"));
  const b = await body(c, z.object({ evento_id: z.string().uuid().nullable().optional(), resultado: z.enum(["feito", "parcial", "nao_feito", "revisitar"]), observacao: z.string().trim().max(1000).nullable().optional() }));
  if (b.resultado === "feito") await sql`UPDATE tarefas SET status = 'feita', concluida_em = coalesce(concluida_em, now()) WHERE id = ${t.id}`;
  else await sql`UPDATE tarefas SET status = 'aberta', concluida_em = NULL, andamento = 'revisar' WHERE id = ${t.id}`;
  await registrarSemFalhar(t.id, "revisada", autorDe(v), { resultado: b.resultado, observacao: b.observacao || null, checklist: (t.passos ?? []).map((p: Row) => p.feito) }, b.evento_id ?? null);
  return c.json({ ok: true });
});
tarefasMfitRoutes.get("/:id/registros", async (c) => {
  const t = await tarefaDe(c.get("viewer"), c.req.param("id"));
  return c.json({ items: await registrosDaTarefa(t.id) });
});
