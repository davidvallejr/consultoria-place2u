/**
 * Relatório semanal (PR-05): toda sexta a partir das 9h, um rascunho por contrato ativo com o que está registrado
 * na semana (entregas, tarefas, reuniões, diagnósticos). O consultor revisa e envia; nada sai sozinho para o cliente.
 */
import { sql } from "../db.ts";
import { relatorio as R } from "@place2u/domain";
import { checklistDoContrato } from "./entregaveis.service.ts";

type Row = Record<string, any>;
const hojeSP = () => new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 10);
const num = (v: unknown) => (v === null || v === undefined ? null : Number(v));

export async function dadosDaSemana(contratoId: string, ate = hojeSP()): Promise<R.DadosSemana | null> {
  const [k] = await sql<Row[]>`SELECT k.id, cl.nome AS cliente, e.nome AS consultor FROM contratos k JOIN clientes cl ON cl.id = k.cliente_id JOIN especialistas e ON e.id = k.especialista_id WHERE k.id = ${contratoId}`;
  if (!k) return null;
  const de = R.segundaDaSemana(ate), fim = `${ate}T23:59:59-03:00`, ini = `${de}T00:00:00-03:00`;
  const entregas = await sql<Row[]>`SELECT ce.titulo, en.quantidade, en.nota, en.link FROM entregas en JOIN contrato_entregaveis ce ON ce.id = en.entregavel_id
    WHERE ce.contrato_id = ${contratoId} AND en.feito_em BETWEEN ${ini} AND ${fim} ORDER BY en.feito_em`;
  const tarefas = await sql<Row[]>`SELECT titulo, responsavel, status, prazo, concluida_em FROM tarefas WHERE contrato_id = ${contratoId} AND status <> 'cancelada' ORDER BY prazo NULLS LAST, criado_em`;
  const reunioes = await sql<Row[]>`SELECT titulo, inicio FROM eventos WHERE contrato_id = ${contratoId} AND status IN ('realizado','marcado') AND inicio BETWEEN ${ini} AND LEAST(${fim}::timestamptz, now()) ORDER BY inicio`;
  // número de cada canal: o último registrado até o fim da semana contra o último antes dela
  const diag = await sql<Row[]>`SELECT DISTINCT ON (canal, antes) canal, antes, vendas, reputacao, acos FROM (
      SELECT *, registrado_em < ${de}::date AS antes FROM diagnosticos WHERE contrato_id = ${contratoId} AND registrado_em <= ${ate}::date) d
    ORDER BY canal, antes, registrado_em DESC, criado_em DESC`;
  const canais = [...new Set(diag.filter((d) => !d.antes).map((d) => d.canal as string))];
  const chk = await checklistDoContrato(contratoId);
  const semana = (t: Row) => t.concluida_em && new Date(t.concluida_em) >= new Date(ini) && new Date(t.concluida_em) <= new Date(fim);
  return {
    cliente: k.cliente, consultor: k.consultor, de, ate,
    entregas: entregas.map((e) => ({ titulo: e.titulo, quantidade: e.quantidade, nota: e.nota, link: e.link })),
    tarefasFeitas: tarefas.filter((t) => t.status === "feita" && t.responsavel === "especialista" && semana(t)).map((t) => t.titulo),
    reunioes: reunioes.map((r) => ({ titulo: r.titulo, inicio: new Date(r.inicio).toISOString() })),
    numeros: canais.map((c) => {
      const a = diag.find((d) => d.canal === c && d.antes), b = diag.find((d) => d.canal === c && !d.antes)!;
      return { canal: c, vendas: [num(a?.vendas), num(b.vendas)], reputacao: [num(a?.reputacao), num(b.reputacao)], acos: [num(a?.acos), num(b.acos)] };
    }),
    progresso: (chk?.itens ?? []).map((i) => ({ titulo: i.titulo, feito: i.periodo === "mes" ? i.feito_mes : i.feito_total, alvo: i.periodo === "mes" ? i.quantidade : i.devido, periodo: i.periodo })),
    proximas: tarefas.filter((t) => t.status === "aberta" && t.responsavel === "especialista").map((t) => t.titulo),
    doCliente: tarefas.filter((t) => t.status === "aberta" && t.responsavel === "cliente").map((t) => ({ titulo: t.titulo, prazo: t.prazo ?? null })),
  };
}

/** Gera (ou refaz, se ainda for rascunho) o relatório da semana do contrato. */
export async function gerarRelatorio(contratoId: string, ate = hojeSP()) {
  const d = await dadosDaSemana(contratoId, ate);
  if (!d) return null;
  const [r] = await sql<Row[]>`INSERT INTO relatorios_semanais (contrato_id, semana, texto) VALUES (${contratoId}, ${d.de}, ${R.montarRelatorio(d)})
    ON CONFLICT (contrato_id, semana) DO UPDATE SET texto = EXCLUDED.texto, gerado_em = now() WHERE relatorios_semanais.status = 'rascunho' AND relatorios_semanais.editado_em IS NULL
    RETURNING *`;
  return r ?? (await sql<Row[]>`SELECT * FROM relatorios_semanais WHERE contrato_id = ${contratoId} AND semana = ${d.de}`)[0];
}

/** Job: sexta a partir das 9h (horário de Brasília), um rascunho por contrato ativo que ainda não tem o da semana. */
export async function rodadaRelatorios(agora = new Date()) {
  const sp = new Date(agora.getTime() - 3 * 3600_000);
  if (sp.getUTCDay() !== 5 || sp.getUTCHours() < 9) return 0;
  const hoje = sp.toISOString().slice(0, 10), seg = R.segundaDaSemana(hoje);
  const ks = await sql<Row[]>`SELECT k.id FROM contratos k WHERE k.status = 'ativo' AND k.inicio <= ${hoje}::date
    AND NOT EXISTS (SELECT 1 FROM relatorios_semanais r WHERE r.contrato_id = k.id AND r.semana = ${seg}::date)`;
  for (const k of ks) await gerarRelatorio(k.id, hoje).catch((e) => console.error("[relatorio]", k.id, (e as Error).message));
  return ks.length;
}

/** Grupo de WhatsApp do cliente (o que foi ligado na fila de atendimento). */
export async function grupoDoCliente(clienteId: string): Promise<string | null> {
  const [g] = await sql<Row[]>`SELECT jid FROM whatsapp_grupos WHERE cliente_id = ${clienteId} ORDER BY atualizado_em DESC LIMIT 1`;
  return g?.jid ?? null;
}
