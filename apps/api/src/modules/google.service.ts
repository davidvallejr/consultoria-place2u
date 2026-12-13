/**
 * Google Calendar via Service Account com delegação em todo o domínio (seção 6 do PROMPT-UNICO).
 *  - escreve impersonando GOOGLE_AGENDA_HUB (reuniões nascem no hub, com Meet);
 *  - lê só free/busy das agendas pessoais (nunca o título).
 * Sem GOOGLE_SA_JSON o sistema roda em MODO LOCAL: free/busy vazio, evento só no banco, meet_link nulo — e avisa no log.
 */
import { readFileSync } from "node:fs";
import type { Readable } from "node:stream";
import { google, type calendar_v3, type drive_v3 } from "googleapis";
import { env } from "../env.ts";
import type { Intervalo } from "@place2u/domain";

const ESCOPOS = ["https://www.googleapis.com/auth/calendar", "https://www.googleapis.com/auth/calendar.events", "https://www.googleapis.com/auth/drive"];

let credenciais: { client_email: string; private_key: string } | null | undefined;
function sa() {
  if (credenciais !== undefined) return credenciais;
  if (!env.GOOGLE_SA_JSON) { console.warn("[google] GOOGLE_SA_JSON não configurado: modo local (sem free/busy, sem Meet)."); return (credenciais = null); }
  try { credenciais = JSON.parse(readFileSync(env.GOOGLE_SA_JSON, "utf8")); }
  catch (e) { console.error("[google] não li o JSON da Service Account:", (e as Error).message); credenciais = null; }
  return credenciais;
}
export const googleAtivo = () => !!sa();
/** credencial trocada no painel de integrações: relê na próxima chamada */
export const esquecerCredenciais = () => { credenciais = undefined; };

/** cliente do Calendar agindo como `usuario` (delegação em todo o domínio) */
function calendario(usuario: string): calendar_v3.Calendar | null {
  const c = sa();
  if (!c) return null;
  const auth = new google.auth.JWT({ email: c.client_email, key: c.private_key, scopes: ESCOPOS, subject: usuario });
  return google.calendar({ version: "v3", auth });
}

// ── OAuth por pessoa: quem está fora do Workspace (gmail.com) conecta a própria agenda uma vez; guardamos o refresh token
export const oauthAtivo = () => !!(env.GOOGLE_OAUTH_CLIENT_ID && env.GOOGLE_OAUTH_CLIENT_SECRET);
const ESCOPOS_OAUTH = ["https://www.googleapis.com/auth/calendar.readonly", "https://www.googleapis.com/auth/calendar.freebusy", "https://www.googleapis.com/auth/userinfo.email"];
export const clienteOAuth = () => new google.auth.OAuth2(env.GOOGLE_OAUTH_CLIENT_ID, env.GOOGLE_OAUTH_CLIENT_SECRET, `${env.PUBLIC_URL}/api/public/google/callback`);
export const urlConectarAgenda = (state: string) => clienteOAuth().generateAuthUrl({ access_type: "offline", prompt: "consent", scope: ESCOPOS_OAUTH, state });
/** troca o code do callback por tokens e descobre o e-mail da conta conectada */
export async function trocarCodigoAgenda(code: string): Promise<{ tokens: Record<string, unknown>; email: string | null }> {
  const cli = clienteOAuth();
  const { tokens } = await cli.getToken(code);
  cli.setCredentials(tokens);
  const info = await google.oauth2({ version: "v2", auth: cli }).userinfo.get().catch(() => null);
  return { tokens: tokens as Record<string, unknown>, email: info?.data.email?.toLowerCase() ?? null };
}

