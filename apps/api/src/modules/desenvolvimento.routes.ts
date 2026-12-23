/**
 * Desenvolvimento das pessoas (Gestão › Desenvolvimento): o painel do supervisor que veio do "Painel Squad ML".
 * Foco no prestador: carteira e saúde (Merovíngio), ocupação, matriz de competências com histórico, DISC, 1:1 e feedback
 * com data para conferir. As regras e os insights são puros (@place2u/domain › desenvolvimento).
 * Diretor e head veem e editam tudo; a própria pessoa vê a própria ficha (transparência do desenvolvimento).
 */
import { Hono } from "hono";
import { z } from "zod";
import { desenvolvimento as D, saude as S, tiposUsuario as TU } from "@place2u/domain";
import { sql } from "../db.ts";
import { body, forbidden, notFound } from "../lib/http.ts";
import type { Viewer } from "../lib/auth.ts";
import { audit } from "../lib/audit.ts";
import { leiturasDaCarteira } from "./merovingio.routes.ts";

export const desenvolvimentoRoutes = new Hono();
type Row = Record<string, any>;
const gestao = (v: Viewer) => v.isAdmin || v.agendaDeTodos;
const exigeGestao = (v: Viewer) => { if (!gestao(v)) throw forbidden("Só a gestão acompanha o desenvolvimento do time."); };
/** head de área (Marketing, Canais, CS, Comercial) só alcança a própria equipe; head geral e diretoria, todos */
const exigePessoa = async (v: Viewer, id: string) => {
  exigeGestao(v);
  if (v.isAdmin || !v.tipo || !TU.EQUIPE_DO_HEAD[v.tipo]) return;
  const [p] = await sql<Row[]>`SELECT coalesce(u.papel, 'especialista') AS papel, u.tipo_uso, e.cargo FROM especialistas e LEFT JOIN usuarios u ON u.id = e.usuario_id WHERE e.id = ${id}`;
  if (!p || !TU.alcancaPessoa(v.tipo, p as { papel: string })) throw forbidden("Esta pessoa não é da sua equipe.");
};
/** o status e o "posso contar para" são decisão da liderança: só diretoria e head */
const exigeHead = (v: Viewer) => { if (!v.isAdmin && v.papel !== "head") throw forbidden("Só o head e a diretoria mudam o status do parceiro."); };
const exigeRegistro = async (v: Viewer, id: string) => {
  exigeGestao(v);
  const [r] = await sql<Row[]>`SELECT especialista_id FROM registros_dev WHERE id = ${id}`;
  if (!r) throw notFound("Registro não encontrado.");
  await exigePessoa(v, r.especialista_id);
};
/** as matrizes valem para a empresa toda: head de área usa, mas não altera */
const exigeMatrizes = (v: Viewer) => { exigeGestao(v); if (!v.isAdmin && v.tipo && TU.EQUIPE_DO_HEAD[v.tipo]) throw forbidden("As matrizes valem para todas as áreas: quem altera é a diretoria ou o head geral."); };
const dia = (d: unknown) => (d == null ? null : d instanceof Date ? d.toISOString().slice(0, 10) : String(d).slice(0, 10));
const hojeSP = async () => (await sql<{ h: string }[]>`SELECT to_char((now() AT TIME ZONE 'America/Sao_Paulo')::date, 'YYYY-MM-DD') AS h`)[0]!.h;

const PERFIL = sql`e.id, e.nome, e.cargo, e.funcao, e.canais, e.cor, e.foto_url, e.area, e.capacidade, e.capacidade_consultoria, e.capacidade_assessoria,
  e.disc, e.status_dev, e.pode_contar, to_char(coalesce(e.data_entrada, (SELECT pj.inicio_em FROM pj_prestadores pj WHERE pj.especialista_id = e.id)), 'YYYY-MM-DD') AS data_entrada,
  CASE WHEN e.data_entrada IS NULL THEN to_char(e.inicio_informado, 'YYYY-MM-DD') END AS inicio_informado, e.aniversario, e.mentor_id, e.interesse_consultor, e.prontidao, e.matriz, e.responde_a, e.usuario_id`;

/** competências ativas agrupadas por matriz */
async function matrizes() {
  const rs = await sql<Row[]>`SELECT id, nome, matriz, ordem FROM competencias WHERE ativa ORDER BY matriz, ordem, nome`;
  const m = new Map<string, Row[]>();
  for (const r of rs) m.set(r.matriz, [...(m.get(r.matriz) ?? []), { id: r.id, nome: r.nome, ordem: r.ordem }]);
  return [...m].map(([matriz, competencias]) => ({ matriz, competencias }));
}

