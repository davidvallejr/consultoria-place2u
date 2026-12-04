/**
 * Sync de volta do Google (job a cada 5 min): events.list do hub com syncToken. O que foi criado/movido direto no Google
 * vira `eventos` com origem='google_sync' (tipo inferido pelo prefixo do título; sem prefixo = interno). O que foi apagado
 * lá fica cancelado aqui. Para as agendas pessoais só free/busy — nunca lemos título.
 */
import { TIPO_TXT, type TipoEvento } from "@place2u/domain";
import { sql } from "../db.ts";
import { env } from "../env.ts";
import { googleAtivo, listarMudancasHub } from "./google.service.ts";

type Row = Record<string, any>;
const CHAVE = "google_sync_token";

/** "[Place2u] Reunião — …" → reuniao_cliente; sem prefixo conhecido → interno */
export function tipoDoTitulo(titulo: string): TipoEvento {
  const m = /^\[Place2u\]\s*([^—–-]+)/i.exec(titulo);
  if (!m) return "interno";
  const txt = m[1].trim().toLowerCase();
  const achou = (Object.entries(TIPO_TXT) as [TipoEvento, string][]).find(([, t]) => t.toLowerCase() === txt);
  return achou?.[0] ?? "interno";
}

export async function syncGoogle(): Promise<{ novos: number; movidos: number; cancelados: number } | null> {
  if (!googleAtivo()) return null;
  const [cfg] = await sql<{ valor: string }[]>`SELECT valor FROM config WHERE chave = ${CHAVE}`;
  const r = await listarMudancasHub(cfg ? (cfg.valor as unknown as string) : null);
  if (!r) return null;
  const especialistas = await sql<{ id: string; email_google: string }[]>`SELECT id, email_google FROM especialistas`;
  const porEmail = new Map(especialistas.map((e) => [e.email_google.toLowerCase(), e.id]));
  let novos = 0, movidos = 0, cancelados = 0;
  for (const g of r.itens) {
    const [ev] = await sql<Row[]>`SELECT * FROM eventos WHERE google_calendar = ${env.GOOGLE_AGENDA_HUB} AND google_event_id = ${g.id}`;
    if (g.status === "cancelled") {
      if (ev && ev.status === "marcado") { await sql`UPDATE eventos SET status = 'cancelado', atualizado_em = now() WHERE id = ${ev.id}`; cancelados++; }
      continue;
    }
    if (!g.inicio || !g.fim) continue;
    const inicio = new Date(g.inicio).toISOString(), fim = new Date(g.fim).toISOString();
    if (ev) {
      if (new Date(ev.inicio).toISOString() !== inicio || new Date(ev.fim).toISOString() !== fim || (ev.origem === "google_sync" && ev.titulo !== g.titulo)) {
        // ponytail: se o novo horário cruzar outro evento marcado, a trava do banco recusa e o job registra o erro na próxima rodada
        await sql`UPDATE eventos SET inicio = ${inicio}, fim = ${fim}, titulo = ${ev.origem === "google_sync" ? g.titulo || ev.titulo : ev.titulo}, meet_link = coalesce(${g.meet_link}, meet_link), atualizado_em = now() WHERE id = ${ev.id}`.catch((e) => console.error("[sync] mover", ev.id, (e as Error).message));
        movidos++;
      }
      continue;
    }
    // novo no Google: precisa de um convidado que seja especialista para cair numa linha
    const espId = g.convidados.map((c) => porEmail.get(c.toLowerCase())).find(Boolean);
    if (!espId) continue;
    await sql`INSERT INTO eventos ${sql({ especialista_id: espId, tipo: tipoDoTitulo(g.titulo), titulo: g.titulo || "(sem título)", inicio, fim, google_event_id: g.id, google_calendar: env.GOOGLE_AGENDA_HUB, meet_link: g.meet_link, origem: "google_sync" })}`
      .then(() => { novos++; }).catch((e) => console.error("[sync] novo", g.id, (e as Error).message));
  }
  if (r.proximoToken) await sql`INSERT INTO config (chave, valor) VALUES (${CHAVE}, ${sql.json(r.proximoToken as never)}) ON CONFLICT (chave) DO UPDATE SET valor = EXCLUDED.valor, atualizado_em = now()`;
  if (novos || movidos || cancelados) console.log(`[sync] google: ${novos} novos, ${movidos} movidos, ${cancelados} cancelados${r.recomecou ? " (token vencido, recomeçou)" : ""}`);
  return { novos, movidos, cancelados };
}
