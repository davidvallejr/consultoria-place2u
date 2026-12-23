/**
 * Avisos por WhatsApp (número pareado por QR, whatsapp.service) e Discord (webhook). Cada aviso tem uma `chave`; a tabela `avisos` guarda o que
 * já saiu (UNIQUE chave+canal+destino), então o job pode rodar quantas vezes quiser sem repetir mensagem.
 *  - avisarEvento(...): na hora (cliente marcou/remarcou/cancelou, painel marcou/cancelou).
 *  - rodadaAvisos() a cada 5 min: lembrete 24 h e 1 h antes, gravação pendente, tarefas atrasadas (9h), cota do mês parada (dia 20+), job com erro.
 * Sem DISCORD_WEBHOOK_URL / número conectado o aviso é só registrado com erro "canal desligado" — nada quebra.
 */
import { TIPO_TXT, addDaysIso, todaySP, type TipoEvento } from "@place2u/domain";
import { sql } from "../db.ts";
import { EVENTO_DO_CONTRATO } from "./encontros.sql.ts";
import { env } from "../env.ts";
import { enviarAutomatico } from "./whatsapp.service.ts";
import { linkSala } from "./sala.service.ts";

type Row = Record<string, any>;
const fmt = (iso: string | Date) => new Date(iso).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", weekday: "short", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
const horaSPAgora = () => Number(new Date().toLocaleString("en-US", { timeZone: "America/Sao_Paulo", hour: "2-digit", hour12: false }));
/** telefone → E.164 sem "+": 11 dígitos BR ganham 55 */
export const telefoneWhats = (t: string | null | undefined) => { const d = String(t ?? "").replace(/\D/g, ""); return d.length >= 10 && d.length <= 11 ? `55${d}` : d.length >= 12 ? d : null; };

// ── canais
async function discord(texto: string, canal = "discord") {
  const url = canal === "discord-cs" ? env.DISCORD_WEBHOOK_CS : env.DISCORD_WEBHOOK_URL;
  if (!url) throw new Error("canal desligado (webhook do Discord)");
  const r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ content: texto.slice(0, 1900), allowed_mentions: { parse: [] } }) });
  if (!r.ok) throw new Error(`Discord respondeu ${r.status}`);
}
const whatsapp = (destino: string, texto: string) => enviarAutomatico(destino, texto);

/** Registra e envia (uma vez por chave+canal+destino). Nunca lança: erro fica em avisos.erro e no log. */
export async function avisar(chave: string, texto: string, destinos: { discord?: boolean | "cs"; whatsapp?: (string | null | undefined)[] }) {
  const alvos: { canal: "whatsapp" | "discord"; destino: string }[] = [];
  if (destinos.discord) alvos.push({ canal: "discord", destino: destinos.discord === "cs" ? "discord-cs" : "discord" });
  for (const t of destinos.whatsapp ?? []) { const d = telefoneWhats(t); if (d) alvos.push({ canal: "whatsapp", destino: d }); }
  for (const a of alvos) {
    const [novo] = await sql`INSERT INTO avisos (chave, canal, destino, texto) VALUES (${chave}, ${a.canal}, ${a.destino}, ${texto}) ON CONFLICT DO NOTHING RETURNING id`;
    if (!novo) continue; // já saiu
    try {
      await (a.canal === "discord" ? discord(texto, a.destino) : whatsapp(a.destino, texto));
      await sql`UPDATE avisos SET enviado_em = now() WHERE id = ${novo.id}`;
    } catch (e) {
      const msg = (e as Error).message;
      if (!/canal desligado/.test(msg)) console.error(`[avisos] ${a.canal} ${a.destino}:`, msg);
      await sql`UPDATE avisos SET erro = ${msg.slice(0, 500)} WHERE id = ${novo.id}`;
    }
  }
}

// ── textos
const EV = sql`ev.id, ev.tipo, ev.titulo, ev.inicio, ev.fim, ev.meet_link, ev.sala, ev.status, e.nome AS especialista, e.telefone AS especialista_fone, cl.nome AS cliente, cl.empresa, cl.telefone AS cliente_fone`;
const FROM = sql`eventos ev JOIN especialistas e ON e.id = ev.especialista_id LEFT JOIN clientes cl ON cl.id = ev.cliente_id`;
const quem = (ev: Row) => (ev.cliente ? `${ev.empresa || ev.cliente} × ${ev.especialista}` : ev.especialista);
export function textoEvento(acao: "marcada" | "remarcada" | "cancelada" | "lembrete 24h" | "lembrete 1h", ev: Row) {
  const t = TIPO_TXT[ev.tipo as TipoEvento] ?? ev.tipo;
  const cab = acao.startsWith("lembrete") ? `⏰ ${t} ${acao === "lembrete 1h" ? "em 1 hora" : "amanhã"}` : `📅 ${t} ${acao}`;
  const link = linkSala(ev.sala) ?? ev.meet_link;
  return `${cab}: ${quem(ev)}\n${fmt(ev.inicio)}${link ? `\nEntrar: ${link}` : ""}`;
}

