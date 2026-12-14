/**
 * O jogo do cliente: junta tarefas, aulas fixadas, reuniões e respostas da semana e entrega o estado do personagem.
 * As missões da trilha só viram tarefa quando o cliente começa; até lá são só o caminho. As regras estão em domain/jogo.ts.
 */
import { avaliacao as A, faseDoContrato, evolucao as Ev, jogo as J, jornada as Jo, todaySP, type Fase } from "@place2u/domain";
import { sql } from "../db.ts";
import { AppError, notFound } from "../lib/http.ts";
import { avisarNotaBaixa } from "./avaliacao.service.ts";
import { aplicarTreino } from "./treinos.routes.ts";
import type { Autor } from "./evidencias.service.ts";
import type { Quem } from "./video.service.ts";

type Row = Record<string, any>;
const dia = (d: unknown) => (d instanceof Date ? d.toISOString() : String(d)).slice(0, 10);
const diaBR = (d: unknown) => new Date(d as string).toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
const ENCONTROS = sql`('reuniao_cliente','encontro_consultoria','assessoria')`;

/** o estado de vários contratos de uma vez (a carteira inteira sai com o mesmo número de consultas de um) */
export async function estados(ids: string[]) {
  if (!ids.length) return [];
  const hoje = todaySP();
  const [ks, jogos, tarefas, aulas, encontros, semanas, certs, recs, vistas, entradas] = await Promise.all([
    sql<Row[]>`SELECT k.id, k.inicio, k.fim, k.status, k.tipo, k.especialista_id, k.cliente_id, k.canais, e.nome AS consultor, cl.nome AS cliente, cl.empresa, cl.uf, cl.nicho, cl.faturamento_medio
      FROM contratos k JOIN especialistas e ON e.id = k.especialista_id JOIN clientes cl ON cl.id = k.cliente_id WHERE k.id = ANY(${ids})`,
    sql<Row[]>`SELECT j.*, u.nome AS validada_por_nome, a.nome AS apoio FROM jogos j LEFT JOIN usuarios u ON u.id = j.validada_por LEFT JOIN especialistas a ON a.id = j.apoio_id WHERE j.contrato_id = ANY(${ids})`,
    sql<Row[]>`SELECT t.id, t.contrato_id, t.titulo, t.status, t.frente, t.prazo, t.criado_em, t.concluida_em, t.treino_id, tr.fase, tr.frente AS frente_treino, ji.fase AS fase_fixa, ji.obrigatorio
      FROM tarefas t LEFT JOIN treinos tr ON tr.id = t.treino_id LEFT JOIN jornada_itens ji ON ji.tarefa_id = t.id AND ji.contrato_id = t.contrato_id WHERE t.contrato_id = ANY(${ids}) AND t.responsavel = 'cliente' ORDER BY t.criado_em`,
    sql<Row[]>`SELECT ji.aula_id AS id, ji.contrato_id, ji.fase AS fase_fixa, ji.obrigatorio, ji.criado_em, m.curso_id, tr.id AS treino_id, tr.titulo, tr.fase, tr.frente, cp.concluida_em, (cp.aula_id IS NOT NULL) AS feita
      FROM jornada_itens ji JOIN contratos k ON k.id = ji.contrato_id JOIN curso_aulas a ON a.id = ji.aula_id JOIN curso_modulos m ON m.id = a.modulo_id JOIN treinos tr ON tr.id = a.treino_id
      LEFT JOIN curso_progresso cp ON cp.aula_id = ji.aula_id AND cp.cliente_id = k.cliente_id WHERE ji.contrato_id = ANY(${ids})`,
    sql<Row[]>`SELECT ev.contrato_id, count(*)::int AS n, count(*) FILTER (WHERE EXISTS (SELECT 1 FROM avaliacoes a WHERE a.fonte = 'reuniao' AND a.ref_id = ev.id))::int AS notas
      FROM eventos ev WHERE ev.contrato_id = ANY(${ids}) AND ev.tipo IN ${ENCONTROS} AND ev.status = 'realizado' GROUP BY 1`,
    sql<Row[]>`SELECT contrato_id, semana, nota, comentario FROM jogo_semanas WHERE contrato_id = ANY(${ids}) ORDER BY semana DESC`,
    sql<Row[]>`SELECT contrato_id FROM certificados WHERE contrato_id = ANY(${ids}) AND tipo = 'consultoria'`,
    sql<Row[]>`SELECT id, contrato_id, habilidade, motivo, por_nome, por, criado_em FROM jogo_reconhecimentos WHERE contrato_id = ANY(${ids}) ORDER BY criado_em DESC`,
    sql<Row[]>`SELECT k.id AS contrato_id, count(*)::int AS n FROM contratos k JOIN curso_progresso cp ON cp.cliente_id = k.cliente_id WHERE k.id = ANY(${ids}) GROUP BY 1`,
    sql<Row[]>`SELECT k.id AS contrato_id FROM contratos k JOIN onboarding_clientes o ON o.cliente_id = k.cliente_id WHERE k.id = ANY(${ids}) AND o.concluido_em IS NOT NULL`,
  ]);
  const por = (xs: Row[]) => { const m = new Map<string, Row[]>(); for (const x of xs) m.set(x.contrato_id, [...(m.get(x.contrato_id) ?? []), x]); return m; };
  const tPor = por(tarefas), aPor = por(aulas), sPor = por(semanas), rPor = por(recs);
  return ks.map((k) => {
    const g = jogos.find((x) => x.contrato_id === k.id) ?? null, quando = (d: unknown) => faseDoContrato(dia(k.inicio), diaBR(d)), atual = Jo.etapaDoItem(null, faseDoContrato(dia(k.inicio), hoje));
    const reais: J.Real[] = [
      ...(tPor.get(k.id) ?? []).map((t) => ({ tipo: "tarefa" as const, id: t.id, treino_id: t.treino_id, titulo: t.titulo, frente: t.frente ?? t.frente_treino, fase: (t.fase_fixa ?? Jo.etapaDoItem(t.fase, quando(t.criado_em))) as Fase,
        obrigatorio: t.obrigatorio ?? true, feita: t.status === "feita", feita_em: t.concluida_em ? diaBR(t.concluida_em) : null, prazo: t.prazo ? dia(t.prazo) : null, cancelada: t.status === "cancelada" })),
      ...(aPor.get(k.id) ?? []).map((a) => ({ tipo: "aula" as const, id: a.id, curso_id: a.curso_id, treino_id: a.treino_id, titulo: a.titulo, frente: a.frente, fase: (a.fase_fixa ?? Jo.etapaDoItem(a.fase, quando(a.criado_em))) as Fase,
        obrigatorio: a.obrigatorio, feita: a.feita, feita_em: a.concluida_em ? diaBR(a.concluida_em) : null, prazo: null })),
    ];
    const enc = encontros.find((e) => e.contrato_id === k.id), sem = sPor.get(k.id) ?? [];
    const jogo = J.montarJogo({ inicio: g?.inicio ?? atual, aberta_ate: g?.aberta_ate ?? null, trilha: g?.trilha ?? [], comecadas: g?.comecadas ?? [], reais, reunioes: enc?.n ?? 0, notas_reuniao: enc?.notas ?? 0, semanas: sem.map((s) => dia(s.semana)), hoje, certificado: certs.some((c) => c.contrato_id === k.id),
      reconhecimentos: (rPor.get(k.id) ?? []).map((r) => ({ id: r.id, habilidade: r.habilidade, motivo: r.motivo, por: r.por_nome, por_id: r.por, em: diaBR(r.criado_em) })), treinando: g?.treinando ?? null, aulas_feitas: vistas.find((x) => x.contrato_id === k.id)?.n ?? 0, estagio: g?.estagio ?? 1, entrada: entradas.some((x) => x.contrato_id === k.id) });
    return { k, g, jogo, reunioes: (enc?.n ?? 0) as number, semanas: sem.map((s) => ({ semana: dia(s.semana), nota: s.nota as number, comentario: s.comentario as string | null })) };
  });
}
export type Estado = Awaited<ReturnType<typeof estados>>[number];

