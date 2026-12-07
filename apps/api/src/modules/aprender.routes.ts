/**
 * Modo aluno da equipe (/api/aprender): os novatos assistem as mesmas aulas dos clientes, com o player medido
 * (sem pular, até 1,5x, 85% para concluir). A gestão vê quem assistiu o quê — a medida de quem absorve de verdade.
 */
import { Hono } from "hono";
import { z } from "zod";
import { equipeVe, progressoCurso } from "@place2u/domain";
import { sql } from "../db.ts";
import { body, query, notFound, AppError } from "../lib/http.ts";
import { pessoaDe, type Viewer } from "../lib/auth.ts";
import { batimento, estadosDe, exigirAssistidos, type Quem } from "./video.service.ts";

export const aprenderRoutes = new Hono();
type Row = Record<string, any>;
const gestao = (v: Viewer) => v.isAdmin || v.papel === "head";
const quem = (v: Viewer): Quem => ({ quem: v.userId, usuario_id: v.userId, nome: v.nome });
/** a equipe vê os cursos publicados; a gestão também os rascunhos (para conferir antes de publicar) */
const visivel = (v: Viewer) => (gestao(v) ? sql`true` : sql`k.publicado`);
const aulasDe = (ids: string[]) => (ids.length ? sql<Row[]>`SELECT a.id, a.modulo_id, m.curso_id, t.titulo, t.tipo FROM curso_aulas a JOIN curso_modulos m ON m.id = a.modulo_id JOIN treinos t ON t.id = a.treino_id WHERE m.curso_id = ANY(${ids}) ORDER BY m.ordem, a.ordem` : []);
const feitasDe = async (uid: string) => new Set((await sql<Row[]>`SELECT aula_id FROM curso_progresso_equipe WHERE usuario_id = ${uid}`).map((r) => r.aula_id as string));

async function aula(v: Viewer, id: string): Promise<Row> {
  const [a] = await sql<Row[]>`SELECT a.id, m.curso_id, k.publicos, t.titulo, t.descricao, t.blocos, t.passos, t.midias, t.tipo FROM curso_aulas a JOIN curso_modulos m ON m.id = a.modulo_id JOIN treinos t ON t.id = a.treino_id JOIN cursos k ON k.id = m.curso_id WHERE a.id = ${id} AND ${visivel(v)}`;
  if (!a || !equipeVe(a.publicos, pessoaDe(v))) throw notFound("Aula não encontrada.");
  const [p] = await sql<Row[]>`SELECT concluida_em FROM curso_progresso_equipe WHERE usuario_id = ${v.userId} AND aula_id = ${a.id}`;
  return { ...a, blocos: ((a.blocos ?? []) as Row[]).map(({ transcricao, ...b }) => b), concluida_em: p?.concluida_em ?? null };
}

