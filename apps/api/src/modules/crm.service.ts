/**
 * Saída para o CRM Place2u (crm.place2u.com.br) pela API "SDR IA" (header x-api-key = CRM_API_KEY, x-idempotency-key por chamada).
 * Encerrar um fechamento monta as chamadas (domínio crm.ts) e guarda em crm_envios; elas só saem quando alguém manda enviar
 * e a chave está configurada. Sem chave: tudo fica "pendente", pronto para sair depois — nada se perde.
 */
import { crm as CRM } from "@place2u/domain";
import { sql } from "../db.ts";
import { env } from "../env.ts";
import { AppError } from "../lib/http.ts";

type Row = Record<string, any>;
export const crmConfigurado = () => !!env.CRM_API_KEY;

async function chamar(endpoint: string, corpo: unknown, chave?: string): Promise<{ ok: boolean; status: number; json: unknown }> {
  if (!env.CRM_API_KEY) throw new AppError(503, "CRM não configurado: falta CRM_API_KEY (a chave SDR_AI_API_KEY do CRM) no servidor.");
  const r = await fetch(`${env.CRM_URL}${endpoint}`, {
    method: "POST", signal: AbortSignal.timeout(20_000),
    headers: { "content-type": "application/json", "x-api-key": env.CRM_API_KEY, ...(chave ? { "x-idempotency-key": chave } : {}) },
    body: JSON.stringify(corpo),
  });
  const json = await r.json().catch(() => null);
  return { ok: r.ok, status: r.status, json };
}

/** Funis e etapas do CRM (para mover o negócio ao encerrar). ponytail: cache de 5 min em memória, um processo só. */
let etapasCache: { em: number; dados: unknown } | null = null;
export const esquecerCache = () => { etapasCache = null; };
export async function etapasCRM() {
  if (etapasCache && Date.now() - etapasCache.em < 5 * 60_000) return etapasCache.dados;
  const r = await chamar("/functions/v1/sdr-ai-list-stages", {});
  if (!r.ok) throw new AppError(503, `O CRM respondeu ${r.status} ao listar as etapas.`);
  etapasCache = { em: Date.now(), dados: r.json };
  return r.json;
}

/** Encerrar o fechamento: guarda o resultado no evento e monta a fila (a versão anterior ainda não enviada é substituída). */
export async function fecharReuniao(eventoId: string, f: CRM.Fechamento, por: string) {
  return sql.begin(async (tx) => {
    const [ev] = await tx<Row[]>`SELECT ev.*, e.nome AS closer, g.drive_link FROM eventos ev JOIN especialistas e ON e.id = ev.especialista_id LEFT JOIN gravacoes g ON g.evento_id = ev.id WHERE ev.id = ${eventoId} FOR UPDATE OF ev`;
    if (!ev) throw new AppError(404, "Evento não encontrado.");
    if (ev.tipo !== "fechamento") throw new AppError(422, "Só reuniões de fechamento vão para o CRM.");
    const alvo = { deal_id: ev.crm?.deal_id, lead_id: ev.crm?.lead_id };
    if (!alvo.deal_id && !alvo.lead_id) throw new AppError(422, "Ligue esta reunião a um negócio ou lead do CRM (cole o link) antes de encerrar.");
    const versao = (ev.crm?.fechamento?.versao ?? 0) + 1;
    const envios = CRM.montarEnviosCRM({ evento_id: ev.id, versao, alvo, closer: ev.closer, inicio: ev.inicio.toISOString?.() ?? ev.inicio, fim: ev.fim.toISOString?.() ?? ev.fim, leitura: ev.leitura_ao_vivo, link_gravacao: ev.drive_link }, f);
    await tx`UPDATE crm_envios SET status = 'substituido' WHERE evento_id = ${ev.id} AND status IN ('pendente','erro')`;
    for (const x of envios) await tx`INSERT INTO crm_envios ${tx({ evento_id: ev.id, acao: x.acao, endpoint: x.endpoint, corpo: tx.json(x.corpo as never), chave: x.chave })}`;
    const fechamento = { ...f, versao, em: new Date().toISOString(), por };
    await tx`UPDATE eventos SET crm = ${tx.json({ ...ev.crm, fechamento } as never)}, status = CASE WHEN status = 'marcado' THEN 'realizado' ELSE status END, atualizado_em = now() WHERE id = ${ev.id}`;
    void import("./crm-reunioes.service.ts").then((m) => m.mandarAoCRM(eventoId, "copiloto", `fechamento-${fechamento.versao ?? Date.now()}`)).catch((e) => console.error("[crm-reunioes]", (e as Error).message));
    return { fechamento, envios: envios.length };
  });
}

export const enviosDoEvento = (eventoId: string) =>
  sql<Row[]>`SELECT id, acao, endpoint, corpo, status, resposta, tentativas, criado_em, enviado_em FROM crm_envios WHERE evento_id = ${eventoId} AND status <> 'substituido' ORDER BY criado_em, array_position(ARRAY['nota','atividade','etapa'], acao)`;

/** Manda o que estiver pendente (ou com erro) deste evento, na ordem. Reenviar é seguro: o CRM deduplica pela chave. */
export async function enviarPendentes(eventoId: string) {
  const fila = await sql<Row[]>`SELECT * FROM crm_envios WHERE evento_id = ${eventoId} AND status IN ('pendente','erro') ORDER BY criado_em, array_position(ARRAY['nota','atividade','etapa'], acao)`;
  for (const x of fila) {
    let r: { ok: boolean; status: number; json: unknown };
    try { r = await chamar(x.endpoint, x.corpo, x.chave); } catch (e) { if (e instanceof AppError && e.status === 503) throw e; r = { ok: false, status: 0, json: { erro: (e as Error).message } }; }
    await sql`UPDATE crm_envios SET status = ${r.ok ? "enviado" : "erro"}, resposta = ${sql.json({ http: r.status, corpo: r.json } as never)}, tentativas = tentativas + 1, enviado_em = ${r.ok ? sql`now()` : null} WHERE id = ${x.id}`;
  }
  return enviosDoEvento(eventoId);
}