// ── rodada (job): lembretes e marcações agora saem da fila de automações; aqui ficam as rotinas (texto editável em /automacoes) e os jobs com erro
export async function rodadaAvisos() {
  const { emitirRotina } = await import("./automacao.service.ts");
  // gravação aguardando há mais de 24 h → quem conduz
  const grav = await sql<Row[]>`SELECT ${EV} FROM ${FROM} JOIN gravacoes g ON g.evento_id = ev.id WHERE g.status IN ('aguardando','falhou') AND g.criado_em < now() - interval '24 hours'`;
  for (const ev of grav) await emitirRotina("gravacao.pendente", `grav:${ev.id}`, { consultor: ev.especialista, empresa: ev.empresa || ev.cliente || "", data: fmt(ev.inicio) }, { consultor: [{ fone: telefoneWhats(ev.especialista_fone), nome: ev.especialista }] });
  const hoje = todaySP();
  if (horaSPAgora() === 9) {
    const atr = await sql<Row[]>`SELECT e.id, e.nome, e.telefone, count(*)::int AS n, string_agg(t.titulo || ' (' || coalesce(cl.empresa, cl.nome) || ', ' || to_char(t.prazo, 'DD/MM') || ')', '; ' ORDER BY t.prazo) AS lista
      FROM tarefas t JOIN contratos k ON k.id = t.contrato_id JOIN clientes cl ON cl.id = k.cliente_id JOIN especialistas e ON e.id = k.especialista_id
      WHERE t.status = 'aberta' AND t.responsavel = 'especialista' AND t.prazo < ${hoje} GROUP BY e.id, e.nome, e.telefone`;
    for (const a of atr) await emitirRotina("tarefa.atrasada", `atraso:${a.id}:${hoje}`, { consultor: a.nome, quantidade: a.n, lista: a.lista }, { consultor: [{ fone: telefoneWhats(a.telefone), nome: a.nome }] });
    if (Number(hoje.slice(8, 10)) >= 20) {
      const mes = hoje.slice(0, 7);
      const sem = await sql<Row[]>`SELECT k.id, coalesce(cl.empresa, cl.nome) AS cliente, cl.nome AS contato, cl.telefone AS contato_fone, cl.token_publico, e.nome AS especialista, e.telefone, k.reunioes_por_mes
        FROM contratos k JOIN clientes cl ON cl.id = k.cliente_id JOIN especialistas e ON e.id = k.especialista_id
        WHERE k.status = 'ativo' AND k.reunioes_por_mes > 0 AND k.inicio <= ${hoje} AND k.fim >= ${hoje}
          AND NOT EXISTS (SELECT 1 FROM eventos ev WHERE ${EVENTO_DO_CONTRATO} AND ev.tipo IN ('reuniao_cliente','encontro_consultoria','assessoria') AND ev.status <> 'cancelado' AND to_char(ev.inicio AT TIME ZONE 'America/Sao_Paulo', 'YYYY-MM') = ${mes})`;
      for (const k of sem) await emitirRotina("cota.parada", `cota:${k.id}:${mes}`, { consultor: k.especialista, empresa: k.cliente, mes: `${mes.slice(5)}/${mes.slice(0, 4)}`, cota: k.reunioes_por_mes, cliente: String(k.contato).split(" ")[0], link_cliente: `${(await import("../plataforma/consultorias.service.ts")).urlBase()}/c/${k.token_publico}` },
        { consultor: [{ fone: telefoneWhats(k.telefone), nome: k.especialista }], cliente: [{ fone: telefoneWhats(k.contato_fone), nome: k.contato }] });
    }
  }
  // deveres de casa do plano no WhatsApp do cliente (24 h antes da reunião; 9h vencendo/atrasados)
  await (await import("./licoes.service.ts")).rodadaLicoes(horaSPAgora());
  if (horaSPAgora() === 9) await (await import("./video.service.ts")).rodadaVideos(); // vídeo aberto e largado no meio há 24 h
  // job com erro → Discord (direto, sem fluxo)
  const jobs = await sql<Row[]>`SELECT job, iniciado_em, erro FROM job_runs WHERE status = 'erro' AND job NOT IN ('avisos','automacoes')`;
  for (const j of jobs) await avisar(`job:${j.job}:${new Date(j.iniciado_em).getTime()}`, `🛑 Job ${j.job} falhou: ${j.erro}`, { discord: true });
  await sql`DELETE FROM avisos WHERE criado_em < ${addDaysIso(hoje, -60)}`;
  await sql`DELETE FROM fila WHERE status <> 'agendado' AND criado_em < ${addDaysIso(hoje, -60)}`;
}
