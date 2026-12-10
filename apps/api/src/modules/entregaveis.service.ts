/**
 * Checklist de entregáveis do contrato (PR-02): feito/combinado de cada item no mês e no contrato, aviso de fim de mês
 * e pendências que travam a renovação. Feito = entregas registradas + tarefas concluídas com o mesmo título
 * (as tarefas que já nascem de entregaveis_padrao contam sozinhas). Reuniões contam pela agenda.
 */
import { entregaveis as E, todaySP } from "@place2u/domain";
import { sql } from "../db.ts";

type Row = Record<string, any>;
const fimDoMesPassado = (hoje: string) => new Date(Date.UTC(Number(hoje.slice(0, 4)), Number(hoje.slice(5, 7)) - 1, 0)).toISOString().slice(0, 10);
const TIPOS_REUNIAO = sql`('reuniao_cliente','encontro_consultoria','assessoria')`;

/** Linhas de entregaveis_padrao → itens da lista (uma vez por contrato; reunião fica de fora). */
export async function lerEntregaveisDoContrato(k: Row, tx: (s: TemplateStringsArray, ...v: any[]) => Promise<unknown> = sql) {
  if (k.entregaveis_lidos_em) return;
  const linhas: string[] = Array.isArray(k.entregaveis_padrao) ? k.entregaveis_padrao.map(String) : [];
  let ordem = 0;
  for (const l of linhas) {
    const e = E.lerEntregavel(l);
    if (!E.ehReuniao(e.titulo)) await tx`INSERT INTO contrato_entregaveis (contrato_id, titulo, quantidade, periodo, ordem) VALUES (${k.id}, ${e.titulo}, ${e.quantidade}, ${e.periodo}, ${ordem++})`;
  }
  await tx`UPDATE contratos SET entregaveis_lidos_em = now() WHERE id = ${k.id}`;
}

export interface ItemEntregavel extends E.Entregavel { id: string | null; auto: boolean; feito_mes: number; feito_total: number; devido: number; ultimas: Row[] }

export async function checklistDoContrato(contratoId: string, hoje = todaySP()) {
  const [k] = await sql<Row[]>`SELECT * FROM contratos WHERE id = ${contratoId}`;
  if (!k) return null;
  await lerEntregaveisDoContrato(k);
  const mes = hoje.slice(0, 7);
  const rs = await sql<Row[]>`SELECT ce.*,
      (SELECT coalesce(sum(en.quantidade), 0)::int FROM entregas en WHERE en.entregavel_id = ce.id) + (SELECT count(*)::int FROM tarefas t WHERE t.contrato_id = ce.contrato_id AND t.status = 'feita' AND lower(t.titulo) = lower(ce.titulo)) AS feito_total,
      (SELECT coalesce(sum(en.quantidade), 0)::int FROM entregas en WHERE en.entregavel_id = ce.id AND to_char(en.feito_em AT TIME ZONE 'America/Sao_Paulo', 'YYYY-MM') = ${mes})
        + (SELECT count(*)::int FROM tarefas t WHERE t.contrato_id = ce.contrato_id AND t.status = 'feita' AND lower(t.titulo) = lower(ce.titulo) AND to_char(t.concluida_em AT TIME ZONE 'America/Sao_Paulo', 'YYYY-MM') = ${mes}) AS feito_mes,
      coalesce((SELECT json_agg(x ORDER BY x.feito_em DESC) FROM (SELECT id, feito_em, quantidade, por, por_id, nota, link, checklist IS NOT NULL AS publicacao, validado_por FROM entregas WHERE entregavel_id = ce.id ORDER BY feito_em DESC LIMIT 5) x), '[]') AS ultimas
    FROM contrato_entregaveis ce WHERE ce.contrato_id = ${contratoId} ORDER BY ce.ordem, ce.criado_em`;
  const [r] = await sql<{ total: number; mes: number }[]>`SELECT count(*)::int AS total, count(*) FILTER (WHERE to_char(inicio AT TIME ZONE 'America/Sao_Paulo', 'YYYY-MM') = ${mes})::int AS mes
    FROM eventos WHERE contrato_id = ${contratoId} AND tipo IN ${TIPOS_REUNIAO} AND status = 'realizado'`;
  const inicio = String(k.inicio), fim = String(k.fim);
  const itens: ItemEntregavel[] = [];
  if (k.reunioes_por_mes > 0) {
    const e: E.Entregavel = { titulo: "Reuniões", quantidade: k.reunioes_por_mes, periodo: "mes" };
    itens.push({ ...e, id: null, auto: true, feito_mes: r!.mes, feito_total: r!.total, devido: k.reunioes_total && hoje >= fim ? k.reunioes_total : E.devido(e, inicio, fim, hoje), ultimas: [] });
  }
  for (const x of rs) {
    const e: E.Entregavel = { titulo: x.titulo, quantidade: x.quantidade, periodo: x.periodo };
    itens.push({ ...e, id: x.id, auto: false, feito_mes: x.feito_mes, feito_total: x.feito_total, devido: E.devido(e, inicio, fim, hoje), ultimas: x.ultimas });
  }
  return {
    contrato: { id: k.id, inicio, fim, status: k.status, especialista_id: k.especialista_id, cliente_id: k.cliente_id, pendencias_acordadas: k.pendencias_acordadas ?? null },
    itens,
    alerta: k.status === "ativo" ? E.alertaDoMes(itens, hoje) : null,
    // trava da renovação: o mês corrente ainda não venceu (conta até o fim do mês passado; contrato encerrado conta inteiro)
    pendencias: itens.map((i) => ({ titulo: i.titulo, faltam: (i.periodo === "contrato" ? i.quantidade : E.devido(i, inicio, fim, hoje < fim ? fimDoMesPassado(hoje) : fim)) - i.feito_total })).filter((p) => p.faltam > 0),
  };
}

/** Pendências dos contratos anteriores do cliente (o que trava a renovação). */
export async function pendenciasDoCliente(clienteId: string) {
  const ks = await sql<Row[]>`SELECT id FROM contratos WHERE cliente_id = ${clienteId} AND status IN ('ativo','pausado','encerrado') ORDER BY inicio`;
  const out: { contrato_id: string; titulo: string; faltam: number }[] = [];
  for (const k of ks) for (const p of (await checklistDoContrato(k.id))?.pendencias ?? []) out.push({ contrato_id: k.id, ...p });
  return out;
}
