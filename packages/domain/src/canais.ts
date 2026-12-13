/**
 * Conversa da equipe dentro do sistema (docs/comunicacao-interna.md). Aqui fica o que não depende de banco:
 * os assuntos fixos, os prazos de um pedido, quando cobrar e o que não pode ser escrito numa conversa.
 */
import { minutosUteisEntre, somarMinutosUteis } from "./atendimento.ts";

/** conversas que não são de um cliente. Poucas de propósito: o resto da conversa mora no cliente. */
export const ASSUNTOS = [
  { id: "geral", label: "Geral", dica: "Avisos e combinados da equipe" },
  { id: "vendas", label: "Análises para venda", dica: "O comercial pede análise de conta, de mercado ou um caso parecido" },
  { id: "tecnico", label: "Dúvidas técnicas", dica: "Regra de marketplace, ferramenta, erro de plataforma" },
  { id: "administrativo", label: "Contratos e financeiro", dica: "Contrato, cobrança, nota e acesso. Nada pessoal: todos da equipe leem" },
] as const;
export type Assunto = (typeof ASSUNTOS)[number]["id"];
export const ehAssunto = (c: string): c is Assunto => ASSUNTOS.some((a) => a.id === c);

/** mensagem = conversa · pedido = alguém precisa fazer (dono e prazo) · decisao = o que ficou combinado */
export const TIPOS_MSG = ["mensagem", "pedido", "decisao"] as const;
export type TipoMsg = (typeof TIPOS_MSG)[number];

const DIA_UTIL_H = 9;
export const PRAZOS = [
  { horas: 2, label: "2 horas úteis" }, { horas: DIA_UTIL_H, label: "1 dia útil" },
  { horas: 3 * DIA_UTIL_H, label: "3 dias úteis" }, { horas: 5 * DIA_UTIL_H, label: "1 semana" },
] as const;
export const vencimento = (agora: Date, horasUteis: number) => somarMinutosUteis(agora, horasUteis * 60);

/** 0 no prazo · 1 venceu (dono e quem pediu) · 2 venceu há mais de 1 dia útil (a gestão entra) */
export function nivelCobranca(prazo: Date, agora: Date): 0 | 1 | 2 {
  if (agora <= prazo) return 0;
  return minutosUteisEntre(prazo, agora) > DIA_UTIL_H * 60 ? 2 : 1;
}

/** "senha: abc123", "senha é abc123" ou um texto solto com cara de senha (Loja2026@). Links e e-mails não contam. */
export function temSenha(texto: string): boolean {
  if (/\b(senha|password)(\s*[:=]\s*|\s+(é|eh)\s+)\S{4,}/i.test(texto)) return true;
  return texto.split(/\s+/).some((p) => !/^https?:\/\//i.test(p) && !/^\S+@[\w-]+\.[\w.-]+$/.test(p)
    && /^[\w@#$!%&*.-]{8,40}$/.test(p) && /[a-z]/i.test(p) && /\d/.test(p) && /\w[@#$!%&*]/.test(p));
}
