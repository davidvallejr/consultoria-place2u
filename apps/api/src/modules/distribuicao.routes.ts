/**
 * GET /api/distribuicao?inicio=ISO&duracao=60 — quem atende uma consultoria nesse horário, pela cadência da casa
 * (consultor de consultoria → especialista → consultor de assessoria → head → analista → externo). Usado pelo Sucesso do
 * Cliente ao marcar. Responde também o motivo de cada pessoa que ficou de fora (cheio, fora do horário, ocupado…).
 */
import { Hono } from "hono";
import { z } from "zod";
import { diaSP, distribuicao as D } from "@place2u/domain";
import { sql } from "../db.ts";
import { feriados } from "./datas-importantes.service.ts";
import { AppError } from "../lib/http.ts";
import { freeBusy } from "./google.service.ts";

export const distribuicaoRoutes = new Hono();

distribuicaoRoutes.get("/", async (c) => {
  const v = c.get("viewer");
  if (!v.agendaDeTodos) throw new AppError(403, "A distribuição das consultorias é do Sucesso do Cliente e da gestão.");
  const q = z.object({ inicio: z.string().datetime({ offset: true }), duracao: z.coerce.number().int().min(15).max(480).default(60) }).parse(c.req.query());
  const inicio = new Date(q.inicio).toISOString(), fim = new Date(new Date(inicio).getTime() + q.duracao * 60_000).toISOString();
  const mesIni = new Date(`${inicio.slice(0, 7)}-01T03:00:00Z`).toISOString();
  const pessoas = await sql<{ id: string; nome: string; nivel_fila: D.Nivel | null; janelas: any; email_google: string | null; capacidade_consultoria: number | null; no_mes: number }[]>`
    SELECT e.id, e.nome, e.nivel_fila, e.janelas, e.email_google, e.capacidade_consultoria,
      (SELECT count(*)::int FROM eventos ev WHERE ev.especialista_id = e.id AND ev.tipo = 'encontro_consultoria' AND ev.status <> 'cancelado'
        AND ev.inicio >= ${mesIni}::timestamptz AND ev.inicio < (${mesIni}::timestamptz + interval '1 month')) AS no_mes
    FROM especialistas e WHERE e.ativo AND e.nivel_fila IS NOT NULL`;
  const ids = pessoas.map((p) => p.id);
  const evs = ids.length ? await sql<{ especialista_id: string; participantes: string[] | null; inicio: Date; fim: Date }[]>`
    SELECT especialista_id, participantes, inicio, fim FROM eventos WHERE status = 'marcado' AND inicio < ${fim} AND fim > ${inicio}
      AND (especialista_id = ANY(${ids}) OR participantes && ${ids}::uuid[])` : [];
  const emails = pessoas.map((p) => p.email_google).filter(Boolean) as string[];
  const fb = emails.length ? await freeBusy(emails, inicio, fim).catch(() => ({} as Record<string, { inicio: string; fim: string }[]>)) : {};
  const fechado = (await feriados(diaSP(inicio), diaSP(inicio))).size > 0; // feriado: ninguém livre
  const r = D.distribuir(pessoas.map((p) => ({
    id: p.id, nome: p.nome, nivel: p.nivel_fila, janelas: p.janelas, no_mes: p.no_mes, cota: p.capacidade_consultoria,
    ocupados: fechado ? [{ inicio, fim }] : [
      ...evs.filter((e) => e.especialista_id === p.id || (e.participantes ?? []).includes(p.id)).map((e) => ({ inicio: new Date(e.inicio).toISOString(), fim: new Date(e.fim).toISOString() })),
      ...(p.email_google ? fb[p.email_google] ?? [] : []),
    ],
  })), inicio, fim);
  return c.json({ inicio, fim, ...r });
});