/** O painel: todas as pessoas ativas com carteira, saúde, competências e cadência, mais os insights do dia. */
desenvolvimentoRoutes.get("/", async (c) => {
  const v = c.get("viewer"); exigeGestao(v);
  const hoje = await hojeSP();
  const pessoas = (await sql<Row[]>`SELECT ${PERFIL}, coalesce(u.papel, 'especialista') AS papel, u.tipo_uso FROM especialistas e LEFT JOIN usuarios u ON u.id = e.usuario_id WHERE e.ativo ORDER BY e.nome`)
    .filter((p) => v.isAdmin || TU.alcancaPessoa(v.tipo, p as { papel: string }));
  const ids = pessoas.map((p) => p.id as string);
  const [carteiras, notas, ultimas, registros, { leituras }, mats] = await Promise.all([
    sql<Row[]>`SELECT especialista_id, tipo, count(*)::int AS n FROM contratos WHERE status = 'ativo' AND especialista_id = ANY(${ids}) GROUP BY 1, 2`,
    sql<Row[]>`SELECT DISTINCT ON (a.especialista_id, a.competencia_id) a.especialista_id, k.nome, k.matriz, a.nota
      FROM avaliacoes_competencia a JOIN competencias k ON k.id = a.competencia_id AND k.ativa
      WHERE a.especialista_id = ANY(${ids}) ORDER BY a.especialista_id, a.competencia_id, a.em DESC, a.criado_em DESC`,
    sql<Row[]>`SELECT especialista_id, max(em) AS em FROM avaliacoes_competencia WHERE especialista_id = ANY(${ids}) GROUP BY 1`,
    sql<Row[]>`SELECT especialista_id, max(data) FILTER (WHERE tipo = 'um_a_um') AS um,
        count(*) FILTER (WHERE reavaliar_em < ${hoje}::date AND reavaliado_em IS NULL)::int AS vencidas,
        max(data) AS ultimo
      FROM registros_dev WHERE especialista_id = ANY(${ids}) GROUP BY 1`,
    leiturasDaCarteira(),
    matrizes(),
  ]);
  const porId = <T extends Row>(rs: T[]) => { const m = new Map<string, T[]>(); for (const r of rs) m.set(r.especialista_id, [...(m.get(r.especialista_id) ?? []), r]); return m; };
  const cartK = porId(carteiras), notK = porId(notas), ultK = porId(ultimas), regK = porId(registros);
  const corK = porId(leituras.map((l) => ({ especialista_id: l.especialista_id as string, cor: l.saude.cor })));

  const lista = pessoas.map((p) => {
    const matriz = p.matriz ?? D.matrizPadrao(p.cargo);
    const cart = cartK.get(p.id) ?? [], cores = corK.get(p.id) ?? [], reg = regK.get(p.id)?.[0];
    const pd: D.PessoaDev = {
      id: p.id, nome: p.nome, cargo: p.cargo, matriz, status_dev: p.status_dev, data_entrada: p.data_entrada, disc: p.disc,
      atende: p.funcao === "consultor",
      capacidade: { consultoria: p.capacidade_consultoria, assessoria: p.capacidade_assessoria, total: p.capacidade },
      carteira: {
        consultoria: cart.find((x) => x.tipo === "consultoria")?.n ?? 0, assessoria: cart.find((x) => x.tipo === "assessoria")?.n ?? 0,
        verde: cores.filter((x) => x.cor === "verde").length, amarelo: cores.filter((x) => x.cor === "amarelo").length, vermelho: cores.filter((x) => x.cor === "vermelho").length,
      },
      // só as notas da matriz da pessoa (trocar de matriz não mistura réguas)
      notas: Object.fromEntries((notK.get(p.id) ?? []).filter((n) => n.matriz === matriz).map((n) => [n.nome, n.nota])),
      ultima_avaliacao: dia(ultK.get(p.id)?.[0]?.em), ultimo_um_a_um: dia(reg?.um), reavaliacoes_vencidas: reg?.vencidas ?? 0,
    };
    return { ...pd, canais: p.canais, cor: p.cor, foto_url: p.foto_url, area: p.area, aniversario: p.aniversario, mentor_id: p.mentor_id, pode_contar: p.pode_contar, inicio_informado: p.inicio_informado,
      interesse_consultor: p.interesse_consultor, prontidao: p.prontidao, ocupacao: D.ocupacao(pd), meses: D.mesesDesde(p.data_entrada, hoje), ultimo_registro: dia(reg?.ultimo) };
  });
  return c.json({ hoje, pessoas: lista, insights: D.insights(lista, hoje), matrizes: mats });
});

