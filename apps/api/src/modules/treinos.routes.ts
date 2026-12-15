/** Biblioteca de treinos (MFIT): modelos de tarefa reaproveitáveis. Lista/cria/edita, mídias (upload ou link), aplicar a um contrato, salvar tarefa como treino. */
import { Hono } from "hono";
import { z } from "zod";
import { mkdir, writeFile } from "node:fs/promises";
import { join, extname } from "node:path";
import { randomUUID } from "node:crypto";
import { addDaysIso, buscarConteudo, canaisDoConteudo, clienteVeConteudo, equipeEdita, equipeEditaTexto, equipeVe, historico, todaySP, TREINOS_PADRAO } from "@place2u/domain";
import { pessoaDe, podeNoContrato, exigirConduzPlano } from "../lib/auth.ts";
import { audit, auditMudanca, historicoDe } from "../lib/audit.ts";
import { sql } from "../db.ts";
import { env } from "../env.ts";
import { body, notFound, query, AppError } from "../lib/http.ts";
import { blocosSchema, salvarArquivo } from "./tarefas-mfit.routes.ts";
import { pastaUploads } from "../plataforma/consultorias.service.ts";
import { autorDe, registrarSemFalhar, type Autor } from "./evidencias.service.ts";

export const treinosRoutes = new Hono();
export const tarefaParaTreinoRoutes = new Hono();
type Row = Record<string, any>;
const RESP = ["especialista", "cliente", "equipe", "sistema"] as const;
const midia = z.object({ tipo: z.enum(["imagem", "video", "link"]), url: z.string().max(500), legenda: z.string().max(200).nullable().optional() });
const schema = z.object({ titulo: z.string().trim().min(3).max(160), frente: z.string().trim().max(40).nullable().optional(), descricao: z.string().trim().max(2000).nullable().optional(), passos: z.array(z.string().trim().min(1).max(200)).max(20).default([]),
  responsavel: z.enum(RESP).default("cliente"), prazo_dias: z.number().int().min(1).max(90).default(7), tema_id: z.string().max(10).nullable().optional(), canal: z.string().max(10).nullable().optional(), nivel: z.enum(["iniciante", "intermediario", "avancado"]).nullable().optional(), midias: z.array(midia).max(20).optional(), blocos: blocosSchema.optional(), ativo: z.boolean().optional(),
  fase: z.enum(["kickoff", "implantacao", "mes1", "mes2", "continuo", "churn", "reativacao"]).nullable().optional(), semana: z.number().int().min(1).max(52).nullable().optional(),
  nichos: z.array(z.string().trim().max(60)).max(30).nullable().optional(), ufs: z.array(z.string().trim().toUpperCase().max(14)).max(32).nullable().optional(), faixas: z.array(z.enum(["zero", "ate_10k", "10k_50k", "50k_200k", "acima_200k"])).max(5).nullable().optional(), fonte: z.string().trim().max(400).nullable().optional(),
  publicos: z.array(z.string().max(40)).max(10).optional(), canais: z.array(z.string().max(10)).max(10).optional(), tipo: z.string().max(30).nullable().optional(), erros: z.array(z.string().trim().min(1).max(80)).max(20).optional() });

/** No boot: os treinos padrão entram (e os textos padrão se atualizam) sem apagar o que a equipe mudou em mídias/ativo. */
export async function garantirTreinosPadrao() {
  for (const t of TREINOS_PADRAO) await sql`INSERT INTO treinos (id, titulo, frente, descricao, passos, responsavel, prazo_dias, tema_id, canal, nivel, padrao, fase, semana, nichos, ufs, faixas, fonte)
    VALUES (${t.id}, ${t.titulo}, ${t.frente}, ${t.descricao}, ${sql.json(t.passos)}, ${t.responsavel}, ${t.prazo_dias}, ${t.tema_id ?? null}, ${t.canal ?? null}, ${t.nivel ?? null}, true, ${t.fase ?? null}, ${t.semana ?? null}, ${t.nichos ?? null}, ${t.ufs ?? null}, ${t.faixas ?? null}, ${t.fonte ?? null})
    ON CONFLICT (id) DO UPDATE SET fase = EXCLUDED.fase, semana = EXCLUDED.semana, nichos = EXCLUDED.nichos, ufs = EXCLUDED.ufs, faixas = EXCLUDED.faixas, fonte = EXCLUDED.fonte WHERE treinos.padrao`; // segmentação acompanha o código; títulos/passos editados pela equipe ficam
}
/** pode ir para o cliente: é dever do cliente e nem o conteúdo nem o curso são só da equipe */
export const vaiParaCliente = (t: Row) => t.responsavel === "cliente" && clienteVeConteudo({ publicos: t.publicos }, null) && clienteVeConteudo({ publicos: t.curso_publicos }, null);
const semMarketing = (c: any) => { if (c.get("viewer").papel === "marketing") throw new AppError(403, "Sem acesso."); };