async function estado(contratoId: string): Promise<Estado> {
  const [e] = await estados([contratoId]);
  if (!e) throw notFound("Contrato não encontrado.");
  // etapa que abriu fica aberta, mesmo que o consultor acrescente algo nas anteriores
  if (e.g && Jo.ordemEtapa(e.jogo.aberta_ate) > Jo.ordemEtapa(e.g.aberta_ate)) await sql`UPDATE jogos SET aberta_ate = ${e.jogo.aberta_ate} WHERE contrato_id = ${contratoId}`;
  if (e.g && e.jogo.estagio > e.g.estagio) await sql`UPDATE jogos SET estagio = ${e.jogo.estagio} WHERE contrato_id = ${contratoId}`;
  return e;
}

/** quem ele escolheu ser, com o título concordando */
const visual = (e: Estado) => ({ avatar: (e.g?.avatar ?? null) as string | null, titulo: J.tituloDe(e.jogo.estagio, e.g?.avatar) });

/** o que o cliente vê */
export async function jogoDoCliente(contratoId: string, aulasAbertas = true) {
  const e = await estado(contratoId), hoje = todaySP(), semana = J.semanaParaContar(hoje), ativo = e.k.status === "ativo";
  // pergunta da semana: só de semana em que o contrato já existia havia alguns dias
  const perguntar = ativo && Date.parse(`${semana}T12:00:00Z`) + 2 * 86_400_000 >= Date.parse(`${dia(e.k.inicio)}T12:00:00Z`);
  // a orientação de como conduzir é da equipe: não vai para o cliente
  if (!aulasAbertas) e.jogo.etapas.forEach((x) => x.missoes.forEach((m) => { if (m.tipo === "aula" && m.estado !== "feita") m.estado = "trancada"; }));
  if (!aulasAbertas && e.jogo.proxima?.tipo === "aula") e.jogo.proxima = e.jogo.etapas.flatMap((x) => x.missoes).find((m) => m.estado === "aberta" || m.estado === "disponivel") ?? e.jogo.proxima;
  const { desenvolver: _, ...resto } = e.jogo, jogo = { ...resto, habilidades: resto.habilidades.map((h) => ({ ...h, reconhecimentos: h.reconhecimentos.map((r) => ({ ...r, por_id: null })) })) };
  return { contrato_id: e.k.id as string, nome: (e.k.cliente as string).split(" ")[0]!, ativo, personagem: (e.g?.personagem ?? null) as J.Personagem | null,
    sugestao: { canais: (e.k.canais ?? []).filter((c: string) => (J.CANAIS_JOGO as readonly string[]).includes(c)) as string[], uf: (e.k.uf ?? null) as string | null, nicho: (e.k.nicho ?? null) as string | null },
    aliados: { consultor: e.k.consultor as string, especialista: (e.g?.apoio ?? null) as string | null, validada: e.g?.validacao === "validada" },
    semana: perguntar ? { semana, resposta: e.semanas.find((s) => s.semana === semana) ?? null } : null, ...jogo, ...visual(e) };
}

