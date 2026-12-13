/**
 * Trilha de provas do plano do cliente: cada orientação, envio no WhatsApp, visualização, marcação e revisão no encontro
 * vira um elo append-only encadeado por hash (mesma corrente do contrato assinado: `encadearEvento`/`conferirCorrente`).
 * Serve para o cliente ver o que gerou resultado e, se preciso, para o jurídico provar o que foi orientado e não executado.
 */
import { contrato as C } from "@place2u/domain";
import { sql } from "../db.ts";
import type { Viewer } from "../lib/auth.ts";

type Row = Record<string, any>;
export type TipoRegistro = "criada" | "conteudo" | "orientacao_enviada" | "vista" | "passo" | "concluida" | "reaberta" | "revisada" | "video_assistido" | "video_incompleto" | "editada" | "excluida" | "restaurada";
export interface Autor { tipo: "consultor" | "cliente" | "sistema"; nome: string | null }
export const autorDe = (v: Viewer | null | undefined): Autor => (v ? { tipo: v.papel === "cliente" ? "cliente" : "consultor", nome: v.nome } : { tipo: "sistema", nome: null });

/** Hash do conteúdo da página (o que o cliente recebeu como orientação naquele momento). */
export const hashConteudo = (t: Row) => C.sha256Hex(C.jsonCanonico({ titulo: t.titulo, descricao: t.descricao ?? null, blocos: t.blocos ?? [], passos: (t.passos ?? []).map((p: Row) => p.texto) }));

/** Acrescenta um elo na corrente do contrato da tarefa. `dados` entra no hash (junto com tarefa e título no momento). */
export async function registrar(tarefaId: string, tipo: TipoRegistro, por: Autor, dados: Row = {}, eventoId: string | null = null, o: { umPorDia?: boolean } = {}) {
  const [t] = await sql<Row[]>`SELECT id, contrato_id, titulo FROM tarefas WHERE id = ${tarefaId}`;
  if (!t) return null;
  return sql.begin(async (tx) => {
    await tx`SELECT pg_advisory_xact_lock(hashtext(${"tarefa-reg:" + t.contrato_id}))`;
    // "vista": um por tarefa por dia (checado dentro do lock: duas aberturas ao mesmo tempo não duplicam)
    if (o.umPorDia) { const [ja] = await tx`SELECT 1 FROM tarefa_registros WHERE tarefa_id = ${t.id} AND tipo = ${tipo} AND (em::timestamptz AT TIME ZONE 'America/Sao_Paulo')::date = (now() AT TIME ZONE 'America/Sao_Paulo')::date LIMIT 1`; if (ja) return null; }
    const [ult] = await tx<Row[]>`SELECT seq, tipo, em, dados, hash_anterior, hash FROM tarefa_registros WHERE contrato_id = ${t.contrato_id} ORDER BY seq DESC LIMIT 1`;
    const ev = C.encadearEvento((ult as C.EventoAuditoria) ?? null, { tipo, em: new Date().toISOString(), dados: { tarefa_id: t.id, titulo: t.titulo, por: por.tipo, por_nome: por.nome, evento_id: eventoId, ...dados } });
    await tx`INSERT INTO tarefa_registros (contrato_id, tarefa_id, seq, tipo, por_tipo, por_nome, evento_id, em, dados, hash_anterior, hash)
      VALUES (${t.contrato_id}, ${t.id}, ${ev.seq}, ${ev.tipo}, ${por.tipo}, ${por.nome}, ${eventoId}, ${ev.em}, ${tx.json(ev.dados as never)}, ${ev.hash_anterior}, ${ev.hash})`;
    return ev;
  });
}
/** Registra sem derrubar a ação principal (prova é importante, mas um erro aqui não pode impedir o cliente de marcar o passo). */
export const registrarSemFalhar = (...a: Parameters<typeof registrar>) => registrar(...a).catch((e) => console.error("[provas]", (e as Error).message));

export const registrosDaTarefa = (tarefaId: string) => sql<Row[]>`SELECT seq, tipo, por_tipo, por_nome, evento_id, em, dados, hash FROM tarefa_registros WHERE tarefa_id = ${tarefaId} ORDER BY seq`;

