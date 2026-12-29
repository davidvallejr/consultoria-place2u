/**
 * Relatório semanal (PR-05): toda sexta a partir das 9h, um rascunho por contrato ativo com o que está registrado
 * na semana (entregas, tarefas, reuniões, diagnósticos). O consultor revisa e envia; nada sai sozinho para o cliente.
 */
import { sql } from "../db.ts";
import { relatorio as R } from "@place2u/domain";
import { agendaDesde, ENCONTROS, EVENTO_DO_CONTRATO } from "./encontros.sql.ts";
import { checklistDoContrato } from "./entregaveis.service.ts";
import { emitirRotina } from "./automacao.service.ts";
import { telefoneWhats } from "./avisos.service.ts";
import { urlBase } from "../plataforma/consultorias.service.ts";

type Row = Record<string, any>;
const hojeSP = () => new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 10);
const num = (v: unknown) => (v === null || v === undefined ? null : Number(v));

export async function dadosDaSemana(contratoId: string, ate = hojeSP()): Promise<R.DadosSemana | null> {
  const [k] = await sql<Row[]>`SELECT k.id, cl.nome AS cliente, e.nome AS consultor FROM contratos k JOIN clientes cl ON cl.id = k.cliente_id JOIN especialistas e ON e.id = k.especialista_id WHERE k.id = ${contratoId}`;
  if (!k) return null;
  const de = R.segundaDaSemana(ate), fim = `${ate}T23:59:59-03:00`, ini = `${de}T00:00:00-03:00`;
  const entregas = await sql<Row[]>`SELECT ce.titulo, en.quantidade, en.nota, en.link FROM entregas en JOIN contrato_entregaveis ce ON ce.id = en.entregavel_id
    WHERE ce.contrato_id = ${contratoId} AND en.feito_em BETWEEN ${ini} AND ${fim} ORDER BY en.feito_em`;
  const tarefas = await sql<Row[]>`SELECT titulo, responsavel, status, prazo, concluida_em, (criado_em AT TIME ZONE 'America/Sao_Paulo')::date::text AS desde FROM tarefas WHERE contrato_id = ${contratoId} AND status <> 'cancelada' ORDER BY prazo NULLS LAST, criado_em`;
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
    doCliente: tarefas.filter((t) => t.status === "aberta" && t.responsavel === "cliente").map((t) => ({ titulo: t.titulo, prazo: t.prazo ?? null, desde: R.diasUteis(t.desde, ate) >= 3 ? t.desde : null })), // PR-09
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

/* ───────── PR-09 cliente ausente · PR-11 renovação ───────── */
const gestores = () => sql<Row[]>`SELECT e.nome, e.telefone FROM especialistas e JOIN usuarios u ON u.id = e.usuario_id WHERE u.papel = 'admin' AND e.ativo`;
const dataBR = (d: string) => d.split("-").reverse().join("/");

/** PR-11: o acumulado do contrato para a conversa de renovação. */
export async function relatorioCiclo(contratoId: string, hoje = hojeSP()) {
  const [k] = await sql<Row[]>`SELECT k.*, coalesce(cl.empresa, cl.nome) AS cliente, e.nome AS consultor FROM contratos k JOIN clientes cl ON cl.id = k.cliente_id JOIN especialistas e ON e.id = k.especialista_id WHERE k.id = ${contratoId}`;
  if (!k) return null;
  const chk = await checklistDoContrato(contratoId, hoje);
  const [{ reunioes }] = await sql<Row[]>`SELECT count(*)::int AS reunioes FROM eventos ev JOIN contratos k ON ${EVENTO_DO_CONTRATO}
    WHERE k.id = ${contratoId} AND ev.tipo = ANY(${ENCONTROS}) AND ev.inicio >= k.inicio AND (ev.status = 'realizado' OR (ev.status = 'marcado' AND ev.fim < now()))`; // a que veio do Google só com o cliente também conta
  const desde = await agendaDesde();
  const [{ relatorios }] = await sql<Row[]>`SELECT count(*)::int AS relatorios FROM relatorios_semanais WHERE contrato_id = ${contratoId} AND status = 'enviado'`;
  const diag = await sql<Row[]>`SELECT canal, (array_agg(vendas ORDER BY registrado_em, criado_em))[1] AS v0, (array_agg(vendas ORDER BY registrado_em DESC, criado_em DESC))[1] AS v1,
      (array_agg(reputacao ORDER BY registrado_em, criado_em))[1] AS r0, (array_agg(reputacao ORDER BY registrado_em DESC, criado_em DESC))[1] AS r1
    FROM diagnosticos WHERE contrato_id = ${contratoId} GROUP BY canal`;
  const aguardando = await sql<Row[]>`SELECT titulo, (criado_em AT TIME ZONE 'America/Sao_Paulo')::date::text AS desde FROM tarefas WHERE contrato_id = ${contratoId} AND status = 'aberta' AND responsavel = 'cliente' ORDER BY criado_em`;
  return R.montarCiclo({
    cliente: k.cliente, consultor: k.consultor, inicio: String(k.inicio).slice(0, 10), fim: String(k.fim).slice(0, 10),
    meta: k.meta_texto || k.meta_vendas ? { texto: k.meta_texto, valor: num(k.meta_vendas) } : null,
    reunioes_desde: desde && desde > String(k.inicio).slice(0, 10) ? desde : null,
    itens: (chk?.itens ?? []).filter((i) => !i.auto).map((i) => ({ titulo: i.titulo, feito: i.feito_total, alvo: i.devido })),
    reunioes, relatorios,
    numeros: diag.map((d) => ({ canal: d.canal, vendas: [num(d.v0), num(d.v1)], reputacao: [num(d.r0), num(d.r1)], acos: [null, null] })),
    aguardando: aguardando.map((a) => ({ titulo: a.titulo, desde: a.desde })),
  });
}

/** Job (9h+): pendência do cliente parada → lembrete ao cliente em 3 e 5 dias úteis (nasce desligado); em 7, quem conduz aciona o decisor. */
export async function rodadaAguardando(agora = new Date()) {
  const sp = new Date(agora.getTime() - 3 * 3600_000), hoje = sp.toISOString().slice(0, 10);
  if (sp.getUTCHours() < 9 || [0, 6].includes(sp.getUTCDay())) return 0;
  const ts = await sql<Row[]>`SELECT t.contrato_id, t.titulo, (t.criado_em AT TIME ZONE 'America/Sao_Paulo')::date::text AS desde,
      cl.nome AS cliente, coalesce(cl.empresa, cl.nome) AS empresa, cl.telefone AS cliente_fone, cl.token_publico, e.nome AS consultor, e.telefone AS consultor_fone, i.prerequisitos->>'decisor' AS decisor
    FROM tarefas t JOIN contratos k ON k.id = t.contrato_id JOIN clientes cl ON cl.id = k.cliente_id JOIN especialistas e ON e.id = k.especialista_id LEFT JOIN implantacoes i ON i.contrato_id = k.id
    WHERE t.status = 'aberta' AND t.responsavel = 'cliente' AND k.status = 'ativo' ORDER BY t.criado_em`;
  const porContrato = new Map<string, Row[]>();
  for (const t of ts) if (R.diasUteis(t.desde, hoje) >= 3) porContrato.set(t.contrato_id, [...(porContrato.get(t.contrato_id) ?? []), t]);
  for (const [kid, lista] of porContrato) {
    const a = lista[0]!, dias = R.diasUteis(a.desde, hoje), etapa = dias >= 7 ? 7 : dias >= 5 ? 5 : 3;
    const itens = lista.slice(0, 5).map((t) => t.titulo).join("; ");
    if (etapa === 7) await emitirRotina("cliente.aguardando_decisor", `aguardando:${kid}:${a.desde}:7`,
      { empresa: a.empresa, consultor: a.consultor.split(" ")[0], dias: String(dias), lista: itens, decisor: a.decisor || "(decisor não preenchido nos pré-requisitos)" },
      { consultor: [{ fone: telefoneWhats(a.consultor_fone), nome: a.consultor }] });
    else await emitirRotina("cliente.aguardando", `aguardando:${kid}:${a.desde}:${etapa}`,
      { cliente: a.cliente.split(" ")[0], empresa: a.empresa, consultor: a.consultor.split(" ")[0], dias: String(dias), lista: itens, link_cliente: `${urlBase()}/c/${a.token_publico}` },
      { cliente: [{ fone: telefoneWhats(a.cliente_fone), nome: a.cliente }] });
  }
  return porContrato.size;
}

/** Job: contrato ativo a 30 dias (ou menos) do fim → aviso de renovação a quem conduz e aos gestores, uma vez. */
export async function rodadaRenovacao(hoje = hojeSP()) {
  const ks = await sql<Row[]>`UPDATE contratos k SET renovacao_avisada_em = ${hoje}::date FROM clientes cl, especialistas e
    WHERE k.status = 'ativo' AND k.renovacao_avisada_em IS NULL AND k.fim BETWEEN ${hoje}::date AND ${hoje}::date + 30 AND cl.id = k.cliente_id AND e.id = k.especialista_id
    RETURNING k.id, k.fim::text AS fim, coalesce(cl.empresa, cl.nome) AS empresa, e.nome, e.telefone`;
  const gs = ks.length ? await gestores() : [];
  for (const k of ks) await emitirRotina("contrato.renovacao", `renovacao:${k.id}`, { consultor: k.nome.split(" ")[0], empresa: k.empresa, fim: dataBR(k.fim) },
    { consultor: [{ fone: telefoneWhats(k.telefone), nome: k.nome }], gestor: gs.map((g) => ({ fone: telefoneWhats(g.telefone), nome: g.nome })) });
  return ks.length;
}
