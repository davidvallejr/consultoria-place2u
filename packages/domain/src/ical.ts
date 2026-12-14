/**
 * iCal (RFC 5545) da agenda individual.
 *  - gerarIcs: o link de assinatura de cada pessoa (Google Agenda, Apple, Outlook leem por URL).
 *  - lerOcupados: lê a agenda de FORA que a pessoa colou (Google "endereço secreto em formato iCal", Outlook, Apple, Calendly…)
 *    e devolve só os intervalos ocupados — com recorrência (RRULE/EXDATE/RECURRENCE-ID) e fuso (TZID) — para o motor de horários.
 * Puro: sem node, sem rede (o site também importa o domínio).
 */

export interface OcupadoIcs { uid: string; inicio: string; fim: string; titulo?: string | null; descricao?: string | null; local?: string | null; organizador?: string | null; convidados?: string[] }
/** texto de propriedade iCal (RFC 5545 §3.3.11): \n, \, \; \\ */
export const textoIcs = (v: string | undefined | null) => v == null ? null : v.replace(/\\([nN])/g, "\n").replace(/\\([,;\\])/g, "$1").trim() || null;
const emailDe = (v: string | undefined) => { const m = /mailto:([^\s;]+)/i.exec(v ?? ""); return m ? m[1]!.toLowerCase() : null; };
export interface EventoParaIcs { uid: string; inicio: string | Date; fim: string | Date; titulo: string; descricao?: string | null; local?: string | null; url?: string | null; cancelado?: boolean; atualizado?: string | Date | null;
  /** dia inteiro: inicio/fim como AAAA-MM-DD (fim exclusivo, o dia seguinte ao último); não bloqueia horário */ diaInteiro?: boolean }

const FUSO_PADRAO = "America/Sao_Paulo";
/** nomes de fuso do Windows/Outlook mais comuns por aqui → IANA */
const FUSO_WINDOWS: Record<string, string> = {
  "E. South America Standard Time": "America/Sao_Paulo", "SA Eastern Standard Time": "America/Fortaleza", "Bahia Standard Time": "America/Bahia",
  "Central Brazilian Standard Time": "America/Cuiaba", "SA Western Standard Time": "America/Manaus", "Tocantins Standard Time": "America/Araguaina",
  "UTC": "UTC", "GMT Standard Time": "Europe/London", "Eastern Standard Time": "America/New_York", "Pacific Standard Time": "America/Los_Angeles",
  "Central Standard Time": "America/Chicago", "W. Europe Standard Time": "Europe/Berlin", "Romance Standard Time": "Europe/Paris", "Argentina Standard Time": "America/Argentina/Buenos_Aires",
};

// ═══════════════ gerar ═══════════════

const esc = (s: string) => s.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
const utc = (d: string | Date) => new Date(d).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
/** dobra linhas em 75 octetos (RFC 5545 §3.1), sem partir caractere multibyte */
function dobrar(linha: string): string {
  const out: string[] = [];
  let atual = "", bytes = 0;
  for (const ch of linha) {
    const b = new TextEncoder().encode(ch).length;
    if (bytes + b > (out.length ? 74 : 75)) { out.push(atual); atual = ""; bytes = 0; }
    atual += ch; bytes += b;
  }
  out.push(atual);
  return out.join("\r\n ");
}

export function gerarIcs(o: { nome: string; eventos: EventoParaIcs[]; agora?: Date }): string {
  const agora = utc(o.agora ?? new Date());
  const l: string[] = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Place Prime//Agenda individual//PT-BR", "CALSCALE:GREGORIAN", "METHOD:PUBLISH",
    `X-WR-CALNAME:${esc(o.nome)}`, `X-WR-TIMEZONE:${FUSO_PADRAO}`, "REFRESH-INTERVAL;VALUE=DURATION:PT15M", "X-PUBLISHED-TTL:PT15M"];
  for (const e of o.eventos) {
    const dataIcs = (d: string | Date) => (typeof d === "string" ? d : d.toISOString()).slice(0, 10).replace(/-/g, "");
    l.push("BEGIN:VEVENT", `UID:${e.uid}`, `DTSTAMP:${agora}`,
      ...(e.diaInteiro ? [`DTSTART;VALUE=DATE:${dataIcs(e.inicio)}`, `DTEND;VALUE=DATE:${dataIcs(e.fim)}`] : [`DTSTART:${utc(e.inicio)}`, `DTEND:${utc(e.fim)}`]), `SUMMARY:${esc(e.titulo)}`);
    if (e.descricao) l.push(`DESCRIPTION:${esc(e.descricao)}`);
    if (e.local) l.push(`LOCATION:${esc(e.local)}`);
    if (e.url) l.push(`URL:${e.url}`);
    if (e.atualizado) l.push(`LAST-MODIFIED:${utc(e.atualizado)}`);
    l.push(`STATUS:${e.cancelado ? "CANCELLED" : "CONFIRMED"}`, e.diaInteiro ? "TRANSP:TRANSPARENT" : "TRANSP:OPAQUE", "END:VEVENT");
  }
  l.push("END:VCALENDAR");
  return l.map(dobrar).join("\r\n") + "\r\n";
}

