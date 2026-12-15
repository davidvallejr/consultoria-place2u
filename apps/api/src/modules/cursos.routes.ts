/**
 * Aulas e cursos (equipe): curso → módulos → aulas (cada aula é um treino da biblioteca, com o conteúdo em blocos).
 * Gestão (diretor/head) monta e publica; consultor vê e libera acesso avulso para os clientes dele.
 */
import { Hono, type Context } from "hono";
import { PUBLICOS, equipeEdita, equipeEditaTexto, equipeVe } from "@place2u/domain";
import { z } from "zod";
import { randomUUID } from "node:crypto";
import { sql } from "../db.ts";
import { body, notFound, AppError } from "../lib/http.ts";
import { pessoaDe, type Viewer } from "../lib/auth.ts";
import { audit, auditMudanca, historicoDe } from "../lib/audit.ts";
import { ehLideranca } from "./portal-cursos.routes.ts";
import { salvarArquivo } from "./tarefas-mfit.routes.ts";

export const cursosRoutes = new Hono();
type Row = Record<string, any>;
const ver = (v: Viewer) => { if (v.papel === "marketing" || v.papel === "cliente") throw new AppError(403, "Sem acesso."); };
/** quem monta o curso: a gestão, ou quem coordena um setor do curso (ou quem o criou). Sem curso (criar): gestão ou quem coordena algum setor. */
async function cursoDaRota(c: Context): Promise<Row | null> {
  const prm = c.req.param() as Record<string, string>;
  const [k] = prm.id ? await sql<Row[]>`SELECT * FROM cursos WHERE id = ${prm.id}`
    : prm.mid ? await sql<Row[]>`SELECT k.* FROM curso_modulos m JOIN cursos k ON k.id = m.curso_id WHERE m.id = ${prm.mid}`
    : prm.aid ? await sql<Row[]>`SELECT k.* FROM curso_aulas a JOIN curso_modulos m ON m.id = a.modulo_id JOIN cursos k ON k.id = m.curso_id WHERE a.id = ${prm.aid}` : [];
  return k ?? null;
}
async function gerir(v: Viewer, c?: Context): Promise<Row> {
  ver(v);
  const p = pessoaDe(v), k = c ? await cursoDaRota(c) : null;
  if (c && !k) throw notFound("Curso não encontrado.");
  if (p.gestao || (!c ? p.coordena.length > 0 : equipeEdita(k!.publicos, p, k!.criado_por === v.userId))) return k ?? {};
  throw new AppError(403, "Apagar, publicar e escolher quem vê: só a gestão ou quem coordena o setor.");
}
/** texto, capa, módulos e ordem: toda a equipe que vê o curso, com histórico */
async function editar(v: Viewer, c: Context): Promise<Row> {
  ver(v);
  const k = await cursoDaRota(c);
  if (!k || !equipeEditaTexto(k.publicos, pessoaDe(v))) throw notFound("Curso não encontrado.");
  return k;
}
const registra = (v: Viewer, cursoId: string, acao: string, titulo: string) => audit(sql, { userId: v.userId, entidade: "curso", entidadeId: cursoId, acao, depois: { _titulo: titulo } });
const DE_QUEM_GERE = ["publicado", "incluso_no_contrato", "publicos", "produtos", "etapa"] as const;
/** preço e página do portal são assunto da diretoria e dos heads */
const semPortal = ({ portal, slug, preco_aula_centavos, preco_curso_centavos, pagina, ...k }: Row): Row => k;
const toque = (id: string) => sql`UPDATE cursos SET atualizado_em = now() WHERE id = ${id}`;

