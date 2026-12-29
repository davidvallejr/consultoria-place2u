/**
 * Fechamento na call (arquitetura em docs/arquitetura-fechamento-automatico.html):
 *  dados do contrato no checkout → entrada paga → fila de integrações (CRM: negócio + contrato V2 → Autentique; Conta Azul:
 *  conta a receber + baixas) → link de assinatura na tela do cliente.
 *
 * Fase 1 (este arquivo): dados, data-limite pelo último encontro, etapa do contrato e a fila. Os executores do CRM e do
 * Conta Azul entram nas fases 2 e 3 (registrarExecutor); até lá as tarefas ficam "aguardando_config" e saem sozinhas
 * quando o executor existir e estiver configurado. Nada se perde e nada sai duas vezes (chave única por ação).
 */
import { fechamento as F, todaySP } from "@place2u/domain";
import { sql, type Tx } from "../db.ts";
import { AppError, notFound } from "../lib/http.ts";

type Row = Record<string, any>;

/* ═══════════════ Contexto da reunião ═══════════════ */

/** Último encontro de consultoria marcado para o contrato (ou o fim do contrato) → data-limite sugerida das parcelas. */
export async function prazoDoContrato(o: { contratoId?: string | null; clienteId?: string | null }) {
  const [k] = o.contratoId ? await sql<Row[]>`SELECT id, fim::text AS fim FROM contratos WHERE id = ${o.contratoId}`
    : o.clienteId ? await sql<Row[]>`SELECT id, fim::text AS fim FROM contratos WHERE cliente_id = ${o.clienteId} AND status IN ('pendente','ativo') ORDER BY criado_em DESC LIMIT 1` : [];
  if (!k) return { ultimo_encontro: null as string | null, fim_contrato: null as string | null, data_limite: null as string | null };
  const [ev] = await sql<{ dia: string }[]>`SELECT (max(inicio) AT TIME ZONE 'America/Sao_Paulo')::date::text AS dia FROM eventos
    WHERE contrato_id = ${k.id} AND tipo IN ('reuniao_cliente','encontro_consultoria','assessoria') AND status IS DISTINCT FROM 'cancelado'`;
  // a agenda costuma estar marcada só algumas semanas à frente: o último encontro é o mais distante entre o marcado e o fim do contrato
  const ultimo = [ev?.dia, k.fim].filter(Boolean).sort().pop() ?? null;
  return { ultimo_encontro: ultimo, fim_contrato: k.fim, data_limite: F.dataLimiteParcelas({ ultimoEncontro: ultimo, fimContrato: k.fim }) };
}

/* ═══════════════ Dados do contrato (público, antes de pagar) ═══════════════ */

const travado = (ped: Row) => ["aguardando_assinatura", "assinado"].includes(ped.contrato?.status);

export async function salvarDadosContrato(token: string, bruto: Record<string, unknown>) {
  const [ped] = await sql<Row[]>`SELECT * FROM pp_pedidos WHERE token = ${token}`;
  if (!ped || ped.status === "cancelado") throw notFound("Link de pagamento não encontrado ou cancelado.");
  if (!ped.exigir_dados) throw new AppError(409, "Este pedido não pede dados de contrato.");
  if (travado(ped)) throw new AppError(409, "O contrato já foi gerado com estes dados. Para corrigir, fale com o seu consultor.");
  const r = F.validarDadosContrato(bruto, todaySP());
  if (!r.ok) return { ok: false as const, erros: r.erros };
  const d = r.dados;
  const [{ igual }] = await sql<{ igual: boolean }[]>`SELECT coalesce(contrato_dados = ${sql.json(d as never)}, false) AS igual FROM pp_pedidos WHERE id = ${ped.id}`;
  // e-mail e documento também servem ao Pix automático e ao cartão (só preenche o que o vendedor deixou vazio)
  await sql`UPDATE pp_pedidos SET contrato_dados = ${sql.json(d as never)}, contrato_dados_em = now(), atualizado_em = now(),
      email = COALESCE(NULLIF(email, ''), ${d.email}), documento = COALESCE(NULLIF(documento, ''), ${d.tem_cnpj ? d.cnpj : d.cpf})
    WHERE id = ${ped.id}`;
  // canal Aquisição do Discord: sai pela fila; se falhar, o cliente segue para o pagamento do mesmo jeito
  if (!igual) await import("./dados-discord.service.ts").then((m) => m.agendarEnvio(ped.id)).catch((e) => console.error("[dados-discord]", (e as Error).message));
  // pedido que já teve a entrada paga antes dos dados (ex.: link antigo): o fechamento sai agora
  const [{ pagas }] = await sql<{ pagas: number }[]>`SELECT count(*)::int AS pagas FROM pp_cobrancas WHERE pedido_id = ${ped.id} AND status = 'pago'`;
  if (pagas > 0) await abrirFechamento(ped.id);
  return { ok: true as const };
}