/** conteúdo por setor: cada um vê o "para quem" do(s) setor(es) dele (vazio = todo o time); edita quem coordena o setor, quem criou ou a gestão */
async function editavel(c: any, id: string) {
  const v = c.get("viewer");
  const [t] = await sql<Row[]>`SELECT * FROM treinos WHERE id = ${id}`;
  if (!t) throw notFound("Treino não encontrado.");
  if (!equipeEditaTexto(t.publicos, pessoaDe(v))) throw new AppError(403, "Este conteúdo é de outro setor.");
  return { t, gere: equipeEdita(t.publicos, pessoaDe(v), t.criado_por === v.userId) };
}
/** mudam quem vê ou o destaque: só quem cuida do conteúdo */
const DE_QUEM_GERE = ["ativo", "publicos", "chave"] as const;
async function gravarTreino(c: any, antes: Row, b: Row, acao?: string) {
  const campos: Row = { ...b, atualizado_em: sql`now()` };
  for (const k of ["passos", "midias", "blocos"]) if (b[k]) campos[k] = sql.json(b[k] as never);
  const [r] = await sql<Row[]>`UPDATE treinos SET ${sql(campos)} WHERE id = ${antes.id} RETURNING *`;
  await auditMudanca(sql, { userId: c.get("viewer").userId, entidade: "treino", entidadeId: antes.id, antes, depois: b, acao });
  return r!;
}
/** quem não é da gestão só marca setores que tem ou coordena (e "cliente") */
function publicosPermitidos(c: any, publicos: string[] | undefined) {
  const p = pessoaDe(c.get("viewer"));
  if (!publicos || p.gestao) return;
  const fora = publicos.filter((x) => x !== "cliente" && !p.setores.includes(x) && !p.coordena.includes(x));
  if (fora.length) throw new AppError(403, `Você não pode publicar para: ${fora.join(", ")}. Peça a quem coordena o setor.`);
}
treinosRoutes.get("/", async (c) => {
  semMarketing(c);
  const v = c.get("viewer"), p = pessoaDe(v);
  const items = await sql<Row[]>`SELECT t.*, EXISTS (SELECT 1 FROM treino_favoritos f WHERE f.treino_id = t.id AND f.usuario_id = ${v.userId}) AS favorito FROM treinos t WHERE ativo ORDER BY chave DESC, frente NULLS LAST, usos DESC, titulo`;
  return c.json({ items: items.filter((t) => equipeVe(t.publicos, p)).map((t) => ({ ...t, pode_editar: equipeEditaTexto(t.publicos, p), pode_gerir: equipeEdita(t.publicos, p, t.criado_por === v.userId) })) });
});
/**
 * Busca para montar o plano: acha aula, vídeo e treino pelo problema do cliente. `para=cliente` traz só o que pode ir para o
 * cliente; `para=equipe` traz os direcionamentos do consultor. Curso em rascunho fica de fora.
 */