/** o que a equipe vê na ficha do cliente */
export async function jogoDaEquipe(contratoId: string) {
  const e = await estado(contratoId);
  return { ...(await jogoDoCliente(contratoId)), consultor_id: e.k.especialista_id as string, cliente: (e.k.empresa || e.k.cliente) as string, semanas: e.semanas.slice(0, 8), desenvolver: e.jogo.desenvolver, habilidades: e.jogo.habilidades,
    dica: e.g ? J.DICA_ESTILO[(e.g.personagem as J.Personagem).estilo] : null,
    validacao: e.g ? { situacao: e.g.validacao as "montando" | "pedida" | "validada", apoio_id: e.g.apoio_id as string | null, apoio: e.g.apoio as string | null, por: e.g.validada_por_nome as string | null, em: e.g.validada_em as string | null } : null };
}

const biblioteca = () => sql<J.TreinoJogo[]>`SELECT id, titulo, frente, fase, semana, canal, nivel, nichos, ufs, faixas FROM treinos WHERE ativo AND responsavel = 'cliente' AND fase = ANY(${Jo.ETAPAS.map((x) => x.id)})`;

/** cria o personagem (ou muda as respostas): a trilha é refeita e o que já foi começado continua */
export async function salvarPersonagem(contratoId: string, { avatar, ...p }: J.Personagem & { avatar?: J.AvatarId | null }) {
  const e = await estado(contratoId);
  if (e.k.status !== "ativo") throw new AppError(409, "Este contrato não está ativo.");
  const inicio = (e.g?.inicio ?? J.etapaInicial(faseDoContrato(dia(e.k.inicio), todaySP()), p)) as Fase, comecadas: string[] = e.g?.comecadas ?? [];
  const jaFeitas = e.g ? (e.g.trilha as J.PassoTrilha[]).filter((t) => comecadas.includes(t.treino_id)) : [];
  const nova = J.montarTrilha(p, await biblioteca(), inicio, { faturamento_medio: e.k.faturamento_medio == null ? null : Number(e.k.faturamento_medio), fora: e.g?.fora ?? [] });
  const trilha = [...jaFeitas, ...nova.filter((t) => !jaFeitas.some((x) => x.treino_id === t.treino_id))];
  await sql`INSERT INTO jogos (contrato_id, personagem, inicio, aberta_ate, trilha, avatar) VALUES (${contratoId}, ${sql.json(p as never)}, ${inicio}, ${inicio}, ${sql.json(trilha as never)}, ${avatar ?? null})
    ON CONFLICT (contrato_id) DO UPDATE SET personagem = EXCLUDED.personagem, trilha = EXCLUDED.trilha, avatar = coalesce(EXCLUDED.avatar, jogos.avatar), atualizado_em = now(),
      validacao = CASE WHEN jogos.personagem = EXCLUDED.personagem THEN jogos.validacao ELSE 'montando' END`;
  // o cadastro ganha o que ainda estava vazio; o que a equipe preencheu não muda
  await sql`UPDATE clientes SET uf = coalesce(uf, ${p.uf}), nicho = coalesce(nullif(nicho, ''), ${p.nicho}) WHERE id = ${e.k.cliente_id}`;
}

