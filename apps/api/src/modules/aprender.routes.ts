/**
 * Modo aluno da equipe (/api/aprender): os novatos assistem as mesmas aulas dos clientes, com o player medido
 * (sem pular, até 1,5x, 85% para concluir). A gestão vê quem assistiu o quê — a medida de quem absorve de verdade.
 */
import { Hono } from "hono";
import { z } from "zod";
import { SETORES, equipeEdita, equipeEditaTexto, equipeVe, progressoCurso, todaySP, trilhas as T } from "@place2u/domain";
import { sql } from "../db.ts";
import { body, query, notFound, AppError } from "../lib/http.ts";
import { pessoaDe, type Viewer } from "../lib/auth.ts";
import { audit } from "../lib/audit.ts";
import { batimento, estadosDe, exigirAssistidos, type Quem } from "./video.service.ts";
import { emitirCertificadoCurso } from "./jornada.service.ts";
import { comContinuar, prateleira } from "./cursos.service.ts";
import { avaliar, minhaAvaliacao } from "./avaliacao.service.ts";

export const aprenderRoutes = new Hono();
type Row = Record<string, any>;
const gestao = (v: Viewer) => v.isAdmin || v.papel === "head";
const quem = (v: Viewer): Quem => ({ quem: v.userId, usuario_id: v.userId, nome: v.nome });
/** a equipe vê os cursos publicados; a gestão também os rascunhos (para conferir antes de publicar) */
const visivel = (v: Viewer) => (gestao(v) ? sql`true` : sql`k.publicado`);
const aulasDe = (ids: string[]) => (ids.length ? sql<Row[]>`SELECT a.id, a.modulo_id, a.treino_id, m.curso_id, t.titulo, t.tipo, t.chave FROM curso_aulas a JOIN curso_modulos m ON m.id = a.modulo_id JOIN treinos t ON t.id = a.treino_id WHERE m.curso_id = ANY(${ids}) ORDER BY m.ordem, a.ordem` : []);
const iso = (d: unknown) => (d instanceof Date ? d.toISOString() : String(d));

// ── trilhas: a quem vale cada atribuição é calculado (domain/trilhas.ts), então o novato recebe as trilhas do setor e as de novato ao ganhar login
const atribuicoes = async () => (await sql<Row[]>`SELECT id, curso_id, usuario_id, setor, todo_novato, obrigatorio, prazo_dias, em FROM curso_atribuicoes`).map((a) => ({ ...a, em: iso(a.em) }) as T.Atribuicao);
async function minhasTrilhas(v: Viewer) {
  const [u] = await sql<Row[]>`SELECT setores, criado_em FROM usuarios WHERE id = ${v.userId}`;
  return T.trilhasDaPessoa(await atribuicoes(), { id: v.userId, setores: u?.setores ?? v.setores ?? [], criado_em: iso(u?.criado_em ?? new Date()) });
}
/** vê o curso pelo setor ou porque ele foi atribuído à pessoa (a atribuição libera, mesmo fora do setor) */
const veCurso = async (v: Viewer, cursoId: string, publicos: string[] | null) => equipeVe(publicos, pessoaDe(v)) || (await minhasTrilhas(v)).some((t) => t.curso_id === cursoId);
const certificadoDe = async (uid: string, cursoId: string) => ((await sql<Row[]>`SELECT codigo FROM certificados WHERE tipo = 'curso' AND curso_id = ${cursoId} AND usuario_id = ${uid}`)[0]?.codigo as string) ?? null;
const favoritosDe = async (uid: string) => new Set((await sql<Row[]>`SELECT treino_id FROM treino_favoritos WHERE usuario_id = ${uid}`).map((r) => r.treino_id as string));
const feitasDe = async (uid: string) => new Set((await sql<Row[]>`SELECT aula_id FROM curso_progresso_equipe WHERE usuario_id = ${uid}`).map((r) => r.aula_id as string));

async function aula(v: Viewer, id: string): Promise<Row> {
  const [a] = await sql<Row[]>`SELECT a.id, a.treino_id, t.chave, t.publicos AS treino_publicos, t.criado_por, m.curso_id, k.publicos, t.titulo, t.descricao, t.blocos, t.passos, t.midias, t.tipo FROM curso_aulas a JOIN curso_modulos m ON m.id = a.modulo_id JOIN treinos t ON t.id = a.treino_id JOIN cursos k ON k.id = m.curso_id WHERE a.id = ${id} AND ${visivel(v)}`;
  if (!a || !(await veCurso(v, a.curso_id, a.publicos))) throw notFound("Aula não encontrada.");
  const [p] = await sql<Row[]>`SELECT concluida_em FROM curso_progresso_equipe WHERE usuario_id = ${v.userId} AND aula_id = ${a.id}`;
  const { treino_publicos, criado_por, ...resto } = a;
  return { ...resto, favorito: (await favoritosDe(v.userId)).has(a.treino_id), pode_editar: v.papel !== "marketing" && equipeEditaTexto(treino_publicos, pessoaDe(v)), pode_gerir: v.papel !== "marketing" && equipeEdita(treino_publicos, pessoaDe(v), criado_por === v.userId), blocos: ((a.blocos ?? []) as Row[]).map(({ transcricao, ...b }) => b), concluida_em: p?.concluida_em ?? null };
}

