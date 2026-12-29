/**
 * A que contrato pertence um encontro. A agenda do Google traz o cliente, mas quase nunca o contrato: contar só `contrato_id`
 * deixava metade das reuniões de fora e acusava cliente parado que tinha acabado de ser atendido.
 * Sem contrato informado, vale o contrato ativo do cliente: primeiro o do mesmo consultor, depois o mais novo.
 * Só para LER o acompanhamento. Cota que libera ou trava marcação continua pelo vínculo explícito.
 */
import { sql } from "../db.ts";
import { SEM_HISTORICO } from "./historico.service.ts";

/** os compromissos que são encontro com o cliente */
export const ENCONTROS = ["reuniao_cliente", "encontro_consultoria", "assessoria"];

const PRESUMIDO = sql`(SELECT kx.id FROM contratos kx WHERE kx.cliente_id = ev.cliente_id AND kx.status = 'ativo' ORDER BY (kx.especialista_id = ev.especialista_id) DESC, kx.inicio DESC LIMIT 1)`;
/** use com `eventos ev` */
export const CONTRATO_DO_EVENTO = sql`coalesce(ev.contrato_id, ${PRESUMIDO})`;
/** use com `eventos ev` e `contratos k` */
export const EVENTO_DO_CONTRATO = sql`(ev.contrato_id = k.id OR (ev.contrato_id IS NULL AND ev.cliente_id = k.cliente_id AND k.id = ${PRESUMIDO}))`;
/** o primeiro dia que a agenda do sistema enxerga (com Google ligado, a primeira reunião que veio dele). Antes disso, falta de registro não é falta de encontro */
export async function agendaDesde(): Promise<string | null> {
  const [r] = await sql<{ desde: string | null }[]>`SELECT to_char(coalesce(min(ev.inicio) FILTER (WHERE ev.origem = 'google_sync'), min(ev.inicio)) AT TIME ZONE 'America/Sao_Paulo', 'YYYY-MM-DD') AS desde FROM eventos ev WHERE ev.tipo = ANY(${ENCONTROS}) AND ${SEM_HISTORICO}`;
  return r?.desde ?? null;
}