// ── Entrar com Google: o mesmo app OAuth (e o mesmo redirect) da agenda, só com openid/email; não guarda token nenhum
const ESCOPOS_LOGIN = ["openid", "email", "profile"];
export const urlEntrarComGoogle = (state: string) => clienteOAuth().generateAuthUrl({ scope: ESCOPOS_LOGIN, state, prompt: "select_account" });
/** troca o code pelo id_token, confere a assinatura e o público (nosso client id) e devolve o e-mail — só se o Google o verificou */
export async function emailDoLoginGoogle(code: string): Promise<string | null> {
  const cli = clienteOAuth();
  const { tokens } = await cli.getToken(code);
  if (!tokens.id_token) return null;
  const t = await cli.verifyIdToken({ idToken: tokens.id_token, audience: env.GOOGLE_OAUTH_CLIENT_ID! });
  const p = t.getPayload();
  return p?.email && p.email_verified ? p.email.toLowerCase() : null;
}
let cacheOAuth: { em: number; porEmail: Map<string, Record<string, unknown>> } | null = null;
/** e-mail → tokens OAuth das pessoas que conectaram a própria agenda (cache 60 s) */
async function tokensPorEmail(): Promise<Map<string, Record<string, unknown>>> {
  if (cacheOAuth && Date.now() - cacheOAuth.em < 60_000) return cacheOAuth.porEmail;
  const { sql } = await import("../db.ts");
  const rows = await sql<{ email_google: string; google_oauth: Record<string, unknown> }[]>`SELECT email_google, google_oauth FROM especialistas WHERE google_oauth IS NOT NULL AND email_google IS NOT NULL`;
  cacheOAuth = { em: Date.now(), porEmail: new Map(rows.map((r) => [r.email_google.toLowerCase(), r.google_oauth])) };
  return cacheOAuth.porEmail;
}
export const limparCacheOAuth = () => { cacheOAuth = null; };
/** Calendar da própria pessoa quando ela conectou por OAuth; senão null (cai na delegação do Workspace) */
export async function calendarioDaPessoa(email: string): Promise<calendar_v3.Calendar | null> {
  if (!oauthAtivo()) return null;
  const t = (await tokensPorEmail()).get(email.toLowerCase());
  if (!t) return null;
  const cli = clienteOAuth(); cli.setCredentials(t as never);
  return google.calendar({ version: "v3", auth: cli });
}

// ── free/busy com cache em memória de 60 s por (email, de, ate)
const cache = new Map<string, { em: number; v: Intervalo[] }>();
/** e-mail → motivo de o Google não ter respondido sobre aquela agenda. "notFound" = agenda que o sistema nunca alcançou. */
export type Falhas = Map<string, string>;
/** agendas que deveriam responder e não responderam: não dá para dizer que a pessoa está livre */
export const semResposta = (f: Falhas) => [...f].filter(([, motivo]) => motivo !== "notFound").map(([email]) => email);
/** tira de `busy` o trecho [inicio, fim] do evento que está sendo movido (o convite dele também aparece no Google da pessoa) */
export const semEste = (busy: Intervalo[], inicio: string, fim: string): Intervalo[] => busy.flatMap((g) => (g.fim <= inicio || g.inicio >= fim ? [g] : [{ inicio: g.inicio, fim: inicio }, { inicio: fim, fim: g.fim }].filter((x) => x.inicio < x.fim)));
/** o Google devolve com fuso (-03:00); o resto do sistema compara em UTC */
const intervalos = (busy: calendar_v3.Schema$TimePeriod[] | undefined): Intervalo[] => (busy ?? []).filter((b) => b.start && b.end).map((b) => ({ inicio: new Date(b.start!).toISOString(), fim: new Date(b.end!).toISOString() }));
/**
 * Ocupados de cada e-mail entre `de` e `ate` (ISO): agenda Google (pessoal/OAuth + hub) + agendas iCal de fora que a pessoa colou
 * (Configurações da pessoa › Agendas de fora). Falha = só o que deu para ler + log; quem decide
 * horário passa `falhas` e confere com semResposta() (vazio por falha não é "livre").
 */
