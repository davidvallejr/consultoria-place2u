/**
 * Avisos por WhatsApp (API oficial da Meta) e Discord (webhook). Cada aviso tem uma `chave`; a tabela `avisos` guarda o que
 * já saiu (UNIQUE chave+canal+destino), então o job pode rodar quantas vezes quiser sem repetir mensagem.
 *  - avisarEvento(...): na hora (cliente marcou/remarcou/cancelou, painel marcou/cancelou).
 *  - rodadaAvisos() a cada 5 min: lembrete 24 h e 1 h antes, gravação pendente, tarefas atrasadas (9h), cota do mês parada (dia 20+), job com erro.
 * Sem DISCORD_WEBHOOK_URL / WHATSAPP_TOKEN o aviso é só registrado com erro "canal desligado" — nada quebra.
 */
import { TIPO_TXT, addDaysIso, todaySP, type TipoEvento } from "@place2u/domain";
import { sql } from "../db.ts";
import { env } from "../env.ts";

type Row = Record<string, any>;
const fmt = (iso: string | Date) => new Date(iso).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", weekday: "short", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
const horaSPAgora = () => Number(new Date().toLocaleString("en-US", { timeZone: "America/Sao_Paulo", hour: "2-digit", hour12: false }));
/** telefone → E.164 sem "+": 11 dígitos BR ganham 55 */
export const telefoneWhats = (t: string | null | undefined) => { const d = String(t ?? "").replace(/\D/g, ""); return d.length >= 10 && d.length <= 11 ? `55${d}` : d.length >= 12 ? d : null; };

