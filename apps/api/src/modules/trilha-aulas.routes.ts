/** Trilha de aulas pelo perfil: marcas das aulas (gestão de cursos) e a trilha de cada cliente (CS, gestão e o consultor dele). */
import { Hono } from "hono";
import { z } from "zod";
import { AppError, body } from "../lib/http.ts";
import type { Viewer } from "../lib/auth.ts";
import { sql } from "../db.ts";
import { clienteDaFicha } from "./experiencia.routes.ts";
import { aulasDe, cursosDoCliente } from "./cursos.service.ts";
import { ajustar, marcarComIA, painelMarcas, perfilDoCliente, salvarMarcas } from "./trilha-aulas.service.ts";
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
  const cursos = await cursosDoCliente(id, !!k, "equipe", null), { perfil, fonte } = await perfilDoCliente(id);
  const na = new Set(cursos.trilha.map((a) => a.treino_id));
  const aj = await sql<{ treino_id: string; acao: string }[]>`SELECT treino_id, acao FROM trilha_aulas_ajustes WHERE cliente_id = ${id}`;
  const tiradas = new Set(aj.filter((x) => x.acao === "tirar").map((x) => x.treino_id)), vistas = new Set<string>();
  const outras = (await aulasDe(cursos.items.map((x) => (x as Record<string, any>).id as string))).filter((a) => !na.has(a.treino_id) && !vistas.has(a.treino_id) && vistas.add(a.treino_id))
    .map((a) => ({ treino_id: a.treino_id as string, titulo: a.titulo as string, curso: ((cursos.items as Record<string, any>[]).find((x) => x.id === a.curso_id)?.titulo as string) ?? "", tirada: tiradas.has(a.treino_id) }));
  return c.json({ perfil, fonte, trilha: cursos.trilha, outras });
});
trilhaAulasRoutes.put("/cliente/:id/ajuste", async (c) => {
  const id = await clienteDaFicha(c), b = await body(c, z.object({ treino_id: z.string().min(1).max(200), acao: z.enum(["tirar", "por"]).nullable() }));
  await ajustar(id, b.treino_id, b.acao, c.get("viewer").userId);
  return c.json({ ok: true });
});