aprenderRoutes.get("/cursos", async (c) => {
  const v = c.get("viewer");
  const todos = await sql<Row[]>`SELECT k.id, k.titulo, k.descricao, k.capa_url, k.capa_vertical_url, k.secao, k.publicado, k.publicos FROM cursos k WHERE ${visivel(v)} ORDER BY k.ordem, k.criado_em`;
  const meus = new Set((await minhasTrilhas(v)).map((t) => t.curso_id));
  const ks = todos.filter((k) => equipeVe(k.publicos, pessoaDe(v)) || meus.has(k.id));
  const aulas = await aulasDe(ks.map((k) => k.id)), feitas = await feitasDe(v.userId);
  const mexidas = await sql<Row[]>`SELECT id, max(em) AS em, max(posicao_s) AS posicao_s FROM (SELECT ref_id AS id, ultimo_em AS em, posicao_s FROM video_views WHERE fonte = 'aula' AND cliente_id IS NULL AND quem = ${v.userId}
    UNION ALL SELECT aula_id, concluida_em, 0 FROM curso_progresso_equipe WHERE usuario_id = ${v.userId}) x GROUP BY id ORDER BY em DESC LIMIT 400`;
  const fav = await favoritosDe(v.userId);
  return c.json({ chaves: prateleira(aulas, ks, feitas, (a) => a.chave), favoritas: prateleira(aulas, ks, feitas, (a) => fav.has(a.treino_id)), ...comContinuar(ks.map((k) => ({ ...k, progresso: progressoCurso(aulas.filter((a) => a.curso_id === k.id).map((a) => a.id), [...feitas]) })), aulas, feitas, mexidas) });
});
aprenderRoutes.get("/cursos/:id", async (c) => {
  const v = c.get("viewer");
  const [k] = await sql<Row[]>`SELECT k.id, k.titulo, k.descricao, k.capa_url, k.publicos FROM cursos k WHERE k.id = ${c.req.param("id")} AND ${visivel(v)}`;
  if (!k || !(await veCurso(v, k.id, k.publicos))) throw notFound("Curso não encontrado.");
  const modulos = await sql<Row[]>`SELECT id, titulo FROM curso_modulos WHERE curso_id = ${k.id} ORDER BY ordem, titulo`;
  const aulas = await aulasDe([k.id]), feitas = await feitasDe(v.userId);
  return c.json({ ...k, progresso: progressoCurso(aulas.map((a) => a.id), [...feitas]), certificado: await certificadoDe(v.userId, k.id), modulos: modulos.map((m) => ({ ...m, aulas: aulas.filter((a) => a.modulo_id === m.id).map((a) => ({ id: a.id, titulo: a.titulo, tipo: a.tipo, chave: a.chave, concluida: feitas.has(a.id) })) })) });
});
aprenderRoutes.get("/aulas/:id", async (c) => c.json(await aula(c.get("viewer"), c.req.param("id"))));
/** a estrela de cada pessoa: aulas e conteúdos da biblioteca que ela quer à mão */
aprenderRoutes.put("/favoritos/:treino", async (c) => {
  const v = c.get("viewer"), b = await body(c, z.object({ favorito: z.boolean() })), id = c.req.param("treino");
  const [t] = await sql<Row[]>`SELECT publicos FROM treinos WHERE id = ${id}`;
  if (!t || !equipeVe(t.publicos, pessoaDe(v))) throw notFound("Conteúdo não encontrado.");
  if (b.favorito) await sql`INSERT INTO treino_favoritos (usuario_id, treino_id) VALUES (${v.userId}, ${id}) ON CONFLICT DO NOTHING`;
  else await sql`DELETE FROM treino_favoritos WHERE usuario_id = ${v.userId} AND treino_id = ${id}`;
  return c.json({ ok: true });
});
aprenderRoutes.post("/aulas/:id/concluir", async (c) => {
  const v = c.get("viewer");
  const b = await body(c, z.object({ feita: z.boolean() }));
  const a = await aula(v, c.req.param("id"));
  if (!b.feita) { await sql`DELETE FROM curso_progresso_equipe WHERE usuario_id = ${v.userId} AND aula_id = ${a.id}`; return c.json({ ok: true, certificado: null }); }
  await exigirAssistidos(null, quem(v), "aula", a.id, a.blocos as never);
  await sql`INSERT INTO curso_progresso_equipe (usuario_id, aula_id) VALUES (${v.userId}, ${a.id}) ON CONFLICT DO NOTHING`;
  // a última aula do curso emite o certificado da pessoa
  return c.json({ ok: true, certificado: await emitirCertificadoCurso(a.curso_id, { usuario_id: v.userId }) });
});
/** "Para você fazer": os cursos atribuídos à pessoa, com prazo, progresso e status (atrasado primeiro, concluídos no fim). */
aprenderRoutes.get("/minhas", async (c) => {
  const v = c.get("viewer");
  const ts = await minhasTrilhas(v);
  const ks = ts.length ? await sql<Row[]>`SELECT k.id, k.titulo, k.capa_url, k.publicado FROM cursos k WHERE k.id = ANY(${ts.map((t) => t.curso_id)}) AND ${visivel(v)}` : [];
  const aulas = await aulasDe(ks.map((k) => k.id)), feitas = await feitasDe(v.userId), hoje = todaySP();
  const certs = await sql<Row[]>`SELECT curso_id, codigo FROM certificados WHERE tipo = 'curso' AND usuario_id = ${v.userId}`;
  const ordem: Record<T.StatusTrilha, number> = { atrasado: 0, em_dia: 1, concluido: 2 };
  const items = ts.flatMap((t) => {
    const k = ks.find((x) => x.id === t.curso_id);
    if (!k) return [];
    const progresso = progressoCurso(aulas.filter((a) => a.curso_id === k.id).map((a) => a.id), [...feitas]);
    return [{ ...k, obrigatorio: t.obrigatorio, inicio: t.inicio, prazo: t.prazo, progresso, status: T.statusTrilha({ ...progresso, prazo: t.prazo, hoje }), certificado: certs.find((x) => x.curso_id === k.id)?.codigo ?? null }];
  }).sort((a, b) => ordem[a.status] - ordem[b.status]);
  return c.json({ items });
});

