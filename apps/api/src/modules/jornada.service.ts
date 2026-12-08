/**
 * Jornada do cliente: tarefas do plano (responsável cliente) + aulas fixadas pelo consultor, por etapa, com o mínimo
 * necessário (obrigatórios) e o progresso de vídeo de quem está vendo. Escola (capa, logo, cor, modelo do certificado)
 * e o certificado da consultoria, congelado com hash e verificável pelo código.
 */
import { randomBytes } from "node:crypto";
import { contrato as C, faseDoContrato, jornada as J, todaySP, trilhas as T, video as V, type Fase } from "@place2u/domain";
import { sql, tenantAtual } from "../db.ts";
import { AppError, notFound } from "../lib/http.ts";
import type { Quem } from "./video.service.ts";

type Row = Record<string, any>;
const dia = (d: unknown) => (d instanceof Date ? d.toISOString() : String(d)).slice(0, 10);

/** capa do item: a capa do 1º vídeo, a miniatura do YouTube ou nada */
function capaDe(blocos: Row[] | null): string | null {
  for (const b of blocos ?? []) {
    if (b.capa) return b.capa;
    const f = (b.tipo === "video" || b.tipo === "link") ? V.fonteDoVideo(b.url, b.tipo) : null;
    if (f?.tipo === "youtube") return `https://i.ytimg.com/vi/${f.id}/hqdefault.jpg`;
  }
  return null;
}

export async function jornadaDoContrato(contratoId: string, quem: Quem | null = null) {
  const [k] = await sql<Row[]>`SELECT k.id, k.inicio, k.fim, k.status, k.tipo, k.cliente_id, e.nome AS consultor FROM contratos k JOIN especialistas e ON e.id = k.especialista_id WHERE k.id = ${contratoId}`;
  if (!k) throw notFound("Contrato não encontrado.");
  const hoje = todaySP(), atual = faseDoContrato(dia(k.inicio), hoje);
  const [tarefas, ajustes] = await Promise.all([
    sql<Row[]>`SELECT t.id, t.titulo, t.status, t.blocos, t.evento_id, t.criado_em, t.prazo, tr.fase AS fase_treino FROM tarefas t LEFT JOIN treinos tr ON tr.id = t.treino_id
      WHERE t.contrato_id = ${k.id} AND t.responsavel = 'cliente' AND t.status <> 'cancelada'`,
    sql<Row[]>`SELECT j.*, a.id AS aula, m.curso_id, tr.titulo AS aula_titulo, tr.blocos AS aula_blocos, tr.fase AS aula_fase, (cp.aula_id IS NOT NULL) AS aula_feita
      FROM jornada_itens j LEFT JOIN curso_aulas a ON a.id = j.aula_id LEFT JOIN curso_modulos m ON m.id = a.modulo_id LEFT JOIN treinos tr ON tr.id = a.treino_id
      LEFT JOIN curso_progresso cp ON cp.aula_id = j.aula_id AND cp.cliente_id = ${k.cliente_id} WHERE j.contrato_id = ${k.id}`,
  ]);
  const ajusteDe = new Map(ajustes.filter((a) => a.tarefa_id).map((a) => [a.tarefa_id as string, a]));
  const refs = [...tarefas.map((t) => t.id), ...ajustes.filter((a) => a.aula_id).map((a) => a.aula_id)];
  const eventos = new Map((await sql<Row[]>`SELECT id, inicio FROM eventos WHERE id = ANY(${[...tarefas.map((t) => t.evento_id), ...ajustes.map((a) => a.evento_id)].filter(Boolean)})`).map((e) => [e.id, e.inicio]));
  // quanto de vídeo quem está vendo já assistiu em cada página (somando os vídeos dela)
  const vistos = quem && refs.length ? await sql<Row[]>`SELECT ref_id, sum(assistido_s) AS a, sum(duracao_s) AS d FROM video_views WHERE quem = ${quem.quem} AND ref_id = ANY(${refs}) GROUP BY ref_id` : [];
  const pctDe = (id: string) => { const v = vistos.find((x) => x.ref_id === id); return v ? V.percentual(Number(v.a), Number(v.d)) : null; };
  const faseQuando = (d: unknown) => faseDoContrato(dia(k.inicio), dia(d));
  const itens = [
    ...tarefas.map((t) => { const a = ajusteDe.get(t.id); const ev = a?.evento_id ?? t.evento_id;
      return { chave: `tarefa:${t.id}`, tipo: "tarefa" as const, ref_id: t.id as string, curso_id: null as string | null, titulo: t.titulo as string, capa: capaDe(t.blocos), n_videos: V.videosDosBlocos(t.blocos).length,
        fase: (a?.fase ?? J.etapaDoItem(t.fase_treino, faseQuando(t.criado_em))) as Fase, ordem: a?.ordem ?? 0, obrigatorio: a?.obrigatorio ?? true, cumprido: t.status === "feita", prazo: t.prazo ? dia(t.prazo) : null,
        abordado_em: ev ? eventos.get(ev) ?? null : null, evento_id: ev ?? null, motivo: a?.motivo ?? null, pct_video: pctDe(t.id) }; }),
    ...ajustes.filter((a) => a.aula_id).map((a) => ({ chave: `aula:${a.aula_id}`, tipo: "aula" as const, ref_id: a.aula_id as string, curso_id: a.curso_id as string, titulo: a.aula_titulo as string, capa: capaDe(a.aula_blocos), n_videos: V.videosDosBlocos(a.aula_blocos).length,
      fase: (a.fase ?? J.etapaDoItem(a.aula_fase, faseQuando(a.criado_em))) as Fase, ordem: a.ordem, obrigatorio: a.obrigatorio, cumprido: !!a.aula_feita, prazo: null as string | null,
      abordado_em: a.evento_id ? eventos.get(a.evento_id) ?? null : null, evento_id: a.evento_id ?? null, motivo: a.motivo ?? null, pct_video: pctDe(a.aula_id) })),
  ];
  const resumo = J.resumoJornada(itens);
  // fora da Place2u, sem a metodologia no nome da etapa ("Mês 1 · Setup (P+L+A)" → "Mês 1")
  const casa = tenantAtual().schema === "public";
  const etapas = J.ETAPAS.map((e) => ({ id: e.id, label: casa ? e.label : e.label.replace(/ · .*$/, "").replace(/ \(.*\)$/, ""), curto: e.curto, descricao: e.descricao, estado: J.estadoEtapa(e.id, atual),
    itens: itens.filter((i) => i.fase === e.id).sort((a, b) => Number(b.obrigatorio) - Number(a.obrigatorio) || a.ordem - b.ordem || a.titulo.localeCompare(b.titulo)) }));
  const [cert] = await sql<Row[]>`SELECT codigo, emitido_em FROM certificados WHERE contrato_id = ${k.id} AND tipo = 'consultoria'`;
  return { contrato: { id: k.id, inicio: dia(k.inicio), fim: dia(k.fim), status: k.status, tipo: k.tipo, consultor: k.consultor }, fase_atual: atual, etapas, resumo,
    certificado: cert ? { codigo: cert.codigo, emitido_em: cert.emitido_em } : null, apto: J.aptoCertificado({ resumo, fim: dia(k.fim), status: k.status, hoje }) };
}

