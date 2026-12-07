/**
 * Aulas e cursos (equipe): curso → módulos → aulas (cada aula é um treino da biblioteca, com o conteúdo em blocos).
 * Gestão (diretor/head) monta e publica; consultor vê e libera acesso avulso para os clientes dele.
 */
import { Hono } from "hono";
import { z } from "zod";
import { randomUUID } from "node:crypto";
import { sql } from "../db.ts";
import { body, notFound, AppError } from "../lib/http.ts";
import type { Viewer } from "../lib/auth.ts";
import { salvarArquivo } from "./tarefas-mfit.routes.ts";

export const cursosRoutes = new Hono();
type Row = Record<string, any>;
const ver = (v: Viewer) => { if (v.papel === "marketing" || v.papel === "cliente") throw new AppError(403, "Sem acesso."); };
const gerir = (v: Viewer) => { if (!(v.isAdmin || v.papel === "head")) throw new AppError(403, "Só a gestão monta e publica cursos."); };
const toque = (id: string) => sql`UPDATE cursos SET atualizado_em = now() WHERE id = ${id}`;

cursosRoutes.get("/", async (c) => {
  ver(c.get("viewer"));
  return c.json({ items: await sql<Row[]>`SELECT k.*, (SELECT count(*)::int FROM curso_modulos m WHERE m.curso_id = k.id) AS modulos,
    (SELECT count(*)::int FROM curso_aulas a JOIN curso_modulos m ON m.id = a.modulo_id WHERE m.curso_id = k.id) AS aulas,
    (SELECT count(*)::int FROM curso_acessos x WHERE x.curso_id = k.id) AS avulsos FROM cursos k ORDER BY k.ordem, k.criado_em` });
});
cursosRoutes.post("/", async (c) => {
  const v = c.get("viewer"); gerir(v);
  const b = await body(c, z.object({ titulo: z.string().trim().min(2).max(160) }));
  const [k] = await sql<Row[]>`INSERT INTO cursos (titulo, criado_por) VALUES (${b.titulo}, ${v.userId}) RETURNING id`;
  await sql`INSERT INTO curso_modulos (curso_id, titulo) VALUES (${k.id}, 'Módulo 1')`;
  return c.json(k, 201);
});
cursosRoutes.get("/:id", async (c) => {
  ver(c.get("viewer"));
  const [k] = await sql<Row[]>`SELECT * FROM cursos WHERE id = ${c.req.param("id")}`;
  if (!k) throw notFound("Curso não encontrado.");
  const modulos = await sql<Row[]>`SELECT id, titulo, ordem FROM curso_modulos WHERE curso_id = ${k.id} ORDER BY ordem, titulo`;
  const aulas = modulos.length ? await sql<Row[]>`SELECT a.id, a.modulo_id, a.ordem, a.treino_id, t.titulo, t.tipo, jsonb_array_length(t.blocos) AS n_blocos,
      EXISTS (SELECT 1 FROM jsonb_array_elements(t.blocos) b WHERE b->>'tipo' IN ('video','link')) AS tem_video
    FROM curso_aulas a JOIN treinos t ON t.id = a.treino_id WHERE a.modulo_id = ANY(${modulos.map((m) => m.id)}) ORDER BY a.ordem` : [];
  const acessos = await sql<Row[]>`SELECT x.cliente_id, x.liberado_em, cl.nome, cl.empresa FROM curso_acessos x JOIN clientes cl ON cl.id = x.cliente_id WHERE x.curso_id = ${k.id} ORDER BY x.liberado_em DESC`;
  return c.json({ ...k, modulos: modulos.map((m) => ({ ...m, aulas: aulas.filter((a) => a.modulo_id === m.id) })), acessos });
});
cursosRoutes.patch("/:id", async (c) => {
  gerir(c.get("viewer"));
  const b = await body(c, z.object({ titulo: z.string().trim().min(2).max(160).optional(), descricao: z.string().trim().max(2000).nullable().optional(), publicado: z.boolean().optional(), incluso_no_contrato: z.boolean().optional(), capa_url: z.string().max(500).nullable().optional(), capa_vertical_url: z.string().max(500).nullable().optional(), secao: z.string().trim().max(80).nullable().optional() }));
  if (!Object.keys(b).length) throw new AppError(400, "Nada para alterar.");
  const [k] = await sql<Row[]>`UPDATE cursos SET ${sql({ ...b, atualizado_em: sql`now()` } as Row)} WHERE id = ${c.req.param("id")} RETURNING id`;
  if (!k) throw notFound("Curso não encontrado.");
  return c.json({ ok: true });
});
cursosRoutes.delete("/:id", async (c) => {
  gerir(c.get("viewer"));
  await sql`DELETE FROM cursos WHERE id = ${c.req.param("id")}`;
  return c.json({ ok: true });
});
/** Capa do curso (imagem). */
cursosRoutes.post("/:id/capa", async (c) => {
  gerir(c.get("viewer"));
  const id = c.req.param("id");
  const r = await salvarArquivo((await c.req.formData()).get("arquivo"), "cursos", id);
  if (r.tipo !== "imagem") throw new AppError(422, "A capa precisa ser uma imagem.");
  // ?vertical=1 → pôster 2:3 da escola; sem → capa 16:9
  if (c.req.query("vertical")) await sql`UPDATE cursos SET capa_vertical_url = ${r.url}, atualizado_em = now() WHERE id = ${id}`;
  else await sql`UPDATE cursos SET capa_url = ${r.url}, atualizado_em = now() WHERE id = ${id}`;
  return c.json(r, 201);
});

