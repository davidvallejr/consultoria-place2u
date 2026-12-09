/**
 * /api/termos — diretoria cria e publica versões e acompanha quem aceitou; qualquer pessoa logada da equipe vê/aceita a pendência dela.
 * Clientes: /api/public/c/:token/termo e /api/cliente/termo (publico.routes). Texto completo público: /api/public/termos/:id.
 */
import { Hono } from "hono";
import { z } from "zod";
import { sql } from "../db.ts";
import { body, AppError, notFound } from "../lib/http.ts";
import { clientIp } from "../lib/auth.ts";
import { aceitar, pendente, sha256, textoPublico } from "./termos.service.ts";

export const termosRoutes = new Hono();
export const termosPublicoRoutes = new Hono();
type Row = Record<string, any>;

termosPublicoRoutes.get("/:id", async (c) => c.json(await textoPublico(c.req.param("id"))));

// a pendência de quem está logado (equipe). Cliente logado usa /api/cliente/termo.
termosRoutes.get("/pendente", async (c) => {
  const v = c.get("viewer");
  if (v.clienteId) return c.json({ termo: null });
  return c.json({ termo: await pendente("equipe", { usuario_id: v.userId }) });
});
termosRoutes.post("/:id/aceitar", async (c) => {
  const v = c.get("viewer");
  return c.json(await aceitar(c.req.param("id"), { usuario_id: v.userId, cliente_id: v.clienteId, nome: v.nome, ip: clientIp(c), ua: c.req.header("user-agent") ?? null }));
});

const soDiretoria = (v: { isAdmin: boolean }) => { if (!v.isAdmin) throw new AppError(403, "Termos são da diretoria."); };

termosRoutes.get("/", async (c) => {
  soDiretoria(c.get("viewer"));
  const items = await sql<Row[]>`SELECT t.id, t.publico, t.versao, t.titulo, t.resumo, t.obrigatorio_desde, t.publicado_em, t.criado_em, length(t.texto) AS tamanho,
      (SELECT count(*)::int FROM termos_aceites a WHERE a.termo_id = t.id) AS aceites,
      CASE WHEN t.publico = 'clientes' THEN (SELECT count(DISTINCT k.cliente_id)::int FROM contratos k WHERE k.status = 'ativo')
           ELSE (SELECT count(*)::int FROM usuarios u WHERE u.ativo AND u.cliente_id IS NULL AND u.papel <> 'cliente') END AS universo
    FROM termos t ORDER BY t.publico, t.versao DESC`;
  return c.json({ items });
});
termosRoutes.get("/:id/aceites", async (c) => {
  soDiretoria(c.get("viewer"));
  const [t] = await sql<Row[]>`SELECT id, publico FROM termos WHERE id = ${c.req.param("id")}`; if (!t) throw notFound("Termo não encontrado.");
  const aceitos = await sql<Row[]>`SELECT a.nome, a.aceito_em, a.ip, coalesce(cl.empresa, cl.nome) AS cliente FROM termos_aceites a LEFT JOIN clientes cl ON cl.id = a.cliente_id WHERE a.termo_id = ${t.id} ORDER BY a.aceito_em DESC`;
  const faltam = t.publico === "clientes"
    ? await sql<Row[]>`SELECT DISTINCT coalesce(cl.empresa, cl.nome) AS nome FROM contratos k JOIN clientes cl ON cl.id = k.cliente_id WHERE k.status = 'ativo' AND NOT EXISTS (SELECT 1 FROM termos_aceites a WHERE a.termo_id = ${t.id} AND a.cliente_id = cl.id) ORDER BY 1`
    : await sql<Row[]>`SELECT u.nome FROM usuarios u WHERE u.ativo AND u.cliente_id IS NULL AND u.papel <> 'cliente' AND NOT EXISTS (SELECT 1 FROM termos_aceites a WHERE a.termo_id = ${t.id} AND a.usuario_id = u.id) ORDER BY 1`;
  return c.json({ aceitos, faltam: faltam.map((f) => f.nome) });
});
const novo = z.object({
  publico: z.enum(["clientes", "equipe"]),
  titulo: z.string().trim().min(3).max(200),
  resumo: z.string().trim().max(6000).default(""),
  texto: z.string().trim().min(50, "Cole o texto completo dos termos.").max(200_000),
  obrigatorio_desde: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  publicar: z.boolean().default(false),
});
termosRoutes.post("/", async (c) => {
  const v = c.get("viewer"); soDiretoria(v);
  const b = await body(c, novo);
  const [{ n }] = await sql<{ n: number }[]>`SELECT coalesce(max(versao), 0)::int + 1 AS n FROM termos WHERE publico = ${b.publico}`;
  const [t] = await sql<Row[]>`INSERT INTO termos (publico, versao, titulo, resumo, texto, hash, obrigatorio_desde, publicado_em, criado_por)
    VALUES (${b.publico}, ${n}, ${b.titulo}, ${b.resumo}, ${b.texto}, ${sha256(b.texto)}, ${b.obrigatorio_desde}, ${b.publicar ? sql`now()` : null}, ${v.userId}) RETURNING id, versao`;
  return c.json(t, 201);
});
termosRoutes.post("/:id/publicar", async (c) => {
  soDiretoria(c.get("viewer"));
  const [t] = await sql<Row[]>`UPDATE termos SET publicado_em = now() WHERE id = ${c.req.param("id")} AND publicado_em IS NULL RETURNING id`;
  if (!t) throw new AppError(409, "Este termo já foi publicado (para mudar, crie uma versão nova).");
  return c.json({ ok: true });
});
