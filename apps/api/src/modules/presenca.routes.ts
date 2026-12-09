/**
 * Quem está online e onde. Cada aba manda um "ping" a cada 30s com a tela atual; a presença fica em memória (some após 75s
 * sem ping) e o tempo vai somando por tela/dia em paginas_tempo. Painel: GET /api/presenca (só diretoria).
 */
import { Hono } from "hono";
import { getCookie } from "hono/cookie";
import { sql } from "../db.ts";
import { rateLimit } from "../lib/ratelimit.ts";
import { COOKIE, loadViewer, requireAdmin, type Viewer } from "../lib/auth.ts";
import { geoDe } from "../lib/geo.ts";
import { presenca as P } from "@place2u/domain";

interface Aba { rota: string; publico: "equipe" | "cliente" | "visitante"; nome: string | null; cidade: string | null; regiao: string | null; desde: number; visto: number }
const abas = new Map<string, Aba>();
const VIVO_MS = 75_000;
const limpa = () => { const agora = Date.now(); for (const [k, a] of abas) if (agora - a.visto > VIVO_MS) abas.delete(k); };
export const pessoasOnline = () => { limpa(); return abas.size; };

export const presencaPublicRoutes = new Hono();
presencaPublicRoutes.post("/presenca", rateLimit("presenca", 40, 10 * 60_000), async (c) => {
  const b = (await c.req.json().catch(() => ({}))) as { aba?: unknown; rota?: unknown; nome?: unknown; saiu?: unknown };
  const aba = typeof b.aba === "string" ? b.aba.slice(0, 40) : null; if (!aba || typeof b.rota !== "string") return c.json({ ok: false }, 400);
  if (b.saiu) { abas.delete(aba); return c.json({ ok: true }); }
  const rota = P.rotaNormal(b.rota);
  const tok = getCookie(c, COOKIE); const v: Viewer | null = tok ? await loadViewer(tok).catch(() => null) : null;
  const publico: Aba["publico"] = v ? (v.papel === "cliente" ? "cliente" : "equipe") : rota.startsWith("/c/") ? "cliente" : "visitante";
  const nome = v?.nome ?? (typeof b.nome === "string" ? b.nome.slice(0, 80) : null);
  const agora = Date.now(); const ant = abas.get(aba);
  const mesmaTela = ant && ant.rota === rota;
  // soma o tempo desde o último ping (no máximo 60s: aba parada/fechada não conta)
  const seg = ant ? Math.min(60, Math.round((agora - ant.visto) / 1000)) : 0;
  const somaEm = ant?.rota ?? rota;
  if (seg > 0 || !mesmaTela) {
    void sql`INSERT INTO paginas_tempo (dia, rota, publico, segundos, visitas)
      VALUES ((now() AT TIME ZONE 'America/Sao_Paulo')::date, ${somaEm}, ${ant?.publico ?? publico}, ${seg}, 0)
      ON CONFLICT (dia, rota, publico) DO UPDATE SET segundos = paginas_tempo.segundos + EXCLUDED.segundos`.catch(() => undefined);
    if (!mesmaTela) void sql`INSERT INTO paginas_tempo (dia, rota, publico, segundos, visitas)
      VALUES ((now() AT TIME ZONE 'America/Sao_Paulo')::date, ${rota}, ${publico}, 0, 1)
      ON CONFLICT (dia, rota, publico) DO UPDATE SET visitas = paginas_tempo.visitas + 1`.catch(() => undefined);
  }
  const g = ant ? { cidade: ant.cidade, regiao: ant.regiao } : geoDe(c);
  abas.set(aba, { rota, publico, nome, cidade: g.cidade, regiao: g.regiao, desde: mesmaTela ? ant!.desde : agora, visto: agora });
  if (abas.size > 5000) limpa();
  return c.json({ ok: true });
});

/** painel da diretoria: ao vivo agora, tempo por tela (7 dias) e últimos acessos com região */
export const presencaRoutes = new Hono<{ Variables: { viewer: Viewer } }>();
presencaRoutes.get("/", async (c) => {
  requireAdmin(c.get("viewer")); limpa();
  const dias = Math.min(90, Math.max(1, Number(c.req.query("dias")) || 7));
  const agora = Date.now();
  const online = [...abas.values()].map((a) => ({ rota: a.rota, tela: P.rotuloRota(a.rota), publico: a.publico, nome: a.nome, cidade: a.cidade, regiao: a.regiao, ha_seg: Math.round((agora - a.desde) / 1000) }))
    .sort((x, y) => y.ha_seg - x.ha_seg);
  const porTela = Object.values(online.reduce<Record<string, { rota: string; tela: string; n: number }>>((m, o) => { (m[o.rota] ??= { rota: o.rota, tela: o.tela, n: 0 }).n++; return m; }, {})).sort((a, b) => b.n - a.n);
  const telas = await sql<{ rota: string; publico: string; segundos: string; visitas: number }[]>`
    SELECT rota, publico, sum(segundos)::bigint AS segundos, sum(visitas)::int AS visitas FROM paginas_tempo
    WHERE dia > (now() AT TIME ZONE 'America/Sao_Paulo')::date - ${dias}::int GROUP BY 1, 2 ORDER BY 3 DESC LIMIT 40`;
  const acessos = await sql`SELECT nome, origem, pais, regiao, cidade, lat, lon, ip, em, cliente_id IS NOT NULL AS cliente FROM acessos ORDER BY em DESC LIMIT 100`;
  const regioes = await sql`SELECT coalesce(regiao, pais, '—') AS regiao, coalesce(cidade, '') AS cidade, count(*)::int AS n, max(lat) AS lat, max(lon) AS lon
    FROM acessos WHERE em > now() - make_interval(days => ${dias}) GROUP BY 1, 2 ORDER BY 3 DESC LIMIT 30`;
  return c.json({ online, porTela, telas: telas.map((t) => ({ ...t, tela: P.rotuloRota(t.rota), segundos: Number(t.segundos) })), acessos, regioes });
});