/** Pagar exige os dados quando o pedido pede (o servidor confere; a tela só esconde). */
export function exigirDadosAntesDePagar(ped: Row) {
  if (ped.exigir_dados && !ped.contrato_dados) throw new AppError(409, "Preencha os dados do contrato antes de pagar.");
}

/** O que a tela do cliente precisa saber do contrato. Nunca devolve os dados pessoais, só se estão preenchidos. */
export function visaoFechamento(ped: Row, algumPago: boolean) {
  const etapa = F.etapaContrato({ exigir_dados: !!ped.exigir_dados, tem_dados: !!ped.contrato_dados, algum_pago: algumPago, contrato_status: ped.contrato?.status ?? null });
  return {
    etapa,
    link_assinatura: etapa === "aguardando_assinatura" ? (ped.contrato?.link_assinatura ?? null) : null,
    titular: ped.contrato_dados ? (ped.contrato_dados.tem_cnpj ? ped.contrato_dados.razao_social : ped.contrato_dados.nome) : null,
    estados_civis: etapa === "aguardando_dados" ? F.ESTADOS_CIVIS : undefined,
  };
}

/* ═══════════════ Pagamento → fila ═══════════════ */

type Alvo = "crm" | "contaazul" | "discord";
export async function enfileirar(t: { pedidoId: string; cobrancaId?: string | null; alvo: Alvo; acao: string; chave: string }, tx: Tx | typeof sql = sql) {
  await tx`INSERT INTO integracoes_fila (pedido_id, cobranca_id, alvo, acao, chave) VALUES (${t.pedidoId}, ${t.cobrancaId ?? null}, ${t.alvo}, ${t.acao}, ${t.chave}) ON CONFLICT (chave) DO NOTHING`;
}

/** Entrada paga (ou dados chegando depois do pagamento): abre o contrato no CRM e a conta a receber no Conta Azul. */
export async function abrirFechamento(pedidoId: string) {
  const [ped] = await sql<Row[]>`SELECT * FROM pp_pedidos WHERE id = ${pedidoId}`;
  if (!ped) return;
  if (ped.exigir_dados && ped.contrato_dados) {
    await enfileirar({ pedidoId, alvo: "crm", acao: "fechamento", chave: `crm:fechamento:${pedidoId}` });
    if (!ped.contrato?.status) await sql`UPDATE pp_pedidos SET contrato = contrato || ${sql.json({ status: "preparando", atualizado_em: new Date().toISOString() })} WHERE id = ${pedidoId}`;
  }
  await enfileirar({ pedidoId, alvo: "contaazul", acao: "conta_receber", chave: `contaazul:receber:${pedidoId}` });
}

/** Chamado depois de cada baixa no PlacePay (placepay.service › depoisDePago). */
export async function aoPagarCobranca(cob: Row) {
  const [{ pagas }] = await sql<{ pagas: number }[]>`SELECT count(*)::int AS pagas FROM pp_cobrancas WHERE pedido_id = ${cob.pedido_id} AND status = 'pago'`;
  if (pagas <= 1) {
    // venda ganha: o cadastro e o onboarding do cliente nascem aqui, mesmo que o CRM ou o Conta Azul falhem
    await import("./onboarding.service.ts").then((o) => o.aoGanhar(cob.pedido_id)).catch((e) => console.error("[onboarding] venda ganha:", (e as Error).message));
    await abrirFechamento(cob.pedido_id);
  }
  // a baixa de cada parcela no Conta Azul (a da entrada também: sai depois que a conta a receber existir)
  await enfileirar({ pedidoId: cob.pedido_id, cobrancaId: cob.id, alvo: "contaazul", acao: "baixa", chave: `contaazul:baixa:${cob.id}` });
}

