/**
 * Módulo Mensagens (fila de atendimento, conversas, conversa da equipe e automações): ligado ou desligado para todos,
 * inclusive a diretoria, em Configurações › WhatsApp e mensagens. Na Place2u nasce desligado (decisão do David, 13/12/2026).
 * Desligado: as telas somem, a API recusa, o que chega no número não é tratado e nada sai sozinho por WhatsApp.
 * Continua saindo o que alguém pede na hora: código de acesso, link de pagamento, contrato e teste.
 */
import { ehCasa, sql } from "../db.ts";
import { AppError } from "./http.ts";

export const TELAS_MENSAGENS = ["/atendimento", "/mensagens", "/canais", "/automacoes"] as const;
export async function mensagensLigadas(): Promise<boolean> {
  const [r] = await sql<{ valor: { ativo?: boolean } }[]>`SELECT valor FROM config WHERE chave = 'modulo_mensagens'`;
  return r?.valor?.ativo ?? !ehCasa();
}
export const exigeMensagens = async (_c: unknown, next: () => Promise<void>) => {
  if (!(await mensagensLigadas())) throw new AppError(403, "O módulo Mensagens está desligado. A diretoria liga em Configurações › WhatsApp e mensagens.", "mensagens_desligado");
  return next();
};
/** O que venceu enquanto o número estava fora não sai atrasado: "vence hoje" da semana passada só confunde o cliente. */
export async function descartarAtrasados(): Promise<number> {
  const a = await sql`UPDATE fila SET status = 'cancelado', erro = 'WhatsApp estava desligado na hora certa' WHERE canal = 'whatsapp' AND status = 'agendado' AND (agendado_para < now() OR erro LIKE 'canal desligado%')`;
  const b = await sql`UPDATE pp_regua SET status = 'cancelado', erro = 'WhatsApp estava desligado na hora certa' WHERE status = 'agendado' AND dia < (now() AT TIME ZONE 'America/Sao_Paulo')::date`;
  return a.count + b.count;
}