export async function freeBusy(emails: string[], de: string, ate: string, falhas: Falhas = new Map()): Promise<Record<string, Intervalo[]>> {
  const out = await freeBusyGoogle(emails, de, ate, falhas);
  if (!emails.length) return out;
  try {
    const { ocupadosExternos } = await import("./agenda-ical.service.ts");
    const ext = await ocupadosExternos(emails, de, ate);
    for (const [e, l] of Object.entries(ext)) out[e] = [...(out[e] ?? []), ...l];
  } catch (err) { if (!process.env.VITEST) console.error("[agenda-ical] ocupados de fora:", (err as Error).message); }
  try {
    const { ocupadosPorDatas } = await import("./datas-importantes.service.ts");
    for (const [e, l] of Object.entries(await ocupadosPorDatas(emails, de, ate))) out[e] = [...(out[e] ?? []), ...l];
  } catch (err) { if (!process.env.VITEST) console.error("[datas] ocupados:", (err as Error).message); }
  return out;
}

/** Só Google: agendas pessoais (OAuth) + hub, com cache de 60 s */
async function freeBusyGoogle(emails: string[], de: string, ate: string, falhas: Falhas): Promise<Record<string, Intervalo[]>> {
  const out: Record<string, Intervalo[]> = Object.fromEntries(emails.map((e) => [e, []]));
  if (!emails.length) return out;
  let faltam = emails.filter((e) => { const k = `${e}|${de}|${ate}`, c = cache.get(k); if (c && Date.now() - c.em < 60_000) { out[e] = c.v; return false; } return true; });
  // quem conectou a própria agenda (OAuth) é lido pela conta dela, "primary"
  for (const e of [...faltam]) {
    const proprio = await calendarioDaPessoa(e);
    if (!proprio) continue;
    faltam = faltam.filter((x) => x !== e);
    try {
      const r = await proprio.freebusy.query({ requestBody: { timeMin: de, timeMax: ate, timeZone: "America/Sao_Paulo", items: [{ id: "primary" }] } });
      const erro = r.data.calendars?.primary?.errors?.[0]?.reason; if (erro) throw new Error(erro);
      const v = intervalos(r.data.calendars?.primary?.busy);
      out[e] = v; cache.set(`${e}|${de}|${ate}`, { em: Date.now(), v });
    } catch (err) { falhas.set(e, (err as Error).message); console.error(`[google] freebusy oauth ${e}:`, (err as Error).message); }
  }
  const cal = calendario(env.GOOGLE_AGENDA_HUB);
  if (!cal || !faltam.length) return out;
  try {
    const r = await cal.freebusy.query({ requestBody: { timeMin: de, timeMax: ate, timeZone: "America/Sao_Paulo", items: faltam.map((id) => ({ id })) } });
    for (const e of faltam) {
      const erro = r.data.calendars?.[e]?.errors?.[0]?.reason;
      if (erro) { falhas.set(e, erro); if (erro !== "notFound") console.error(`[google] freebusy ${e}:`, erro); continue; }
      const v = intervalos(r.data.calendars?.[e]?.busy);
      out[e] = v; cache.set(`${e}|${de}|${ate}`, { em: Date.now(), v });
    }
  } catch (e) { for (const x of faltam) falhas.set(x, (e as Error).message); console.error("[google] freebusy:", (e as Error).message); }
  return out;
}

export interface EventoHub { titulo: string; descricao?: string; inicio: string; fim: string; convidados: string[] }