// ── canais
async function discord(texto: string) {
  if (!env.DISCORD_WEBHOOK_URL) throw new Error("canal desligado (DISCORD_WEBHOOK_URL)");
  const r = await fetch(env.DISCORD_WEBHOOK_URL, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ content: texto.slice(0, 1900) }) });
  if (!r.ok) throw new Error(`Discord respondeu ${r.status}`);
}
async function whatsapp(destino: string, texto: string) {
  if (!env.WHATSAPP_TOKEN || !env.WHATSAPP_PHONE_ID) throw new Error("canal desligado (WHATSAPP_TOKEN/PHONE_ID)");
  // ponytail: fora da janela de 24 h a Meta só aceita modelo aprovado; com WHATSAPP_MODELO mandamos o texto como único parâmetro
  const body = env.WHATSAPP_MODELO
    ? { messaging_product: "whatsapp", to: destino, type: "template", template: { name: env.WHATSAPP_MODELO, language: { code: "pt_BR" }, components: [{ type: "body", parameters: [{ type: "text", text: texto.replace(/\s*\n\s*/g, " ").slice(0, 1000) }] }] } }
    : { messaging_product: "whatsapp", to: destino, type: "text", text: { body: texto, preview_url: true } };
  const r = await fetch(`https://graph.facebook.com/v21.0/${env.WHATSAPP_PHONE_ID}/messages`, { method: "POST", headers: { Authorization: `Bearer ${env.WHATSAPP_TOKEN}`, "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const j: Row = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j?.error?.message ?? `Meta respondeu ${r.status}`);
}

/** Registra e envia (uma vez por chave+canal+destino). Nunca lança: erro fica em avisos.erro e no log. */
export async function avisar(chave: string, texto: string, destinos: { discord?: boolean; whatsapp?: (string | null | undefined)[] }) {
  const alvos: { canal: "whatsapp" | "discord"; destino: string }[] = [];
  if (destinos.discord) alvos.push({ canal: "discord", destino: "discord" });
  for (const t of destinos.whatsapp ?? []) { const d = telefoneWhats(t); if (d) alvos.push({ canal: "whatsapp", destino: d }); }
  for (const a of alvos) {
    const [novo] = await sql`INSERT INTO avisos (chave, canal, destino, texto) VALUES (${chave}, ${a.canal}, ${a.destino}, ${texto}) ON CONFLICT DO NOTHING RETURNING id`;
    if (!novo) continue; // já saiu
    try {
      await (a.canal === "discord" ? discord(texto) : whatsapp(a.destino, texto));
      await sql`UPDATE avisos SET enviado_em = now() WHERE id = ${novo.id}`;
    } catch (e) {
      const msg = (e as Error).message;
      if (!/canal desligado/.test(msg)) console.error(`[avisos] ${a.canal} ${a.destino}:`, msg);
      await sql`UPDATE avisos SET erro = ${msg.slice(0, 500)} WHERE id = ${novo.id}`;
    }
  }
}

// ── textos
const EV = sql`ev.id, ev.tipo, ev.titulo, ev.inicio, ev.fim, ev.meet_link, ev.status, e.nome AS especialista, e.telefone AS especialista_fone, cl.nome AS cliente, cl.empresa, cl.telefone AS cliente_fone`;
const FROM = sql`eventos ev JOIN especialistas e ON e.id = ev.especialista_id LEFT JOIN clientes cl ON cl.id = ev.cliente_id`;
const quem = (ev: Row) => (ev.cliente ? `${ev.empresa || ev.cliente} × ${ev.especialista}` : ev.especialista);
export function textoEvento(acao: "marcada" | "remarcada" | "cancelada" | "lembrete 24h" | "lembrete 1h", ev: Row) {
  const t = TIPO_TXT[ev.tipo as TipoEvento] ?? ev.tipo;
  const cab = acao.startsWith("lembrete") ? `⏰ ${t} ${acao === "lembrete 1h" ? "em 1 hora" : "amanhã"}` : `📅 ${t} ${acao}`;
  return `${cab}: ${quem(ev)}\n${fmt(ev.inicio)}${ev.meet_link ? `\nMeet: ${ev.meet_link}` : ""}`;
}

/** Aviso imediato quando um evento muda (chamado pelas rotas). */
export async function avisarEvento(eventoId: string, acao: "marcada" | "remarcada" | "cancelada", porQuem: "cliente" | "painel" | "marketing") {
  const [ev] = await sql<Row[]>`SELECT ${EV} FROM ${FROM} WHERE ev.id = ${eventoId}`;
  if (!ev) return;
  const texto = `${textoEvento(acao, ev)}\n(${porQuem === "cliente" ? "pelo cliente" : porQuem === "marketing" ? "pelo Marketing" : "pelo painel"})`;
  // especialista sempre; cliente só quando não foi ele que mexeu; Discord sempre
  await avisar(`${acao}:${ev.id}:${new Date(ev.inicio).getTime()}`, texto, { discord: true, whatsapp: [ev.especialista_fone, porQuem === "cliente" ? null : ev.cliente_fone] });
}

// ── rodada (job)
export async function rodadaAvisos() {
  const agora = Date.now();
  // lembretes: 24 h antes (janela 23–24 h) e 1 h antes (janela 0–60 min) — a chave garante um por evento
  for (const [chave, acao, deMs, ateMs] of [["l24", "lembrete 24h", 23 * 3600_000, 24 * 3600_000], ["l1", "lembrete 1h", 0, 60 * 60_000]] as const) {
    const evs = await sql<Row[]>`SELECT ${EV} FROM ${FROM} WHERE ev.status = 'marcado' AND ev.tipo <> 'pessoal' AND ev.inicio > ${new Date(agora + deMs)} AND ev.inicio <= ${new Date(agora + ateMs)}`;
    for (const ev of evs) await avisar(`${chave}:${ev.id}`, textoEvento(acao, ev), { discord: true, whatsapp: [ev.especialista_fone, ev.cliente_fone] });
  }
  // gravação aguardando há mais de 24 h → especialista precisa subir o arquivo
  const grav = await sql<Row[]>`SELECT ${EV} FROM ${FROM} JOIN gravacoes g ON g.evento_id = ev.id WHERE g.status IN ('aguardando','falhou') AND g.criado_em < now() - interval '24 hours'`;
  for (const ev of grav) await avisar(`grav:${ev.id}`, `🎙️ Sem gravação/transcrição da reunião ${quem(ev)} (${fmt(ev.inicio)}). Suba o arquivo ou cole a transcrição no painel.`, { discord: true, whatsapp: [ev.especialista_fone] });
  const hoje = todaySP();
  if (horaSPAgora() === 9) {
    // 9h: tarefas atrasadas por especialista
    const atr = await sql<Row[]>`SELECT e.id, e.nome, e.telefone, count(*)::int AS n, string_agg(t.titulo || ' (' || coalesce(cl.empresa, cl.nome) || ', ' || to_char(t.prazo, 'DD/MM') || ')', '; ' ORDER BY t.prazo) AS lista
      FROM tarefas t JOIN contratos k ON k.id = t.contrato_id JOIN clientes cl ON cl.id = k.cliente_id JOIN especialistas e ON e.id = k.especialista_id
      WHERE t.status = 'aberta' AND t.responsavel = 'especialista' AND t.prazo < ${hoje} GROUP BY e.id, e.nome, e.telefone`;
    for (const a of atr) await avisar(`atraso:${a.id}:${hoje}`, `⚠️ ${a.nome}: ${a.n} tarefa(s) atrasada(s) — ${a.lista}`, { discord: true, whatsapp: [a.telefone] });
    // dia 20+: contrato ativo sem reunião marcada no mês
    if (Number(hoje.slice(8, 10)) >= 20) {
      const mes = hoje.slice(0, 7);
      const sem = await sql<Row[]>`SELECT k.id, coalesce(cl.empresa, cl.nome) AS cliente, cl.telefone AS cliente_fone, e.nome AS especialista, e.telefone, k.reunioes_por_mes
        FROM contratos k JOIN clientes cl ON cl.id = k.cliente_id JOIN especialistas e ON e.id = k.especialista_id
        WHERE k.status = 'ativo' AND k.reunioes_por_mes > 0 AND k.inicio <= ${hoje} AND k.fim >= ${hoje}
          AND NOT EXISTS (SELECT 1 FROM eventos ev WHERE ev.contrato_id = k.id AND ev.tipo = 'reuniao_cliente' AND ev.status <> 'cancelado' AND to_char(ev.inicio AT TIME ZONE 'America/Sao_Paulo', 'YYYY-MM') = ${mes})`;
      for (const k of sem) await avisar(`cota:${k.id}:${mes}`, `📉 ${k.cliente} ainda não marcou reunião em ${mes.slice(5)}/${mes.slice(0, 4)} (${k.reunioes_por_mes}/mês com ${k.especialista}).`, { discord: true, whatsapp: [k.telefone] });
    }
  }
  // job com erro → Discord
  const jobs = await sql<Row[]>`SELECT job, iniciado_em, erro FROM job_runs WHERE status = 'erro' AND job <> 'avisos'`;
  for (const j of jobs) await avisar(`job:${j.job}:${new Date(j.iniciado_em).getTime()}`, `🛑 Job ${j.job} falhou: ${j.erro}`, { discord: true });
  // limpeza: avisos com mais de 60 dias
  await sql`DELETE FROM avisos WHERE criado_em < ${addDaysIso(hoje, -60)}`;
}
