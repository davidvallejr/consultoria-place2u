/**
 * Deveres de casa do plano no WhatsApp do cliente: ao aprovar o plano (ou botão "Enviar ao cliente"), lembrete diário às 9h
 * (vencendo em 2 dias ou atrasado) e 24 h antes da próxima reunião. Cada envio leva o link do passo a passo de cada tarefa e,
 * quando sai, vira prova ("orientacao_enviada") na trilha do contrato.
 */
import { licoesParaLembrar, listaLicoes, todaySP, type LicaoItem } from "@place2u/domain";
import { sql } from "../db.ts";
import { env } from "../env.ts";
import { emitirRotina } from "./automacao.service.ts";
import { urlBase } from "../plataforma/consultorias.service.ts";
import { telefoneWhats } from "./avisos.service.ts";

type Row = Record<string, any>;
const fmtData = (iso: string | Date) => new Date(iso).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo", weekday: "short", day: "2-digit", month: "2-digit" });
const fmtHora = (iso: string | Date) => new Date(iso).toLocaleTimeString("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" });

async function contratoCtx(contratoId: string) {
  const [k] = await sql<Row[]>`SELECT k.id, cl.id AS cliente_id, cl.nome, cl.empresa, cl.telefone, cl.token_publico, e.nome AS consultor
    FROM contratos k JOIN clientes cl ON cl.id = k.cliente_id JOIN especialistas e ON e.id = k.especialista_id WHERE k.id = ${contratoId}`;
  return k ?? null;
}
const linkTarefa = (token: string | null) => (id: string) => (token ? `${urlBase()}/c/${token}/t/${id}` : `${urlBase()}/meu/t/${id}`);
const abertasDoCliente = (contratoId: string, ids?: string[]) => sql<Row[]>`SELECT id, titulo, prazo, status, responsavel FROM tarefas
  WHERE contrato_id = ${contratoId} AND responsavel = 'cliente' AND status = 'aberta' ${ids ? sql`AND id = ANY(${ids})` : sql``} ORDER BY prazo NULLS LAST, prioridade, criado_em`;

async function emitir(evento: "licao.enviada" | "licao.lembrete" | "licao.antes_reuniao" | "plano.tarefa_nova", chave: string, k: Row, ts: readonly Row[], extra: Row = {}) {
  if (!ts.length) return 0;
  const hoje = todaySP();
  await emitirRotina(evento, chave, {
    cliente: String(k.nome ?? "").split(" ")[0], empresa: k.empresa || k.nome, consultor: k.consultor, quantidade: ts.length,
    lista: listaLicoes(ts as never, linkTarefa(k.token_publico), hoje), link_cliente: k.token_publico ? `${urlBase()}/c/${k.token_publico}` : `${urlBase()}/meu`, ...extra,
  }, { cliente: [{ fone: telefoneWhats(k.telefone), nome: k.nome }] }, { contrato_id: k.id, tarefas: ts.map((t) => t.id) });
  return ts.length;
}

/** Plano aprovado / botão "Enviar ao cliente": manda os deveres de casa abertos (ou só os `ids`). Devolve quantos. */
export async function enviarLicoes(contratoId: string, ids?: string[]) {
  const k = await contratoCtx(contratoId);
  if (!k) return 0;
  if (!telefoneWhats(k.telefone)) return -1; // sem WhatsApp do cliente
  return emitir("licao.enviada", `licao:${contratoId}:${Date.now()}`, k, await abertasDoCliente(contratoId, ids));
}

/** Rotina (chamada na rodada de avisos): 24 h antes da reunião e, às 9h, vencendo/atrasados — um por cliente por dia. */
export async function rodadaLicoes(hora: number) {
  const hoje = todaySP();
  const evs = await sql<Row[]>`SELECT ev.id, ev.inicio, ev.contrato_id FROM eventos ev WHERE ev.tipo IN ('reuniao_cliente','encontro_consultoria','assessoria') AND ev.status = 'marcado' AND ev.contrato_id IS NOT NULL
    AND ev.inicio BETWEEN now() + interval '2 hours' AND now() + interval '24 hours'`;
  const avisadosHoje = new Set<string>();
  for (const ev of evs) {
    const k = await contratoCtx(ev.contrato_id);
    if (!k) continue;
    if (await emitir("licao.antes_reuniao", `antes:${ev.id}`, k, await abertasDoCliente(ev.contrato_id), { data: fmtData(ev.inicio), hora: fmtHora(ev.inicio) })) avisadosHoje.add(k.cliente_id);
  }
  if (hora !== 9) return;
  const ks = await sql<Row[]>`SELECT DISTINCT t.contrato_id FROM tarefas t JOIN contratos k ON k.id = t.contrato_id WHERE k.status = 'ativo' AND t.responsavel = 'cliente' AND t.status = 'aberta' AND t.prazo IS NOT NULL`;
  for (const { contrato_id } of ks) {
    const k = await contratoCtx(contrato_id);
    if (!k || avisadosHoje.has(k.cliente_id)) continue; // já recebeu o "antes da reunião": não manda dois no mesmo dia
    await emitir("licao.lembrete", `licao:${k.cliente_id}:${hoje}`, k, licoesParaLembrar((await abertasDoCliente(contrato_id)) as unknown as LicaoItem[], hoje));
  }
}

/** "Avisar o cliente" marcado ao pôr tarefa no plano: manda o link do painel com as tarefas novas (de qualquer responsável). */
export async function avisarTarefaNova(contratoId: string, ids: string[], quem: string) {
  const k = await contratoCtx(contratoId);
  if (!k || !ids.length) return 0;
  if (!telefoneWhats(k.telefone)) return -1;
  const ts = await sql<Row[]>`SELECT id, titulo, prazo, status, responsavel FROM tarefas WHERE contrato_id = ${contratoId} AND id = ANY(${ids}) AND status <> 'cancelada' ORDER BY prazo NULLS LAST`;
  return emitir("plano.tarefa_nova", `tarefa_nova:${contratoId}:${Date.now()}`, k, ts, { quem: quem.split(" ")[0] });
}