// ── atribuir curso (gestão): a uma pessoa, a um setor ou a todo novato
const soGestao = (v: Viewer) => { if (!gestao(v)) throw new AppError(403, "Só a gestão atribui cursos à equipe."); };
aprenderRoutes.get("/atribuicoes", async (c) => {
  const v = c.get("viewer"); soGestao(v);
  const q = await query(c, z.object({ curso_id: z.string().uuid() }));
  const [items, pessoas] = await Promise.all([
    sql<Row[]>`SELECT a.id, a.usuario_id, u.nome AS pessoa, a.setor, a.todo_novato, a.obrigatorio, a.prazo_dias, a.em FROM curso_atribuicoes a LEFT JOIN usuarios u ON u.id = a.usuario_id WHERE a.curso_id = ${q.curso_id} ORDER BY a.em`,
    sql<Row[]>`SELECT id, nome FROM usuarios WHERE papel <> 'cliente' AND ativo ORDER BY nome`,
  ]);
  return c.json({ items, pessoas });
});
aprenderRoutes.post("/atribuicoes", async (c) => {
  const v = c.get("viewer"); soGestao(v);
  const b = await body(c, z.object({
    curso_id: z.string().uuid(),
    usuario_id: z.string().uuid().nullable().default(null),
    setor: z.enum(SETORES.map((s) => s.id) as [string, ...string[]]).nullable().default(null),
    todo_novato: z.boolean().default(false),
    obrigatorio: z.boolean().default(true),
    prazo_dias: z.number().int().min(1).max(365).nullable().default(null),
  }).refine((x) => Number(!!x.usuario_id) + Number(!!x.setor) + Number(x.todo_novato) === 1, "Escolha uma pessoa, um setor ou todo novato."));
  const [k] = await sql`SELECT 1 FROM cursos WHERE id = ${b.curso_id}`;
  if (!k) throw notFound("Curso não encontrado.");
  if (b.usuario_id) { const [u] = await sql`SELECT 1 FROM usuarios WHERE id = ${b.usuario_id} AND papel <> 'cliente'`; if (!u) throw notFound("Pessoa não encontrada na equipe."); }
  const [a] = await sql<Row[]>`INSERT INTO curso_atribuicoes ${sql({ ...b, atribuido_por: v.userId })} RETURNING id`;
  await audit(sql, { userId: v.userId, entidade: "curso", entidadeId: b.curso_id, acao: "atribuir", depois: b });
  return c.json({ id: a!.id }, 201);
});
aprenderRoutes.delete("/atribuicoes/:id", async (c) => {
  const v = c.get("viewer"); soGestao(v);
  const [a] = await sql<Row[]>`DELETE FROM curso_atribuicoes WHERE id = ${c.req.param("id")} RETURNING *`;
  if (!a) throw notFound("Atribuição não encontrada.");
  await audit(sql, { userId: v.userId, entidade: "curso", entidadeId: a.curso_id, acao: "desatribuir", antes: a });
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

const avaliacaoDaAula = z.object({ fonte: z.literal("aula"), ref_id: z.string().uuid() });
aprenderRoutes.get("/avaliacao", async (c) => { const v = c.get("viewer"); const q = query(c, avaliacaoDaAula); return c.json(await minhaAvaliacao(null, quem(v), "aula", q.ref_id)); });
aprenderRoutes.post("/avaliacao", async (c) => {
  const v = c.get("viewer");
  const b = await body(c, avaliacaoDaAula.extend({ nota: z.number().int().min(1).max(5), comentario: z.string().trim().max(1000).nullish() }));
  await aula(v, b.ref_id); // confere o acesso
  return c.json(await avaliar(null, quem(v), b));
});

/** Gestão: como cada pessoa da equipe está nas aulas — aulas concluídas e cada vídeo (quanto viu de verdade, onde parou). */
aprenderRoutes.get("/equipe", async (c) => {
  const v = c.get("viewer");
  if (!gestao(v)) throw new AppError(403, "Só a gestão vê o andamento da equipe.");
  const lista = await sql<Row[]>`SELECT u.id, u.nome, u.papel, u.setores, u.criado_em, e.cargo, (SELECT count(*)::int FROM curso_progresso_equipe p WHERE p.usuario_id = u.id) AS aulas_feitas,
      (SELECT max(x.ultimo_em) FROM video_views x WHERE x.usuario_id = u.id AND x.cliente_id IS NULL) AS ultimo_acesso
    FROM usuarios u LEFT JOIN especialistas e ON e.usuario_id = u.id WHERE u.papel <> 'cliente' AND u.ativo ORDER BY ultimo_acesso DESC NULLS LAST, u.nome`;
  const videos = await sql<Row[]>`SELECT x.id, x.fonte, x.ref_id, x.titulo, u.nome AS pessoa, NULL AS vinculo, x.duracao_s, x.assistido_s, x.posicao_s, x.velocidade_max, x.sessoes, x.batimentos_recusados, x.tentativas_sem_ver, x.primeiro_em, x.ultimo_em, x.concluido_em, x.avisado_em, t.titulo AS pagina
    FROM video_views x JOIN usuarios u ON u.id = x.usuario_id LEFT JOIN curso_aulas ca ON ca.id = x.ref_id LEFT JOIN treinos t ON t.id = ca.treino_id
    WHERE x.cliente_id IS NULL AND u.papel <> 'cliente' ORDER BY x.ultimo_em DESC LIMIT 500`;
  // trilhas obrigatórias de cada pessoa (só cursos publicados, que ela consegue abrir): em dia, atrasado ou concluído
  const atribs = await atribuicoes(), hoje = todaySP();
  const publicados = new Set((await sql<Row[]>`SELECT id FROM cursos WHERE publicado AND id = ANY(${[...new Set(atribs.map((a) => a.curso_id))]})`).map((k) => k.id as string));
  const aulas = await aulasDe([...publicados]);
  const prog = aulas.length ? await sql<Row[]>`SELECT usuario_id, aula_id FROM curso_progresso_equipe WHERE aula_id = ANY(${aulas.map((a) => a.id)})` : [];
  const pessoas = lista.map(({ setores, criado_em, ...p }) => {
    const feitas = prog.filter((x) => x.usuario_id === p.id).map((x) => x.aula_id as string);
    const st = T.trilhasDaPessoa(atribs, { id: p.id, setores: setores ?? [], criado_em: iso(criado_em) }).filter((t) => t.obrigatorio && publicados.has(t.curso_id))
      .map((t) => T.statusTrilha({ ...progressoCurso(aulas.filter((a) => a.curso_id === t.curso_id).map((a) => a.id), feitas), prazo: t.prazo, hoje }));
    return { ...p, setores: setores ?? [], trilhas: { total: st.length, concluidas: st.filter((s) => s === "concluido").length, atrasadas: st.filter((s) => s === "atrasado").length, status: T.statusDaPessoa(st) } };
  });
  return c.json({ pessoas, videos });
});
