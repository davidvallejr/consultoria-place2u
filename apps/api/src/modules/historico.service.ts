/**
 * Reuniões que já aconteceram antes do painel (hoje guardadas no Notion) entram na Agenda como realizadas, para a ficha,
 * a cota e o Merovíngio contarem a história do cliente. Nunca vai para o Google, não convida nem avisa ninguém.
 * Marca: ical_uid = "historico:<ref>". Quem usa a marca: emitir() (não avisa), o feed .ics (não volta à agenda da pessoa),
 * o pedido de nota do cliente, as pendências de plano e a busca de gravação.
 */
import { horaSP, todaySP } from "@place2u/domain";
import { sql } from "../db.ts";
import { AppError, notFound } from "../lib/http.ts";

type Row = Record<string, any>;
const MARCA = "historico:";
export const ehHistorico = (ev: { ical_uid?: string | null }) => !!ev.ical_uid?.startsWith(MARCA);
/** para consultas com eventos como "ev" */
export const SEM_HISTORICO = sql`(ev.ical_uid IS NULL OR ev.ical_uid NOT LIKE ${MARCA + "%"})`;

export interface ItemHistorico { contrato_id: string; data: string; titulo: string; ref: string; link?: string | null }

/** o Notion só guarda o dia: entra ao meio-dia, com 1 hora, e a anotação diz isso */
export function linhaDoHistorico(i: ItemHistorico, k: { id: string; cliente_id: string; especialista_id: string }, hoje: string) {
  if (i.data >= hoje) throw new AppError(422, `"${i.titulo}" (${i.data}) ainda não aconteceu: o histórico é só de reunião passada.`);
  return {
    especialista_id: k.especialista_id, cliente_id: k.cliente_id, contrato_id: k.id, tipo: "reuniao_cliente", titulo: i.titulo,
    inicio: horaSP(i.data, "12:00"), fim: horaSP(i.data, "13:00"), origem: "painel", status: "realizado", confirmacao: "confirmado", sala: null, ical_uid: MARCA + i.ref,
    anotacoes: `Importada do Notion: o dia é o registrado lá; o horário não foi informado.${i.link ? `\nRegistro: ${i.link}` : ""}`,
  };
}

/** Pode rodar de novo: pula o que já entrou (mesmo que tenha sido cancelado depois) e o dia em que o cliente já tem reunião. */
export async function importarHistorico(itens: ItemHistorico[], userId: string) {
  const ks = new Map((await sql<Row[]>`SELECT id, cliente_id, especialista_id FROM contratos WHERE id = ANY(${[...new Set(itens.map((i) => i.contrato_id))]})`).map((k) => [k.id as string, k]));
  const hoje = todaySP();
  const linhas = itens.map((i) => { const k = ks.get(i.contrato_id); if (!k) throw notFound(`Contrato de "${i.titulo}" não encontrado.`); return linhaDoHistorico(i, k as never, hoje); });
  let criadas = 0;
  for (const l of linhas) {
    const [ja] = await sql`SELECT 1 FROM eventos WHERE ical_uid = ${l.ical_uid} OR (cliente_id = ${l.cliente_id} AND (contrato_id = ${l.contrato_id} OR contrato_id IS NULL)
      AND tipo IN ('reuniao_cliente','encontro_consultoria','assessoria') AND status <> 'cancelado' AND (inicio AT TIME ZONE 'America/Sao_Paulo')::date = (${l.inicio}::timestamptz AT TIME ZONE 'America/Sao_Paulo')::date) LIMIT 1`;
    if (ja) continue;
    const r = await sql`INSERT INTO eventos ${sql({ ...l, criado_por: userId })} ON CONFLICT (especialista_id, ical_uid) WHERE ical_uid IS NOT NULL DO NOTHING RETURNING id`;
    criadas += r.length;
  }
  return { criadas, ja_existiam: itens.length - criadas };
}
