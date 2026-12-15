/**
 * Experiência do cliente: grava o que o painel do cliente manda (cliques, cliques repetidos, cliques sem resposta, erros e
 * passos vistos), a nota "Foi fácil?", e junta tudo nos números da gestão, nos sinais de cada cliente e nos avisos ao CS.
 * Regras em domain/experiencia.ts.
 */
import { experiencia as X, todaySP } from "@place2u/domain";
import { sql } from "../db.ts";
import { env } from "../env.ts";
import { lerConfig } from "./onboarding.service.ts";
import { notificarCargo } from "./avisos-internos.service.ts";

type Row = Record<string, any>;
const corta = (v: unknown, n: number) => (typeof v === "string" && v.trim() ? v.trim().slice(0, n) : null);

/* ───────────── o que o painel do cliente manda ───────────── */
export async function gravarEventos(clienteId: string, tela: string, eventos: { t: X.Tipo; area?: string | null; alvo?: string | null }[]) {
  const linhas = eventos.filter((e) => (X.TIPOS as readonly string[]).includes(e.t)).slice(0, 60)
    .map((e) => ({ cliente_id: clienteId, tipo: e.t, tela: tela.slice(0, 120), area: corta(e.area, 40), alvo: corta(e.alvo, 120) }));
  if (linhas.length) await sql`INSERT INTO uso_eventos ${sql(linhas)}`;
}
/** os momentos em que o cliente ainda pode responder "Foi fácil?" (um por momento a cada 30 dias) */
export async function momentosAbertos(clienteId: string): Promise<X.Momento[]> {
  const ja = (await sql<{ momento: string }[]>`SELECT DISTINCT momento FROM uso_esforco WHERE cliente_id = ${clienteId} AND em > now() - make_interval(days => ${X.DIAS_ENTRE_PERGUNTAS})`).map((r) => r.momento);
  return (Object.keys(X.MOMENTOS) as X.Momento[]).filter((m) => !ja.includes(m));
}
export async function responderEsforco(clienteId: string, b: { momento: X.Momento; nota: number; texto?: string | null }) {
  if (!(await momentosAbertos(clienteId)).includes(b.momento)) return false;
  await sql`INSERT INTO uso_esforco (cliente_id, momento, nota, texto) VALUES (${clienteId}, ${b.momento}, ${b.nota}, ${corta(b.texto, 600)})`;
  return true;
}
/** Microsoft Clarity (mapa de calor e gravações): o código do projeto vem de Integrações */
export const clarity = () => (env.CLARITY_PROJETO || "").trim() || null;

