/** Conversa da equipe: cobrança dos pedidos vencidos. O robô avisa a pessoa no sininho; nunca escreve no canal. */
import { canais as C } from "@place2u/domain";
import { sql } from "../db.ts";
import { notificarUsuarios } from "./avisos-internos.service.ts";

type Row = Record<string, any>;
export const linkCanal = (m: { cliente_id: string | null; assunto: string | null }) => `/canais?c=${m.cliente_id ?? m.assunto}`;

export async function rodadaPedidosVencidos(agora = new Date()) {
  const abertos = await sql<Row[]>`SELECT m.*, u.nome AS dono, coalesce(cl.empresa, cl.nome) AS cliente FROM canal_mensagens m
    LEFT JOIN usuarios u ON u.id = m.dono_id LEFT JOIN clientes cl ON cl.id = m.cliente_id
    WHERE m.tipo = 'pedido' AND m.resolvido_em IS NULL AND m.prazo < ${agora} AND m.cobrado < 2`;
  let avisados = 0;
  for (const m of abertos) {
    const nivel = C.nivelCobranca(new Date(m.prazo), agora);
    if (nivel <= m.cobrado) continue;
    const gestao = nivel === 2 ? await sql<{ id: string }[]>`SELECT id FROM usuarios WHERE ativo AND papel IN ('admin','head')` : [];
    await notificarUsuarios([m.dono_id, m.autor_id, ...gestao.map((g) => g.id)], {
      tipo: "pedido_vencido", titulo: nivel === 2 ? "Pedido parado há mais de 1 dia útil" : "Pedido com prazo vencido",
      texto: `${m.cliente ?? "Equipe"} · com ${m.dono ?? "ninguém"} · ${m.texto.slice(0, 140)}`, link: linkCanal(m as never),
    });
    await sql`UPDATE canal_mensagens SET cobrado = ${nivel} WHERE id = ${m.id}`;
    avisados++;
  }
  return avisados;
}