/* ═══════════════ Executores (fases 2 e 3) ═══════════════ */

export interface Executor {
  /** a integração está ligada nesta consultoria? (sem isso a tarefa espera em "aguardando_config") */
  pronto(): Promise<boolean>;
  /** faz a ação; lança erro para tentar de novo. `adiar` = ainda não dá (ex.: baixa antes da conta a receber existir). */
  executar(tarefa: Row): Promise<{ resposta?: unknown; adiar?: string }>;
}
const executores = new Map<string, Executor>();
export function registrarExecutor(alvo: Alvo, acao: string, e: Executor) { executores.set(`${alvo}:${acao}`, e); }

/** Espera entre tentativas: 1, 2, 4, 8… minutos, no máximo 6 horas. */
export const esperaMin = (tentativas: number) => Math.min(360, 2 ** Math.max(0, tentativas - 1));

/** A cada minuto: pega as tarefas vencidas (sem disputar com outro processo) e executa. */
export async function rodadaIntegracoes() {
  const fila = await sql.begin(async (tx) => {
    const l = await tx<Row[]>`SELECT * FROM integracoes_fila WHERE status IN ('pendente','erro','aguardando_config') AND proxima_em <= now() ORDER BY proxima_em LIMIT 20 FOR UPDATE SKIP LOCKED`;
    if (l.length) await tx`UPDATE integracoes_fila SET status = 'processando' WHERE id IN ${tx(l.map((x) => x.id))}`;
    return l;
  });
  for (const t of fila) {
    const ex = executores.get(`${t.alvo}:${t.acao}`);
    try {
      if (!ex || !(await ex.pronto())) {
        await sql`UPDATE integracoes_fila SET status = 'aguardando_config', proxima_em = now() + interval '15 minutes' WHERE id = ${t.id}`;
        continue;
      }
      const r = await ex.executar(t);
      if (r.adiar) await sql`UPDATE integracoes_fila SET status = 'pendente', proxima_em = now() + interval '2 minutes', ultimo_erro = ${r.adiar} WHERE id = ${t.id}`;
      else await sql`UPDATE integracoes_fila SET status = 'feito', feito_em = now(), resposta = ${sql.json((r.resposta ?? null) as never)}, ultimo_erro = NULL WHERE id = ${t.id}`;
    } catch (e) {
      const n = Number(t.tentativas) + 1;
      await sql`UPDATE integracoes_fila SET status = 'erro', tentativas = ${n}, ultimo_erro = ${(e as Error).message.slice(0, 500)}, proxima_em = now() + make_interval(mins => ${esperaMin(n)}) WHERE id = ${t.id}`;
      if (t.alvo === "crm" && t.acao === "fechamento" && n >= 5) await sql`UPDATE pp_pedidos SET contrato = contrato || ${sql.json({ status: "erro", erro: (e as Error).message.slice(0, 200) })} WHERE id = ${t.pedido_id} AND coalesce(contrato->>'status','') <> 'assinado'`;
    }
  }
}

/** Painel: o que já saiu e o que está esperando, por pedido. */
export const filaDoPedido = (pedidoId: string) =>
  sql<Row[]>`SELECT id, alvo, acao, status, tentativas, ultimo_erro, proxima_em, criado_em, feito_em FROM integracoes_fila WHERE pedido_id = ${pedidoId} ORDER BY criado_em`;

/* ═══════════════ CEP ═══════════════ */

/** Endereço pelo CEP (ViaCEP), para a tela completar sozinha. Falha = a pessoa digita. */
export async function buscarCep(cep: string) {
  const d = F.soDigitos(cep);
  if (d.length !== 8) throw new AppError(422, "CEP inválido.");
  const r = await fetch(`https://viacep.com.br/ws/${d}/json/`, { signal: AbortSignal.timeout(6000) }).catch(() => null);
  const j = r?.ok ? ((await r.json().catch(() => null)) as Row | null) : null;
  if (!j || j.erro) return { encontrado: false };
  return { encontrado: true, logradouro: j.logradouro ?? "", bairro: j.bairro ?? "", cidade: j.localidade ?? "", uf: j.uf ?? "" };
}
