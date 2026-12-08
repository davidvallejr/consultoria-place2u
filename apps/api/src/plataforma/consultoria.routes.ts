/**
 * A consultoria do endereço atual (white label): marca, segmento e o primeiro acesso (assistente que deixa o espaço em branco
 * pronto: segmento, modelo inicial e "concluir"). Só o admin da consultoria mexe.
 */
import { Hono } from "hono";
import { z } from "zod";
import { randomUUID } from "node:crypto";
import { plataforma as P } from "@place2u/domain";
import { ehCasa, sql, sqlPlataforma, tenantAtual } from "../db.ts";
import { body, AppError } from "../lib/http.ts";
import { esquecerCache } from "./consultorias.service.ts";

export const consultoriaRoutes = new Hono();

/** marca + estado do primeiro acesso (logado) */
consultoriaRoutes.get("/painel", async (c) => {
  const t = tenantAtual();
  const [feito] = await sql<{ valor: unknown }[]>`SELECT valor FROM config WHERE chave = 'primeiro_acesso'`;
  const [n] = await sql<{ equipe: number; clientes: number; treinos: number }[]>`SELECT (SELECT count(*)::int FROM usuarios WHERE papel <> 'cliente' AND ativo) AS equipe,
    (SELECT count(*)::int FROM clientes) AS clientes, (SELECT count(*)::int FROM treinos WHERE ativo) AS treinos`;
  return c.json({ casa: ehCasa(), nome: t.nome, segmento: t.segmento, primeiro_acesso_feito: ehCasa() || !!feito, contagem: n });
});

consultoriaRoutes.put("/primeiro-acesso", async (c) => {
  const v = c.get("viewer");
  if (!v.isAdmin) throw new AppError(403, "Só o administrador da consultoria configura.");
  if (ehCasa()) throw new AppError(400, "A Place2u já está configurada.");
  const b = await body(c, z.object({ segmento: z.enum(P.SEGMENTOS.map((s) => s.id) as [P.Segmento, ...P.Segmento[]]).optional(), modelo: z.boolean().optional(), concluir: z.boolean().optional() }));
  const t = tenantAtual();
  if (b.segmento) { await sqlPlataforma().unsafe(`UPDATE plataforma.consultorias SET segmento = $1 WHERE slug = $2`, [b.segmento, t.slug]); esquecerCache(); }
  let criados = 0;
  if (b.modelo) {
    const seg = (b.segmento ?? t.segmento ?? "outro") as P.Segmento;
    for (const m of P.MODELOS_SEGMENTO[seg] ?? P.MODELOS_SEGMENTO.outro) {
      const [ja] = await sql`SELECT 1 FROM treinos WHERE titulo = ${m.titulo}`;
      if (ja) continue;
      await sql`INSERT INTO treinos (id, titulo, descricao, passos, responsavel, prazo_dias, fase, criado_por) VALUES (${randomUUID()}, ${m.titulo}, ${m.descricao}, ${sql.json(m.passos)}, 'cliente', ${m.prazo_dias}, ${m.fase}, ${v.userId})`;
      criados++;
    }
  }
  if (b.concluir) await sql`INSERT INTO config (chave, valor) VALUES ('primeiro_acesso', ${sql.json({ em: new Date().toISOString(), por: v.userId })}) ON CONFLICT (chave) DO NOTHING`;
  return c.json({ ok: true, criados });
});

/** o nome do assistente (o macaquinho do canto da tela): o admin da consultoria escolhe */
consultoriaRoutes.put("/assistente", async (c) => {
  if (!c.get("viewer").isAdmin) throw new AppError(403, "Só o administrador muda o nome do assistente.");
  const b = await body(c, z.object({ nome: z.string().trim().min(2, "Use pelo menos 2 letras.").max(24, "Até 24 letras.") }));
  await sql`INSERT INTO config (chave, valor) VALUES ('assistente', ${sql.json({ nome: b.nome })}) ON CONFLICT (chave) DO UPDATE SET valor = EXCLUDED.valor, atualizado_em = now()`;
  return c.json({ nome: b.nome });
});
