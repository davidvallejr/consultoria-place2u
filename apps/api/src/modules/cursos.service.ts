/** Cursos do lado do cliente: quais ele vê (publicado + incluso no contrato ativo ou liberado avulso) e o progresso dele. */
import { clienteVeConteudo, ondeParou, podeVerCurso, progressoCurso } from "@place2u/domain";
import { sql } from "../db.ts";
import { notFound } from "../lib/http.ts";
import { emitirCertificadoCurso } from "./jornada.service.ts";

type Row = Record<string, any>;
/** etapas da jornada que o cliente já abriu (null = sem trava: só a regra do contrato vale) */
export type Etapas = { liberadas: string[]; proxima: { id: string; label: string; faltam: number } | null } | null;
const COMECOU = (clienteId: string) => sql`EXISTS (SELECT 1 FROM curso_progresso cp JOIN curso_aulas a ON a.id = cp.aula_id JOIN curso_modulos m ON m.id = a.modulo_id WHERE m.curso_id = k.id AND cp.cliente_id = ${clienteId}) AS comecado`;
/** curso incluso no contrato espera a etapa dele abrir. Avulso, fixado pelo consultor ou já começado continua aberto. */
const etapaAberta = (k: Row, etapas: Etapas) => !etapas || k.avulso || k.comecado || etapas.liberadas.includes((k.etapa as string | null) ?? "kickoff");
export async function aulasDe(cursoIds: string[]) {
  return cursoIds.length ? sql<Row[]>`SELECT a.id, a.treino_id, a.modulo_id, m.curso_id, t.titulo, t.tipo, t.chave FROM curso_aulas a JOIN curso_modulos m ON m.id = a.modulo_id JOIN treinos t ON t.id = a.treino_id
    WHERE m.curso_id = ANY(${cursoIds}) ORDER BY m.ordem, a.ordem` : [];
}
/** a mesma aula pode estar em mais de um curso: na prateleira ela entra uma vez */
export function prateleira(aulas: Row[], cursos: Row[], feitas: Set<string>, quais: (a: Row) => boolean) {
  const ja = new Set<string>();
  return aulas.filter((a) => quais(a) && !ja.has(a.treino_id) && ja.add(a.treino_id)).map((a) => ({ aula_id: a.id as string, curso_id: a.curso_id as string, titulo: a.titulo as string, curso: (cursos.find((k) => k.id === a.curso_id)?.titulo ?? "") as string, concluida: feitas.has(a.id) }));
}
/** cursos da biblioteca, se já começou cada um e onde a pessoa parou */
export function comContinuar<K extends Row>(cursos: K[], aulas: Row[], feitas: Set<string>, mexidas: Row[]) {
  const vistas = new Set(mexidas.map((m) => m.id as string)), a = ondeParou(aulas as { id: string; curso_id: string; titulo: string }[], feitas, mexidas.find((m) => aulas.some((x) => x.id === m.id))?.id ?? null);
  return { items: cursos.map((k) => ({ ...k, comecou: aulas.some((x) => x.curso_id === k.id && vistas.has(x.id)) })),
    continuar: a ? { curso_id: a.curso_id, aula_id: a.id, titulo: a.titulo, curso: cursos.find((k) => k.id === a.curso_id)?.titulo as string, posicao_s: feitas.has(a.id) ? 0 : Number(mexidas.find((m) => m.id === a.id)?.posicao_s ?? 0) } : null };
}
export async function cursosDoCliente(clienteId: string, contratoAtivo: boolean, quem: string, etapas: Etapas = null) {
  const todos = await sql<Row[]>`SELECT k.id, k.titulo, k.descricao, k.capa_url, k.capa_vertical_url, k.secao, k.publicado, k.incluso_no_contrato, k.publicos, k.produtos, k.etapa, ${COMECOU(clienteId)}, EXISTS (SELECT 1 FROM curso_acessos x WHERE x.curso_id = k.id AND x.cliente_id = ${clienteId}) AS avulso,
    EXISTS (SELECT 1 FROM jornada_itens j JOIN curso_aulas a ON a.id = j.aula_id JOIN curso_modulos m ON m.id = a.modulo_id JOIN contratos kk ON kk.id = j.contrato_id WHERE m.curso_id = k.id AND kk.cliente_id = ${clienteId}) AS fixado
    FROM cursos k ORDER BY k.ordem, k.criado_em`;
  // aula fixada pelo consultor na jornada do cliente libera o curso dela para ele (mesmo em rascunho ou fora do contrato)
  const [cl] = await sql<Row[]>`SELECT produtos FROM clientes WHERE id = ${clienteId}`;
  const doContrato = todos.filter((k) => k.fixado || (podeVerCurso(k as never, { contrato_ativo: contratoAtivo, avulso: k.avulso }) && (k.avulso || clienteVeConteudo(k, cl?.produtos))));
  const vis = doContrato.filter((k) => k.fixado || etapaAberta(k, etapas)), esperando = doContrato.length - vis.length;
  const aulas = await aulasDe(vis.map((k) => k.id));
  const feitas = (await sql<Row[]>`SELECT aula_id FROM curso_progresso WHERE cliente_id = ${clienteId}`).map((r) => r.aula_id as string);
  // aulas mexidas, da mais recente para a mais antiga: vídeo aberto por esta pessoa ou aula concluída
  const mexidas = await sql<Row[]>`SELECT id, max(em) AS em, max(posicao_s) AS posicao_s FROM (SELECT ref_id AS id, ultimo_em AS em, posicao_s FROM video_views WHERE fonte = 'aula' AND cliente_id = ${clienteId} AND quem = ${quem}
    UNION ALL SELECT aula_id, concluida_em, 0 FROM curso_progresso WHERE cliente_id = ${clienteId}) x GROUP BY id ORDER BY em DESC LIMIT 400`;
  const { trilhaDe } = await import("./trilha-aulas.service.ts");
  return { trilha: await trilhaDe(clienteId, vis, aulas, new Set(feitas)), chaves: prateleira(aulas, vis, new Set(feitas), (a) => a.chave), proximos: esperando && etapas?.proxima ? { ...etapas.proxima, cursos: esperando } : null, ...comContinuar(vis.map(({ publicado, incluso_no_contrato, avulso, fixado, publicos, produtos, etapa, comecado, ...k }) => ({ ...k, progresso: progressoCurso(aulas.filter((a) => a.curso_id === k.id).map((a) => a.id), feitas) })), aulas, new Set(feitas), mexidas) };
}
export async function cursoDoCliente(clienteId: string, contratoAtivo: boolean, cursoId: string, etapas: Etapas = null) {
  const [k] = await sql<Row[]>`SELECT k.*, ${COMECOU(clienteId)}, EXISTS (SELECT 1 FROM curso_acessos x WHERE x.curso_id = k.id AND x.cliente_id = ${clienteId}) AS avulso, EXISTS (SELECT 1 FROM jornada_itens j JOIN curso_aulas a ON a.id = j.aula_id JOIN curso_modulos m ON m.id = a.modulo_id JOIN contratos kk ON kk.id = j.contrato_id WHERE m.curso_id = k.id AND kk.cliente_id = ${clienteId}) AS fixado FROM cursos k WHERE k.id = ${cursoId}`;
  const [cl] = k ? await sql<Row[]>`SELECT produtos FROM clientes WHERE id = ${clienteId}` : [];
  if (!k || !(k.fixado || (podeVerCurso(k as never, { contrato_ativo: contratoAtivo, avulso: k.avulso }) && (k.avulso || clienteVeConteudo(k, cl?.produtos)) && etapaAberta(k, etapas)))) throw notFound("Curso não disponível.");
  const modulos = await sql<Row[]>`SELECT id, titulo FROM curso_modulos WHERE curso_id = ${k.id} ORDER BY ordem, titulo`;
  const aulas = await aulasDe([k.id]);
  const feitas = new Set((await sql<Row[]>`SELECT aula_id FROM curso_progresso WHERE cliente_id = ${clienteId} AND aula_id = ANY(${aulas.map((a) => a.id)})`).map((r) => r.aula_id as string));
  const [cert] = await sql<Row[]>`SELECT codigo FROM certificados WHERE tipo = 'curso' AND curso_id = ${k.id} AND cliente_id = ${clienteId}`;
  return { id: k.id, titulo: k.titulo, descricao: k.descricao, capa_url: k.capa_url, progresso: progressoCurso(aulas.map((a) => a.id), feitas), certificado: (cert?.codigo as string) ?? null,
    modulos: modulos.map((m) => ({ ...m, aulas: aulas.filter((a) => a.modulo_id === m.id).map((a) => ({ id: a.id, titulo: a.titulo, tipo: a.tipo, chave: a.chave, concluida: feitas.has(a.id) })) })) };
}
/** Conteúdo da aula (só se o curso dela está liberado para o cliente). */
export async function aulaDoCliente(clienteId: string, contratoAtivo: boolean, aulaId: string, etapas: Etapas = null) {
  const [a] = await sql<Row[]>`SELECT a.id, m.curso_id, t.titulo, t.descricao, t.blocos, t.passos, t.midias, t.tipo FROM curso_aulas a JOIN curso_modulos m ON m.id = a.modulo_id JOIN treinos t ON t.id = a.treino_id WHERE a.id = ${aulaId}`;
  if (!a) throw notFound("Aula não encontrada.");
  await cursoDoCliente(clienteId, contratoAtivo, a.curso_id, etapas); // lança se não tem acesso
  const [p] = await sql<Row[]>`SELECT concluida_em FROM curso_progresso WHERE cliente_id = ${clienteId} AND aula_id = ${a.id}`;
  // transcrição fica para a equipe; o aluno vê vídeo, capa e passo a passo
  const blocos = ((a.blocos ?? []) as Row[]).map(({ transcricao, ...b }) => b);
  return { ...a, blocos, concluida_em: p?.concluida_em ?? null };
}
/** concluir a última aula emite o certificado do curso (devolve o código; desmarcar uma aula não o tira) */
export async function concluirAula(clienteId: string, contratoAtivo: boolean, aulaId: string, feita: boolean, etapas: Etapas = null): Promise<string | null> {
  const a = await aulaDoCliente(clienteId, contratoAtivo, aulaId, etapas);
  if (!feita) { await sql`DELETE FROM curso_progresso WHERE cliente_id = ${clienteId} AND aula_id = ${aulaId}`; return null; }
  await sql`INSERT INTO curso_progresso (cliente_id, aula_id) VALUES (${clienteId}, ${aulaId}) ON CONFLICT DO NOTHING`;
  return emitirCertificadoCurso((a as Row).curso_id, { cliente_id: clienteId });
}