/** Cria o evento no hub com Meet e convida especialista + cliente. Modo local → null. */
export async function criarEventoHub(ev: EventoHub): Promise<{ google_event_id: string; meet_link: string | null } | null> {
  const cal = calendario(env.GOOGLE_AGENDA_HUB);
  if (!cal) return null;
  const r = await cal.events.insert({
    calendarId: env.GOOGLE_AGENDA_HUB, conferenceDataVersion: 1, sendUpdates: "all",
    requestBody: {
      summary: ev.titulo, description: ev.descricao,
      start: { dateTime: ev.inicio, timeZone: "America/Sao_Paulo" }, end: { dateTime: ev.fim, timeZone: "America/Sao_Paulo" },
      attendees: ev.convidados.filter(Boolean).map((email) => ({ email })),
      conferenceData: { createRequest: { requestId: `p2u-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, conferenceSolutionKey: { type: "hangoutsMeet" } } },
    },
  });
  return { google_event_id: r.data.id!, meet_link: r.data.hangoutLink ?? null };
}

export async function moverEventoHub(googleEventId: string, inicio: string, fim: string) {
  const cal = calendario(env.GOOGLE_AGENDA_HUB);
  if (!cal) return;
  await cal.events.patch({ calendarId: env.GOOGLE_AGENDA_HUB, eventId: googleEventId, sendUpdates: "all",
    requestBody: { start: { dateTime: inicio, timeZone: "America/Sao_Paulo" }, end: { dateTime: fim, timeZone: "America/Sao_Paulo" } } });
}

export async function cancelarEventoHub(googleEventId: string) {
  const cal = calendario(env.GOOGLE_AGENDA_HUB);
  if (!cal) return;
  try { await cal.events.delete({ calendarId: env.GOOGLE_AGENDA_HUB, eventId: googleEventId, sendUpdates: "all" }); }
  catch (e) { if ((e as { code?: number }).code !== 404 && (e as { code?: number }).code !== 410) throw e; } // já apagado no Google: tudo bem
}

// ── sync de volta: o que foi criado/movido direto no hub vira evento aqui (job a cada 5 min)
export interface EventoGoogle { id: string; status: string; titulo: string; inicio: string | null; fim: string | null; convidados: string[]; aceitaram: string[]; recusaram: string[]; meet_link: string | null; dia_inteiro: boolean }
/** Lista mudanças de uma agenda (hub ou a de uma pessoa, lida como o hub) desde o syncToken (null = de ontem em diante). Token vencido (410) → recomeça. */
export async function listarMudancasHub(syncToken: string | null, calendarId: string = env.GOOGLE_AGENDA_HUB, cal: calendar_v3.Calendar | null = calendario(env.GOOGLE_AGENDA_HUB)): Promise<{ itens: EventoGoogle[]; proximoToken: string | null; recomecou: boolean } | null> {
  if (!cal) return null;
  const itens: EventoGoogle[] = [];
  let pageToken: string | undefined, proximoToken: string | null = null, recomecou = false, token = syncToken;
  for (let i = 0; i < 20; i++) {
    let r: { data: calendar_v3.Schema$Events };
    try {
      r = await cal.events.list({ calendarId, singleEvents: true, showDeleted: true, maxResults: 250, pageToken, ...(token ? { syncToken: token } : { timeMin: new Date(Date.now() - 86400_000).toISOString() }) });
    } catch (e) {
      if ((e as { code?: number }).code === 410 && token) { token = null; recomecou = true; itens.length = 0; pageToken = undefined; continue; }
      throw e;
    }
    for (const ev of r.data.items ?? []) {
      itens.push({ id: ev.id!, status: ev.status ?? "confirmed", titulo: ev.summary ?? "", inicio: ev.start?.dateTime ?? (ev.start?.date ? `${ev.start.date}T00:00:00-03:00` : null), fim: ev.end?.dateTime ?? (ev.end?.date ? `${ev.end.date}T00:00:00-03:00` : null),
        convidados: (ev.attendees ?? []).map((a: calendar_v3.Schema$EventAttendee) => a.email ?? "").filter(Boolean),
        aceitaram: (ev.attendees ?? []).filter((a: calendar_v3.Schema$EventAttendee) => a.responseStatus === "accepted").map((a: calendar_v3.Schema$EventAttendee) => (a.email ?? "").toLowerCase()),
        recusaram: (ev.attendees ?? []).filter((a: calendar_v3.Schema$EventAttendee) => a.responseStatus === "declined").map((a: calendar_v3.Schema$EventAttendee) => (a.email ?? "").toLowerCase()),
        meet_link: ev.hangoutLink ?? null, dia_inteiro: !ev.start?.dateTime });
    }
    if (r.data.nextPageToken) { pageToken = r.data.nextPageToken; continue; }
    proximoToken = r.data.nextSyncToken ?? null;
    break;
  }
  return { itens, proximoToken, recomecou };
}

// ── gravação e transcrição do Google Meet (job a cada 15 min). Exige a Meet API ativa e edição do Workspace com transcrição.
const ESCOPOS_MEET = ["https://www.googleapis.com/auth/meetings.space.readonly", "https://www.googleapis.com/auth/drive.readonly"];
export type ResultadoMeet = { encontrou: false } | { encontrou: true; drive_file_id: string | null; transcricao: string | null };
/** Procura a gravação/transcrição da reunião pelo código do Meet (xxx-yyyy-zzz). Negado pela edição do Workspace → lança erro. */
export async function gravacaoDoMeet(meetLink: string, organizador: string): Promise<ResultadoMeet> {
  const c = sa();
  const codigo = /meet\.google\.com\/([a-z]{3}-[a-z]{4}-[a-z]{3})/i.exec(meetLink)?.[1];
  if (!c || !codigo) return { encontrou: false };
  const auth = new google.auth.JWT({ email: c.client_email, key: c.private_key, scopes: ESCOPOS_MEET, subject: organizador });
  // ponytail: tipagem solta — a Meet API v2 do googleapis é nova e o shape dos recursos é lido direto do JSON
  const meet = google.meet({ version: "v2", auth }) as any;
  const recs = await meet.conferenceRecords.list({ filter: `space.meeting_code = "${codigo}"` });
  const rec = (recs.data.conferenceRecords ?? [])[0];
  if (!rec) return { encontrou: false };
  const grav = await meet.conferenceRecords.recordings.list({ parent: rec.name });
  const arquivo = (grav.data.recordings ?? []).find((r: any) => r.state === "FILE_GENERATED");
  const trans = await meet.conferenceRecords.transcripts.list({ parent: rec.name });
  const t = (trans.data.transcripts ?? []).find((x: any) => x.state === "FILE_GENERATED");
  let texto: string | null = null;
  if (t) {
    const linhas: string[] = [];
    let pageToken: string | undefined;
    do {
      const e = await meet.conferenceRecords.transcripts.entries.list({ parent: t.name, pageSize: 1000, pageToken });
      for (const x of e.data.transcriptEntries ?? []) linhas.push(String(x.text ?? ""));
      pageToken = e.data.nextPageToken ?? undefined;
    } while (pageToken);
    texto = linhas.join(" ").replace(/\s+/g, " ").trim() || null;
  }
  if (!arquivo && !texto) return { encontrou: false };
  return { encontrou: true, drive_file_id: arquivo?.driveDestination?.file ?? null, transcricao: texto };
}

// ── Google Drive: gravações na pasta do cliente (Drive compartilhado "Clientes" = GOOGLE_DRIVE_RAIZ). Sem SA ou sem raiz → null, segue só local.
const DRIVE_OPTS = { supportsAllDrives: true, includeItemsFromAllDrives: true } as const;
let driveAvisou = false;
function drive(): drive_v3.Drive | null {
  const c = sa();
  if (!c || !env.GOOGLE_DRIVE_RAIZ) {
    if (c && !driveAvisou) { driveAvisou = true; console.warn("[google] GOOGLE_DRIVE_RAIZ não configurado: gravações ficam só no disco."); }
    return null;
  }
  const auth = new google.auth.JWT({ email: c.client_email, key: c.private_key, scopes: ESCOPOS, subject: env.GOOGLE_AGENDA_HUB });
  return google.drive({ version: "v3", auth });
}
export const driveAtivo = () => !!drive();

/** Nome da subpasta do cliente: "<empresa ou nome> · <8 primeiros do id>" (o id curto evita colisão entre homônimos). */
export function nomePastaCliente(cl: { id: string; nome: string; empresa?: string | null }) {
  return `${(cl.empresa || cl.nome).trim().replace(/[\\/'"]/g, " ")} · ${cl.id.slice(0, 8)}`;
}

/** Acha (pelo nome, dentro da raiz) ou cria a pasta do cliente. Idempotente: nunca cria uma segunda. */
export async function acharOuCriarPasta(d: Pick<drive_v3.Drive, "files">, raiz: string, nome: string): Promise<string> {
  const q = `'${raiz}' in parents and mimeType = 'application/vnd.google-apps.folder' and name = '${nome.replace(/'/g, "\\'")}' and trashed = false`;
  const r = await d.files.list({ q, fields: "files(id)", pageSize: 1, ...DRIVE_OPTS });
  const achou = r.data.files?.[0]?.id;
  if (achou) return achou;
  const nova = await d.files.create({ requestBody: { name: nome, mimeType: "application/vnd.google-apps.folder", parents: [raiz] }, fields: "id", supportsAllDrives: true });
  return nova.data.id!;
}

/** Pasta do cliente dentro de GOOGLE_DRIVE_RAIZ (acha ou cria). Drive desligado → null. Quem chama guarda em clientes.drive_folder_id. */
export async function pastaDoCliente(cl: { id: string; nome: string; empresa?: string | null }): Promise<string | null> {
  const d = drive();
  return d ? acharOuCriarPasta(d, env.GOOGLE_DRIVE_RAIZ!, nomePastaCliente(cl)) : null;
}

/** Acha ou cria uma árvore de pastas a partir da raiz (["Reuniões","Consultorias","2026",…]). Cacheado em memória por caminho. */
const cachePastas = new Map<string, string>();
export async function pastaPorCaminho(partes: string[]): Promise<string | null> {
  const d = drive(); if (!d || !env.GOOGLE_DRIVE_RAIZ) return null;
  let atual = env.GOOGLE_DRIVE_RAIZ, chave = "";
  for (const nome of partes) {
    chave += "/" + nome;
    const salvo = cachePastas.get(chave);
    atual = salvo ?? await acharOuCriarPasta(d, atual, nome);
    if (!salvo) cachePastas.set(chave, atual);
  }
  return atual;
}
/** Atalho do Drive (não duplica o arquivo): o mesmo vídeo aparece na pasta do prestador e na do cliente. */
export async function criarAtalho(alvoId: string, pastaId: string, nome: string): Promise<string | null> {
  const d = drive(); if (!d) return null;
  const r = await d.files.create({ requestBody: { name: nome, mimeType: "application/vnd.google-apps.shortcut", parents: [pastaId], shortcutDetails: { targetId: alvoId } }, fields: "id", supportsAllDrives: true });
  return r.data.id ?? null;
}

export type ArquivoDrive = { drive_file_id: string; drive_link: string | null };
/** Sobe o arquivo (resumable) para a pasta. */
export async function subirParaDrive(folderId: string, nome: string, mime: string, stream: Readable): Promise<ArquivoDrive | null> {
  const d = drive();
  if (!d) return null;
  const r = await d.files.create({ requestBody: { name: nome, parents: [folderId] }, media: { mimeType: mime, body: stream }, fields: "id,webViewLink", supportsAllDrives: true, uploadType: "resumable" } as drive_v3.Params$Resource$Files$Create);
  return { drive_file_id: r.data.id!, drive_link: r.data.webViewLink ?? null };
}

/** Copia a gravação que a Meet API devolveu (fica no Drive do organizador) para a pasta do cliente. */
export async function copiarParaDrive(fileId: string, folderId: string, nome?: string): Promise<ArquivoDrive | null> {
  const d = drive();
  if (!d) return null;
  const r = await d.files.copy({ fileId, requestBody: { parents: [folderId], ...(nome ? { name: nome } : {}) }, fields: "id,webViewLink", supportsAllDrives: true });
  return { drive_file_id: r.data.id!, drive_link: r.data.webViewLink ?? null };
}
