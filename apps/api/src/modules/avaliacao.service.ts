/**
 * Avaliações de 1 a 5: o cliente avalia a reunião e a aula; a equipe avalia as aulas. Até 4 estrelas pede comentário.
 * Só a gestão lê (Central de entrega › Avaliações). Nota até 3 avisa a gestão no sininho na hora.
 */
import { SEM_HISTORICO } from "./historico.service.ts";
import { avaliacao as A, tiposUsuario as TU } from "@place2u/domain";
import { sql } from "../db.ts";
import { CONTRATO_DO_EVENTO } from "./encontros.sql.ts";
import { AppError, notFound } from "../lib/http.ts";
import type { Quem } from "./video.service.ts";

type Row = Record<string, any>;
export type FonteAvaliacao = "reuniao" | "aula";
const doCliente = (id: string | null) => (id ? sql`cliente_id = ${id}` : sql`cliente_id IS NULL`);
/** reunião que já aconteceu (registrada como realizada ou cujo horário passou sem cancelamento nem falta) */
const ACONTECEU = sql`ev.tipo IN ('reuniao_cliente','encontro_consultoria','assessoria') AND (ev.status = 'realizado' OR (ev.status = 'marcado' AND ev.fim < now()))`;

export async function minhaAvaliacao(clienteId: string | null, q: Quem, fonte: FonteAvaliacao, refId: string) {
  const [r] = await sql<Row[]>`SELECT nota, comentario FROM avaliacoes WHERE fonte = ${fonte} AND ref_id = ${refId} AND quem = ${q.quem} AND ${doCliente(clienteId)}`;
  return r ? { nota: r.nota as number, comentario: r.comentario as string | null } : null;
}

/** nota baixa: a gestão sabe na hora, pelo sininho (e quem mais cuida do cliente, se informado) */
export async function avisarNotaBaixa(titulo: string, texto: string, link: string, tambem: (string | null)[] = []) {
  const gestao = (await sql<Row[]>`SELECT e.id, e.cargo, u.papel, u.tipo_uso FROM especialistas e JOIN usuarios u ON u.id = e.usuario_id WHERE e.ativo AND u.ativo AND u.papel IN ('admin','head')`)
    .filter((p) => ["diretoria", "head", "head_cs", "head_canais"].includes(TU.tipoDoUsuario(p as never))).map((p) => p.id as string);
  const quem = [...new Set([...gestao, ...tambem.filter((x): x is string => !!x)])];
  if (quem.length) await sql`INSERT INTO notificacoes (especialista_id, tipo, titulo, texto, link) SELECT unnest(${quem}::uuid[]), 'avaliacao_baixa', ${titulo.slice(0, 200)}, ${texto.slice(0, 1000)}, ${link}`;
}