/** troca só a aparência: trilha, força e conferência ficam como estão */
export async function trocarAvatar(contratoId: string, avatar: J.AvatarId) {
  const r = await sql`UPDATE jogos SET avatar = ${avatar}, atualizado_em = now() WHERE contrato_id = ${contratoId}`;
  if (!r.count) throw new AppError(409, "Responda as perguntas primeiro: é delas que sai a sua trilha.");
}

/** o que ele quer desenvolver agora; quem conduz fica sabendo */
export async function treinar(contratoId: string, habilidade: string | null, avisar: boolean) {
  const [r] = await sql<Row[]>`UPDATE jogos j SET treinando = ${habilidade}, atualizado_em = now() FROM contratos k JOIN clientes cl ON cl.id = k.cliente_id, (SELECT treinando FROM jogos WHERE contrato_id = ${contratoId}) antes
    WHERE j.contrato_id = ${contratoId} AND k.id = j.contrato_id RETURNING k.especialista_id, k.cliente_id, coalesce(cl.empresa, cl.nome) AS cliente, antes.treinando AS antes`;
  if (!r) throw new AppError(409, "Primeiro responda as perguntas: é delas que sai a trilha.");
  if (avisar && habilidade && habilidade !== r.antes) await sql`INSERT INTO notificacoes (especialista_id, tipo, titulo, texto, link) SELECT id, 'trilha', ${`${r.cliente} quer desenvolver: ${Ev.nomeHabilidade(habilidade)}`.slice(0, 200)}, 'Leve isso para a próxima reunião.', ${`/clientes/${r.cliente_id}?aba=jornada`} FROM especialistas WHERE id = ${r.especialista_id} AND ativo`;
}
/** alguém da equipe viu o cliente fazer e confirma, com o motivo */
export async function reconhecer(contratoId: string, b: { habilidade: string; motivo: string }, por: { id: string; nome: string }) {
  if (!Ev.reconhecivel(b.habilidade)) throw new AppError(422, "Esta o sistema mede sozinho, pelo que o cliente faz.");
  const [k] = await sql<Row[]>`SELECT status FROM contratos WHERE id = ${contratoId}`;
  if (k?.status !== "ativo") throw new AppError(409, "Este contrato não está ativo.");
  const r = await sql`INSERT INTO jogo_reconhecimentos (contrato_id, habilidade, motivo, por, por_nome) VALUES (${contratoId}, ${b.habilidade}, ${b.motivo}, ${por.id}, ${por.nome}) ON CONFLICT DO NOTHING`;
  if (!r.count) throw new AppError(409, "Esta competência já foi reconhecida hoje.");
}