// ═══════════════ ler ═══════════════

interface Prop { nome: string; params: Record<string, string>; valor: string }
interface Wall { y: number; m: number; d: number; h: number; mi: number; s: number }
interface Quando { ms: number; tz: string | null; diaInteiro: boolean; wall: Wall }

/** desdobra (linhas que começam com espaço/tab continuam a anterior) e separa NOME;PARAM=x:valor */
function propriedades(texto: string): Prop[] {
  const linhas = texto.replace(/\r\n[ \t]/g, "").replace(/\n[ \t]/g, "").split(/\r?\n/);
  const out: Prop[] = [];
  for (const linha of linhas) {
    if (!linha) continue;
    let i = 0, aspas = false;
    for (; i < linha.length; i++) { const c = linha[i]; if (c === '"') aspas = !aspas; else if (c === ":" && !aspas) break; }
    if (i >= linha.length) continue;
    const [nome, ...ps] = linha.slice(0, i).split(";");
    const params: Record<string, string> = {};
    for (const p of ps) { const k = p.indexOf("="); if (k > 0) params[p.slice(0, k).toUpperCase()] = p.slice(k + 1).replace(/^"|"$/g, ""); }
    out.push({ nome: nome!.toUpperCase(), params, valor: linha.slice(i + 1) });
  }
  return out;
}