/** quem chama já conferiu o acesso à aula; a reunião é conferida aqui */
export async function avaliar(clienteId: string | null, q: Quem, b: { fonte: FonteAvaliacao; ref_id: string; nota: number; comentario?: string | null }) {
  if (!A.podeEnviar(b.nota, b.comentario)) throw new AppError(422, "Conte em uma frase o que faltou: com até 4 estrelas o comentário é obrigatório.");
  let sobre = "", link = "/gestao?aba=avaliacoes";
  if (b.fonte === "reuniao") {
    const [ev] = await sql<Row[]>`SELECT ev.id, e.nome FROM eventos ev JOIN contratos k ON k.id = ${CONTRATO_DO_EVENTO} JOIN especialistas e ON e.id = ev.especialista_id WHERE ev.id = ${b.ref_id} AND k.cliente_id = ${clienteId} AND ${ACONTECEU}`;
    if (!ev) throw notFound("Esta reunião ainda não aconteceu.");
    sobre = `reunião com ${ev.nome}`;
  } else {
    const [a] = await sql<Row[]>`SELECT t.titulo FROM curso_aulas a JOIN treinos t ON t.id = a.treino_id WHERE a.id = ${b.ref_id}`;
    if (!a) throw notFound("Aula não encontrada.");
    sobre = `aula ${a.titulo}`;
  }
  const antes = await minhaAvaliacao(clienteId, q, b.fonte, b.ref_id);
  const comentario = b.comentario?.trim() || null;
  await sql`INSERT INTO avaliacoes ${sql({ fonte: b.fonte, ref_id: b.ref_id, quem: q.quem, usuario_id: q.usuario_id, cliente_id: clienteId, nome: q.nome, nota: b.nota, comentario })}
    ON CONFLICT (fonte, ref_id, quem, coalesce(cliente_id, '00000000-0000-0000-0000-000000000000'::uuid)) DO UPDATE SET nota = EXCLUDED.nota, comentario = EXCLUDED.comentario, nome = EXCLUDED.nome, atualizado_em = now()`;
  if (clienteId && A.ehAlerta(b.nota) && !(antes && A.ehAlerta(antes.nota))) {
    const [cl] = await sql<Row[]>`SELECT coalesce(empresa, nome) AS nome FROM clientes WHERE id = ${clienteId}`;
    await avisarNotaBaixa(`${cl?.nome ?? "Cliente"} deu ${b.nota} de 5`, `${sobre}: ${comentario ?? ""}`, link);
  }
  return { nota: b.nota, comentario };
}

/** a reunião mais recente que ainda não tem nota desta pessoa: toda reunião pede a sua, por alguns dias */
export async function reuniaoParaAvaliar(clienteId: string, q: Quem) {
  const [ev] = await sql<Row[]>`SELECT ev.id, ev.inicio, e.nome AS consultor FROM eventos ev JOIN contratos k ON k.id = ${CONTRATO_DO_EVENTO} JOIN especialistas e ON e.id = ev.especialista_id
    WHERE k.cliente_id = ${clienteId} AND ${ACONTECEU} AND ${SEM_HISTORICO} AND ev.inicio > now() - make_interval(days => ${A.DIAS_PARA_PEDIR})
      AND NOT EXISTS (SELECT 1 FROM avaliacoes a WHERE a.fonte = 'reuniao' AND a.ref_id = ev.id AND a.quem = ${q.quem} AND a.cliente_id = ${clienteId}) ORDER BY ev.inicio DESC LIMIT 1`;
  return ev ? { id: ev.id as string, inicio: ev.inicio, consultor: ev.consultor as string } : null;
}

export async function listarAvaliacoes(desde: string) {
  const items = await sql<Row[]>`SELECT a.id, a.fonte, a.ref_id, a.nota, a.comentario, a.atualizado_em, a.cliente_id, a.nome AS pessoa, coalesce(cl.empresa, cl.nome) AS cliente,
      ev.inicio AS reuniao_em, e.nome AS consultor, t.titulo AS aula, cu.titulo AS curso
    FROM avaliacoes a LEFT JOIN clientes cl ON cl.id = a.cliente_id LEFT JOIN eventos ev ON a.fonte = 'reuniao' AND ev.id = a.ref_id LEFT JOIN especialistas e ON e.id = ev.especialista_id
      LEFT JOIN curso_aulas ca ON a.fonte = 'aula' AND ca.id = a.ref_id LEFT JOIN treinos t ON t.id = ca.treino_id LEFT JOIN curso_modulos m ON m.id = ca.modulo_id LEFT JOIN cursos cu ON cu.id = m.curso_id
    WHERE a.atualizado_em >= ${desde} ORDER BY a.atualizado_em DESC LIMIT 500`;
  const notas = (f: FonteAvaliacao) => items.filter((x) => x.fonte === f).map((x) => Number(x.nota));
  return { items, reuniao: { media: A.media(notas("reuniao")), total: notas("reuniao").length }, aula: { media: A.media(notas("aula")), total: notas("aula").length } };
}