/* ───────────── medidas de cada cliente ativo ───────────── */
export interface Linha extends X.MedidasCliente { id: string; nome: string; consultor: string | null; especialista_id: string | null; ultimo_acesso: string | null }
export async function medidasDosClientes(so?: string): Promise<Linha[]> {
  const hoje = todaySP();
  const rs = await sql<Row[]>`
    WITH cl AS (
      SELECT c.id, coalesce(c.empresa, c.nome) AS nome, min(k.inicio) AS inicio, (array_agg(e.nome ORDER BY k.criado_em DESC))[1] AS consultor, (array_agg(k.especialista_id ORDER BY k.criado_em DESC))[1] AS especialista_id
      FROM clientes c JOIN contratos k ON k.cliente_id = c.id AND k.status = 'ativo' JOIN especialistas e ON e.id = k.especialista_id
      WHERE ${so ? sql`c.id = ${so}` : sql`true`} GROUP BY c.id),
    ac AS (SELECT coalesce(a.cliente_id, u.cliente_id) AS cliente_id, max(a.em) AS em FROM acessos a LEFT JOIN usuarios u ON u.id = a.usuario_id WHERE coalesce(a.cliente_id, u.cliente_id) IN (SELECT id FROM cl) GROUP BY 1),
    ev AS (SELECT cliente_id, max(em) AS em, count(*) FILTER (WHERE tipo = 'raiva' AND em > now() - interval '7 days')::int AS raiva,
        count(*) FILTER (WHERE tipo = 'morto' AND em > now() - interval '7 days')::int AS mortos, count(*) FILTER (WHERE tipo = 'erro' AND em > now() - interval '7 days')::int AS erros,
        (array_agg(area ORDER BY em DESC) FILTER (WHERE tipo IN ('raiva','morto') AND em > now() - interval '7 days'))[1] AS area_atrito,
        (array_agg(alvo ORDER BY em DESC) FILTER (WHERE tipo = 'erro' AND em > now() - interval '7 days'))[1] AS ultimo_erro,
        (array_agg(alvo ORDER BY em DESC) FILTER (WHERE tipo = 'passo'))[1] AS passo
      FROM uso_eventos WHERE cliente_id IN (SELECT id FROM cl) AND em > now() - interval '90 days' GROUP BY 1),
    nb AS (SELECT DISTINCT ON (cliente_id) cliente_id, momento, nota, texto FROM uso_esforco WHERE cliente_id IN (SELECT id FROM cl) AND nota <= 2 AND em > now() - interval '30 days' ORDER BY cliente_id, nota, em DESC),
    ta AS (SELECT k.cliente_id, count(*)::int AS n FROM tarefas t JOIN contratos k ON k.id = t.contrato_id WHERE k.status = 'ativo' AND t.responsavel = 'cliente' AND t.status = 'aberta' AND t.prazo < ${hoje}::date GROUP BY 1)
    SELECT cl.*, greatest(ac.em, ev.em) AS ultimo, coalesce(ev.raiva, 0) AS raiva, coalesce(ev.mortos, 0) AS mortos, coalesce(ev.erros, 0) AS erros, ev.area_atrito, ev.ultimo_erro, ev.passo,
      o.veterano, o.concluido_em, o.atualizado_em AS onb_em, nb.momento, nb.nota, nb.texto, coalesce(ta.n, 0) AS atrasadas
    FROM cl LEFT JOIN ac ON ac.cliente_id = cl.id LEFT JOIN ev ON ev.cliente_id = cl.id LEFT JOIN onboarding_clientes o ON o.cliente_id = cl.id
      LEFT JOIN nb ON nb.cliente_id = cl.id LEFT JOIN ta ON ta.cliente_id = cl.id ORDER BY cl.nome`;
  const dias = (d: unknown) => (d ? Math.max(0, Math.floor((Date.now() - new Date(d as string).getTime()) / 86400_000)) : null);
  return rs.map((r) => {
    const noOnboarding = !!r.onb_em && !r.veterano && !r.concluido_em;
    return { id: r.id, nome: r.nome, consultor: r.consultor, especialista_id: r.especialista_id, ultimo_acesso: r.ultimo ? new Date(r.ultimo).toISOString() : null,
      ativo: true, dias_de_contrato: dias(r.inicio) ?? 0, dias_sem_entrar: dias(r.ultimo), etapa: noOnboarding ? "perfil" : r.veterano || r.concluido_em ? "livre" : null,
      passo_atual: noOnboarding ? r.passo?.replace(/^\d+\.\s*/, "") ?? null : null, dias_no_passo: noOnboarding ? dias(r.onb_em) : null,
      raiva: r.raiva, mortos: r.mortos, erros: r.erros, area_atrito: r.area_atrito, ultimo_erro: r.ultimo_erro,
      nota_baixa: r.nota ? { momento: r.momento, nota: r.nota, texto: r.texto } : null, tarefas_atrasadas: r.atrasadas };
  });
}
const lido = (l: Linha) => { const s = X.sinais(l); return { ...l, sinais: s, nivel: X.nivel(s) }; };