/** o cliente começa uma missão destrancada: ela vira tarefa do plano, com prazo e passo a passo */
export async function comecarMissao(contratoId: string, treinoId: string, por: Autor) {
  const e = await estado(contratoId);
  if (e.k.status !== "ativo") throw new AppError(409, "Este contrato não está ativo.");
  const m = e.jogo.etapas.flatMap((x) => x.missoes).find((x) => x.tipo === "modelo" && x.ref_id === treinoId);
  if (!m) { // dois toques seguidos, ou já começada em outra aba: abre a que existe
    const [t] = await sql<Row[]>`SELECT id FROM tarefas WHERE contrato_id = ${contratoId} AND treino_id = ${treinoId} AND status <> 'cancelada' ORDER BY criado_em DESC LIMIT 1`;
    if (t) return t.id as string;
    throw notFound("Missão não encontrada.");
  }
  if (m.estado !== "disponivel") throw new AppError(409, "Esta missão ainda está trancada. Complete a etapa anterior.");
  const [t] = await sql<Row[]>`SELECT * FROM treinos WHERE id = ${treinoId} AND ativo`;
  if (!t) throw notFound("Esta missão saiu da biblioteca. Fale com o seu consultor.");
  const [minha] = await sql`UPDATE jogos SET comecadas = array_append(comecadas, ${treinoId}) WHERE contrato_id = ${contratoId} AND NOT (${treinoId} = ANY(comecadas)) RETURNING contrato_id`;
  if (!minha) throw new AppError(409, "Esta missão já está sendo aberta. Atualize a página.");
  try { return await aplicarTreino(t, contratoId, { responsavel: "cliente", por }); }
  catch (err) { await sql`UPDATE jogos SET comecadas = array_remove(comecadas, ${treinoId}) WHERE contrato_id = ${contratoId}`; throw err; }
}

/** como foi a semana: nota e, até 4, uma frase. O consultor, o especialista e a gestão leem. */
export async function responderSemana(contratoId: string, q: Quem, b: { nota: number; comentario?: string | null }) {
  if (!A.podeEnviar(b.nota, b.comentario)) throw new AppError(422, "Conte em uma frase o que faltou: com até 4 estrelas o comentário é obrigatório.");
  const e = await estado(contratoId), semana = J.semanaParaContar(todaySP()), comentario = b.comentario?.trim() || null, antes = e.semanas.find((s) => s.semana === semana);
  if (e.k.status !== "ativo") throw new AppError(409, "Este contrato não está ativo.");
  await sql`INSERT INTO jogo_semanas (contrato_id, semana, nota, comentario, quem, nome) VALUES (${contratoId}, ${semana}, ${b.nota}, ${comentario}, ${q.quem}, ${q.nome})
    ON CONFLICT (contrato_id, semana) DO UPDATE SET nota = EXCLUDED.nota, comentario = EXCLUDED.comentario, quem = EXCLUDED.quem, nome = EXCLUDED.nome, atualizado_em = now()`;
  if (A.ehAlerta(b.nota) && !(antes && A.ehAlerta(antes.nota))) await avisarNotaBaixa(`${e.k.empresa || e.k.cliente}: semana nota ${b.nota} de 5`, comentario ?? "", `/clientes/${e.k.cliente_id}?aba=jornada`, [e.k.especialista_id, e.g?.apoio_id ?? null]);
  return { semana, nota: b.nota, comentario };
}