/** fixa/ajusta um item (aula da biblioteca ou ajuste de uma tarefa): upsert pelo par contrato × referência */
export async function salvarItem(contratoId: string, b: { tipo: "tarefa" | "aula"; ref_id: string; fase?: string | null; ordem?: number; obrigatorio?: boolean; evento_id?: string | null; motivo?: string | null }, por: string) {
  if (b.tipo === "tarefa") { const [t] = await sql`SELECT 1 FROM tarefas WHERE id = ${b.ref_id} AND contrato_id = ${contratoId}`; if (!t) throw notFound("Tarefa não encontrada neste contrato."); }
  else { const [a] = await sql`SELECT 1 FROM curso_aulas WHERE id = ${b.ref_id}`; if (!a) throw notFound("Aula não encontrada."); }
  if (b.evento_id) { const [e] = await sql`SELECT 1 FROM eventos WHERE id = ${b.evento_id} AND contrato_id = ${contratoId}`; if (!e) throw notFound("Reunião não é deste contrato."); }
  const col = b.tipo === "tarefa" ? "tarefa_id" : "aula_id";
  const campos: Row = {};
  for (const k of ["fase", "ordem", "obrigatorio", "evento_id", "motivo"] as const) if (b[k] !== undefined) campos[k] = b[k];
  await sql`INSERT INTO jornada_itens ${sql({ contrato_id: contratoId, tipo: b.tipo, [col]: b.ref_id, criado_por: por, ...campos })}
    ON CONFLICT (contrato_id, ${sql(col)}) DO ${Object.keys(campos).length ? sql`UPDATE SET ${sql(campos)}` : sql`NOTHING`}`;
}

