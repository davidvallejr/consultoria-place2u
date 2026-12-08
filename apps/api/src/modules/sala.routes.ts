/** Entrada na sala: quem está logado entra com o próprio nome; o cliente entra pelo link informando o nome (sem senha). */
import { Hono } from "hono";
import { z } from "zod";
import { getCookie } from "hono/cookie";
import { sql } from "../db.ts";
import { env } from "../env.ts";
import { body, notFound, AppError } from "../lib/http.ts";
import { COOKIE, loadViewer } from "../lib/auth.ts";
import { rateLimit } from "../lib/ratelimit.ts";
import { salaAtiva, tokenSala } from "./sala.service.ts";

export const salaPublicRoutes = new Hono();
type Row = Record<string, any>;
interface RTCIceServerLike { urls: string | string[]; username?: string; credential?: string }

async function evento(codigo: string) {
  const [ev] = await sql<Row[]>`SELECT ev.id, ev.titulo, ev.tipo, ev.inicio, ev.fim, ev.status, ev.especialista_id, ev.cliente_id, e.nome AS especialista, cl.empresa, cl.nome AS cliente_nome
    FROM eventos ev JOIN especialistas e ON e.id = ev.especialista_id LEFT JOIN clientes cl ON cl.id = ev.cliente_id WHERE ev.sala = ${codigo}`;
  if (!ev || ev.status === "cancelado") throw notFound("Sala não encontrada ou reunião cancelada.");
  return ev;
}

salaPublicRoutes.get("/sala/:codigo", rateLimit("sala", 120, 60_000), async (c) => {
  const ev = await evento(c.req.param("codigo"));
  const v = await (async () => { const t = getCookie(c, COOKIE); return t ? loadViewer(t) : null; })();
  // ponytail: STUN público do Google; TURN (coturn no VPS) via TURN_URL/TURN_USER/TURN_PASS quando houver, para redes fechadas
  const ice: RTCIceServerLike[] = [{ urls: "stun:stun.l.google.com:19302" }];
  // TURN também por TCP: redes de empresa/hotel que bloqueiam UDP ainda conectam pelo relay
  const turn = process.env.TURN_URL;
  if (turn) ice.push({ urls: turn.includes("?") ? [turn] : [turn, `${turn}?transport=tcp`], username: process.env.TURN_USER, credential: process.env.TURN_PASS });
  return c.json({ ativa: true, modo: salaAtiva() ? "livekit" : "p2p", ice, url: env.LIVEKIT_URL || null, evento: { id: ev.id, titulo: ev.titulo.replace(/^\[Place2u\]\s*/, ""), tipo: ev.tipo, inicio: ev.inicio, fim: ev.fim, especialista: ev.especialista, cliente: ev.empresa || ev.cliente_nome },
    eu: v ? { nome: v.nome, equipe: true, podeCopiloto: v.papel !== "marketing" && (v.agendaDeTodos || v.especialistaId === ev.especialista_id) } : null });
});

salaPublicRoutes.post("/sala/:codigo/token", rateLimit("sala-token", 30, 60_000), async (c) => {
  if (!salaAtiva()) throw new AppError(503, "PlaceMeet ainda não está configurado (LIVEKIT_URL/API_KEY/API_SECRET).");
  const ev = await evento(c.req.param("codigo"));
  const t = getCookie(c, COOKIE); const v = t ? await loadViewer(t) : null;
  const b = v ? { nome: v.nome } : await body(c, z.object({ nome: z.string().trim().min(2, "Diga seu nome.").max(80) }));
  const identidade = v ? `equipe:${v.userId}` : `convidado:${Math.random().toString(36).slice(2, 8)}`;
  return c.json({ token: await tokenSala(ev.sala ?? c.req.param("codigo"), identidade, b.nome, !!v), url: env.LIVEKIT_URL });
});
