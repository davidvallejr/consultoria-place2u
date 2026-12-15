/** DNA Estratégico: lê os critérios aprovados para as IAs e cuida da proposta → aprovação. Regras em domain/dna.ts. */
import { dna as D } from "@place2u/domain";
import { sql } from "../db.ts";
import { AppError } from "../lib/http.ts";
import { audit } from "../lib/audit.ts";

export interface Pessoa { id: string; nome: string }
export interface Novo { secao: D.Secao; titulo: string; texto: string; motivo?: string | null; onde: D.IA[]; causa?: D.Causa | null; substitui?: string | null }

/** o prompt de uma IA com os critérios dela no fim. Se a leitura falhar, a IA segue com o prompt de sempre. */
export async function comDNA(system: string, ia: D.IA): Promise<string> {
  const itens = await sql<{ titulo: string; texto: string }[]>`SELECT titulo, texto FROM dna_criterios WHERE status = 'aprovado' AND ${ia} = ANY(onde) ORDER BY decidido_em, id`
    .catch((e) => { console.error("[dna]", (e as Error).message); return []; });
  return system + D.blocoDNA(itens);
}
/** as ações que a diretoria aprovou para cada causa */
export const regrasPorCausa = () => sql<D.Regra[]>`SELECT causa, titulo, texto FROM dna_criterios WHERE status = 'aprovado' AND causa IS NOT NULL`;

export const listar = () => sql<D.Criterio[]>`SELECT id, secao, titulo, texto, motivo, onde, causa, status, substitui, por_nome, criado_em, decidido_nome, decidido_em FROM dna_criterios ORDER BY criado_em DESC, id LIMIT 1000`;
/** quantas vezes a equipe concordou com a decisão sugerida, por causa */
export const placar = () => sql<{ causa: D.Causa; certas: number; total: number }[]>`SELECT causa, count(*) FILTER (WHERE certa)::int AS certas, count(*)::int AS total FROM dna_avaliacoes GROUP BY causa ORDER BY total DESC`;

export async function propor(n: Novo, por: Pessoa): Promise<string> {
  const [r] = await sql<{ id: string }[]>`INSERT INTO dna_criterios (secao, titulo, texto, motivo, onde, causa, substitui, por, por_nome)
    VALUES (${n.secao}, ${n.titulo}, ${n.texto}, ${n.motivo || null}, ${n.onde}, ${n.causa ?? null}, ${n.substitui ?? null}, ${por.id}, ${por.nome}) RETURNING id`;
  await audit(sql, { userId: por.id, entidade: "dna", entidadeId: r!.id, acao: "propor", depois: n });
  return r!.id;
}
/** aprovar arquiva a versão que ela substitui e a regra que valia para a mesma causa */
export async function decidir(id: string, aprovar: boolean, por: Pessoa) {
  await sql.begin(async (tx) => {
    await tx`SELECT pg_advisory_xact_lock(hashtext('dna_criterios'))`; // duas aprovações ao mesmo tempo: uma de cada vez
    const [c] = await tx<D.Criterio[]>`SELECT * FROM dna_criterios WHERE id = ${id} FOR UPDATE`;
    if (!c) throw new AppError(404, "Critério não encontrado.");
    if (c.status !== "proposta") throw new AppError(409, "Alguém já decidiu este critério. Atualize a página.");
    if (aprovar) await tx`UPDATE dna_criterios SET status = 'arquivado' WHERE status = 'aprovado' AND (id = ${c.substitui} OR causa = ${c.causa})`;
    await tx`UPDATE dna_criterios SET status = ${aprovar ? "aprovado" : "recusado"}, decidido_nome = ${por.nome}, decidido_em = now() WHERE id = ${id}`;
    await audit(tx, { userId: por.id, entidade: "dna", entidadeId: id, acao: aprovar ? "aprovar" : "recusar" });
  });
}
/** tira de uso na hora: a próxima chamada das IAs já sai sem ele */
export async function arquivar(id: string, por: Pessoa) {
  const [r] = await sql`UPDATE dna_criterios SET status = 'arquivado' WHERE id = ${id} AND status = 'aprovado' RETURNING id`;
  if (!r) throw new AppError(409, "Este critério não está valendo.");
  await audit(sql, { userId: por.id, entidade: "dna", entidadeId: id, acao: "arquivar" });
}
/** a equipe diz se a decisão serviu. Quando não serviu, a correção vira proposta: só a diretoria transforma em regra. */
export async function avaliar(clienteId: string, d: D.Decisao, b: { certa: boolean; faria?: string | null; motivo?: string | null }, por: Pessoa) {
  const criterio = b.certa ? null : await propor({ secao: "decisao", titulo: `Quando: ${D.CAUSAS[d.causa]}`, texto: b.faria!, motivo: b.motivo, onde: [], causa: d.causa }, por);
  await sql`INSERT INTO dna_avaliacoes (cliente_id, causa, decisao, certa, criterio_id, por, por_nome) VALUES (${clienteId}, ${d.causa}, ${sql.json(d as never)}, ${b.certa}, ${criterio}, ${por.id}, ${por.nome})`;
}