// ── módulos e aulas
cursosRoutes.post("/:id/modulos", async (c) => {
  gerir(c.get("viewer"));
  const b = await body(c, z.object({ titulo: z.string().trim().min(1).max(160) }));
  const id = c.req.param("id");
  const [m] = await sql<Row[]>`INSERT INTO curso_modulos (curso_id, titulo, ordem) VALUES (${id}, ${b.titulo}, (SELECT coalesce(max(ordem), -1) + 1 FROM curso_modulos WHERE curso_id = ${id})) RETURNING id`;
  await toque(id);
  return c.json(m, 201);
});
cursosRoutes.patch("/modulos/:mid", async (c) => {
  gerir(c.get("viewer"));
  const b = await body(c, z.object({ titulo: z.string().trim().min(1).max(160) }));
  await sql`UPDATE curso_modulos SET titulo = ${b.titulo} WHERE id = ${c.req.param("mid")}`;
  return c.json({ ok: true });
});
cursosRoutes.delete("/modulos/:mid", async (c) => {
  gerir(c.get("viewer"));
  await sql`DELETE FROM curso_modulos WHERE id = ${c.req.param("mid")}`;
  return c.json({ ok: true });
});
/** Ordem dos módulos do curso ou das aulas de um módulo (lista de ids na ordem nova). */
cursosRoutes.put("/:id/ordem", async (c) => {
  gerir(c.get("viewer"));
  const b = await body(c, z.object({ modulos: z.array(z.string().uuid()).max(100).optional(), aulas: z.array(z.string().uuid()).max(300).optional() }));
  await sql.begin(async (tx) => {
    for (const [i, id] of (b.modulos ?? []).entries()) await tx`UPDATE curso_modulos SET ordem = ${i} WHERE id = ${id} AND curso_id = ${c.req.param("id")}`;
    for (const [i, id] of (b.aulas ?? []).entries()) await tx`UPDATE curso_aulas SET ordem = ${i} WHERE id = ${id}`;
  });
  return c.json({ ok: true });
});
/** Nova aula: um treino da biblioteca ou um treino novo (só o título; o conteúdo se monta no editor de blocos). */
cursosRoutes.post("/modulos/:mid/aulas", async (c) => {
  const v = c.get("viewer"); gerir(v);
  const b = await body(c, z.object({ treino_id: z.string().max(80).optional(), titulo: z.string().trim().min(2).max(160).optional() }));
  const mid = c.req.param("mid");
  let treino = b.treino_id;
  if (!treino) {
    if (!b.titulo) throw new AppError(422, "Escolha um treino da biblioteca ou dê um título à aula.");
    [{ id: treino }] = await sql<Row[]>`INSERT INTO treinos (id, titulo, responsavel, tipo, criado_por) VALUES (${randomUUID()}, ${b.titulo}, 'cliente', 'aula', ${v.userId}) RETURNING id`;
  }
  const [a] = await sql<Row[]>`INSERT INTO curso_aulas (modulo_id, treino_id, ordem) VALUES (${mid}, ${treino}, (SELECT coalesce(max(ordem), -1) + 1 FROM curso_aulas WHERE modulo_id = ${mid}))
    ON CONFLICT (modulo_id, treino_id) DO NOTHING RETURNING id, treino_id`;
  if (!a) throw new AppError(409, "Esta aula já está neste módulo.");
  return c.json(a, 201);
});
cursosRoutes.delete("/aulas/:aid", async (c) => {
  gerir(c.get("viewer"));
  await sql`DELETE FROM curso_aulas WHERE id = ${c.req.param("aid")}`; // o treino continua na biblioteca
  return c.json({ ok: true });
});

// ── acesso avulso (a "venda"): libera o curso para um cliente mesmo sem contrato / curso não incluso
cursosRoutes.post("/:id/acessos", async (c) => {
  const v = c.get("viewer"); ver(v);
  const b = await body(c, z.object({ cliente_id: z.string().uuid() }));
  if (v.papel === "especialista") { const [k] = await sql`SELECT 1 FROM contratos WHERE cliente_id = ${b.cliente_id} AND especialista_id = ${v.especialistaId}`; if (!k) throw new AppError(403, "Cliente de outro consultor."); }
  await sql`INSERT INTO curso_acessos (curso_id, cliente_id, liberado_por) VALUES (${c.req.param("id")}, ${b.cliente_id}, ${v.userId}) ON CONFLICT DO NOTHING`;
  return c.json({ ok: true }, 201);
});
cursosRoutes.delete("/:id/acessos/:cliente", async (c) => {
  gerir(c.get("viewer"));
  await sql`DELETE FROM curso_acessos WHERE curso_id = ${c.req.param("id")} AND cliente_id = ${c.req.param("cliente")}`;
  return c.json({ ok: true });
});