cursosRoutes.get("/", async (c) => {
  const v = c.get("viewer"); ver(v);
  const p = pessoaDe(v);
  // cada um vê os cursos do(s) setor(es) dele; pode_editar diz se monta este curso
  const todos = await sql<Row[]>`SELECT k.*, (SELECT count(*)::int FROM curso_modulos m WHERE m.curso_id = k.id) AS modulos,
    (SELECT count(*)::int FROM curso_aulas a JOIN curso_modulos m ON m.id = a.modulo_id WHERE m.curso_id = k.id) AS aulas,
    (SELECT count(*)::int FROM curso_acessos x WHERE x.curso_id = k.id) AS avulsos FROM cursos k ORDER BY k.ordem, k.criado_em`;
  return c.json({ items: todos.filter((k) => equipeVe(k.publicos, p)).map((k) => ({ ...(ehLideranca(v) ? k : semPortal(k)), pode_editar: equipeEditaTexto(k.publicos, p), pode_gerir: equipeEdita(k.publicos, p, k.criado_por === v.userId) })), pode_criar: p.gestao || p.coordena.length > 0 });
});
cursosRoutes.post("/", async (c) => {
  const v = c.get("viewer"); await gerir(v);
  const b = await body(c, z.object({ titulo: z.string().trim().min(2).max(160) }));
  // quem coordena cria já no(s) setor(es) dele; a gestão cria para todo o time
  const [k] = await sql<Row[]>`INSERT INTO cursos (titulo, criado_por, publicos) VALUES (${b.titulo}, ${v.userId}, ${pessoaDe(v).gestao ? [] : pessoaDe(v).coordena}) RETURNING id`;
  await sql`INSERT INTO curso_modulos (curso_id, titulo) VALUES (${k.id}, 'Módulo 1')`;
  return c.json(k, 201);
});
/** produtos dos clientes (para limitar um curso a quem tem certo produto, ex.: gestão empresarial) */
cursosRoutes.get("/produtos", async (c) => { ver(c.get("viewer")); return c.json({ items: (await sql<{ p: string }[]>`SELECT DISTINCT unnest(produtos) AS p FROM clientes WHERE produtos IS NOT NULL ORDER BY 1`).map((r) => r.p) }); });
cursosRoutes.get("/:id", async (c) => {
  const v = c.get("viewer"); ver(v);
  const [k] = await sql<Row[]>`SELECT * FROM cursos WHERE id = ${c.req.param("id")}`;
  if (!k || !equipeVe(k.publicos, pessoaDe(v))) throw notFound("Curso não encontrado.");
  k.pode_editar = equipeEditaTexto(k.publicos, pessoaDe(v));
  k.pode_gerir = equipeEdita(k.publicos, pessoaDe(v), k.criado_por === v.userId);
  const modulos = await sql<Row[]>`SELECT id, titulo, ordem FROM curso_modulos WHERE curso_id = ${k.id} ORDER BY ordem, titulo`;
  const aulas = modulos.length ? await sql<Row[]>`SELECT a.id, a.modulo_id, a.ordem, a.treino_id, t.titulo, t.tipo, t.chave, jsonb_array_length(t.blocos) AS n_blocos,
      EXISTS (SELECT 1 FROM jsonb_array_elements(t.blocos) b WHERE b->>'tipo' IN ('video','link')) AS tem_video
    FROM curso_aulas a JOIN treinos t ON t.id = a.treino_id WHERE a.modulo_id = ANY(${modulos.map((m) => m.id)}) ORDER BY a.ordem` : [];
  const acessos = await sql<Row[]>`SELECT x.cliente_id, x.liberado_em, cl.nome, cl.empresa FROM curso_acessos x JOIN clientes cl ON cl.id = x.cliente_id WHERE x.curso_id = ${k.id} ORDER BY x.liberado_em DESC`;
  return c.json({ ...(ehLideranca(v) ? k : semPortal(k)), modulos: modulos.map((m) => ({ ...m, aulas: aulas.filter((a) => a.modulo_id === m.id) })), acessos });
});
cursosRoutes.patch("/:id", async (c) => {
  const v = c.get("viewer"), antes = await editar(v, c);
  const b = await body(c, z.object({ titulo: z.string().trim().min(2).max(160).optional(), descricao: z.string().trim().max(2000).nullable().optional(), publicado: z.boolean().optional(), incluso_no_contrato: z.boolean().optional(), etapa: z.enum(["kickoff", "implantacao", "mes1", "mes2", "continuo"]).nullable().optional(), capa_url: z.string().max(500).nullable().optional(), capa_vertical_url: z.string().max(500).nullable().optional(), secao: z.string().trim().max(80).nullable().optional(),
    publicos: z.array(z.enum(PUBLICOS.map((x) => x.id) as [string, ...string[]])).max(10).optional(), produtos: z.array(z.string().trim().min(1).max(120)).max(30).optional() }));
  if (DE_QUEM_GERE.some((x) => b[x] !== undefined)) await gerir(v, c);
  // quem coordena só põe o curso em setor que coordena (e não pode deixá-lo "de todo o time", que é da gestão)
  const p = pessoaDe(c.get("viewer"));
  if (b.publicos && !p.gestao) { const eq = b.publicos.filter((x) => x !== "cliente"); if (!eq.length || eq.some((x) => !p.coordena.includes(x))) throw new AppError(403, "Escolha só setores que você coordena (pelo menos um)."); }
  if (!Object.keys(b).length) throw new AppError(400, "Nada para alterar.");
  const [k] = await sql<Row[]>`UPDATE cursos SET ${sql({ ...b, atualizado_em: sql`now()` } as Row)} WHERE id = ${c.req.param("id")} RETURNING id`;
  if (!k) throw notFound("Curso não encontrado.");
  await auditMudanca(sql, { userId: v.userId, entidade: "curso", entidadeId: antes.id, antes, depois: b });
  return c.json({ ok: true });
});
cursosRoutes.delete("/:id", async (c) => {
  const v = c.get("viewer"), k = await gerir(v, c);
  await sql`DELETE FROM cursos WHERE id = ${k.id}`;
  await registra(v, k.id, "excluir", k.titulo);
  return c.json({ ok: true });
});
/** Capa do curso (imagem). */
cursosRoutes.post("/:id/capa", async (c) => {
  const v = c.get("viewer"), antes = await editar(v, c);
  const id = c.req.param("id");
  const r = await salvarArquivo((await c.req.formData()).get("arquivo"), "cursos", id);
  if (r.tipo !== "imagem") throw new AppError(422, "A capa precisa ser uma imagem.");
  // ?vertical=1 → pôster 2:3 da escola; sem → capa 16:9
  if (c.req.query("vertical")) await sql`UPDATE cursos SET capa_vertical_url = ${r.url}, atualizado_em = now() WHERE id = ${id}`;
  else await sql`UPDATE cursos SET capa_url = ${r.url}, atualizado_em = now() WHERE id = ${id}`;
  await auditMudanca(sql, { userId: v.userId, entidade: "curso", entidadeId: id, antes, depois: { [c.req.query("vertical") ? "capa_vertical_url" : "capa_url"]: r.url } });
  return c.json(r, 201);
});
/** Quem mudou o quê no curso e nas aulas dele. */
cursosRoutes.get("/:id/historico", async (c) => {
  const k = await editar(c.get("viewer"), c);
  const aulas = await sql<Row[]>`SELECT t.id, t.titulo FROM curso_aulas a JOIN curso_modulos m ON m.id = a.modulo_id JOIN treinos t ON t.id = a.treino_id WHERE m.curso_id = ${k.id}`;
  const nome = new Map(aulas.map((a) => [a.id as string, a.titulo as string]));
  return c.json({ items: (await historicoDe([{ entidade: "curso", ids: [k.id] }, { entidade: "treino", ids: [...nome.keys()] }])).map((h) => ({ ...h, titulo: h.titulo ?? nome.get(h.entidade_id) ?? null })) });
});

