/**
 * Merovíngio (o assistente do painel, no lugar do Chico): monta o estado observado de cada contrato ativo e entrega a leitura
 * do motor puro @place2u/domain › merovingio (arquétipo, cadeia causal, crítica, falsificador, 3 jogadas, Oráculo) e os padrões
 * da carteira. Só leitura. Escopo: consultor/analista vê a própria carteira; diretor e head veem tudo; marketing não vê.
 */
import { Hono } from "hono";
import { merovingio, saude } from "@place2u/domain";
import { sql } from "../db.ts";
import { AppError } from "../lib/http.ts";
import { CONTRATO_DO_EVENTO } from "./encontros.sql.ts";
import { SEM_HISTORICO } from "./historico.service.ts";

export const merovingioRoutes = new Hono();
type Row = Record<string, any>;
const ENCONTROS = ["reuniao_cliente", "encontro_consultoria", "assessoria"];
const dia = (d: Date | string | null) => (d == null ? null : typeof d === "string" ? d.slice(0, 10) : d.toISOString().slice(0, 10));

merovingioRoutes.get("/", async (c) => {
  const v = c.get("viewer");
  if (v.papel === "marketing" || v.papel === "cliente") throw new AppError(403, "Sem acesso.");
  const { hoje, leituras } = await leiturasDaCarteira(v.papel === "especialista" ? v.especialistaId ?? "00000000-0000-0000-0000-000000000000" : undefined);
  // a nota do cliente é da gestão: o consultor vê a cor e o que fazer, não a nota
  const gestao = v.isAdmin || v.papel === "head";
  return c.json({ hoje, leituras: gestao ? leituras : leituras.map((l) => ({ ...l, saude: saude.semReservado(l.saude) })), padroes: merovingio.padroesDaCarteira(leituras) });
});