aprenderRoutes.get("/cursos", async (c) => {
  const v = c.get("viewer");
  const ks = (await sql<Row[]>`SELECT k.id, k.titulo, k.descricao, k.capa_url, k.capa_vertical_url, k.secao, k.publicado, k.publicos FROM cursos k WHERE ${visivel(v)} ORDER BY k.ordem, k.criado_em`).filter((k) => equipeVe(k.publicos, pessoaDe(v)));
  const aulas = await aulasDe(ks.map((k) => k.id)), feitas = await feitasDe(v.userId);
  return c.json({ items: ks.map((k) => ({ ...k, progresso: progressoCurso(aulas.filter((a) => a.curso_id === k.id).map((a) => a.id), [...feitas]) })) });
});
aprenderRoutes.get("/cursos/:id", async (c) => {
  const v = c.get("viewer");
  const [k] = await sql<Row[]>`SELECT k.id, k.titulo, k.descricao, k.capa_url, k.publicos FROM cursos k WHERE k.id = ${c.req.param("id")} AND ${visivel(v)}`;
  if (!k || !equipeVe(k.publicos, pessoaDe(v))) throw notFound("Curso não encontrado.");
  const modulos = await sql<Row[]>`SELECT id, titulo FROM curso_modulos WHERE curso_id = ${k.id} ORDER BY ordem, titulo`;
  const aulas = await aulasDe([k.id]), feitas = await feitasDe(v.userId);
  return c.json({ ...k, progresso: progressoCurso(aulas.map((a) => a.id), [...feitas]), modulos: modulos.map((m) => ({ ...m, aulas: aulas.filter((a) => a.modulo_id === m.id).map((a) => ({ id: a.id, titulo: a.titulo, tipo: a.tipo, concluida: feitas.has(a.id) })) })) });
});
aprenderRoutes.get("/aulas/:id", async (c) => c.json(await aula(c.get("viewer"), c.req.param("id"))));
aprenderRoutes.post("/aulas/:id/concluir", async (c) => {
  const v = c.get("viewer");
  const b = await body(c, z.object({ feita: z.boolean() }));
  const a = await aula(v, c.req.param("id"));
  if (b.feita) { await exigirAssistidos(null, quem(v), "aula", a.id, a.blocos as never); await sql`INSERT INTO curso_progresso_equipe (usuario_id, aula_id) VALUES (${v.userId}, ${a.id}) ON CONFLICT DO NOTHING`; }
  else await sql`DELETE FROM curso_progresso_equipe WHERE usuario_id = ${v.userId} AND aula_id = ${a.id}`;
  return c.json({ ok: true });
});
const fonteRef = z.object({ fonte: z.literal("aula"), ref_id: z.string().uuid() });
aprenderRoutes.get("/video", async (c) => {
  const v = c.get("viewer"); const q = await query(c, fonteRef);
  await aula(v, q.ref_id);
  return c.json({ items: await estadosDe("aula", q.ref_id, quem(v)) });
});
aprenderRoutes.post("/video", async (c) => {
  const v = c.get("viewer");
  const b = await body(c, fonteRef.extend({ bloco_id: z.string().min(1).max(80), duracao: z.number().min(0).max(86400), posicao: z.number().min(0).max(86400), velocidade: z.number().min(0.25).max(4).default(1),
    trechos: z.array(z.tuple([z.number().min(0).max(86400), z.number().min(0).max(86400)])).max(200).default([]) }));
  return c.json(await batimento(null, quem(v), "aula", b.ref_id, (await aula(v, b.ref_id)).blocos as never, b));
});

/** Gestão: como cada pessoa da equipe está nas aulas — aulas concluídas e cada vídeo (quanto viu de verdade, onde parou). */
aprenderRoutes.get("/equipe", async (c) => {
  const v = c.get("viewer");
  if (!gestao(v)) throw new AppError(403, "Só a gestão vê o andamento da equipe.");
  const pessoas = await sql<Row[]>`SELECT u.id, u.nome, u.papel, e.cargo, (SELECT count(*)::int FROM curso_progresso_equipe p WHERE p.usuario_id = u.id) AS aulas_feitas,
      (SELECT max(x.ultimo_em) FROM video_views x WHERE x.usuario_id = u.id AND x.cliente_id IS NULL) AS ultimo_acesso
    FROM usuarios u LEFT JOIN especialistas e ON e.usuario_id = u.id WHERE u.papel <> 'cliente' AND u.ativo ORDER BY ultimo_acesso DESC NULLS LAST, u.nome`;
  const videos = await sql<Row[]>`SELECT x.id, x.fonte, x.ref_id, x.titulo, u.nome AS pessoa, NULL AS vinculo, x.duracao_s, x.assistido_s, x.posicao_s, x.velocidade_max, x.sessoes, x.batimentos_recusados, x.tentativas_sem_ver, x.primeiro_em, x.ultimo_em, x.concluido_em, x.avisado_em, t.titulo AS pagina
    FROM video_views x JOIN usuarios u ON u.id = x.usuario_id LEFT JOIN curso_aulas ca ON ca.id = x.ref_id LEFT JOIN treinos t ON t.id = ca.treino_id
    WHERE x.cliente_id IS NULL AND u.papel <> 'cliente' ORDER BY x.ultimo_em DESC LIMIT 500`;
  return c.json({ pessoas, videos });
});