// ── módulos e aulas
cursosRoutes.post("/:id/modulos", async (c) => {
  const v = c.get("viewer"); await editar(v, c);
  const b = await body(c, z.object({ titulo: z.string().trim().min(1).max(160) }));
  const id = c.req.param("id");
  const [m] = await sql<Row[]>`INSERT INTO curso_modulos (curso_id, titulo, ordem) VALUES (${id}, ${b.titulo}, (SELECT coalesce(max(ordem), -1) + 1 FROM curso_modulos WHERE curso_id = ${id})) RETURNING id`;
  await toque(id); await registra(v, id, "modulo-novo", b.titulo);
  return c.json(m, 201);
});
cursosRoutes.patch("/modulos/:mid", async (c) => {
  const v = c.get("viewer"), k = await editar(v, c);
  const b = await body(c, z.object({ titulo: z.string().trim().min(1).max(160) }));
  const [m] = await sql<Row[]>`SELECT titulo FROM curso_modulos WHERE id = ${c.req.param("mid")}`;
  await sql`UPDATE curso_modulos SET titulo = ${b.titulo} WHERE id = ${c.req.param("mid")}`;
  await auditMudanca(sql, { userId: v.userId, entidade: "curso", entidadeId: k.id, antes: { modulo: m!.titulo }, depois: { modulo: b.titulo }, juntar: false });
  return c.json({ ok: true });
});
cursosRoutes.delete("/modulos/:mid", async (c) => {
  const v = c.get("viewer"), k = await gerir(v, c);
  const [m] = await sql<Row[]>`DELETE FROM curso_modulos WHERE id = ${c.req.param("mid")} RETURNING titulo`;
  if (m) await registra(v, k.id, "modulo-apagado", m.titulo);
  return c.json({ ok: true });
});
/** Ordem dos módulos do curso ou das aulas de um módulo (lista de ids na ordem nova). */
cursosRoutes.put("/:id/ordem", async (c) => {
  const v = c.get("viewer"), k = await editar(v, c);
  const b = await body(c, z.object({ modulos: z.array(z.string().uuid()).max(100).optional(), aulas: z.array(z.string().uuid()).max(300).optional() }));
  await sql.begin(async (tx) => {
    for (const [i, id] of (b.modulos ?? []).entries()) await tx`UPDATE curso_modulos SET ordem = ${i} WHERE id = ${id} AND curso_id = ${c.req.param("id")}`;
    for (const [i, id] of (b.aulas ?? []).entries()) await tx`UPDATE curso_aulas SET ordem = ${i} WHERE id = ${id} AND modulo_id IN (SELECT id FROM curso_modulos WHERE curso_id = ${k.id})`;
  });
  await registra(v, k.id, "ordem", b.modulos ? "Módulos" : "Aulas");
  return c.json({ ok: true });
});
/** Nova aula: um treino da biblioteca ou um treino novo (só o título; o conteúdo se monta no editor de blocos). */
cursosRoutes.post("/modulos/:mid/aulas", async (c) => {
  const v = c.get("viewer"), k = await editar(v, c);
  const b = await body(c, z.object({ treino_id: z.string().max(80).optional(), titulo: z.string().trim().min(2).max(160).optional() }));
  const mid = c.req.param("mid");
  let treino = b.treino_id;
  if (treino) {
    const [t] = await sql<Row[]>`SELECT publicos FROM treinos WHERE id = ${treino} AND ativo`;
    if (!t || !equipeVe(t.publicos, pessoaDe(v))) throw notFound("Conteúdo não encontrado.");
    // o que é só da equipe não entra num curso aberto pela mão de quem não cuida dele
    if (t.publicos?.length && !t.publicos.includes("cliente")) await gerir(v, c);
  }
  if (!treino) {
    if (!b.titulo) throw new AppError(422, "Escolha um treino da biblioteca ou dê um título à aula.");
    [{ id: treino }] = await sql<Row[]>`INSERT INTO treinos (id, titulo, responsavel, tipo, criado_por) VALUES (${randomUUID()}, ${b.titulo}, 'cliente', 'aula', ${v.userId}) RETURNING id`;
  }
  const [a] = await sql<Row[]>`INSERT INTO curso_aulas (modulo_id, treino_id, ordem) VALUES (${mid}, ${treino}, (SELECT coalesce(max(ordem), -1) + 1 FROM curso_aulas WHERE modulo_id = ${mid}))
    ON CONFLICT (modulo_id, treino_id) DO NOTHING RETURNING id, treino_id`;
  if (!a) throw new AppError(409, "Esta aula já está neste módulo.");
  const [nova] = await sql<Row[]>`SELECT titulo FROM treinos WHERE id = ${a.treino_id}`;
  await registra(v, k.id, "aula-nova", nova!.titulo);
  return c.json(a, 201);
});
cursosRoutes.delete("/aulas/:aid", async (c) => {
  const v = c.get("viewer"), k = await gerir(v, c);
  const [t] = await sql<Row[]>`SELECT t.titulo FROM curso_aulas a JOIN treinos t ON t.id = a.treino_id WHERE a.id = ${c.req.param("aid")}`;
  await registra(v, k.id, "aula-tirada", t?.titulo ?? "");
  await sql`DELETE FROM curso_aulas WHERE id = ${c.req.param("aid")}`; // o treino continua na biblioteca
  return c.json({ ok: true });
});

// ── acesso avulso (a "venda"): libera o curso para um cliente mesmo sem contrato / curso não incluso
cursosRoutes.post("/:id/acessos", async (c) => {
  const v = c.get("viewer"); ver(v);
  const b = await body(c, z.object({ cliente_id: z.string().uuid() }));
  if (v.papel === "especialista" && !v.agendaDeTodos) { const [k] = await sql`SELECT 1 FROM contratos WHERE cliente_id = ${b.cliente_id} AND especialista_id = ${v.especialistaId}`; if (!k) throw new AppError(403, "Cliente de outro consultor."); }
  await sql`INSERT INTO curso_acessos (curso_id, cliente_id, liberado_por) VALUES (${c.req.param("id")}, ${b.cliente_id}, ${v.userId}) ON CONFLICT DO NOTHING`;
  return c.json({ ok: true }, 201);
});
cursosRoutes.delete("/:id/acessos/:cliente", async (c) => {
  await gerir(c.get("viewer"), c);
  await sql`DELETE FROM curso_acessos WHERE curso_id = ${c.req.param("id")} AND cliente_id = ${c.req.param("cliente")}`;
  return c.json({ ok: true });
});