const fmtCache = new Map<string, Intl.DateTimeFormat>();
function fusoValido(tz: string | null | undefined): string {
  if (!tz) return FUSO_PADRAO;
  const t = FUSO_WINDOWS[tz] ?? tz.replace(/^\/[^/]+\/[^/]+\//, ""); // "/mozilla.org/20050126_1/America/Sao_Paulo"
  try { new Intl.DateTimeFormat("en-US", { timeZone: t }); return t; } catch { return FUSO_PADRAO; }
}
/** deslocamento (ms) do fuso no instante `ms` */
function offset(ms: number, tz: string): number {
  let f = fmtCache.get(tz);
  if (!f) { f = new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" }); fmtCache.set(tz, f); }
  const p = Object.fromEntries(f.formatToParts(new Date(ms)).map((x) => [x.type, x.value]));
  return Date.UTC(+p.year!, +p.month! - 1, +p.day!, +p.hour! % 24, +p.minute!, +p.second!) - Math.floor(ms / 1000) * 1000;
}
/** hora de parede num fuso → instante UTC */
export function paredeParaUtc(w: Wall, tz: string): number {
  const guess = Date.UTC(w.y, w.m - 1, w.d, w.h, w.mi, w.s);
  let ms = guess - offset(guess, tz);
  const o2 = offset(ms, tz);
  if (guess - o2 !== ms) ms = guess - o2;
  return ms;
}
function lerQuando(p: Prop | undefined): Quando | null {
  if (!p) return null;
  const v = p.valor.trim().split(",")[0]!;
  const m = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?$/.exec(v);
  if (!m) return null;
  const wall: Wall = { y: +m[1]!, m: +m[2]!, d: +m[3]!, h: +(m[4] ?? 0), mi: +(m[5] ?? 0), s: +(m[6] ?? 0) };
  if (!m[4] || p.params.VALUE === "DATE") { const tz = FUSO_PADRAO; return { ms: paredeParaUtc(wall, tz), tz, diaInteiro: true, wall }; }
  if (m[7]) return { ms: Date.UTC(wall.y, wall.m - 1, wall.d, wall.h, wall.mi, wall.s), tz: null, diaInteiro: false, wall };
  const tz = fusoValido(p.params.TZID);
  return { ms: paredeParaUtc(wall, tz), tz, diaInteiro: false, wall };
}
function lerLista(ps: Prop[]): number[] {
  const out: number[] = [];
  for (const p of ps) for (const v of p.valor.split(",")) { const q = lerQuando({ ...p, valor: v }); if (q) out.push(q.ms); }
  return out;
}
/** P1DT2H30M, PT45M, P1W → ms */
export function duracaoMs(v: string): number | null {
  const m = /^([+-])?P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(v.trim());
  if (!m) return null;
  const ms = ((+(m[2] ?? 0) * 7 + +(m[3] ?? 0)) * 86_400 + +(m[4] ?? 0) * 3600 + +(m[5] ?? 0) * 60 + +(m[6] ?? 0)) * 1000;
  return m[1] === "-" ? -ms : ms;
}

const DIA: Record<string, number> = { SU: 0, MO: 1, TU: 2, WE: 3, TH: 4, FR: 5, SA: 6 };
const diaDaSemana = (w: Wall) => new Date(Date.UTC(w.y, w.m - 1, w.d)).getUTCDay();
const somarDias = (w: Wall, n: number): Wall => { const d = new Date(Date.UTC(w.y, w.m - 1, w.d + n)); return { ...w, y: d.getUTCFullYear(), m: d.getUTCMonth() + 1, d: d.getUTCDate() }; };
const diasNoMes = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();

/** datas (hora de parede) de uma RRULE, em ordem, a partir do DTSTART; para quando passar de `ateMs` ou bater COUNT/UNTIL */
function expandir(rrule: string, ini: Quando, ateMs: number, limite = 3000): Wall[] {
  const r = Object.fromEntries(rrule.split(";").map((x) => { const [k, v] = x.split("="); return [k!.toUpperCase(), v ?? ""]; }));
  const freq = r.FREQ, intervalo = Math.max(1, Number(r.INTERVAL || 1));
  const count = r.COUNT ? Number(r.COUNT) : Infinity;
  const until = r.UNTIL ? lerQuando({ nome: "UNTIL", params: ini.tz && !r.UNTIL.endsWith("Z") ? { TZID: ini.tz } : {}, valor: r.UNTIL })?.ms ?? null : null;
  const byday = (r.BYDAY ? r.BYDAY.split(",") : []).map((x) => { const m = /^([+-]?\d+)?(SU|MO|TU|WE|TH|FR|SA)$/.exec(x.trim()); return m ? { n: m[1] ? Number(m[1]) : 0, dia: DIA[m[2]!]! } : null; }).filter(Boolean) as { n: number; dia: number }[];
  const bymonthday = r.BYMONTHDAY ? r.BYMONTHDAY.split(",").map(Number).filter((n) => n !== 0) : [];
  const bymonth = r.BYMONTH ? r.BYMONTH.split(",").map(Number) : [];
  const out: Wall[] = [];
  const quando = (w: Wall) => (ini.tz ? paredeParaUtc(w, ini.tz) : Date.UTC(w.y, w.m - 1, w.d, w.h, w.mi, w.s));
  let emitidos = 0;
  /** devolve false para parar */
  const emitir = (w: Wall): boolean => {
    const ms = quando(w);
    if (ms < ini.ms) return true;
    if (until != null && ms > until) return false;
    if (emitidos >= count || ms > ateMs || out.length >= limite) return false;
    emitidos++; out.push(w);
    return true;
  };
  const base = ini.wall;
  if (freq === "DAILY") {
    for (let i = 0, w = base; i < 100_000; i++, w = somarDias(w, intervalo)) {
      if (bymonth.length && !bymonth.includes(w.m)) continue;
      if (byday.length && !byday.some((b) => b.dia === diaDaSemana(w))) continue;
      if (!emitir(w)) break;
    }
  } else if (freq === "WEEKLY") {
    const wkst = DIA[r.WKST ?? "MO"] ?? 1;
    const dias = byday.length ? [...new Set(byday.map((b) => b.dia))] : [diaDaSemana(base)];
    let semana = somarDias(base, -((diaDaSemana(base) - wkst + 7) % 7));
    fora: for (let i = 0; i < 20_000; i++, semana = somarDias(semana, 7 * intervalo)) {
      const daSemana = dias.map((d) => somarDias(semana, (d - wkst + 7) % 7)).sort((a, b) => quando(a) - quando(b));
      for (const w of daSemana) if (!emitir(w)) break fora;
    }
  } else if (freq === "MONTHLY" || freq === "YEARLY") {
    const passoMeses = freq === "MONTHLY" ? intervalo : 12 * intervalo;
    fora: for (let i = 0; i < 5000; i++) {
      const t = base.m - 1 + i * passoMeses, y = base.y + Math.floor(t / 12), m = (t % 12) + 1;
      if (freq === "MONTHLY" && bymonth.length && !bymonth.includes(m)) continue;
      const dim = diasNoMes(y, m);
      let dias: number[];
      if (bymonthday.length) dias = bymonthday.map((n) => (n > 0 ? n : dim + n + 1)).filter((n) => n >= 1 && n <= dim);
      else if (byday.length) {
        dias = [];
        for (const b of byday) {
          const todos: number[] = [];
          for (let d = 1; d <= dim; d++) if (new Date(Date.UTC(y, m - 1, d)).getUTCDay() === b.dia) todos.push(d);
          if (!b.n) dias.push(...todos); else { const x = b.n > 0 ? todos[b.n - 1] : todos[todos.length + b.n]; if (x) dias.push(x); }
        }
      } else dias = base.d <= dim ? [base.d] : []; // dia 31 em mês curto: pula (RFC)
      for (const d of [...new Set(dias)].sort((a, b) => a - b)) if (!emitir({ ...base, y, m, d })) break fora;
    }
  } else return [base]; // HOURLY/MINUTELY/SECONDLY: raro em agenda; conta só a 1ª
  return out;
}

/**
 * Intervalos OCUPADOS entre `de` e `ate`. Ignora: cancelados, "livre" (TRANSP:TRANSPARENT), dia inteiro (como o Google faz por padrão)
 * e eventos sem duração. Recorrentes são expandidos; exceções (RECURRENCE-ID) e EXDATE respeitados.
 */
export function lerOcupados(texto: string, de: Date | string, ate: Date | string, o: { incluirDiaInteiro?: boolean; /** datas importantes: feriados vêm como "livre" */ incluirLivres?: boolean } = {}): OcupadoIcs[] {
  const deMs = new Date(de).getTime(), ateMs = new Date(ate).getTime();
  if (!/BEGIN:VCALENDAR/i.test(texto)) throw new Error("O link não devolveu uma agenda iCal (.ics).");
  const props = propriedades(texto);
  const eventos: Prop[][] = [];
  let atual: Prop[] | null = null, profundidade = 0;
  for (const p of props) {
    if (p.nome === "BEGIN" && p.valor.toUpperCase() === "VEVENT") { atual = []; profundidade = 0; continue; }
    if (!atual) continue;
    if (p.nome === "BEGIN") { profundidade++; continue; } // VALARM dentro do evento
    if (p.nome === "END" && profundidade > 0) { profundidade--; continue; }
    if (p.nome === "END" && p.valor.toUpperCase() === "VEVENT") { eventos.push(atual); atual = null; continue; }
    if (profundidade === 0) atual.push(p);
  }
  const pega = (ev: Prop[], n: string) => ev.find((p) => p.nome === n);
  // exceções de recorrentes: UID → instantes substituídos
  const substituidos = new Map<string, Set<number>>();
  for (const ev of eventos) {
    const rid = lerQuando(pega(ev, "RECURRENCE-ID"));
    const uid = pega(ev, "UID")?.valor ?? "";
    if (rid) { const s = substituidos.get(uid) ?? new Set<number>(); s.add(rid.ms); substituidos.set(uid, s); }
  }
  const out: OcupadoIcs[] = [];
  for (const ev of eventos) {
    const uid = pega(ev, "UID")?.valor ?? `sem-uid-${out.length}`;
    if ((pega(ev, "STATUS")?.valor ?? "").toUpperCase() === "CANCELLED") continue;
    if (!o.incluirLivres && (pega(ev, "TRANSP")?.valor ?? "").toUpperCase() === "TRANSPARENT") continue;
    const ini = lerQuando(pega(ev, "DTSTART"));
    if (!ini) continue;
    if (ini.diaInteiro && !o.incluirDiaInteiro) continue;
    const fimQ = lerQuando(pega(ev, "DTEND") ?? pega(ev, "DUE"));
    const dur = fimQ ? fimQ.ms - ini.ms : duracaoMs(pega(ev, "DURATION")?.valor ?? "") ?? (ini.diaInteiro ? 86_400_000 : 0);
    if (!(dur > 0)) continue;
    const rrule = pega(ev, "RRULE")?.valor;
    const ehExcecao = !!pega(ev, "RECURRENCE-ID");
    let inicios: number[];
    if (rrule && !ehExcecao) {
      const fora = new Set([...lerLista(ev.filter((p) => p.nome === "EXDATE")), ...(substituidos.get(uid) ?? [])]);
      const extras = lerLista(ev.filter((p) => p.nome === "RDATE"));
      inicios = [...expandir(rrule, ini, ateMs).map((w) => (ini.tz ? paredeParaUtc(w, ini.tz) : Date.UTC(w.y, w.m - 1, w.d, w.h, w.mi, w.s))), ...extras].filter((ms) => !fora.has(ms));
    } else inicios = [ini.ms];
    for (const ms of inicios) {
      if (ms < ateMs && ms + dur > deMs) out.push({ uid: rrule && !ehExcecao ? `${uid}#${ms}` : ehExcecao ? `${uid}@${ms}` : uid, inicio: new Date(ms).toISOString(), fim: new Date(ms + dur).toISOString(),
        titulo: textoIcs(pega(ev, "SUMMARY")?.valor)?.slice(0, 300) ?? null, descricao: textoIcs(pega(ev, "DESCRIPTION")?.valor)?.slice(0, 8000) ?? null,
        local: textoIcs(pega(ev, "LOCATION")?.valor)?.slice(0, 500) ?? null, organizador: emailDe(pega(ev, "ORGANIZER")?.valor),
        convidados: ev.filter((p) => p.nome === "ATTENDEE").map((p) => emailDe(p.valor)).filter((x): x is string => !!x).slice(0, 30) });
    }
  }
  return out.sort((a, b) => a.inicio.localeCompare(b.inicio));
}

/** webcal:// → https://; recusa o que não for https (a URL é segredo: nunca trafega em claro) */
export function normalizarUrlIcs(url: string): string | null {
  const u = url.trim().replace(/^webcals?:\/\//i, "https://");
  try {
    const p = new URL(u);
    if (p.protocol !== "https:" || !p.hostname || p.username || p.password) return null;
    return p.toString();
  } catch { return null; }
}
/** o que aparece na tela depois de salvo (a URL inteira é segredo: tem a chave da agenda) */
export function mascararUrlIcs(url: string): string {
  try { const p = new URL(url); return `${p.hostname}/…${p.pathname.slice(-6)}`; } catch { return "…"; }
}

/**
 * Compromisso que veio sem nome: o Google troca o título por "Busy" quando a agenda (ou só aquele evento) é compartilhada como
 * "ver somente livre/ocupado". Bloqueia o horário, mas não é reunião de ninguém: nunca vira evento com título.
 */
export const semNome = (titulo: string | null | undefined) => !titulo?.trim() || /^(busy|ocupad[oa])$/i.test(titulo.trim());
/** link do Google Agenda: de qual agenda é e se é o endereço público (aberto a quem souber o e-mail) ou o secreto; null = não é do Google */
export function linkDoGoogle(url: string): { agenda: string; publico: boolean } | null {
  try {
    const p = new URL(url), m = /^\/calendar\/ical\/([^/]+)\/([^/]+)\//.exec(p.pathname);
    return /(^|\.)google\.com$/i.test(p.hostname) && m ? { agenda: decodeURIComponent(m[1]!).toLowerCase(), publico: m[2] === "public" } : null;
  } catch { return null; }
}

// ═══════════════ compromisso de fora → evento do sistema ═══════════════
const LINK_VIDEO = /meet\.google\.com|zoom\.us|teams\.microsoft|whereby\.com|\/sala\//i;
const semAcento = (t: string | null | undefined) => (t ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
/** vida pessoal: nunca mostra o título, nem em agenda de trabalho */
const PARTICULAR = /\b(almoco|jantar|medic[oa]|dentista|consulta|exames?|terapia|psicolog[oa]|psiquiatra|nutricionista|fisio(terapia)?|academia|pilates|treino|yoga|salao|cabelo|manicure|unha|barbeiro|aniversario|casamento|velorio|igreja|missa|culto|escola|creche|filh[oa]s?|mae|pai|marido|esposa|ferias|folga|viagem|voo|mei|pessoal|particular)\b/;
export const ehParticular = (titulo: string | null | undefined) => PARTICULAR.test(semAcento(titulo));
const PALAVRAS_VAZIAS = new Set(["a", "o", "e", "de", "da", "do", "das", "dos", "com", "reuniao", "call", "alinhamento", "consultoria", "assessoria", "cliente", "ltda", "me", "loja"]);
const palavras = (t: string) => semAcento(t).split(/[^a-z0-9]+/).filter((p) => p && !PALAVRAS_VAZIAS.has(p));
/**
 * Cliente da base pelo título ("Rudi", "Ouro Cão Bling", "Mundo Almeida - Alinhamento"): o título começa como o nome da empresa.
 * Uma palavra só vale se for o título inteiro; com dois candidatos ("Casa") não adivinha.
 */
export function clientePeloTitulo<T extends { nome: string; empresa: string | null }>(titulo: string | null | undefined, clientes: T[]): T | null {
  const t = palavras(titulo ?? "");
  if (!t.length || ehParticular(titulo)) return null;
  const bate = (nome: string | null) => {
    const n = palavras(nome ?? "");
    let iguais = 0;
    while (iguais < t.length && iguais < n.length && t[iguais] === n[iguais]) iguais++;
    return iguais >= 2 || (iguais === 1 && t.length === 1 && t[0]!.length >= 4);
  };
  const achados = clientes.filter((c) => bate(c.empresa));
  return achados.length === 1 ? achados[0]! : null;
}
/** é reunião (com alguém) — ganha sala PlaceMeet — ou compromisso pessoal (médico, academia)? Em agenda de trabalho, tudo que não é particular é reunião. */
export function ehReuniao(o: Pick<OcupadoIcs, "titulo" | "descricao" | "local" | "convidados" | "organizador">, emailDono?: string | null, agendaDeTrabalho = false): boolean {
  const dono = (emailDono ?? "").toLowerCase();
  const outros = [...(o.convidados ?? []), o.organizador ?? ""].filter((e) => e && e !== dono);
  if (outros.length) return true;
  if (LINK_VIDEO.test(`${o.local ?? ""} ${o.descricao ?? ""}`)) return true;
  if (agendaDeTrabalho) return !ehParticular(o.titulo);
  return /\b(reuni[aã]o|call|meet|consultoria|assessoria|growth|comercial|diagn[oó]stico|apresenta[çc][aã]o|proposta|fechamento|lead|cliente|onboarding)\b/i.test(o.titulo ?? "");
}
/** tipo do evento pelo título; o padrão depende de quem é (comercial → "comercial", resto → reunião com cliente) */
export function tipoDoCompromisso(titulo: string | null | undefined, reuniao: boolean, pessoaComercial: boolean):
  "pessoal" | "encontro_consultoria" | "assessoria" | "growth" | "comercial" | "interno" | "treinamento" | "reuniao_cliente" {
  if (!reuniao) return "pessoal";
  const t = (titulo ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  if (/growth/.test(t)) return "growth";
  if (/consultoria/.test(t)) return "encontro_consultoria";
  if (/assessoria/.test(t)) return "assessoria";
  if (/comercial|diagnostico|proposta|fechamento|apresentacao|lead|reuniao place2u/.test(t)) return "comercial";
  if (/treinamento|capacitacao/.test(t)) return "treinamento";
  if (/radar|daily|alinhamento|interna|diretoria|check.?in|1:1|planejamento|comunicacao|analise|desenvolvimento|gravacao|prisma|rotina|check.?out|\btime\b|\bequipe\b/.test(t)) return "interno";
  return pessoaComercial ? "comercial" : "reuniao_cliente";
}
/** o que não reimportar: o próprio feed do sistema assinado no Google e convites que o sistema mandou (já existem aqui) */
export const veioDoSistema = (o: Pick<OcupadoIcs, "uid" | "descricao" | "local">) => /@placeprime/i.test(o.uid) || /Sala PlaceMeet:/i.test(o.descricao ?? "") || /\/sala\/[A-Za-z0-9_-]{4,}/.test(o.local ?? "");
