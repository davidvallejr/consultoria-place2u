/** Rituais recorrentes (gestor): CRUD + geração imediata. */
import { Hono } from "hono";
import { z } from "zod";
import { sql } from "../db.ts";
import { body, notFound } from "../lib/http.ts";
import { AppError } from "../lib/http.ts";
import type { Viewer } from "../lib/auth.ts";
/** rituais (recorrentes com outras pessoas) são da liderança: diretor, gerente, head, supervisor */
const requireAdmin = (v: Viewer) => { if (!v.lider) throw new AppError(403, "Só a liderança cria rituais recorrentes."); };
import { gerarRituais } from "./rituais.service.ts";

export const rituaisRoutes = new Hono();
type Row = Record<string, any>;
const schema = z.object({
  nome: z.string().trim().min(2).max(120),
  tipo: z.enum(["treinamento", "interno", "encontro_consultoria", "gravacao"]),
  dono_id: z.string().uuid(),
  participantes: z.array(z.string().uuid()).max(50).default([]),
  dia_semana: z.number().int().min(0).max(6),
  hora: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "hora inválida (HH:mm)"),
  duracao_min: z.number().int().min(15).max(480).default(60),
  periodicidade: z.enum(["semanal", "quinzenal", "mensal"]).default("semanal"),
  semanas_a_frente: z.number().int().min(1).max(26).default(6),
  descricao: z.string().trim().max(1000).nullable().optional(),
});

rituaisRoutes.get("/", async (c) => {
  const rows = await sql<Row[]>`SELECT r.*, e.nome AS dono_nome, (SELECT count(*)::int FROM eventos ev WHERE ev.ritual_id = r.id AND ev.status = 'marcado' AND ev.inicio >= now()) AS proximos
    FROM rituais r JOIN especialistas e ON e.id = r.dono_id ORDER BY r.ativo DESC, r.dia_semana, r.hora`;
  return c.json({ items: rows });
});
rituaisRoutes.post("/", async (c) => {
  const v = c.get("viewer"); requireAdmin(v);
  const b = await body(c, schema);
  const [r] = await sql<Row[]>`INSERT INTO rituais ${sql({ ...b, descricao: b.descricao ?? null } as Row)} RETURNING id`;
  const criados = await gerarRituais(r.id);
  return c.json({ id: r.id, criados }, 201);
});
rituaisRoutes.patch("/:id", async (c) => {
  const v = c.get("viewer"); requireAdmin(v);
  const b = await body(c, schema.partial().extend({ ativo: z.boolean().optional() }));
  const [r] = await sql<Row[]>`UPDATE rituais SET ${sql(b as Row)} WHERE id = ${c.req.param("id")} RETURNING id, ativo`;
  if (!r) throw notFound("Ritual não encontrado.");
  // mudou horário/dia/participantes: as ocorrências futuras ainda não realizadas são refeitas
  await sql`UPDATE eventos SET status = 'cancelado', atualizado_em = now() WHERE ritual_id = ${r.id} AND status = 'marcado' AND inicio > now()`;
  const criados = r.ativo ? await gerarRituais(r.id) : 0;
  return c.json({ ok: true, criados });
});
rituaisRoutes.delete("/:id", async (c) => {
  const v = c.get("viewer"); requireAdmin(v);
  await sql`UPDATE rituais SET ativo = false WHERE id = ${c.req.param("id")}`;
  await sql`UPDATE eventos SET status = 'cancelado', atualizado_em = now() WHERE ritual_id = ${c.req.param("id")} AND status = 'marcado' AND inicio > now()`;
  return c.json({ ok: true });
});