// ── escola (config única): capa, logo, nome, cor e o modelo do certificado
export interface Escola { nome: string; capa_url: string | null; logo_url: string | null; cor: string; certificado: J.ModeloCertificado }
export async function escola(): Promise<Escola> {
  const [c] = await sql<{ valor: Partial<Escola> }[]>`SELECT valor FROM config WHERE chave = 'escola'`;
  const v = c?.valor ?? {};
  // outra consultoria: o nome dela e um certificado sem a assinatura da Place2u
  const t = tenantAtual(), casa = t.schema === "public";
  return { nome: v.nome ?? t.nome, capa_url: v.capa_url ?? null, logo_url: v.logo_url ?? null, cor: v.cor ?? "#ff6f21", certificado: { ...J.MODELO_CERTIFICADO, ...(casa ? {} : { assinante: t.nome, cargo: "", texto: J.MODELO_CERTIFICADO.texto.replace("da Place2u ", "") }), ...(v.certificado ?? {}) } };
}
export async function salvarEscola(e: Escola) {
  await sql`INSERT INTO config (chave, valor) VALUES ('escola', ${sql.json(e as never)}) ON CONFLICT (chave) DO UPDATE SET valor = EXCLUDED.valor, atualizado_em = now()`;
}

// ── certificado
export async function emitirCertificado(contratoId: string, por: { userId: string; gestao: boolean }, excecao: string | null) {
  const j = await jornadaDoContrato(contratoId);
  if (!j.apto.apto && !(por.gestao && excecao)) throw new AppError(409, `Ainda não dá para emitir: ${j.apto.motivo}${por.gestao ? " A gestão pode emitir com exceção, informando o motivo." : ""}`);
  const [k] = await sql<Row[]>`SELECT cl.nome, cl.empresa, cl.cnpj FROM contratos k JOIN clientes cl ON cl.id = k.cliente_id WHERE k.id = ${contratoId}`;
  const [{ s }] = await sql<{ s: string | null }[]>`SELECT sum(v.assistido_s)::text AS s FROM video_views v JOIN contratos k ON k.cliente_id = v.cliente_id WHERE k.id = ${contratoId}`;
  const e = await escola();
  const codigo = C.codigoVerificacao(randomBytes(12));
  const dados = { cliente: k!.nome, empresa: k!.empresa || k!.nome, cnpj: k!.cnpj ?? null, consultoria: j.contrato.tipo === "assessoria" ? "Assessoria" : "Consultoria", inicio: j.contrato.inicio, fim: j.contrato.fim, consultor: j.contrato.consultor,
    itens: j.resumo.cumpridos, horas: J.horasTxt(Number(s ?? 0)), modelo: e.certificado, escola: { nome: e.nome, logo_url: e.logo_url } };
  const hash = C.sha256Hex(C.jsonCanonico({ codigo, ...dados }));
  await sql`INSERT INTO certificados ${sql({ codigo, contrato_id: contratoId, dados: sql.json(dados as never), hash, emitido_por: por.userId, motivo_excecao: j.apto.apto ? null : excecao })}
    ON CONFLICT (contrato_id) WHERE tipo = 'consultoria' DO UPDATE SET codigo = EXCLUDED.codigo, dados = EXCLUDED.dados, hash = EXCLUDED.hash, emitido_por = EXCLUDED.emitido_por, emitido_em = now(), motivo_excecao = EXCLUDED.motivo_excecao`;
  return { codigo };
}
/**
 * Certificado do curso: sai quando a pessoa (equipe) ou o cliente conclui a última aula. Um por aluno e curso;
 * já emitido, devolve o mesmo código. Mesmo modelo da escola, com o texto de curso ({CURSO}), e o mesmo hash.
 */
