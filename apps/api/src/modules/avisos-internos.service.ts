/** Avisos internos no painel (sininho de avisos). Ex.: o cliente marcou/remarcou/cancelou sozinho → o Sucesso do Cliente acompanha. */
import { sql } from "../db.ts";

export async function notificarCargo(cargo: string, a: { tipo: string; titulo: string; texto?: string; link?: string | null }) {
  await sql`INSERT INTO notificacoes (especialista_id, tipo, titulo, texto, link)
    SELECT id, ${a.tipo}, ${a.titulo.slice(0, 200)}, ${(a.texto ?? "").slice(0, 1000)}, ${a.link ?? null} FROM especialistas WHERE ativo AND cargo = ${cargo}`;
}
/** cliente mexeu na agenda pelo link dele: avisa o CS com quem, quando e com quem é a reunião */
export async function avisarCSAgendaCliente(eventoId: string, acao: "marcou" | "remarcou" | "cancelou") {
  const [e] = await sql<{ titulo: string; inicio: Date; cliente: string; consultor: string; tipo: string }[]>`
    SELECT ev.titulo, ev.inicio, ev.tipo, coalesce(cl.empresa, cl.nome) AS cliente, e.nome AS consultor
    FROM eventos ev JOIN especialistas e ON e.id = ev.especialista_id LEFT JOIN clientes cl ON cl.id = ev.cliente_id WHERE ev.id = ${eventoId}`;
  if (!e) return;
  const quando = new Date(e.inicio).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", weekday: "short", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
  await notificarCargo("Sucesso do cliente", { tipo: `cliente_${acao}`, titulo: `${e.cliente ?? "Cliente"} ${acao} reunião`, texto: `${quando} com ${e.consultor.split(" ")[0]} · ${e.titulo}`, link: `/agenda` });
}
/** avisa uma pessoa pelo login dela (quem não tem ficha de parceiro não tem sininho: vê na própria tela) */
export async function notificarUsuarios(ids: (string | null)[], a: { tipo: string; titulo: string; texto?: string; link?: string | null }) {
  const quem = [...new Set(ids.filter((i): i is string => !!i))];
  if (quem.length) await sql`INSERT INTO notificacoes (especialista_id, tipo, titulo, texto, link)
    SELECT id, ${a.tipo}, ${a.titulo.slice(0, 200)}, ${(a.texto ?? "").slice(0, 1000)}, ${a.link ?? null} FROM especialistas WHERE ativo AND usuario_id = ANY(${quem})`;
}
