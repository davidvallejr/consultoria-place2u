import { historico } from "@place2u/domain";
import { sql, type Tx, type Sql } from "../db.ts";

/** Grava no histórico (auditoria única). */
export async function audit(db: Tx | Sql, e: { userId?: string | null; origem?: string; entidade: string; entidadeId?: string | null; acao: string; antes?: unknown; depois?: unknown }) {
  const q = db as Sql;
  await q`INSERT INTO historico (usuario_id, origem, entidade, entidade_id, acao, antes, depois)
    VALUES (${e.userId ?? null}, ${e.origem ?? "painel"}, ${e.entidade}, ${e.entidadeId ?? null}, ${e.acao},
            ${e.antes == null ? null : q.json(e.antes as never)}, ${e.depois == null ? null : q.json(e.depois as never)})`;
}

type Linha = Record<string, any>;
const MESMA_EDICAO = "10 minutes";
/**
 * Edição de conteúdo com o valor de antes e o de depois, só dos campos que mudaram. Devolve quantos mudaram.
 * Quem edita salva a cada campo: as gravações seguidas da mesma pessoa viram uma linha só (o "antes" é o do começo).
 */
export async function auditMudanca(db: Tx | Sql, e: { userId: string; entidade: string; entidadeId: string; antes: Linha; depois: Linha; titulo?: string; acao?: string; juntar?: boolean }) {
  const q = db as Sql, ms = historico.mudancas(e.antes, e.depois);
  if (!ms.length) return 0;
  const de = Object.fromEntries(ms.map((m) => [m.campo, m.de])), para = Object.fromEntries(ms.map((m) => [m.campo, m.para]));
  if (e.juntar !== false && !e.acao) {
    const [u] = await q<Linha[]>`SELECT id, usuario_id, acao, antes, depois, criado_em > now() - ${MESMA_EDICAO}::interval AS recente FROM historico WHERE entidade = ${e.entidade} AND entidade_id = ${e.entidadeId} ORDER BY id DESC LIMIT 1`;
    if (u?.recente && u.acao === "editar" && u.usuario_id === e.userId && u.antes) {
      await q`UPDATE historico SET antes = ${q.json({ ...de, ...u.antes } as never)}, depois = ${q.json({ ...u.depois, ...para } as never)} WHERE id = ${u.id}`;
      return ms.length;
    }
  }
  await audit(db, { userId: e.userId, entidade: e.entidade, entidadeId: e.entidadeId, acao: e.acao ?? "editar", antes: de, depois: { ...para, ...(e.titulo ? { _titulo: e.titulo } : {}) } });
  return ms.length;
}
const ACAO: Record<string, string> = { criar: "Criou", editar: "Editou", restaurar: "Voltou a uma versão anterior", excluir: "Excluiu", aprovar: "Pôs no plano do cliente", "aula-nova": "Adicionou a aula", "aula-tirada": "Tirou a aula", "modulo-novo": "Criou o módulo", "modulo-apagado": "Apagou o módulo", ordem: "Mudou a ordem" };
/** Histórico pronto para a tela: quem, quando e o que mudou, em português. */
export async function historicoDe(alvos: { entidade: string; ids: string[] }[], limite = 100) {
  const linhas: Linha[] = [];
  for (const a of alvos) if (a.ids.length) linhas.push(...await sql<Linha[]>`SELECT h.id, h.entidade, h.entidade_id, h.acao, h.antes, h.depois, h.criado_em, u.nome AS quem FROM historico h LEFT JOIN usuarios u ON u.id = h.usuario_id
    WHERE h.entidade = ${a.entidade} AND h.entidade_id = ANY(${a.ids}) ORDER BY h.id DESC LIMIT ${limite}`);
  return linhas.sort((a, b) => Number(b.id) - Number(a.id)).slice(0, limite).map((h) => {
    const { _titulo, ...depois } = (h.depois ?? {}) as Linha, comAntes = !!h.antes;
    return { id: String(h.id), entidade: h.entidade as string, entidade_id: h.entidade_id as string, quem: (h.quem as string) ?? null, em: h.criado_em as string, titulo: (_titulo as string) ?? null,
      acao: ACAO[h.acao] ?? h.acao, mudou: comAntes ? historico.mudancas(h.antes, depois).map(historico.descreverMudanca) : [], restaura: comAntes && h.entidade === "treino" };
  });
}
