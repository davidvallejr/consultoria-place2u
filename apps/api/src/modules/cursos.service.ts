/** Cursos do lado do cliente: quais ele vê (publicado + incluso no contrato ativo ou liberado avulso) e o progresso dele. */
import { clienteVeConteudo, podeVerCurso, progressoCurso } from "@place2u/domain";
import { sql } from "../db.ts";
import { notFound } from "../lib/http.ts";
import { emitirCertificadoCurso } from "./jornada.service.ts";

type Row = Record<string, any>;
async function aulasDe(cursoIds: string[]) {
  return cursoIds.length ? sql<Row[]>`SELECT a.id, a.treino_id, a.modulo_id, m.curso_id, t.titulo, t.tipo FROM curso_aulas a JOIN curso_modulos m ON m.id = a.modulo_id JOIN treinos t ON t.id = a.treino_id
    WHERE m.curso_id = ANY(${cursoIds}) ORDER BY m.ordem, a.ordem` : [];
}
export async function cursosDoCliente(clienteId: string, contratoAtivo: boolean) {
  const todos = await sql<Row[]>`SELECT k.id, k.titulo, k.descricao, k.capa_url, k.capa_vertical_url, k.secao, k.publicado, k.incluso_no_contrato, k.publicos, k.produtos, EXISTS (SELECT 1 FROM curso_acessos x WHERE x.curso_id = k.id AND x.cliente_id = ${clienteId}) AS avulso,
    EXISTS (SELECT 1 FROM jornada_itens j JOIN curso_aulas a ON a.id = j.aula_id JOIN curso_modulos m ON m.id = a.modulo_id JOIN contratos kk ON kk.id = j.contrato_id WHERE m.curso_id = k.id AND kk.cliente_id = ${clienteId}) AS fixado
    FROM cursos k ORDER BY k.ordem, k.criado_em`;
  // aula fixada pelo consultor na jornada do cliente libera o curso dela para ele (mesmo em rascunho ou fora do contrato)
  const [cl] = await sql<Row[]>`SELECT produtos FROM clientes WHERE id = ${clienteId}`;
  const vis = todos.filter((k) => k.fixado || (podeVerCurso(k as never, { contrato_ativo: contratoAtivo, avulso: k.avulso }) && (k.avulso || clienteVeConteudo(k, cl?.produtos))));
  const aulas = await aulasDe(vis.map((k) => k.id));
  const feitas = (await sql<Row[]>`SELECT aula_id FROM curso_progresso WHERE cliente_id = ${clienteId}`).map((r) => r.aula_id as string);
  return vis.map(({ publicado, incluso_no_contrato, avulso, fixado, publicos, produtos, ...k }) => ({ ...k, progresso: progressoCurso(aulas.filter((a) => a.curso_id === k.id).map((a) => a.id), feitas) }));
}
export async function cursoDoCliente(clienteId: string, contratoAtivo: boolean, cursoId: string) {
  const [k] = await sql<Row[]>`SELECT k.*, EXISTS (SELECT 1 FROM curso_acessos x WHERE x.curso_id = k.id AND x.cliente_id = ${clienteId}) AS avulso, EXISTS (SELECT 1 FROM jornada_itens j JOIN curso_aulas a ON a.id = j.aula_id JOIN curso_modulos m ON m.id = a.modulo_id JOIN contratos kk ON kk.id = j.contrato_id WHERE m.curso_id = k.id AND kk.cliente_id = ${clienteId}) AS fixado FROM cursos k WHERE k.id = ${cursoId}`;
  const [cl] = k ? await sql<Row[]>`SELECT produtos FROM clientes WHERE id = ${clienteId}` : [];
  if (!k || !(k.fixado || (podeVerCurso(k as never, { contrato_ativo: contratoAtivo, avulso: k.avulso }) && (k.avulso || clienteVeConteudo(k, cl?.produtos))))) throw notFound("Curso não disponível.");
  const modulos = await sql<Row[]>`SELECT id, titulo FROM curso_modulos WHERE curso_id = ${k.id} ORDER BY ordem, titulo`;
  const aulas = await aulasDe([k.id]);
  const feitas = new Set((await sql<Row[]>`SELECT aula_id FROM curso_progresso WHERE cliente_id = ${clienteId} AND aula_id = ANY(${aulas.map((a) => a.id)})`).map((r) => r.aula_id as string));
  const [cert] = await sql<Row[]>`SELECT codigo FROM certificados WHERE tipo = 'curso' AND curso_id = ${k.id} AND cliente_id = ${clienteId}`;
  return { id: k.id, titulo: k.titulo, descricao: k.descricao, capa_url: k.capa_url, progresso: progressoCurso(aulas.map((a) => a.id), feitas), certificado: (cert?.codigo as string) ?? null,
    modulos: modulos.map((m) => ({ ...m, aulas: aulas.filter((a) => a.modulo_id === m.id).map((a) => ({ id: a.id, titulo: a.titulo, tipo: a.tipo, concluida: feitas.has(a.id) })) })) };
}
/** Conteúdo da aula (só se o curso dela está liberado para o cliente). */
export async function aulaDoCliente(clienteId: string, contratoAtivo: boolean, aulaId: string) {
  const [a] = await sql<Row[]>`SELECT a.id, m.curso_id, t.titulo, t.descricao, t.blocos, t.passos, t.midias, t.tipo FROM curso_aulas a JOIN curso_modulos m ON m.id = a.modulo_id JOIN treinos t ON t.id = a.treino_id WHERE a.id = ${aulaId}`;
  if (!a) throw notFound("Aula não encontrada.");
  await cursoDoCliente(clienteId, contratoAtivo, a.curso_id); // lança se não tem acesso
  const [p] = await sql<Row[]>`SELECT concluida_em FROM curso_progresso WHERE cliente_id = ${clienteId} AND aula_id = ${a.id}`;
  // transcrição fica para a equipe; o aluno vê vídeo, capa e passo a passo
  const blocos = ((a.blocos ?? []) as Row[]).map(({ transcricao, ...b }) => b);
  return { ...a, blocos, concluida_em: p?.concluida_em ?? null };
}
/** concluir a última aula emite o certificado do curso (devolve o código; desmarcar uma aula não o tira) */
export async function concluirAula(clienteId: string, contratoAtivo: boolean, aulaId: string, feita: boolean): Promise<string | null> {
  const a = await aulaDoCliente(clienteId, contratoAtivo, aulaId);
  if (!feita) { await sql`DELETE FROM curso_progresso WHERE cliente_id = ${clienteId} AND aula_id = ${aulaId}`; return null; }
  await sql`INSERT INTO curso_progresso (cliente_id, aula_id) VALUES (${clienteId}, ${aulaId}) ON CONFLICT DO NOTHING`;
  return emitirCertificadoCurso((a as Row).curso_id, { cliente_id: clienteId });
}