/** Ficha de desenvolvimento de uma pessoa. */
desenvolvimentoRoutes.get("/pessoas/:id", async (c) => {
  const v = c.get("viewer"), id = c.req.param("id");
  // a ficha dos outros tem DISC e anotações da liderança: só diretoria e head (o CS enxerga clientes, não fichas de parceiros)
  if (v.especialistaId !== id) { if (!v.isAdmin && v.papel !== "head") throw forbidden("Só a liderança abre a ficha de outro parceiro."); await exigePessoa(v, id); }
  const [p] = await sql<Row[]>`SELECT ${PERFIL}, m.nome AS mentor_nome FROM especialistas e LEFT JOIN especialistas m ON m.id = e.mentor_id WHERE e.id = ${id}`;
  if (!p) throw notFound("Pessoa não encontrada.");
  const hoje = await hojeSP();
  const [avaliacoes, registros, { leituras }, mats] = await Promise.all([
    sql<Row[]>`SELECT a.id, a.competencia_id, k.nome, k.matriz, a.nota, to_char(a.em, 'YYYY-MM-DD') AS em FROM avaliacoes_competencia a JOIN competencias k ON k.id = a.competencia_id
      WHERE a.especialista_id = ${id} ORDER BY a.em, a.criado_em`,
    sql<Row[]>`SELECT r.id, r.tipo, to_char(r.data, 'YYYY-MM-DD') AS data, r.situacao, r.traco_disc, r.feedback, r.combinado, to_char(r.reavaliar_em, 'YYYY-MM-DD') AS reavaliar_em,
        r.evolucao, to_char(r.reavaliado_em, 'YYYY-MM-DD') AS reavaliado_em, u.nome AS autor
      FROM registros_dev r LEFT JOIN usuarios u ON u.id = r.autor_id WHERE r.especialista_id = ${id} ORDER BY r.data DESC, r.criado_em DESC`,
    leiturasDaCarteira(id),
    matrizes(),
  ]);
  const matriz = p.matriz ?? D.matrizPadrao(p.cargo), lidera = v.isAdmin || v.papel === "head";
  // o que a liderança anotou (inclusive o "ajuste acordado", que na prática é usado como anotação) não vai para a própria pessoa
  const proprios = v.especialistaId === id && !v.isAdmin;
  return c.json({
    // "posso contar para" é leitura da liderança: a própria pessoa não recebe
    hoje, pessoa: { ...p, pode_contar: lidera && !proprios ? p.pode_contar : undefined, matriz_efetiva: matriz, meses: D.mesesDesde(p.data_entrada, hoje) },
    competencias: mats.find((m) => m.matriz === matriz)?.competencias ?? [], matrizes: mats.map((m) => m.matriz),
    avaliacoes, registros: proprios ? [] : registros,
    carteira: leituras.map((l) => ({ contrato_id: l.contrato_id, cliente_id: l.cliente_id, cliente: l.cliente, tipo: l.tipo, fim: l.fim, arquetipo: l.arquetipo, cor: l.saude.cor, motivo: S.motivoDaCor(lidera ? l.saude : S.semReservado(l.saude)) })),
  });
});

const nivel = z.enum(Object.keys(D.NIVEIS_PRONTIDAO) as [string, ...string[]]);
const perfil = z.object({
  disc: z.object({ D: z.number().int().min(0).max(100), I: z.number().int().min(0).max(100), S: z.number().int().min(0).max(100), C: z.number().int().min(0).max(100) }).nullable(),
  status_dev: z.enum(Object.keys(D.STATUS_DEV) as [string, ...string[]]).nullable(),
  pode_contar: z.array(z.enum(Object.keys(D.POSSO_CONTAR) as [D.PossoContar, ...D.PossoContar[]])).max(10),
  data_entrada: z.string().date().nullable(),
  aniversario: z.string().regex(/^\d{2}\/\d{2}$/, "aniversário em DD/MM").nullable(),
  capacidade_consultoria: z.number().int().min(0).max(500).nullable(),
  capacidade_assessoria: z.number().int().min(0).max(500).nullable(),
  mentor_id: z.string().uuid().nullable(),
  interesse_consultor: z.boolean(),
  prontidao: z.record(z.enum(D.PRONTIDAO as unknown as [string, ...string[]]), nivel),
  matriz: z.string().trim().min(1).max(60).nullable(),
}).partial();

