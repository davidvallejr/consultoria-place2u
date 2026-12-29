/** Renovação: os contratos perto do fim, o kit da conversa e o sininho dos prazos. Sem WhatsApp. Regras em domain/renovacao.ts. */
import { renovacao as R, todaySP } from "@place2u/domain";
import { sql } from "../db.ts";
import { agendaDesde } from "./encontros.sql.ts";
import { jornadaDoContrato } from "./jornada.service.ts";
import { relatorioCiclo } from "./relatorio.service.ts";

type Row = Record<string, any>;

/** contratos ativos que terminam em até 60 dias ou já venceram, os mais urgentes primeiro. `clientes` null = todos */
export async function contratosPerto(hoje = todaySP(), clientes: string[] | null = null) {
  const ks = await sql<Row[]>`SELECT k.id AS contrato_id, k.cliente_id, k.especialista_id, k.tipo, to_char(k.fim, 'YYYY-MM-DD') AS fim, coalesce(nullif(cl.empresa, ''), cl.nome) AS cliente, e.nome AS consultor,
      (SELECT count(*)::int FROM renovacao_registros r WHERE r.cliente_id = k.cliente_id AND r.encerrado_em IS NULL AND r.tipo = 'problema') AS problemas,
      (SELECT count(*)::int FROM renovacao_registros r WHERE r.cliente_id = k.cliente_id AND r.encerrado_em IS NULL AND r.tipo <> 'problema') AS beneficios
    FROM contratos k JOIN clientes cl ON cl.id = k.cliente_id JOIN especialistas e ON e.id = k.especialista_id
    WHERE k.status = 'ativo' AND k.fim <= ${hoje}::date + ${R.DIAS_AVISO}::int AND (${clientes === null} OR k.cliente_id = ANY(${clientes ?? []}::uuid[])) ORDER BY k.fim, cliente`;
  return ks.map((k) => ({ contrato_id: k.contrato_id as string, cliente_id: k.cliente_id as string, especialista_id: k.especialista_id as string, tipo: k.tipo as string, fim: k.fim as string, cliente: k.cliente as string,
    consultor: k.consultor as string, problemas: k.problemas as number, beneficios: k.beneficios as number, dias: R.diasAte(k.fim, hoje), marco: R.marcoDe(k.fim, hoje)! }));
}

export async function registrosDoCliente(clienteId: string) {
  const rs = await sql<Row[]>`SELECT r.id, r.tipo, r.texto, r.tem_custo, r.decisao_id, r.por_nome, r.em, r.encerrado_em, r.encerrado_por, d.status AS decisao, d.escolhida
    FROM renovacao_registros r LEFT JOIN decisoes d ON d.id = r.decisao_id WHERE r.cliente_id = ${clienteId} ORDER BY r.em DESC LIMIT 200`;
  return rs.map(({ decisao, escolhida, ...r }) => ({ ...r, oferta: r.tipo === "problema" ? null : R.oferta({ tem_custo: r.tem_custo, decisao }), /** aprovado com mudança: o que vale é isto */ ajuste: decisao === "modificada" ? (escolhida as string) : null }));
}

/** o que o CS leva para a conversa: resultados e entregas do ciclo, a próxima etapa da jornada e o que foi citado nas reuniões */
export async function kitDoContrato(contratoId: string) {
  const [ciclo, j, desde, planos] = await Promise.all([
    relatorioCiclo(contratoId), jornadaDoContrato(contratoId), agendaDesde(),
    // só plano que alguém revisou: rascunho da IA não vira argumento
    sql<Row[]>`SELECT ev.inicio AS em, p.pontos_atencao, p.temas_proxima FROM planos p JOIN eventos ev ON ev.id = p.evento_id WHERE p.contrato_id = ${contratoId} AND p.aprovado_em IS NOT NULL ORDER BY ev.inicio DESC LIMIT 3`,
  ]);
  const etapa = j.etapas.find((e) => e.estado === "futura") ?? j.etapas.find((e) => e.estado === "atual") ?? null;
  const citado = planos.flatMap((p) => [...(p.pontos_atencao ?? []), ...(p.temas_proxima ?? []).map((t: Row | string) => (typeof t === "string" ? t : t.motivo))]
    .filter((t): t is string => typeof t === "string" && !!t.trim()).map((texto) => ({ texto, em: new Date(p.em).toISOString() })));
  return { ciclo, /** reuniões de antes deste dia não estão no sistema */ agenda_desde: desde && desde > j.contrato.inicio ? desde : null, proxima_etapa: etapa && { nome: etapa.label, descricao: etapa.descricao }, pendentes: j.etapas.flatMap((e) => e.itens).filter((i) => i.obrigatorio && !i.cumprido).slice(0, 6).map((i) => i.titulo), citado: citado.slice(0, 8) };
}

/** Job: cada contrato avisa uma vez por prazo; cada pessoa recebe um aviso só, com tudo que é dela (consultor e Sucesso do cliente) */
export async function avisarRenovacoes(hoje = todaySP()) {
  const ks = await contratosPerto(hoje);
  if (!ks.length) return 0;
  return sql.begin(async (tx) => {
    const novos: typeof ks = [];
    for (const k of ks) { const [n] = await tx`INSERT INTO renovacao_avisos (contrato_id, marco, fim) VALUES (${k.contrato_id}, ${k.marco}, ${k.fim}) ON CONFLICT DO NOTHING RETURNING 1`; if (n) novos.push(k); }
    if (!novos.length) return 0;
    const cs = await tx<Row[]>`SELECT id FROM especialistas WHERE ativo AND cargo = 'Sucesso do cliente'`;
    const equipe = await tx<Row[]>`SELECT q.cliente_id, q.especialista_id FROM cliente_equipe q JOIN especialistas e ON e.id = q.especialista_id AND e.ativo WHERE q.funcao = 'cs' AND q.cliente_id = ANY(${novos.map((k) => k.cliente_id)})`;
    const por = new Map<string, typeof ks>();
    for (const k of novos) {
      const dono = equipe.filter((q) => q.cliente_id === k.cliente_id).map((q) => q.especialista_id as string);
      for (const id of new Set([k.especialista_id, ...(dono.length ? dono : cs.map((x) => x.id as string))])) por.set(id, [...(por.get(id) ?? []), k]);
    }
    for (const [id, meus] of por) {
      const t = R.textoAviso(meus.map((k) => ({ cliente: k.cliente, marco: k.marco, dias: k.dias, registros: k.problemas + k.beneficios })));
      await tx`INSERT INTO notificacoes (especialista_id, tipo, titulo, texto, link) SELECT id, 'renovacao', ${t.titulo.slice(0, 200)}, ${t.texto.slice(0, 1000)}, ${meus.length === 1 ? `/clientes/${meus[0]!.cliente_id}` : "/acompanhamento#renovacoes"} FROM especialistas WHERE id = ${id} AND ativo`;
    }
    return novos.length;
  });
}
