/**
 * Plataforma white label (Place2u Consultoria): regras puras do endereço (slug), dos estados da consultoria e dos módulos
 * liberados por plano. Cada consultoria compradora vive no próprio schema e no próprio subdomínio.
 */
export const RESERVADOS = new Set(["www", "app", "api", "admin", "plataforma", "place2u", "mail", "smtp", "files", "static", "assets", "suporte", "ajuda", "status", "blog", "planos", "entrar", "login", "cadastro"]);
/** "Consultoria Ágil Ltda." → "consultoria-agil" (só a-z, 0-9 e hífen, 3–40) */
export function normalizarSlug(texto: string): string {
  return texto.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\b(ltda|me|eireli|s\/?a)\b\.?/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40).replace(/-+$/, "");
}
export function problemaNoSlug(slug: string): string | null {
  if (!/^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$/.test(slug)) return "Use de 3 a 40 letras minúsculas, números ou hífen (sem começar ou terminar com hífen).";
  if (slug.includes("--")) return "Não use dois hífens seguidos.";
  if (RESERVADOS.has(slug)) return "Este endereço é reservado. Escolha outro.";
  return null;
}
export const schemaDoSlug = (slug: string) => `t_${slug.replace(/-/g, "_")}`;

/** Módulos que os planos liberam. "base" é o ciclo do MVP (clientes, agenda, sala, plano, painel do cliente, jornada, biblioteca, cursos). */
export const MODULOS = {
  base: "Clientes, agenda, sala de vídeo, plano do cliente, jornada, biblioteca e cursos",
  funcionarios: "Logins dos funcionários do cliente e relatório do que foi visto",
  whatsapp: "WhatsApp próprio, automações e lembretes",
  ia: "IA: copiloto ao vivo, plano gerado da reunião, transcrição",
  assinatura: "Contrato com assinatura eletrônica",
  setores: "Conteúdo por setor e playbooks",
  fechamento: "Coach de fechamento (vendas)",
  duvidas: "Dúvidas dos grupos de WhatsApp",
  integracoes: "Integrações (CRM, webhooks) e domínio próprio",
} as const;
export type Modulo = keyof typeof MODULOS;
export const temModulo = (liberados: readonly string[], m: Modulo) => liberados.includes("*") || liberados.includes(m);
/** primeiro plano (pela ordem) que libera o módulo — para o cartão "disponível no plano X" */
export const planoQueLibera = (planos: { id: string; nome: string; modulos: string[]; ordem: number }[], m: Modulo) =>
  [...planos].sort((a, b) => a.ordem - b.ordem).find((p) => temModulo(p.modulos, m)) ?? null;
/** limite (null = ilimitado) */
export const dentroDoLimite = (usados: number, limite: number | null | undefined) => limite == null || usados < limite;

export type StatusConsultoria = "aguardando" | "ativa" | "suspensa" | "cancelada";
export type EventoPagamento = "pago" | "atrasado" | "cancelado";
/** máquina de estados: pago ativa (ou reativa); cancelado/reembolso suspende; atraso só avisa */
export function proximoStatus(atual: StatusConsultoria, ev: EventoPagamento): StatusConsultoria {
  if (ev === "pago") return atual === "cancelada" ? "cancelada" : "ativa";
  if (ev === "cancelado") return atual === "aguardando" ? "cancelada" : "suspensa";
  return atual;
}
/** quem pode entrar: ativa; ou aguardando dentro do teste grátis */
export const podeEntrar = (s: StatusConsultoria, trialAte: string | null, hoje: string) => s === "ativa" || (s === "aguardando" && !!trialAte && trialAte >= hoje);
/** eventos da VallePay → o que muda aqui */
export function eventoDaVallePay(evento: string): EventoPagamento | null {
  if (/^(pedido|assinatura|cobranca)\.(pago|paga|aprovad[oa]|confirmad[oa]|renovad[oa])$/.test(evento)) return "pago";
  if (/^(pedido|assinatura|cobranca)\.(atrasad[oa]|vencid[oa])$/.test(evento)) return "atrasado";
  if (/^(pedido|assinatura|cobranca)\.(cancelad[oa]|reembolsad[oa]|estornad[oa]|chargeback)$/.test(evento)) return "cancelado";
  return null;
}