desenvolvimentoRoutes.patch("/pessoas/:id", async (c) => {
  const v = c.get("viewer"), id = c.req.param("id"); await exigePessoa(v, id);
  const b = await body(c, perfil);
  if (b.mentor_id === id) throw forbidden("A pessoa não pode ser mentora de si mesma.");
  const campos: Record<string, unknown> = { ...b };
  if (b.status_dev !== undefined || b.pode_contar !== undefined) {
    exigeHead(v);
    const [atual] = await sql<Row[]>`SELECT status_dev, pode_contar FROM especialistas WHERE id = ${id}`;
    if (!atual) throw notFound("Pessoa não encontrada.");
    campos.pode_contar = D.contarCom((b.status_dev === undefined ? atual.status_dev : b.status_dev) as D.StatusDev | null, b.pode_contar ?? atual.pode_contar);
  }
  if (b.data_entrada) campos.inicio_informado = null; // confirmado (ou corrigido) pela liderança
  if (b.disc !== undefined) campos.disc = b.disc ? sql.json(b.disc) : null;
  if (b.prontidao) campos.prontidao = sql.json(b.prontidao);
  if (!Object.keys(campos).length) return c.json({ ok: true });
  const r = await sql`UPDATE especialistas SET ${sql(campos)} WHERE id = ${id}`;
  if (!r.count) throw notFound("Pessoa não encontrada.");
  await audit(sql, { userId: v.userId, entidade: "especialista", entidadeId: id, acao: "desenvolvimento", depois: b });
  return c.json({ ok: true });
});

desenvolvimentoRoutes.post("/pessoas/:id/avaliacoes", async (c) => {
  const v = c.get("viewer"); await exigePessoa(v, c.req.param("id"));
  const b = await body(c, z.object({ em: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(), notas: z.array(z.object({ competencia_id: z.string().uuid(), nota: z.number().int().min(1).max(5) })).min(1).max(40) }));
  const id = c.req.param("id"), em = b.em ?? await hojeSP();
  await sql`INSERT INTO avaliacoes_competencia ${sql(b.notas.map((n) => ({ especialista_id: id, competencia_id: n.competencia_id, nota: n.nota, em, avaliado_por: v.userId })))}`;
  return c.json({ ok: true }, 201);
});

const registro = z.object({
  tipo: z.enum(Object.keys(D.TIPOS_REGISTRO) as [string, ...string[]]),
  data: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  situacao: z.string().trim().min(2).max(4000),
  traco_disc: z.enum(["D", "I", "S", "C"]).nullable().optional(),
  feedback: z.string().trim().max(4000).nullable().optional(),
  combinado: z.string().trim().max(4000).nullable().optional(),
  reavaliar_em: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
});
desenvolvimentoRoutes.post("/pessoas/:id/registros", async (c) => {
  const v = c.get("viewer"); await exigePessoa(v, c.req.param("id"));
  const b = await body(c, registro);
  const [r] = await sql`INSERT INTO registros_dev ${sql({ especialista_id: c.req.param("id"), autor_id: v.userId, tipo: b.tipo, situacao: b.situacao, traco_disc: b.traco_disc ?? null,
    feedback: b.feedback ?? null, combinado: b.combinado ?? null, reavaliar_em: b.reavaliar_em ?? null, ...(b.data ? { data: b.data } : {}) })} RETURNING id`;
  return c.json({ id: r!.id }, 201);
});
/** conferir o combinado: a evolução observada fecha o ciclo */
desenvolvimentoRoutes.patch("/registros/:id", async (c) => {
  await exigeRegistro(c.get("viewer"), c.req.param("id"));
  const b = await body(c, registro.partial().extend({ evolucao: z.string().trim().max(4000).nullable().optional(), reavaliado_em: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional() }));
  if (!Object.keys(b).length) return c.json({ ok: true });
  const r = await sql`UPDATE registros_dev SET ${sql(b as Record<string, unknown>)} WHERE id = ${c.req.param("id")}`;
  if (!r.count) throw notFound("Registro não encontrado.");
  return c.json({ ok: true });
});
desenvolvimentoRoutes.delete("/registros/:id", async (c) => {
  await exigeRegistro(c.get("viewer"), c.req.param("id"));
  await sql`DELETE FROM registros_dev WHERE id = ${c.req.param("id")}`;
  return c.json({ ok: true });
});

/** matrizes de competências (configuráveis: qualquer time cria a sua) */
desenvolvimentoRoutes.get("/competencias", async (c) => { exigeGestao(c.get("viewer")); return c.json({ items: await matrizes() }); });
const comp = z.object({ nome: z.string().trim().min(2).max(80), matriz: z.string().trim().min(1).max(60), ordem: z.number().int().min(0).max(999).default(0) });
desenvolvimentoRoutes.post("/competencias", async (c) => {
  exigeMatrizes(c.get("viewer"));
  const b = await body(c, comp);
  const [r] = await sql`INSERT INTO competencias ${sql(b)} RETURNING id`;
  return c.json({ id: r!.id }, 201);
});
desenvolvimentoRoutes.patch("/competencias/:id", async (c) => {
  exigeMatrizes(c.get("viewer"));
  const b = await body(c, comp.partial().extend({ ativa: z.boolean().optional() }));
  if (Object.keys(b).length) await sql`UPDATE competencias SET ${sql(b as Record<string, unknown>)} WHERE id = ${c.req.param("id")}`;
  return c.json({ ok: true });
});