/* ───────────── o painel da gestão ───────────── */
export async function painel(dias: number) {
  const clientes = (await medidasDosClientes()).map(lido);
  const alertas = await sql<Row[]>`SELECT cliente_id, sinal, texto, avisado_em, tratado_em, tratado_nome, tratado_texto FROM uso_alertas`;
  const areas = X.atrito(await sql<X.ContaArea[]>`SELECT coalesce(area, 'outro') AS area, count(DISTINCT cliente_id)::int AS clientes, count(*) FILTER (WHERE tipo IN ('clique','raiva','morto'))::int AS cliques,
      count(*) FILTER (WHERE tipo = 'raiva')::int AS raiva, count(*) FILTER (WHERE tipo = 'morto')::int AS mortos, count(*) FILTER (WHERE tipo = 'erro')::int AS erros
    FROM uso_eventos WHERE em > now() - make_interval(days => ${dias}) AND tipo <> 'tela' AND tipo <> 'passo' GROUP BY 1`);
  // mapa de cliques: onde os clientes clicam e onde travam
  const cliques = await sql<Row[]>`SELECT coalesce(area, 'outro') AS area, alvo, count(*)::int AS n, count(DISTINCT cliente_id)::int AS clientes, count(*) FILTER (WHERE tipo = 'raiva')::int AS raiva, count(*) FILTER (WHERE tipo = 'morto')::int AS mortos
    FROM uso_eventos WHERE em > now() - make_interval(days => ${dias}) AND tipo IN ('clique','raiva','morto') AND alvo IS NOT NULL GROUP BY 1, 2 ORDER BY 3 DESC LIMIT 60`;
  const erros = await sql<Row[]>`SELECT alvo AS mensagem, coalesce(area, 'outro') AS area, count(*)::int AS n, count(DISTINCT cliente_id)::int AS clientes, max(em) AS ultimo
    FROM uso_eventos WHERE em > now() - make_interval(days => ${dias}) AND tipo = 'erro' GROUP BY 1, 2 ORDER BY 3 DESC LIMIT 20`;
  const tempo = await sql<Row[]>`SELECT rota, sum(segundos)::bigint AS segundos, sum(visitas)::int AS visitas FROM paginas_tempo
    WHERE publico = 'cliente' AND dia > (now() AT TIME ZONE 'America/Sao_Paulo')::date - ${dias}::int GROUP BY 1 ORDER BY 2 DESC LIMIT 15`;
  const notas = await sql<Row[]>`SELECT e.momento, e.nota, e.texto, e.em, coalesce(c.empresa, c.nome) AS cliente, c.id AS cliente_id FROM uso_esforco e JOIN clientes c ON c.id = e.cliente_id
    WHERE e.em > now() - make_interval(days => ${Math.max(dias, 90)}) ORDER BY e.em DESC LIMIT 200`;
  const momentos = (Object.keys(X.MOMENTOS) as X.Momento[]).map((m) => { const e = X.esforco(notas.filter((n) => n.momento === m && Date.now() - new Date(n.em).getTime() < dias * 86400_000).map((n) => n.nota)); return { momento: m, nome: X.MOMENTOS[m].nome, ...e }; });
  const semanas = await sql<Row[]>`WITH x AS (SELECT cliente_id, em FROM uso_eventos WHERE em > now() - interval '8 weeks'
      UNION ALL SELECT coalesce(a.cliente_id, u.cliente_id), a.em FROM acessos a LEFT JOIN usuarios u ON u.id = a.usuario_id WHERE a.em > now() - interval '8 weeks' AND coalesce(a.cliente_id, u.cliente_id) IS NOT NULL)
    SELECT to_char(date_trunc('week', em AT TIME ZONE 'America/Sao_Paulo'), 'YYYY-MM-DD') AS semana, count(DISTINCT cliente_id)::int AS clientes FROM x GROUP BY 1 ORDER BY 1`;
  const funil = await funilOnboarding();
  const ativos = clientes.length, entraram_7d = clientes.filter((c) => c.dias_sem_entrar !== null && c.dias_sem_entrar < 7).length, nunca = clientes.filter((c) => c.dias_sem_entrar === null).length;
  const comDif = clientes.filter((c) => c.nivel === "dificuldade").length;
  const base: X.Painel = { clientes_ativos: ativos, entraram_7d, nunca_entraram: nunca, funil, areas, momentos: momentos.map((m) => ({ momento: m.momento, n: m.n, media: m.media })), com_dificuldade: comDif };
  const geral = X.esforco(notas.filter((n) => Date.now() - new Date(n.em).getTime() < dias * 86400_000).map((n) => n.nota));
  return {
    dias, clarity: !!clarity(),
    numeros: { clientes_ativos: ativos, entraram_7d, nunca_entraram: nunca, com_dificuldade: comDif, atencao: clientes.filter((c) => c.nivel === "atencao").length, esforco: geral,
      problemas: areas.reduce((s, a) => s + a.problemas, 0), cliques: areas.reduce((s, a) => s + a.cliques, 0) },
    semanas, funil, areas, cliques: cliques.map((c) => ({ ...c, nome_area: X.nomeArea(c.area) })), erros: erros.map((e) => ({ ...e, nome_area: X.nomeArea(e.area) })),
    tempo: tempo.map((t) => ({ ...t, segundos: Number(t.segundos) })), momentos,
    notas: notas.filter((n) => n.texto || n.nota <= 3).slice(0, 60).map((n) => ({ ...n, momento_nome: X.MOMENTOS[n.momento as X.Momento]?.nome ?? n.momento })),
    clientes: clientes.map((c) => ({ id: c.id, nome: c.nome, consultor: c.consultor, ultimo_acesso: c.ultimo_acesso, nivel: c.nivel, sinais: c.sinais, alertas: alertas.filter((a) => a.cliente_id === c.id) }))
      .sort((a, b) => ["dificuldade", "atencao", "bem"].indexOf(a.nivel) - ["dificuldade", "atencao", "bem"].indexOf(b.nivel) || a.nome.localeCompare(b.nome)),
    achados: X.achados(base),
  };
}
/** onboarding: em cada passo, quantos chegaram e quantos concluíram (só clientes novos; quem já era cliente pulou a entrada) */
async function funilOnboarding() {
  const { passos } = await lerConfig();
  const rs = await sql<{ feitos: string[] | null; concluido: boolean }[]>`SELECT feitos, concluido_em IS NOT NULL AS concluido FROM onboarding_clientes WHERE veterano IS NOT TRUE AND criado_em > now() - interval '180 days'`;
  const lista = passos;
  return lista.map((p, i) => {
    const fizeram = rs.filter((r) => (r.feitos ?? []).includes(p.id)).length;
    // parado aqui: não concluiu e este é o primeiro passo que falta
    const parados = rs.filter((r) => !r.concluido && lista.findIndex((x) => !(r.feitos ?? []).includes(x.id)) === i).length;
    return { passo: p.id, titulo: p.titulo, chegaram: fizeram + parados, fizeram };
  }).filter((f) => f.chegaram > 0);
}

