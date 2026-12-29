/**
 * Dados que o cliente preencheu no checkout → canal Aquisição do Discord (webhook em Integrações › Discord da Aquisição).
 * Sai pela fila de integrações: se o Discord falhar, tenta de novo; sem webhook, espera e sai quando configurarem.
 * O aviso leva dado pessoal, então não passa pela tabela `avisos` (que guarda o texto): a fila guarda só o pedido.
 */
import { randomUUID } from "node:crypto";
import { fechamento as F } from "@place2u/domain";
import { ehCasa, sql } from "../db.ts";
import { env } from "../env.ts";
import { AppError, notFound } from "../lib/http.ts";
import { enfileirar, registrarExecutor } from "./fechamento.service.ts";


type Row = Record<string, any>;
/** o canal é da Place2u: cliente de outra consultoria da plataforma nunca vai para lá */
const ligado = () => ehCasa() && !!env.DISCORD_WEBHOOK_AQUISICAO;

/** Texto digitado pelo cliente não vira link, negrito nem menção no Discord. */
export const semFormato = (s: unknown) => String(s ?? "").replace(/[\\*_~`|>[\]()#<@]/g, "\\$&").replace(/:\/\//g, ":\u200b//").slice(0, 1000).trim() || "não informado";

export function montarMensagem(p: { id: string; codigo: string; nome: string; telefone: string | null; produto: string; total_centavos: number; vendedor: string | null; contrato_dados: F.DadosContrato }, base: string) {
  const campo = (name: string, value: unknown, inline = true) => ({ name, value: semFormato(value), inline });
  return {
    allowed_mentions: { parse: [] as string[] },
    embeds: [{
      title: "📋 Cliente preencheu os dados do contrato",
      url: `${base.replace(/\/$/, "")}/placepay?aba=vendas&venda=${p.id}`,
      color: 0xf97316,
      fields: [
        ...F.linhasDadosContrato(p.contrato_dados).map((l) => campo(l.rotulo, l.valor, l.rotulo !== "Endereço")),
        campo("WhatsApp", p.telefone),
        campo("Produto", p.produto),
        campo("Valor", (p.total_centavos / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })),
        ...(p.vendedor ? [campo("Vendedor", p.vendedor)] : []),
      ],
      footer: { text: `Venda ${p.codigo}` },
    }],
  };
}

async function enviar(pedidoId: string) {
  const [p] = await sql<Row[]>`SELECT p.id, p.codigo, p.nome, p.telefone, p.produto, p.total_centavos, p.contrato_dados, u.nome AS vendedor
    FROM pp_pedidos p LEFT JOIN usuarios u ON u.id = p.criado_por WHERE p.id = ${pedidoId}`;
  if (!p) throw notFound("Venda não encontrada.");
  if (!p.contrato_dados) throw new AppError(409, "O cliente ainda não preencheu os dados.");
  const r = await fetch(env.DISCORD_WEBHOOK_AQUISICAO!, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(montarMensagem(p as any, env.PUBLIC_URL)), signal: AbortSignal.timeout(10_000) })
    .catch(() => { throw new AppError(503, "O Discord não respondeu. Tente de novo em instantes."); });
  if (!r.ok) throw new AppError(503, r.status === 404 || r.status === 401 ? "O Discord recusou o webhook: ele foi apagado ou trocado. Cole o novo em Integrações." : `O Discord respondeu ${r.status}.`);
}
registrarExecutor("discord", "dados_contrato", { pronto: async () => ligado(), executar: async (t) => { await enviar(t.pedido_id); return {}; } });

/** o que ainda não saiu desta venda dá lugar ao envio mais novo */
const trocarPendentes = (pedidoId: string) => sql`UPDATE integracoes_fila SET status = 'cancelado' WHERE pedido_id = ${pedidoId} AND alvo = 'discord' AND status IN ('pendente','erro','aguardando_config')`;
const nova = (pedidoId: string) => `discord:dados:${pedidoId}:${randomUUID()}`;

/** O cliente salvou (ou corrigiu) os dados: sai na próxima rodada, em até 1 minuto. */
export async function agendarEnvio(pedidoId: string) {
  if (!ehCasa()) return;
  await trocarPendentes(pedidoId);
  await enfileirar({ pedidoId, alvo: "discord", acao: "dados_contrato", chave: nova(pedidoId) });
}
/** Botão da tela: manda na hora e registra. */
export async function enviarAgora(pedidoId: string) {
  if (!ligado()) throw new AppError(409, "Falta o webhook do canal: Configurações › Integrações › Discord da Aquisição.");
  await enviar(pedidoId);
  await trocarPendentes(pedidoId);
  await sql`INSERT INTO integracoes_fila (pedido_id, alvo, acao, chave, status, feito_em) VALUES (${pedidoId}, 'discord', 'dados_contrato', ${nova(pedidoId)}, 'feito', now())`;
}
/** Último envio de cada venda, para a lista. */
export async function situacaoDiscord(pedidos: string[]) {
  const l = pedidos.length ? await sql<Row[]>`SELECT DISTINCT ON (pedido_id) pedido_id, status, feito_em, ultimo_erro FROM integracoes_fila
    WHERE alvo = 'discord' AND status <> 'cancelado' AND pedido_id IN ${sql(pedidos)} ORDER BY pedido_id, criado_em DESC` : [];
  return new Map(l.map((x) => [x.pedido_id as string, { status: x.status as string, em: x.feito_em, erro: x.ultimo_erro as string | null }]));
}