/** Corrente inteira do contrato conferida elo a elo. */
export async function conferirContrato(contratoId: string) {
  const evs = await sql<Row[]>`SELECT seq, tipo, em, dados, hash_anterior, hash FROM tarefa_registros WHERE contrato_id = ${contratoId} ORDER BY seq`;
  const r = C.conferirCorrente(evs as unknown as C.EventoAuditoria[]);
  return { integra: r.ok, quebra_no_elo: r.quebra, elos: evs.length, hash_final: evs.at(-1)?.hash ?? null };
}

/**
 * Relatório do plano: o que foi orientado e entregue no período, por tarefa (com checklist, última revisão no encontro e
 * orientações enviadas). `completo` (dossiê) traz a trilha de cada tarefa e a conferência da corrente.
 */
export async function relatorio(contratoId: string, o: { de?: string; ate?: string; completo?: boolean } = {}) {
  const de = o.de ?? "1900-01-01", ate = o.ate ?? "2999-12-31";
  const tarefas = await sql<Row[]>`SELECT t.id, t.titulo, t.descricao, t.responsavel, t.prazo, t.status, t.andamento, t.concluida_em, t.criado_em, t.passos, t.blocos, t.frente, t.prioridade, t.evento_id
    FROM tarefas t WHERE t.contrato_id = ${contratoId} AND t.status <> 'cancelada' AND t.criado_em::date <= ${ate}::date AND (t.status = 'aberta' OR coalesce(t.concluida_em, t.criado_em)::date >= ${de}::date)
    ORDER BY t.criado_em`;
  const regs = tarefas.length ? await sql<Row[]>`SELECT tarefa_id, seq, tipo, por_tipo, por_nome, evento_id, em, dados, hash FROM tarefa_registros WHERE tarefa_id = ANY(${tarefas.map((t) => t.id)}) ORDER BY seq` : [];
  const itens = tarefas.map((t) => {
    const rs = regs.filter((r) => r.tarefa_id === t.id);
    const passos = (t.passos ?? []) as { feito: boolean }[];
    const rev = rs.filter((r) => r.tipo === "revisada").at(-1);
    return {
      id: t.id, titulo: t.titulo, responsavel: t.responsavel, frente: t.frente, prazo: t.prazo, status: t.status, andamento: t.andamento, criado_em: t.criado_em, concluida_em: t.concluida_em,
      checklist: { feitos: passos.filter((p) => p.feito).length, total: passos.length },
      orientacoes: rs.filter((r) => r.tipo === "orientacao_enviada").map((r) => ({ em: r.em, simulado: !!r.dados.simulado })),
      vista_em: rs.find((r) => r.tipo === "vista")?.em ?? null,
      ultima_revisao: rev ? { em: rev.em, resultado: rev.dados.resultado, observacao: rev.dados.observacao ?? null, por: rev.por_nome } : null,
      ...(o.completo ? { trilha: rs.map(({ tarefa_id, ...r }) => r), hash_conteudo: hashConteudo(t) } : {}),
    };
  });
  const cli = itens.filter((i) => i.responsavel === "cliente");
  const nossos = itens.filter((i) => i.responsavel !== "cliente");
  const resumo = {
    cliente: { total: cli.length, feitas: cli.filter((i) => i.status === "feita").length, atrasadas: cli.filter((i) => i.status === "aberta" && i.prazo && String(i.prazo).slice(0, 10) < new Date().toISOString().slice(0, 10)).length, nao_feitas_revisadas: cli.filter((i) => i.ultima_revisao && i.ultima_revisao.resultado !== "feito").length },
    place2u: { total: nossos.length, feitas: nossos.filter((i) => i.status === "feita").length },
    orientacoes_enviadas: itens.reduce((n, i) => n + i.orientacoes.length, 0),
  };
  return { periodo: { de: o.de ?? null, ate: o.ate ?? null }, resumo, itens, ...(o.completo ? { corrente: await conferirContrato(contratoId) } : {}) };
}