// ── a equipe ajusta a trilha
const reabrir = (meuApoio: boolean) => (meuApoio ? sql`` : sql`, validacao = 'montando'`);
export async function tirarMissao(contratoId: string, treinoId: string, apoio: boolean) {
  const [r] = await sql`UPDATE jogos SET fora = array_append(array_remove(fora, ${treinoId}), ${treinoId}), atualizado_em = now() ${reabrir(apoio)},
      trilha = (SELECT coalesce(jsonb_agg(x ORDER BY o), '[]'::jsonb) FROM jsonb_array_elements(trilha) WITH ORDINALITY AS t(x, o) WHERE x->>'treino_id' <> ${treinoId})
    WHERE contrato_id = ${contratoId} AND NOT (${treinoId} = ANY(comecadas)) RETURNING contrato_id`;
  if (!r) throw new AppError(409, "Esta missão já foi começada. Cancele a tarefa no plano de ação.");
}
export async function porMissao(contratoId: string, treinoId: string, fase: string, apoio: boolean) {
  const [t] = await sql<Row[]>`SELECT id, titulo, frente FROM treinos WHERE id = ${treinoId} AND ativo`;
  if (!t) throw notFound("Missão não encontrada na biblioteca.");
  const [r] = await sql`UPDATE jogos SET fora = array_remove(fora, ${treinoId}), atualizado_em = now() ${reabrir(apoio)}, trilha = trilha || ${sql.json([{ treino_id: t.id, fase, titulo: t.titulo, frente: t.frente }] as never)}::jsonb
    WHERE contrato_id = ${contratoId} AND NOT (trilha @> ${sql.json([{ treino_id: treinoId }] as never)}::jsonb) RETURNING contrato_id`;
  if (!r) throw new AppError(409, "Esta missão já está na trilha.");
}
/** missões da biblioteca que ainda não estão na trilha deste cliente */
export async function missoesParaPor(contratoId: string) {
  const [g] = await sql<Row[]>`SELECT trilha FROM jogos WHERE contrato_id = ${contratoId}`;
  const tem = new Set(((g?.trilha ?? []) as J.PassoTrilha[]).map((t) => t.treino_id));
  return (await biblioteca()).filter((t) => !tem.has(t.id)).map((t) => ({ id: t.id, titulo: t.titulo, frente: t.frente, fase: t.fase })).sort((a, b) => a.titulo.localeCompare(b.titulo));
}