/* ───────────── um cliente (ficha) ───────────── */
export async function doCliente(id: string) {
  const [l] = await medidasDosClientes(id);
  const notas = await sql<Row[]>`SELECT momento, nota, texto, em FROM uso_esforco WHERE cliente_id = ${id} ORDER BY em DESC LIMIT 10`;
  const ultimos = await sql<Row[]>`SELECT tipo, area, alvo, em FROM uso_eventos WHERE cliente_id = ${id} AND tipo IN ('raiva','morto','erro','passo') ORDER BY em DESC LIMIT 15`;
  const alertas = await sql<Row[]>`SELECT sinal, texto, avisado_em, tratado_em, tratado_nome, tratado_texto FROM uso_alertas WHERE cliente_id = ${id}`;
  const cliques = await sql<Row[]>`SELECT coalesce(area, 'outro') AS area, count(*)::int AS n FROM uso_eventos WHERE cliente_id = ${id} AND tipo IN ('clique','raiva','morto') AND em > now() - interval '30 days' GROUP BY 1 ORDER BY 2 DESC LIMIT 6`;
  if (!l) return { ativo: false, nivel: "bem" as X.Nivel, sinais: [], ultimo_acesso: null, notas, ultimos: [], alertas, cliques: [] };
  const x = lido(l);
  return { ativo: true, nivel: x.nivel, sinais: x.sinais, ultimo_acesso: l.ultimo_acesso, notas: notas.map((n) => ({ ...n, momento_nome: X.MOMENTOS[n.momento as X.Momento]?.nome })),
    ultimos: ultimos.map((u) => ({ ...u, nome_area: X.nomeArea(u.area) })), alertas, cliques: cliques.map((c) => ({ ...c, nome_area: X.nomeArea(c.area) })) };
}
export async function tratar(clienteId: string, sinal: string, texto: string, nome: string) {
  const r = await sql`UPDATE uso_alertas SET tratado_em = now(), tratado_nome = ${nome}, tratado_texto = ${texto} WHERE cliente_id = ${clienteId} AND sinal = ${sinal} RETURNING 1`;
  if (!r.length) await sql`INSERT INTO uso_alertas (cliente_id, sinal, texto, tratado_em, tratado_nome, tratado_texto) VALUES (${clienteId}, ${sinal}, 'Registrado na ficha', now(), ${nome}, ${texto})`;
}

/* ───────────── avisos (de hora em hora, em horário de trabalho) ───────────── */
export async function rodadaExperiencia(agora = new Date()) {
  if (Math.random() < 0.05) { await sql`DELETE FROM uso_eventos WHERE em < now() - interval '180 days'`; }
  const sp = new Date(agora.toLocaleString("en-US", { timeZone: "America/Sao_Paulo" }));
  if (sp.getHours() < 9 || sp.getHours() >= 18 || [0, 6].includes(sp.getDay())) return 0;
  const ja = await sql<{ cliente_id: string; sinal: string; avisado_em: Date }[]>`SELECT cliente_id, sinal, avisado_em FROM uso_alertas`;
  let n = 0;
  for (const c of (await medidasDosClientes()).map(lido)) {
    for (const s of c.sinais.filter((x) => X.AVISA.includes(x.k))) {
      const a = ja.find((x) => x.cliente_id === c.id && x.sinal === s.k);
      if (a && Date.now() - new Date(a.avisado_em).getTime() < X.DIAS_ENTRE_AVISOS * 86400_000) continue;
      await sql`INSERT INTO uso_alertas (cliente_id, sinal, texto) VALUES (${c.id}, ${s.k}, ${s.texto})
        ON CONFLICT (cliente_id, sinal) DO UPDATE SET texto = EXCLUDED.texto, avisado_em = now(), tratado_em = NULL, tratado_nome = NULL, tratado_texto = NULL`;
      const aviso = { tipo: "experiencia", titulo: `${c.nome}: ${X.SINAIS[s.k].nome.toLowerCase()}`, texto: `${s.texto} ${X.SINAIS[s.k].acao}`, link: `/clientes/${c.id}` };
      await notificarCargo("Sucesso do cliente", aviso);
      if (c.especialista_id) await sql`INSERT INTO notificacoes (especialista_id, tipo, titulo, texto, link) SELECT id, ${aviso.tipo}, ${aviso.titulo}, ${aviso.texto}, ${aviso.link} FROM especialistas WHERE id = ${c.especialista_id} AND ativo AND coalesce(cargo, '') <> 'Sucesso do cliente'`;
      n++;
    }
  }
  return n;
}

