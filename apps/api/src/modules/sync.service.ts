/**
 * Sync do Google (job a cada 5 min): events.list do hub E da agenda de cada pessoa da equipe (cada uma compartilhada com o hub),
 * com syncToken por agenda. O que foi criado/movido lá vira `eventos` com origem='google_sync'; apagado lá = cancelado aqui.
 * Tipo pelo título: "consultoria" → encontro_consultoria (azul-petróleo), "assessoria" → assessoria (laranja), "gravação" → gravacao,
 * "[Place2u] …" pelo prefixo, "reunião"/"call"/"cliente" → reuniao_cliente; o resto da agenda pessoal entra como pessoal ("Ocupado", sem título).
 * Confirmação = responseStatus do convidado cliente (accepted → confirmado, declined → recusado).
 */
import { TIPO_TXT, type TipoEvento } from "@place2u/domain";
import { sql } from "../db.ts";
import { env } from "../env.ts";
import { googleAtivo, listarMudancasHub, calendarioDaPessoa, oauthAtivo } from "./google.service.ts";

type Row = Record<string, any>;
const CHAVE = "google_sync_token";

/** "[Place2u] Reunião — …" → reuniao_cliente; sem prefixo conhecido → interno */
export function tipoDoTitulo(titulo: string, agendaPessoal = false): TipoEvento {
  const m = /^\[Place2u\]\s*([^—–-]+)/i.exec(titulo);
  if (m) {
    const txt = m[1].trim().toLowerCase();
    return (Object.entries(TIPO_TXT) as [TipoEvento, string][]).find(([, t]) => t.toLowerCase() === txt)?.[0] ?? "interno";
  }
  const t = titulo.toLowerCase();
  if (/consultoria/.test(t)) return "encontro_consultoria";
  if (/assessoria/.test(t)) return "assessoria";
  if (/grava[çc][ãa]o|reels|v[íi]deo/.test(t)) return "gravacao";
  if (/reuni[ãa]o|call|cliente|alinhamento|onboarding/.test(t)) return "reuniao_cliente";
  return agendaPessoal ? "pessoal" : "interno";
}

async function syncAgenda(calendarId: string, especialistaFixo: string | null, porEmail: Map<string, string>) {
  const chave = `${CHAVE}:${calendarId}`;
  const [cfg] = await sql<{ valor: string }[]>`SELECT valor FROM config WHERE chave = ${chave}`;
  const proprio = especialistaFixo ? await calendarioDaPessoa(calendarId) : null; // pessoa conectada por OAuth: lê a agenda dela mesma
  const r = proprio ? await listarMudancasHub(cfg ? (cfg.valor as unknown as string) : null, "primary", proprio) : await listarMudancasHub(cfg ? (cfg.valor as unknown as string) : null, calendarId);
  if (!r) return { novos: 0, movidos: 0, cancelados: 0 };
  const pessoal = !!especialistaFixo;
  let novos = 0, movidos = 0, cancelados = 0;
  for (const g of r.itens) {
    const [ev] = await sql<Row[]>`SELECT ev.*, cl.email AS cliente_email FROM eventos ev LEFT JOIN clientes cl ON cl.id = ev.cliente_id WHERE ev.google_calendar = ${calendarId} AND ev.google_event_id = ${g.id}`;
    if (g.status === "cancelled") {
      if (ev && ev.status === "marcado") { await sql`UPDATE eventos SET status = 'cancelado', atualizado_em = now() WHERE id = ${ev.id}`; cancelados++; }
      continue;
    }
    if (!g.inicio || !g.fim || g.dia_inteiro) continue; // dia inteiro (feriado, aniversário) não ocupa horário
    const inicio = new Date(g.inicio).toISOString(), fim = new Date(g.fim).toISOString();
    // confirmação do cliente pelo convite do Google
    const confirmacao = ev?.cliente_email && g.aceitaram.includes(String(ev.cliente_email).toLowerCase()) ? "confirmado" : ev?.cliente_email && g.recusaram.includes(String(ev.cliente_email).toLowerCase()) ? "recusado" : null;
    if (ev) {
      const mudouHora = new Date(ev.inicio).toISOString() !== inicio || new Date(ev.fim).toISOString() !== fim;
      if (mudouHora || (ev.origem === "google_sync" && ev.titulo !== g.titulo) || (confirmacao && confirmacao !== ev.confirmacao)) {
        await sql`UPDATE eventos SET inicio = ${inicio}, fim = ${fim}, titulo = ${ev.origem === "google_sync" ? g.titulo || ev.titulo : ev.titulo}, meet_link = coalesce(${g.meet_link}, meet_link),
          confirmacao = coalesce(${confirmacao}, confirmacao), atualizado_em = now() WHERE id = ${ev.id}`.catch((e) => console.error("[sync] mover", ev.id, (e as Error).message));
        if (mudouHora) movidos++;
      }
      continue;
    }
    // novo no Google: na agenda pessoal cai na linha do dono; no hub precisa de um convidado da equipe
    const espId = especialistaFixo ?? g.convidados.map((c) => porEmail.get(c.toLowerCase())).find(Boolean);
    if (!espId) continue;
    // o mesmo evento pode existir no hub e na agenda da pessoa (convite): não duplica
    const [dup] = await sql`SELECT 1 FROM eventos WHERE especialista_id = ${espId} AND status = 'marcado' AND inicio = ${inicio} AND fim = ${fim} AND google_event_id IS NOT NULL`;
    if (dup) continue;
    const tipo = tipoDoTitulo(g.titulo, pessoal);
    await sql`INSERT INTO eventos ${sql({ especialista_id: espId, tipo, titulo: tipo === "pessoal" ? "Ocupado" : g.titulo || "(sem título)", inicio, fim, google_event_id: g.id, google_calendar: calendarId, meet_link: g.meet_link, origem: "google_sync", confirmacao: "confirmado" })}`
      .then(() => { novos++; }).catch((e) => console.error("[sync] novo", g.id, (e as Error).message));
  }
  if (r.proximoToken) await sql`INSERT INTO config (chave, valor) VALUES (${chave}, ${sql.json(r.proximoToken as never)}) ON CONFLICT (chave) DO UPDATE SET valor = EXCLUDED.valor, atualizado_em = now()`;
  return { novos, movidos, cancelados };
}

export async function syncGoogle(): Promise<{ novos: number; movidos: number; cancelados: number } | null> {
  if (!googleAtivo() && !oauthAtivo()) return null;
  const especialistas = await sql<{ id: string; email_google: string }[]>`SELECT id, email_google FROM especialistas WHERE ativo AND email_google IS NOT NULL`;
  const porEmail = new Map(especialistas.map((e) => [e.email_google.toLowerCase(), e.id]));
  const tot = { novos: 0, movidos: 0, cancelados: 0 };
  const soma = (r: typeof tot) => { tot.novos += r.novos; tot.movidos += r.movidos; tot.cancelados += r.cancelados; };
  if (googleAtivo()) soma(await syncAgenda(env.GOOGLE_AGENDA_HUB, null, porEmail));
  // agenda de cada pessoa (precisa estar compartilhada com o hub; sem acesso = erro no log e segue)
  for (const e of especialistas) await syncAgenda(e.email_google, e.id, porEmail).then(soma).catch((x) => console.error(`[sync] agenda ${e.email_google}:`, (x as Error).message));
  if (tot.novos || tot.movidos || tot.cancelados) console.log(`[sync] google: ${tot.novos} novos, ${tot.movidos} movidos, ${tot.cancelados} cancelados`);
  return tot;
}
