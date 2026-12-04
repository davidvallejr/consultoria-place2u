import type { Tx, Sql } from "../db.ts";

/** Grava no histórico (auditoria única). */
export async function audit(db: Tx | Sql, e: { userId?: string | null; origem?: string; entidade: string; entidadeId?: string | null; acao: string; antes?: unknown; depois?: unknown }) {
  const q = db as Sql;
  await q`INSERT INTO historico (usuario_id, origem, entidade, entidade_id, acao, antes, depois)
    VALUES (${e.userId ?? null}, ${e.origem ?? "painel"}, ${e.entidade}, ${e.entidadeId ?? null}, ${e.acao},
            ${e.antes == null ? null : q.json(e.antes as never)}, ${e.depois == null ? null : q.json(e.depois as never)})`;
}