// ── as listas: clientes da carteira e consultores do time
const resumo = (e: Estado, hoje: string) => {
  const etapa = e.jogo.etapas.find((x) => x.id === e.jogo.etapa_atual)!, desde = e.jogo.ultima_missao ?? dia(e.g?.criado_em ?? e.k.inicio);
  const tec = (nivel: number) => e.jogo.habilidades.filter((h) => h.tipo === "tecnica" && h.nivel >= nivel).length;
  return { contrato_id: e.k.id as string, cliente_id: e.k.cliente_id as string, nome: (e.k.empresa || e.k.cliente) as string, consultor_id: e.k.especialista_id as string, consultor: e.k.consultor as string, tem_personagem: !!e.g,
    nivel: e.jogo.nivel, ...visual(e), forma: e.jogo.forma, pecas: e.jogo.pecas.map((p) => ({ id: p.id, nivel: p.nivel })), etapa: etapa.nome, etapa_feitas: etapa.feitas, etapa_total: etapa.total, feitas: e.jogo.feitas, total: e.jogo.total, pct: e.jogo.pct,
    etapas_vencidas: e.jogo.etapas.filter((x) => x.estado === "vencida").length, medalhas: e.jogo.medalhas.filter((m) => m.ganha).length, atrasadas: e.jogo.atrasadas, proxima: e.jogo.proxima?.titulo ?? null, ultima_missao: e.jogo.ultima_missao,
    estagio: e.jogo.estagio, dominadas: tec(3), praticando: tec(2), treinando: e.jogo.treinando ? Ev.nomeHabilidade(e.jogo.treinando) : null, parado: J.estaParado({ faltam: e.jogo.total - e.jogo.feitas, desde, hoje }), semana: e.semanas[0] ?? null, validacao: (e.g?.validacao ?? null) as string | null, apoio_id: (e.g?.apoio_id ?? null) as string | null, apoio: (e.g?.apoio ?? null) as string | null };
};
export type ResumoCliente = ReturnType<typeof resumo>;
/** clientes ativos: de uma pessoa (consultor ou especialista de apoio) ou de todos */
async function ativos(pessoa: string | null) {
  const ids = (await sql<Row[]>`SELECT k.id FROM contratos k LEFT JOIN jogos j ON j.contrato_id = k.id WHERE k.status = 'ativo' ${pessoa ? sql`AND (k.especialista_id = ${pessoa} OR j.apoio_id = ${pessoa})` : sql``}`).map((k) => k.id as string);
  return estados(ids);
}
async function lerTime(es: Estado[], hoje: string) {
  const entregas = await sql<Row[]>`SELECT contrato_id, count(*)::int AS n FROM tarefas WHERE contrato_id = ANY(${es.map((e) => e.k.id)}) AND responsavel = 'especialista' AND status = 'feita' GROUP BY 1`;
  const corte = new Date(Date.parse(`${hoje}T12:00:00Z`) - 30 * 86_400_000).toISOString().slice(0, 10);
  const por = new Map<string, Estado[]>(); for (const e of es) por.set(e.k.especialista_id, [...(por.get(e.k.especialista_id) ?? []), e]);
  return [...por].map(([id, xs]) => {
    const rs = xs.map((x) => resumo(x, hoje)), soma = (f: (r: ResumoCliente) => number) => rs.reduce((s, r) => s + f(r), 0), notas = xs.flatMap((x) => x.semanas);
    const d: J.DadosConsultor = { clientes: xs.length, com_personagem: rs.filter((r) => r.tem_personagem).length, validadas: rs.filter((r) => r.validacao === "validada").length, missoes: soma((r) => r.feitas), etapas: soma((r) => r.etapas_vencidas), reunioes: xs.reduce((s, x) => s + x.reunioes, 0),
      entregas: entregas.filter((t) => xs.some((x) => x.k.id === t.contrato_id)).reduce((s, t) => s + t.n, 0), semanas: notas.length, semanas_boas: notas.filter((n) => n.nota >= 4).length, parados: rs.filter((r) => r.parado).length,
      reconhecidas: xs.reduce((s, x) => s + x.jogo.habilidades.reduce((n, h) => n + h.reconhecimentos.length, 0), 0), estagios: soma((r) => r.estagio - 1) };
    return { id, nome: xs[0]!.k.consultor as string, ...d, ...J.lerConsultor(d), missoes_30: xs.flatMap((x) => x.jogo.etapas.flatMap((t) => t.missoes)).filter((m) => m.feita_em && m.feita_em >= corte).length,
      pct_medio: rs.length ? Math.round(soma((r) => r.pct) / rs.length) : 0, nota_semana: A.media(notas.slice(0, 40).map((n) => n.nota)), atrasadas: soma((r) => r.atrasadas) };
  });
}
export async function progresso(pessoa: string | null) {
  const hoje = todaySP(), es = await ativos(pessoa);
  return { clientes: es.map((e) => resumo(e, hoje)), consultores: await lerTime(es, hoje) };
}
