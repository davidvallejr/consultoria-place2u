/** Trilha de aulas pelo perfil: marcas das aulas (gestão de cursos) e a trilha de cada cliente (CS, gestão e o consultor dele). */
import { Hono } from "hono";
import { z } from "zod";
import { AppError, body } from "../lib/http.ts";
import type { Viewer } from "../lib/auth.ts";
import { sql } from "../db.ts";
import { clienteDaFicha } from "./experiencia.routes.ts";
import { cursosElegiveis, passadasDe } from "./cursos.service.ts";
import { ajustar, marcarComIA, painelMarcas, perfilDoCliente, salvarMarcas, trilhaDe } from "./trilha-aulas.service.ts";
import { pessoaDe } from "../lib/auth.ts";

export const trilhaAulasRoutes = new Hono<{ Variables: { viewer: Viewer } }>();
/** marcar aulas: quem gere cursos (gestão ou quem coordena um setor) */
const gere = (v: Viewer) => { const p = pessoaDe(v); if (!(p.gestao || p.coordena.length > 0)) throw new AppError(403, "Marcar para quem a aula serve: só a gestão ou quem coordena o setor."); };

trilhaAulasRoutes.get("/", async (c) => { gere(c.get("viewer")); return c.json(await painelMarcas()); });
trilhaAulasRoutes.post("/marcar", async (c) => {
  gere(c.get("viewer"));
  const p = await painelMarcas();
  if (p.marcando) return c.json({ ok: true, ja: true }, 202);
  if (!p.tem_chave) throw new AppError(409, "Falta a chave da OpenAI em Integrações.");
  void marcarComIA().then((r) => r.parou && console.error("[trilha-aulas]", r.parou)).catch((e: Error) => console.error("[trilha-aulas]", e.message));
  return c.json({ ok: true, faltam: p.estimativa.faltam }, 202);
});
const Tags = z.object({ canais: z.array(z.string()).max(8), bases: z.array(z.string()).max(8), momentos: z.array(z.string()).max(8), nivel: z.string().nullable() });
trilhaAulasRoutes.patch("/aula/:treino", async (c) => {
  const v = c.get("viewer"); gere(v);
  if (!(await salvarMarcas(c.req.param("treino"), await body(c, Tags), v.userId))) throw new AppError(404, "Aula não encontrada.");
  return c.json({ ok: true });
});

/** a trilha inteira do cliente (todas as etapas), o perfil que a montou e as aulas que o consultor pode pôr */
trilhaAulasRoutes.get("/cliente/:id", async (c) => {
  const id = await clienteDaFicha(c);
  const [k] = await sql`SELECT 1 FROM contratos WHERE cliente_id = ${id} AND status = 'ativo' LIMIT 1`;
  const { perfil, fonte } = await perfilDoCliente(id), p = await passadasDe(id);
  const feitas = new Set((await sql<{ aula_id: string }[]>`SELECT aula_id FROM curso_progresso WHERE cliente_id = ${id}`).map((r) => r.aula_id));
  // a biblioteca inteira: o consultor pode passar qualquer aula
  const todas = await sql<Record<string, any>[]>`SELECT a.id, a.treino_id, m.curso_id, t.titulo, k.titulo AS curso FROM curso_aulas a JOIN curso_modulos m ON m.id = a.modulo_id JOIN cursos k ON k.id = m.curso_id JOIN treinos t ON t.id = a.treino_id ORDER BY k.ordem, k.criado_em, m.ordem, a.ordem`;
  const vistos = new Set<string>(), passadas: { treino_id: string; titulo: string; curso: string; de: string; concluida: boolean }[] = [];
  for (const a of todas) if (p.aulas.has(a.id) && !vistos.has(a.treino_id) && vistos.add(a.treino_id)) passadas.push({ treino_id: a.treino_id, titulo: a.titulo, curso: a.curso, de: p.aulas.get(a.id)!, concluida: feitas.has(a.id) });
  const cursos = [...p.inteiros].map((cid) => ({ id: cid, titulo: (todas.find((a) => a.curso_id === cid)?.curso as string) ?? "Curso" }));
  // sugestões pelo perfil, dentro do que o contrato e a etapa permitem
  const el = await cursosElegiveis(id, !!k, null);
  const sugestoes = (await trilhaDe(id, el.cursos, el.aulas, feitas)).filter((a) => !vistos.has(a.treino_id) && !p.inteiros.has(a.curso_id)).map(({ treino_id, titulo, curso, etapa, motivo }) => ({ treino_id, titulo, curso, etapa, motivo }));
  const sug = new Set(sugestoes.map((a) => a.treino_id)), ja = new Set<string>();
  const outras = todas.filter((a) => !vistos.has(a.treino_id) && !sug.has(a.treino_id) && !ja.has(a.treino_id) && ja.add(a.treino_id)).map((a) => ({ treino_id: a.treino_id as string, titulo: a.titulo as string, curso: a.curso as string }));
  return c.json({ perfil, fonte, passadas, cursos, sugestoes, outras });
});
trilhaAulasRoutes.put("/cliente/:id/ajuste", async (c) => {
  const id = await clienteDaFicha(c), b = await body(c, z.object({ treino_id: z.string().min(1).max(200), acao: z.enum(["tirar", "por"]).nullable() }));
  await ajustar(id, b.treino_id, b.acao, c.get("viewer").userId);
  return c.json({ ok: true });
});