/* ───────────── plano de melhorias ───────────── */
/** medida de uma parte do painel num período: atrito e nota de esforço (nota só para as partes que têm pergunta) */
export async function medir(area: string | null, de: Date, ate: Date): Promise<X.Medida> {
  const [r] = await sql<Row[]>`SELECT count(*) FILTER (WHERE tipo IN ('clique','raiva','morto'))::int AS cliques, (count(*) FILTER (WHERE tipo = 'raiva') * 2 + count(*) FILTER (WHERE tipo = 'morto') + count(*) FILTER (WHERE tipo = 'erro') * 2)::int AS problemas
    FROM uso_eventos WHERE em >= ${de} AND em < ${ate} AND ${area ? sql`area = ${area}` : sql`true`}`;
  const momento = area === "onboarding" ? "onboarding" : area === "marcar" ? "marcar" : area === "tarefa" || area === "tarefas" ? "tarefa" : null;
  const ns = momento || !area ? (await sql<{ nota: number }[]>`SELECT nota FROM uso_esforco WHERE em >= ${de} AND em < ${ate} AND ${momento ? sql`momento = ${momento}` : sql`true`}`).map((x) => x.nota) : [];
  const e = X.esforco(ns);
  return { dias: Math.round((ate.getTime() - de.getTime()) / 86400_000), cliques: r!.cliques, problemas: r!.problemas, taxa: r!.cliques >= X.MIN_CLIQUES ? Math.round((r!.problemas / r!.cliques) * 1000) / 10 : null, nota: e.media, respostas: e.n };
}
export async function melhorias() {
  const rs = await sql<Row[]>`SELECT * FROM uso_melhorias ORDER BY status IN ('feita','descartada'), atualizado_em DESC`;
  return Promise.all(rs.map(async (m) => {
    const depois = m.status === "no_ar" || m.status === "feita" ? (m.no_ar_em ? await medir(m.area, new Date(m.no_ar_em), new Date()) : null) : null;
    return { ...m, nome_area: m.area ? X.nomeArea(m.area) : "Painel todo", depois, comparacao: depois ? X.comparar(m.antes, depois) : null };
  }));
}
export async function salvarMelhoria(id: string | null, b: { area?: string | null; problema?: string; mudanca?: string; status?: X.StatusMelhoria; resultado?: string | null }, nome: string) {
  if (!id) {
    // o "antes": os 30 dias até hoje
    const antes = await medir(b.area ?? null, new Date(Date.now() - 30 * 86400_000), new Date());
    await sql`INSERT INTO uso_melhorias (area, problema, mudanca, status, antes, por_nome) VALUES (${b.area ?? null}, ${b.problema!}, ${b.mudanca!}, ${b.status ?? "ideia"}, ${sql.json(antes as never)}, ${nome})`;
    return;
  }
  const [m] = await sql<Row[]>`SELECT status, area, no_ar_em FROM uso_melhorias WHERE id = ${id}`;
  if (!m) return;
  const campos: Row = {};
  for (const k of ["problema", "mudanca", "status", "resultado"] as const) if (b[k] !== undefined) campos[k] = b[k];
  if (b.status === "no_ar" && !m.no_ar_em) {
    // entrou no ar: o "antes" passa a ser os 30 dias até agora (a ideia pode ter esperado semanas)
    campos.no_ar_em = new Date(); campos.antes = sql.json((await medir(m.area, new Date(Date.now() - 30 * 86400_000), new Date())) as never);
  }
  if (Object.keys(campos).length) await sql`UPDATE uso_melhorias SET ${sql({ ...campos, atualizado_em: new Date() })} WHERE id = ${id}`;
}
