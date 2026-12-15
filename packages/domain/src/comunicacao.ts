/**
 * Comunicar o que foi feito: entrega realizada e entrega comunicada são coisas diferentes. Regras puras do "Enviar para o
 * cliente": o texto de cada tipo (consultoria ensina e orienta, assessoria executa), o status e o que ainda não foi contado.
 */
export const TIPOS = ["relatorio", "plano", "entrega", "gravacao", "reuniao"] as const;
export type Tipo = (typeof TIPOS)[number];
export const TIPO_TXT: Record<Tipo, string> = { relatorio: "Relatório da semana", plano: "Plano de ação", entrega: "Entrega do contrato", gravacao: "Gravação da reunião", reuniao: "Reunião marcada" };

export type Status = "nao_comunicado" | "na_fila" | "enviando" | "enviado" | "falhou" | "cancelado" | "dispensado";
export const STATUS_TXT: Record<Status, string> = { nao_comunicado: "Não comunicado", na_fila: "Na fila de envio", enviando: "Enviando", enviado: "Enviado", falhou: "Falhou", cancelado: "Não comunicado", dispensado: "Não precisa enviar" };

export interface Envio { status: Exclude<Status, "nao_comunicado">; versao: string; entregue_em?: string | Date | null; lido_em?: string | Date | null }
/** Situação do item pelo histórico (mais novo primeiro). Quem já recebeu continua "enviado" mesmo que um reenvio falhe. */
export function situacao(envios: Envio[], versao: string): { status: Status; rotulo: string; mudou: boolean } {
  const aberto = envios.find((e) => e.status === "na_fila" || e.status === "enviando");
  if (aberto) return { status: aberto.status, rotulo: STATUS_TXT[aberto.status], mudou: aberto.versao !== versao };
  const enviado = envios.find((e) => e.status === "enviado");
  if (enviado) return { status: "enviado", rotulo: enviado.lido_em ? "Lido" : enviado.entregue_em ? "Entregue" : "Enviado", mudou: enviado.versao !== versao };
  const u = envios.find((e) => e.status !== "cancelado");
  const status: Status = u ? u.status : "nao_comunicado";
  return { status, rotulo: STATUS_TXT[status], mudou: false };
}

export interface Tarefa { titulo: string; responsavel: string; prazo?: string | null }
export type Dados =
  | { tipo: "relatorio"; texto: string }
  | { tipo: "plano"; resumo: string; decisoes: string[]; tarefas: Tarefa[]; dia: string }
  | { tipo: "entrega"; titulo: string; quantidade: number; nota: string | null; link: string | null }
  | { tipo: "gravacao"; dia: string }
  | { tipo: "reuniao"; consultor: string; quando: string; sala: string | null };
export interface Quem { cliente: string; contrato: "consultoria" | "assessoria"; link: string }

const dm = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
const lista = (ts: Tarefa[], max = 8) => [...ts.slice(0, max).map((t) => `• ${t.titulo}${t.prazo ? ` (até ${dm(t.prazo)})` : ""}`), ...(ts.length > max ? [`• e mais ${ts.length - max} no painel`] : [])];

/** A mensagem pronta, para a pessoa conferir e ajustar. Só entra o que o cliente já pode ver no painel dele. */
export function montar(d: Dados, q: Quem): string {
  const ola = `Olá, ${q.cliente.trim().split(/\s+/)[0] || "tudo bem"}!`, l: string[] = [];
  if (d.tipo === "relatorio") return d.texto;
  if (d.tipo === "plano") {
    const nossas = d.tarefas.filter((t) => t.responsavel !== "cliente"), suas = d.tarefas.filter((t) => t.responsavel === "cliente");
    l.push(`${ola} O plano de ação da nossa reunião de ${dm(d.dia)} está pronto.`, "", d.resumo.trim());
    if (d.decisoes.length) l.push("", "*O que decidimos*", ...d.decisoes.slice(0, 5).map((x) => `• ${x}`));
    const minhas = suas.length ? ["", "*O que fica com você*", ...lista(suas)] : [], daqui = nossas.length ? ["", "*O que a Place2u faz*", ...lista(nossas)] : [];
    l.push(...(q.contrato === "assessoria" ? [...daqui, ...minhas] : [...minhas, ...daqui])); // na assessoria o cliente compra a execução: ela vem primeiro
    l.push("", `O plano completo está no seu painel: ${q.link}`);
  } else if (d.tipo === "entrega") {
    l.push(`${ola} ${q.contrato === "assessoria" ? "Concluímos mais uma etapa da sua operação" : "Mais uma entrega da sua consultoria está pronta"}:`, "", `*${d.quantidade > 1 ? `${d.quantidade} × ` : ""}${d.titulo}*`);
    if (d.nota) l.push(d.nota);
    if (d.link) l.push(`Ver: ${d.link}`);
    l.push("", `Tudo o que já foi entregue fica no seu painel: ${q.link}`);
  } else if (d.tipo === "gravacao") l.push(`${ola} A gravação da nossa reunião de ${dm(d.dia)} já está no seu painel, para rever quando quiser: ${q.link}`);
  else l.push(`${ola} Sua reunião com ${d.consultor} está marcada para ${d.quando}.`, ...(d.sala ? [`Entrar: ${d.sala}`] : []), "", `Se precisar mudar o horário, é pelo painel: ${q.link}`);
  return l.join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

/** Um envio agendado que ficou mais de um dia sem sair (WhatsApp fora do ar) não vai atrasado: volta para a pessoa decidir. */
export const ATRASO_MAX_H = 24;
export const venceu = (agendado: string | Date, agora: Date) => agora.getTime() - new Date(agendado).getTime() > ATRASO_MAX_H * 3600_000;
/** "enviando" há mais de 5 min = o servidor caiu no meio. Ninguém sabe se saiu: nunca reenvia sozinho. */
export const TRAVADO_MIN = 5;

/** O link sem senha abre o painel inteiro do cliente: não pode ir para um grupo. */
export const temLinkSemSenha = (texto: string) => /\/c\/[A-Za-z0-9_-]{6,}/.test(texto);

export type Motivo = "nao_comunicado" | "falhou" | "sem_plano" | "sem_reuniao" | "vencendo" | "sem_grupo";
export const MOTIVO_TXT: Record<Motivo, string> = {
  nao_comunicado: "Feito e não comunicado", falhou: "Envio falhou", sem_plano: "Reunião sem plano no painel",
  sem_reuniao: "Sem próxima reunião", vencendo: "Contrato termina em até 30 dias", sem_grupo: "Sem grupo de WhatsApp",
};