/** Leitura de cada contrato ativo (de uma pessoa, ou de todos). Também alimenta a saúde da carteira no painel de desenvolvimento. */
export async function leiturasDaCarteira(especialistaId?: string) {
  const minha = especialistaId !== undefined ? sql`AND k.especialista_id = ${especialistaId}` : sql``;
  const [{ hoje }] = await sql<{ hoje: string }[]>`SELECT to_char((now() AT TIME ZONE 'America/Sao_Paulo')::date, 'YYYY-MM-DD') AS hoje`;
  const contratos = await sql<Row[]>`SELECT k.id, k.cliente_id, k.especialista_id, k.tipo, to_char(k.inicio, 'YYYY-MM-DD') AS inicio, to_char(k.fim, 'YYYY-MM-DD') AS fim,
      k.reunioes_por_mes, k.reunioes_total, k.duracao_min, cl.nome AS cliente_nome, cl.empresa, e.nome AS consultor
    FROM contratos k JOIN clientes cl ON cl.id = k.cliente_id JOIN especialistas e ON e.id = k.especialista_id
    WHERE k.status = 'ativo' ${minha} ORDER BY coalesce(cl.empresa, cl.nome)`;
  if (!contratos.length) return { hoje, leituras: [] };
  const ids = contratos.map((k) => k.id as string);

  // uma consulta por fonte para a carteira inteira (nada de N+1)
  const evs = await sql<Row[]>`SELECT k.id AS contrato_id, ev.contrato_id IS NOT NULL AS ligado, ev.status, ev.inicio, ev.inicio <= now() AS passou,
      EXISTS (SELECT 1 FROM planos p WHERE p.evento_id = ev.id AND p.aprovado_em IS NOT NULL) AS com_plano
    FROM eventos ev JOIN contratos k ON k.id = ${CONTRATO_DO_EVENTO}
    WHERE k.id = ANY(${ids}) AND ev.tipo = ANY(${ENCONTROS}) AND ev.inicio >= k.inicio`;
  const tarefas = await sql<Row[]>`SELECT t.contrato_id, t.responsavel = 'cliente' AS do_cliente, t.status, t.prazo < ${hoje}::date AS vencida, t.prazo IS NULL AS sem_prazo,
      t.concluida_em >= ${hoje}::date - 28 AS feita_28, (t.concluida_em >= ${hoje}::date - 56 AND t.concluida_em < ${hoje}::date - 28) AS feita_p28
    FROM tarefas t WHERE t.contrato_id = ANY(${ids}) AND t.status IN ('aberta','feita')`;
  const diags = await sql<Row[]>`SELECT contrato_id, canal, registrado_em, vendas, nota FROM diagnosticos WHERE contrato_id = ANY(${ids}) ORDER BY registrado_em`;
  const planos = await sql<Row[]>`SELECT contrato_id, max(aprovado_em) AS em FROM planos WHERE contrato_id = ANY(${ids}) AND aprovado_em IS NOT NULL GROUP BY contrato_id`;

  // a relação: nota da última reunião avaliada, reclamações e o que ele disse à equipe (8 semanas)
  const relacoes = await sql<Row[]>`SELECT cl.id,
      (SELECT a.nota FROM avaliacoes a WHERE a.cliente_id = cl.id AND a.fonte = 'reuniao' AND a.atualizado_em > now() - interval '90 days' ORDER BY a.atualizado_em DESC LIMIT 1) AS nota,
      (SELECT count(*)::int FROM atendimentos t WHERE t.cliente_id = cl.id AND t.tipo <> 'automatica' AND t.sentimento IN ('irritado','frustrado') AND t.recebida_em > now() - interval '56 days') AS reclamacoes,
      EXISTS (SELECT 1 FROM onboarding_contatos o WHERE o.cliente_id = cl.id AND o.motivo = 'insatisfeito' AND o.criado_em > now() - interval '56 days') AS insatisfeito
    FROM clientes cl WHERE cl.id = ANY(${contratos.map((k) => k.cliente_id as string)})`;
  const relK = new Map(relacoes.map((r) => [r.id as string, { nota: r.nota, reclamacoes: r.reclamacoes, insatisfeito: r.insatisfeito } as saude.Relacao]));
  // desde quando a agenda do sistema enxerga encontros (com Google ligado, desde a primeira reunião que veio dele): antes disso, falta de registro não é falta de encontro
  const [{ desde }] = await sql<{ desde: string | null }[]>`SELECT to_char(coalesce(min(ev.inicio) FILTER (WHERE ev.origem = 'google_sync'), min(ev.inicio)) AT TIME ZONE 'America/Sao_Paulo', 'YYYY-MM-DD') AS desde FROM eventos ev WHERE ev.tipo = ANY(${ENCONTROS}) AND ${SEM_HISTORICO}`;

  // a situação que a equipe marcou: a mais nova que ninguém desfez, enquanto está no prazo
  const marcadas = await sql<Row[]>`SELECT DISTINCT ON (cliente_id) cliente_id, cor, motivo, proxima_acao, por_nome, em, to_char(vale_ate, 'YYYY-MM-DD') AS vale_ate FROM cliente_situacoes
    WHERE cliente_id = ANY(${contratos.map((k) => k.cliente_id as string)}) AND encerrada_em IS NULL AND vale_ate >= ${hoje}::date ORDER BY cliente_id, em DESC`;
  const sitK = new Map(marcadas.map(({ cliente_id, ...m }) => [cliente_id as string, m as saude.Situacao]));

  const grupo = <T extends Row>(rs: T[]) => { const m = new Map<string, T[]>(); for (const r of rs) m.set(r.contrato_id, [...(m.get(r.contrato_id) ?? []), r]); return m; };
  const evsK = grupo(evs), tarK = grupo(tarefas), diagK = grupo(diags), planoK = new Map(planos.map((p) => [p.contrato_id as string, p.em]));
  const limite60 = Date.parse(`${hoje}T00:00:00-03:00`) - 60 * 86_400_000;

  // cliente com mais de um contrato: "sem encontro" precisa dizer com quem
  const varios = new Set<string>((await sql<Row[]>`SELECT cliente_id FROM contratos WHERE status = 'ativo' AND cliente_id = ANY(${contratos.map((k) => k.cliente_id as string)}) GROUP BY 1 HAVING count(*) > 1`).map((r) => r.cliente_id as string));

  const leituras = contratos.map((k) => {
    const ev = evsK.get(k.id) ?? [], ts = tarK.get(k.id) ?? [];
    // encontro "feito" = realizado, ou marcado que já passou (como as pendências do Hoje); falta = cliente não veio
    const feitos = ev.filter((x) => x.status === "realizado" || (x.status === "marcado" && x.passou));
    const futuros = ev.filter((x) => x.status === "marcado" && !x.passou).map((x) => dia(x.inicio)!).sort();
    const licoes = ts.filter((t) => t.do_cliente), equipe = ts.filter((t) => !t.do_cliente);
    const abertas = (xs: Row[]) => xs.filter((t) => t.status === "aberta");
    const estado: merovingio.EstadoContrato = {
      hoje,
      contrato: { tipo: k.tipo, inicio: k.inicio, fim: k.fim, reunioes_por_mes: k.reunioes_por_mes, reunioes_total: k.reunioes_total },
      reunioes: {
        realizadas: feitos.map((x) => dia(x.inicio)!),
        faltas: ev.filter((x) => x.status === "faltou").map((x) => dia(x.inicio)!),
        marcadas: futuros.length, proxima: futuros[0] ?? null,
        // o plano nasce da reunião ligada ao contrato; a que só veio do Google não tem como ter um
        sem_plano: feitos.filter((x) => x.ligado && !x.com_plano && new Date(x.inicio).getTime() >= limite60).length,
      },
      licoes: { abertas: abertas(licoes).length, atrasadas: abertas(licoes).filter((t) => t.vencida).length, sem_prazo: abertas(licoes).filter((t) => t.sem_prazo).length,
        feitas_28: licoes.filter((t) => t.status === "feita" && t.feita_28).length, feitas_p28: licoes.filter((t) => t.status === "feita" && t.feita_p28).length },
      equipe: { abertas: abertas(equipe).length, atrasadas: abertas(equipe).filter((t) => t.vencida).length, sem_prazo: abertas(equipe).filter((t) => t.sem_prazo).length },
      diagnosticos: (diagK.get(k.id) ?? []).map((d) => ({ canal: d.canal, registrado_em: dia(d.registrado_em)!, vendas: d.vendas == null ? null : Number(d.vendas), nota: d.nota })),
      plano_aprovado_em: dia(planoK.get(k.id) ?? null),
    };
    return {
      contrato_id: k.id, cliente_id: k.cliente_id, especialista_id: k.especialista_id, duracao_min: k.duracao_min,
      cliente: k.empresa || k.cliente_nome, consultor: k.consultor, tipo: k.tipo, fim: k.fim,
      ...merovingio.lerContrato(estado), saude: saude.comSituacao(saude.lerSaude(estado, relK.get(k.cliente_id)!, desde ?? hoje, varios.has(k.cliente_id) ? k.consultor.split(" ")[0] : undefined), sitK.get(k.cliente_id) ?? null, hoje),
      ultimo_encontro: [...estado.reunioes.realizadas].sort().at(-1) ?? null, proximo_encontro: estado.reunioes.proxima,
    };
  });
  return { hoje, leituras };
}