export async function emitirCertificadoCurso(cursoId: string, aluno: { usuario_id: string } | { cliente_id: string }): Promise<string | null> {
  const equipe = "usuario_id" in aluno, col = equipe ? "usuario_id" : "cliente_id", id = equipe ? aluno.usuario_id : aluno.cliente_id;
  const ja = async () => (await sql<Row[]>`SELECT codigo FROM certificados WHERE tipo = 'curso' AND curso_id = ${cursoId} AND ${sql(col)} = ${id}`)[0]?.codigo as string | undefined;
  const existente = await ja();
  if (existente) return existente;
  const aulas = (await sql<Row[]>`SELECT a.id FROM curso_aulas a JOIN curso_modulos m ON m.id = a.modulo_id WHERE m.curso_id = ${cursoId}`).map((a) => a.id as string);
  const [{ n }] = await (equipe ? sql<{ n: number }[]>`SELECT count(*)::int AS n FROM curso_progresso_equipe WHERE usuario_id = ${id} AND aula_id = ANY(${aulas})`
    : sql<{ n: number }[]>`SELECT count(*)::int AS n FROM curso_progresso WHERE cliente_id = ${id} AND aula_id = ANY(${aulas})`);
  if (!aulas.length || n < aulas.length) return null;
  const [k] = await sql<Row[]>`SELECT titulo FROM cursos WHERE id = ${cursoId}`;
  const [p] = equipe ? await sql<Row[]>`SELECT nome, NULL AS empresa FROM usuarios WHERE id = ${id}` : await sql<Row[]>`SELECT nome, empresa FROM clientes WHERE id = ${id}`;
  const [{ s }] = await (equipe ? sql<{ s: string | null }[]>`SELECT sum(assistido_s)::text AS s FROM video_views WHERE usuario_id = ${id} AND cliente_id IS NULL AND ref_id = ANY(${aulas})`
    : sql<{ s: string | null }[]>`SELECT sum(assistido_s)::text AS s FROM video_views WHERE cliente_id = ${id} AND ref_id = ANY(${aulas})`);
  const e = await escola();
  const codigo = C.codigoVerificacao(randomBytes(12));
  const dados = { tipo: "curso", cliente: p!.nome, empresa: p!.empresa || e.nome, curso: k!.titulo, aulas: aulas.length, horas: J.horasTxt(Number(s ?? 0)), concluido_em: todaySP(),
    modelo: { ...e.certificado, texto: T.textoCertificadoCurso(aulas.length, Number(s ?? 0)) }, escola: { nome: e.nome, logo_url: e.logo_url } };
  const hash = C.sha256Hex(C.jsonCanonico({ codigo, ...dados }));
  await sql`INSERT INTO certificados ${sql({ codigo, tipo: "curso", curso_id: cursoId, [col]: id, dados: sql.json(dados as never), hash })} ON CONFLICT DO NOTHING`;
  return (await ja()) ?? null;
}
/** página pública: o certificado congelado + a conferência do hash (adulteração no banco aparece como inválido) */
export async function certificadoPublico(codigo: string) {
  const [c] = await sql<Row[]>`SELECT * FROM certificados WHERE codigo = ${codigo.toUpperCase()}`;
  if (!c) throw notFound("Certificado não encontrado. Confira o código.");
  return { codigo: c.codigo, emitido_em: c.emitido_em, dados: c.dados, hash: c.hash, valido: C.sha256Hex(C.jsonCanonico({ codigo: c.codigo, ...c.dados })) === c.hash };
}

/**
 * Relatório do que foi visto: para cada item da jornada, quando foi enviado ao cliente, quando abriu pela primeira vez,
 * quantas pessoas do cliente abriram, quanto do vídeo foi assistido (a melhor pessoa) e o estado.
 */
export async function consumoDoContrato(contratoId: string) {
  const j = await jornadaDoContrato(contratoId);
  const itens = j.etapas.flatMap((e) => e.itens.map((i) => ({ ...i, etapa: e.curto })));
  const ids = itens.map((i) => i.ref_id);
  const [regs, vistos] = ids.length ? await Promise.all([
    sql<Row[]>`SELECT tarefa_id, min(em) FILTER (WHERE tipo = 'orientacao_enviada') AS enviado_em, min(em) FILTER (WHERE tipo = 'vista') AS aberto_em, count(*) FILTER (WHERE tipo = 'vista')::int AS aberturas
      FROM tarefa_registros WHERE tarefa_id = ANY(${ids}) GROUP BY tarefa_id`,
    sql<Row[]>`SELECT ref_id, count(DISTINCT quem)::int AS pessoas, min(primeiro_em) AS primeiro_em, max(ultimo_em) AS ultimo_em,
      max(CASE WHEN duracao_s > 0 THEN round(100 * assistido_s / duracao_s) END)::int AS pct, sum(tentativas_sem_ver)::int AS sem_ver
      FROM video_views WHERE ref_id = ANY(${ids}) GROUP BY ref_id`,
  ]) : [[], []];
  const linhas = itens.map((i) => {
    const r = regs.find((x) => x.tarefa_id === i.ref_id), v = vistos.find((x) => x.ref_id === i.ref_id);
    const aberto_em = r?.aberto_em ?? v?.primeiro_em ?? null;
    const pct = v?.pct != null ? Math.min(100, v.pct) : null;
    return { chave: i.chave, tipo: i.tipo, ref_id: i.ref_id, titulo: i.titulo, etapa: i.etapa, obrigatorio: i.obrigatorio, n_videos: i.n_videos, prazo: i.prazo,
      enviado_em: r?.enviado_em ?? null, aberto_em, aberturas: r?.aberturas ?? 0, pessoas: v?.pessoas ?? 0, ultimo_em: v?.ultimo_em ?? null, pct, sem_ver: v?.sem_ver ?? 0,
      status: J.statusConsumo({ aberto: !!aberto_em, pct, n_videos: i.n_videos, concluido: i.cumprido }) };
  });
  const conta = (s: J.StatusConsumo) => linhas.filter((l) => l.status === s).length;
  return { resumo: { total: linhas.length, nao_abriu: conta("nao_abriu"), abriu: conta("abriu"), assistindo: conta("assistindo"), concluido: conta("concluido") }, linhas, minimo: j.resumo };
}