treinosRoutes.get("/busca", async (c) => {
  semMarketing(c);
  const q = query(c, z.object({ q: z.string().trim().max(120).default(""), para: z.enum(["cliente", "equipe"]).default("cliente"), canal: z.string().max(10).optional(), formato: z.enum(["video", "leitura"]).optional(),
    curso: z.string().uuid().optional(), contrato: z.string().uuid().optional(), destaque: z.enum(["chave", "favorito"]).optional(), limite: z.coerce.number().int().min(1).max(200).default(24) }));
  const v = c.get("viewer"), p = pessoaDe(v);
  const linhas = await sql<Row[]>`SELECT t.id, t.titulo, t.descricao, t.frente, t.passos, t.responsavel, t.prazo_dias, t.midias, t.blocos, t.erros, t.canais, t.publicos, t.tipo, t.usos, t.chave, EXISTS (SELECT 1 FROM treino_favoritos f WHERE f.treino_id = t.id AND f.usuario_id = ${v.userId}) AS favorito,
      k.id AS curso_id, k.titulo AS curso, k.publicos AS curso_publicos, k.publicado, m.id AS modulo_id, m.titulo AS modulo
    FROM treinos t LEFT JOIN LATERAL (SELECT modulo_id, ordem FROM curso_aulas WHERE treino_id = t.id LIMIT 1) a ON true LEFT JOIN curso_modulos m ON m.id = a.modulo_id LEFT JOIN cursos k ON k.id = m.curso_id
    WHERE t.ativo ORDER BY k.ordem NULLS LAST, k.titulo, m.ordem, a.ordem, t.usos DESC, t.titulo`;
  const base = linhas.filter((t) => (!t.curso_id || t.publicado) && equipeVe(t.publicos, p) && equipeVe(t.curso_publicos, p)).map((t) => {
    const blocos = (t.blocos ?? []) as Row[], midias = (t.midias ?? []) as Row[];
    return { ...t, para: vaiParaCliente(t) ? "cliente" : "equipe", canais: canaisDoConteudo(t as never), texto: blocos.filter((b) => b.tipo !== "link").map((b) => b.texto ?? "").join(" ").slice(0, 6000),
      video: [...blocos, ...midias].some((b) => b.url && (b.tipo === "link" || b.tipo === "video")) } as unknown as Row & { titulo: string; canais: string[] };
  }).filter((t) => t.para === q.para);
  const filtrados = base.filter((t) => (!q.canal || !t.canais.length || t.canais.includes(q.canal)) && (!q.formato || (q.formato === "video") === t.video) && (!q.curso || t.curso_id === q.curso) && (!q.destaque || !!t[q.destaque]));
  // sem busca, as aulas-chave e as favoritas da pessoa abrem a lista
  if (!q.q) filtrados.sort((a, z) => Number(!!z.chave || !!z.favorito) - Number(!!a.chave || !!a.favorito));
  const achados = buscarConteudo(filtrados, q.q);
  let noPlano: string[] = [];
  if (q.contrato) {
    const [k] = await sql<Row[]>`SELECT especialista_id FROM contratos WHERE id = ${q.contrato}`;
    if (!k) throw notFound("Contrato não encontrado.");
    if (!podeNoContrato(v, k.especialista_id)) throw new AppError(403, "Contrato de outro consultor.");
    noPlano = (await sql<Row[]>`SELECT DISTINCT treino_id FROM tarefas WHERE contrato_id = ${q.contrato} AND treino_id IS NOT NULL AND status <> 'cancelada'`).map((t) => t.treino_id);
  }
  const cursos = new Map<string, { id: string; titulo: string; n: number }>();
  for (const t of base) if (t.curso_id) { const k = cursos.get(t.curso_id) ?? { id: t.curso_id, titulo: t.curso, n: 0 }; k.n++; cursos.set(k.id, k); }
  return c.json({ total: achados.length, aproximado: !!achados[0]?.parcial, cursos: [...cursos.values()], no_plano: noPlano,
    itens: achados.slice(0, q.limite).map(({ item: { texto: _t, publicos: _p, curso_publicos: _c, publicado: _u, usos: _s, ...t } }) => t) });
});
treinosRoutes.post("/", async (c) => {
  semMarketing(c);
  const b = await body(c, schema);
  publicosPermitidos(c, b.publicos);
  const [r] = await sql<Row[]>`INSERT INTO treinos ${sql({ ...b, id: randomUUID(), passos: sql.json(b.passos), midias: sql.json(b.midias ?? []), blocos: sql.json((b.blocos ?? []) as never), criado_por: c.get("viewer").userId } as Row)} RETURNING *`;
  await audit(sql, { userId: c.get("viewer").userId, entidade: "treino", entidadeId: r!.id, acao: "criar" });
  return c.json(r, 201);
});
treinosRoutes.patch("/:id", async (c) => {
  semMarketing(c);
  const { t, gere } = await editavel(c, c.req.param("id"));
  const b = await body(c, schema.partial().extend({ chave: z.boolean().optional() }));
  const mexe = historico.mudancas(t, Object.fromEntries(DE_QUEM_GERE.map((k) => [k, b[k]])));
  if (mexe.length && !gere) throw new AppError(403, "Tirar da biblioteca, mudar quem vê e marcar aula-chave: só a gestão ou quem coordena o setor.");
  if (mexe.some((m) => m.campo === "publicos")) publicosPermitidos(c, b.publicos);
  return c.json(await gravarTreino(c, t, b));
});
/** Quem mudou o quê neste conteúdo, e a volta a uma versão anterior. */
treinosRoutes.get("/:id/historico", async (c) => { semMarketing(c); const { t } = await editavel(c, c.req.param("id")); return c.json({ items: await historicoDe([{ entidade: "treino", ids: [t.id] }]) }); });
treinosRoutes.post("/:id/restaurar", async (c) => {
  semMarketing(c);
  const { t, gere } = await editavel(c, c.req.param("id"));
  const b = await body(c, z.object({ historico_id: z.string().regex(/^\d+$/) }));
  const [h] = await sql<Row[]>`SELECT antes FROM historico WHERE id = ${b.historico_id} AND entidade = 'treino' AND entidade_id = ${t.id} AND antes IS NOT NULL`;
  if (!h) throw notFound("Versão não encontrada.");
  // volta os campos daquela alteração; quem vê e o destaque só voltam pela mão de quem cuida do conteúdo
  const campos = Object.fromEntries(Object.entries(h.antes as Row).filter(([k]) => k in t && (gere || !(DE_QUEM_GERE as readonly string[]).includes(k))));
  if (!historico.mudancas(t, campos).length) throw new AppError(409, "O conteúdo já está como era antes desta alteração.");
  return c.json(await gravarTreino(c, t, campos, "restaurar"));
});
/** Mídia do treino: multipart `arquivo` (imagem/vídeo) ou JSON { url, legenda }. Fica em /files/treinos/<id>/ (público, nome aleatório). */
treinosRoutes.post("/:id/midias", async (c) => {
  semMarketing(c);
  await editavel(c, c.req.param("id"));
  const [t] = await sql<Row[]>`SELECT id, midias FROM treinos WHERE id = ${c.req.param("id")}`;
  if (!t) throw notFound("Treino não encontrado.");
  const lista: Row[] = t.midias ?? [];
  if (lista.length >= 20) throw new AppError(422, "Máximo de 20 mídias.");
  let nova: Row;
  if ((c.req.header("content-type") ?? "").includes("multipart/form-data")) {
    const form = await c.req.formData(); const f = form.get("arquivo");
    if (!(f instanceof File) || !f.size) throw new AppError(422, "Envie uma imagem ou vídeo.");
    if (f.size > 300 * 1024 * 1024) throw new AppError(422, "Arquivo acima de 300 MB.");
    const tipo = f.type.startsWith("video/") ? "video" : f.type.startsWith("image/") ? "imagem" : null;
    if (!tipo) throw new AppError(422, "Só imagem ou vídeo.");
    const nome = `${randomUUID()}${(extname(f.name) || (tipo === "video" ? ".mp4" : ".jpg")).toLowerCase().slice(0, 8)}`;
    const dir = join(pastaUploads(), "treinos", t.id); await mkdir(dir, { recursive: true });
    await writeFile(join(dir, nome), Buffer.from(await f.arrayBuffer()));
    nova = { tipo, url: `/files/treinos/${t.id}/${nome}`, legenda: String(form.get("legenda") ?? "").trim() || null };
  } else {
    const b = await body(c, z.object({ url: z.string().url().max(500), legenda: z.string().trim().max(200).nullable().optional() }));
    nova = { tipo: "link", url: b.url, legenda: b.legenda ?? null };
  }
  await gravarTreino(c, t, { midias: [...lista, nova] });
  return c.json(nova, 201);
});
treinosRoutes.delete("/:id/midias/:i", async (c) => {
  semMarketing(c);
  await editavel(c, c.req.param("id"));
  const [t] = await sql<Row[]>`SELECT id, midias FROM treinos WHERE id = ${c.req.param("id")}`;
  if (!t) throw notFound("Treino não encontrado.");
  const lista: Row[] = (t.midias ?? []).filter((_: Row, i: number) => i !== Number(c.req.param("i")));
  await gravarTreino(c, t, { midias: lista });
  return c.json({ ok: true });
});
/** Aplicar a um contrato: vira tarefa com checklist e mídias copiadas (arquivos do treino continuam servidos pelo mesmo caminho). */
/** Arquivo de um bloco do passo a passo do treino (a aula): grava e devolve a url. */
treinosRoutes.post("/:id/arquivo", async (c) => {
  semMarketing(c);
  await editavel(c, c.req.param("id"));
  const [t] = await sql<Row[]>`SELECT id FROM treinos WHERE id = ${c.req.param("id")}`;
  if (!t) throw notFound("Treino não encontrado.");
  return c.json(await salvarArquivo((await c.req.formData()).get("arquivo"), "treinos", t.id), 201);
});
treinosRoutes.post("/:id/aplicar", async (c) => {
  const v = c.get("viewer"); semMarketing(c);
  const b = await body(c, z.object({ contrato_id: z.string().uuid(), responsavel: z.enum(RESP).optional(), prazo: z.string().optional(), evento_id: z.string().uuid().optional() }));
  const [t] = await sql<Row[]>`SELECT * FROM treinos WHERE id = ${c.req.param("id")} AND ativo`;
  if (!t || !equipeVe(t.publicos, pessoaDe(v))) throw notFound("Treino não encontrado.");
  const [k] = await sql<Row[]>`SELECT id, especialista_id FROM contratos WHERE id = ${b.contrato_id}`;
  if (!k) throw notFound("Contrato não encontrado.");
  if (!podeNoContrato(v, k.especialista_id)) throw new AppError(403, "Contrato de outro consultor.");
  exigirConduzPlano(v, k.especialista_id);
  const tarefa_id = await aplicarTreino(t, k.id, { ...b, por: autorDe(v) });
  return c.json({ tarefa_id }, 201);
});
/** Treino → tarefa do contrato (checklist zerado, mídias copiadas, usos +1). Devolve o id da tarefa. */
export async function aplicarTreino(t: Row, contratoId: string, o: { responsavel?: string; prazo?: string; evento_id?: string; por?: Autor; orientacao?: string } = {}) {
  // o recado do consultor abre a página da tarefa, antes da aula
  const blocos = [...(o.orientacao ? [{ id: "orientacao", tipo: "texto", texto: `${(o.responsavel ?? t.responsavel) === "cliente" ? "Orientação do seu consultor" : "Observação"}: ${o.orientacao}` }] : []), ...(t.blocos ?? [])];
  const [tarefa] = await sql<Row[]>`INSERT INTO tarefas (contrato_id, titulo, descricao, responsavel, prazo, frente, passos, tema_id, treino_id, blocos, evento_id)
    VALUES (${contratoId}, ${t.titulo}, ${t.descricao}, ${o.responsavel ?? t.responsavel}, ${o.prazo ?? addDaysIso(todaySP(), t.prazo_dias)}, ${t.frente}, ${sql.json((t.passos as string[]).map((texto) => ({ texto, feito: false })))}, ${t.tema_id}, ${t.id}, ${sql.json(blocos as never)}, ${o.evento_id ?? null}) RETURNING id`;
  for (const [i, m] of ((t.midias ?? []) as Row[]).entries()) await sql`INSERT INTO tarefa_midias (tarefa_id, tipo, url, legenda, ordem) VALUES (${tarefa.id}, ${m.tipo}, ${m.url}, ${m.legenda ?? null}, ${i})`;
  await sql`UPDATE treinos SET usos = usos + 1 WHERE id = ${t.id}`;
  await registrarSemFalhar(tarefa.id, "criada", o.por ?? { tipo: "sistema", nome: null }, { treino_id: t.id, responsavel: o.responsavel ?? t.responsavel }, o.evento_id ?? null);
  return tarefa.id as string;
}
/** Tarefa existente vira treino da biblioteca (com checklist e mídias). */
tarefaParaTreinoRoutes.post("/:id/salvar-como-treino", async (c) => {
  const v = c.get("viewer"); semMarketing(c);
  const [t] = await sql<Row[]>`SELECT t.*, k.especialista_id, cl.nivel FROM tarefas t JOIN contratos k ON k.id = t.contrato_id JOIN clientes cl ON cl.id = k.cliente_id WHERE t.id = ${c.req.param("id")}`;
  if (!t) throw notFound("Tarefa não encontrada.");
  if (!podeNoContrato(v, t.especialista_id)) throw new AppError(403, "Tarefa de outro consultor.");
  const midias = await sql<Row[]>`SELECT tipo, url, legenda FROM tarefa_midias WHERE tarefa_id = ${t.id} ORDER BY ordem`;
  const [r] = await sql<Row[]>`INSERT INTO treinos (id, titulo, frente, descricao, passos, responsavel, prazo_dias, tema_id, nivel, midias, blocos, criado_por)
    VALUES (${randomUUID()}, ${t.titulo}, ${t.frente}, ${t.descricao}, ${sql.json((t.passos as { texto: string }[]).map((p) => p.texto))}, ${t.responsavel}, 7, ${t.tema_id}, ${t.nivel}, ${sql.json(midias as never)}, ${sql.json((t.blocos ?? []) as never)}, ${v.userId}) RETURNING *`;
  await sql`UPDATE tarefas SET treino_id = ${r.id} WHERE id = ${t.id}`;
  return c.json(r, 201);
});
