/** Jornada do cliente (consultor monta), escola (gestão personaliza) e certificado (emitir e verificar). */
import { Hono } from "hono";
import { z } from "zod";
import { equipeVe, jornada as J } from "@place2u/domain";
import { sql } from "../db.ts";
import { body, notFound, AppError } from "../lib/http.ts";
import { pessoaDe, podeNoContrato, type Viewer, exigirConduzPlano } from "../lib/auth.ts";
import { audit } from "../lib/audit.ts";
import { rateLimit } from "../lib/ratelimit.ts";
import { salvarArquivo } from "./tarefas-mfit.routes.ts";
import { certificadoPublico, consumoDoContrato, emitirCertificado, escola, jornadaDoContrato, salvarEscola, salvarItem } from "./jornada.service.ts";
import { aplicarTreino, vaiParaCliente } from "./treinos.routes.ts";
import { enviarLicoes } from "./licoes.service.ts";
import { autorDe } from "./evidencias.service.ts";

export const jornadaRoutes = new Hono();
export const escolaRoutes = new Hono();
export const certificadoPublicRoutes = new Hono();
const gestao = (v: Viewer) => v.isAdmin || v.papel === "head";

async function contratoDe(v: Viewer, id: string) {
  if (v.papel === "marketing") throw new AppError(403, "Sem acesso.");
  const [k] = await sql<{ id: string; especialista_id: string }[]>`SELECT id, especialista_id FROM contratos WHERE id = ${id}`;
  if (!k) throw notFound("Contrato não encontrado.");
  if (!podeNoContrato(v, k.especialista_id)) throw new AppError(403, "Contrato de outro consultor.");
  return k;
}
const FASE = z.enum(J.ETAPAS.map((e) => e.id) as [string, ...string[]]);
const item = z.object({ tipo: z.enum(["tarefa", "aula"]), ref_id: z.string().uuid(), fase: FASE.nullable().optional(), ordem: z.number().int().min(0).max(999).optional(), obrigatorio: z.boolean().optional(),
  evento_id: z.string().uuid().nullable().optional(), motivo: z.string().trim().max(300).nullable().optional() });

jornadaRoutes.get("/contrato/:id", async (c) => c.json(await jornadaDoContrato((await contratoDe(c.get("viewer"), c.req.param("id"))).id)));
/** fixar uma aula da biblioteca ou ajustar um item (etapa, obrigatório, reunião em que foi abordado, motivo) */
jornadaRoutes.put("/contrato/:id/item", async (c) => {
  const v = c.get("viewer"); const k = await contratoDe(v, c.req.param("id")); exigirConduzPlano(v, k.especialista_id);
  const b = await body(c, item);
  await salvarItem(k.id, b, v.userId);
  await audit(sql, { userId: v.userId, entidade: "contrato", entidadeId: k.id, acao: "jornada_item", depois: b });
  return c.json(await jornadaDoContrato(k.id));
});
/** reordenar dentro das etapas (arrastar): a lista inteira na nova ordem */
jornadaRoutes.put("/contrato/:id/ordem", async (c) => {
  const v = c.get("viewer"); const k = await contratoDe(v, c.req.param("id")); exigirConduzPlano(v, k.especialista_id);
  const b = await body(c, z.object({ itens: z.array(item.pick({ tipo: true, ref_id: true, fase: true })).max(300) }));
  for (const [i, x] of b.itens.entries()) await salvarItem(k.id, { ...x, ordem: i }, v.userId);
  return c.json(await jornadaDoContrato(k.id));
});
jornadaRoutes.delete("/contrato/:id/aula/:aula", async (c) => {
  const v = c.get("viewer"); const k = await contratoDe(v, c.req.param("id")); exigirConduzPlano(v, k.especialista_id);
  await sql`DELETE FROM jornada_itens WHERE contrato_id = ${k.id} AND aula_id = ${c.req.param("aula")}`;
  return c.json(await jornadaDoContrato(k.id));
});
/** reuniões do contrato, para o "abordado na reunião de…" */
jornadaRoutes.get("/contrato/:id/reunioes", async (c) => {
  const k = await contratoDe(c.get("viewer"), c.req.param("id"));
  return c.json({ items: await sql`SELECT id, inicio, titulo FROM eventos WHERE contrato_id = ${k.id} AND status <> 'cancelado' ORDER BY inicio DESC LIMIT 50` });
});
/** todas as aulas da biblioteca (para fixar na jornada), com o curso, o módulo e a classificação do treino */
jornadaRoutes.get("/aulas", async (c) => {
  const v = c.get("viewer");
  if (v.papel === "marketing") throw new AppError(403, "Sem acesso.");
  const items = await sql`SELECT a.id, k.id AS curso_id, k.titulo AS curso, k.publicado, k.publicos AS curso_publicos, m.titulo AS modulo, t.titulo, t.fase, t.publicos, t.canais, t.tipo, t.erros
    FROM curso_aulas a JOIN curso_modulos m ON m.id = a.modulo_id JOIN cursos k ON k.id = m.curso_id JOIN treinos t ON t.id = a.treino_id ORDER BY k.ordem, k.titulo, m.ordem, a.ordem`;
  return c.json({ items: items.filter((a) => equipeVe(a.curso_publicos, pessoaDe(v))) });
});
/**
 * Criar o plano para o cliente a partir do que foi selecionado na biblioteca: cada treino vira tarefa do cliente (com blocos,
 * vídeo medido e checklist), entra na jornada como obrigatório ou recomendado e, se pedido, o cliente é avisado no WhatsApp.
 */
jornadaRoutes.post("/contrato/:id/plano", async (c) => {
  const v = c.get("viewer"); const k = await contratoDe(v, c.req.param("id")); exigirConduzPlano(v, k.especialista_id);
  const b = await body(c, z.object({ treinos: z.array(z.string().min(1).max(80)).min(1, "Selecione pelo menos um conteúdo.").max(50), obrigatorio: z.boolean().default(true),
    fase: FASE.nullable().optional(), evento_id: z.string().uuid().nullable().optional(), prazo: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(), avisar: z.boolean().default(false),
    /** vindo da busca: por conteúdo, o prazo, o peso e o recado do consultor; o que é do consultor continua com ele */
    detalhes: z.record(z.object({ prazo: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(), obrigatorio: z.boolean().optional(), orientacao: z.string().trim().max(600).optional() })).optional() }));
  const p = pessoaDe(v);
  // conteúdo de curso só da equipe não vai para o cliente; a ordem é a que o consultor escolheu
  const treinos = (await sql<Record<string, any>[]>`SELECT t.*, (SELECT k.publicos FROM curso_aulas a JOIN curso_modulos m ON m.id = a.modulo_id JOIN cursos k ON k.id = m.curso_id WHERE a.treino_id = t.id LIMIT 1) AS curso_publicos
    FROM treinos t WHERE t.id = ANY(${b.treinos}) AND t.ativo`).filter((t) => equipeVe(t.publicos, p) && equipeVe(t.curso_publicos, p) && (t.responsavel !== "cliente" || vaiParaCliente(t)))
    .sort((x, y) => b.treinos.indexOf(x.id) - b.treinos.indexOf(y.id));
  const [pos] = await sql<{ base: number }[]>`SELECT coalesce(max(ordem) + 1, 0)::int AS base FROM jornada_itens WHERE contrato_id = ${k.id}`;
  const ja = new Set((await sql<{ treino_id: string }[]>`SELECT treino_id FROM tarefas WHERE contrato_id = ${k.id} AND treino_id = ANY(${b.treinos}) AND status <> 'cancelada'`).map((t) => t.treino_id));
  const criadas: string[] = []; let daEquipe = 0;
  for (const t of treinos) {
    if (ja.has(t.id)) continue; // já está no plano deste cliente
    const d = b.detalhes?.[t.id], doCliente = !b.detalhes || t.responsavel === "cliente";
    const id = await aplicarTreino(t, k.id, { responsavel: doCliente ? "cliente" : t.responsavel, prazo: d?.prazo ?? b.prazo ?? undefined, evento_id: b.evento_id ?? undefined, por: autorDe(v), orientacao: d?.orientacao || undefined });
    if (!doCliente) { daEquipe++; continue; }
    await salvarItem(k.id, { tipo: "tarefa", ref_id: id, obrigatorio: d?.obrigatorio ?? b.obrigatorio, fase: b.fase ?? undefined, evento_id: b.evento_id ?? undefined, ordem: (pos?.base ?? 0) + criadas.length }, v.userId);
    criadas.push(id);
  }
  let avisados = 0;
  if (b.avisar && criadas.length) { avisados = await enviarLicoes(k.id, criadas); if (avisados === -1) avisados = 0; }
  await audit(sql, { userId: v.userId, entidade: "contrato", entidadeId: k.id, acao: "plano_da_biblioteca", depois: { treinos: b.treinos, criadas: criadas.length, obrigatorio: b.obrigatorio, avisar: b.avisar } });
  return c.json({ criadas: criadas.length, da_equipe: daEquipe, ja_estavam: treinos.filter((t) => ja.has(t.id)).length, sem_acesso: b.treinos.length - treinos.length, avisados }, 201);
});
/** relatório do que foi visto: enviado, aberto, % do vídeo, concluído — por item da jornada */
jornadaRoutes.get("/contrato/:id/consumo", async (c) => c.json(await consumoDoContrato((await contratoDe(c.get("viewer"), c.req.param("id"))).id)));
jornadaRoutes.post("/contrato/:id/certificado", async (c) => {
  const v = c.get("viewer"); const k = await contratoDe(v, c.req.param("id"));
  const b = await body(c, z.object({ excecao: z.string().trim().min(5, "Diga o motivo da exceção.").max(300).optional() }));
  const r = await emitirCertificado(k.id, { userId: v.userId, gestao: gestao(v) }, b.excecao ?? null);
  await audit(sql, { userId: v.userId, entidade: "contrato", entidadeId: k.id, acao: "certificado_emitir", depois: { ...r, excecao: b.excecao ?? null } });
  return c.json(r, 201);
});

// ── escola (gestão): nome, capa do topo, logo, cor e o modelo do certificado
escolaRoutes.get("/", async (c) => c.json(await escola()));
escolaRoutes.put("/", async (c) => {
  if (!gestao(c.get("viewer"))) throw new AppError(403, "Só a gestão personaliza a escola.");
  const url = z.string().max(500).nullable();
  const b = await body(c, z.object({ nome: z.string().trim().min(2).max(80), capa_url: url, logo_url: url, cor: z.string().regex(/^#[0-9a-f]{6}$/i, "Cor em #RRGGBB."),
    certificado: z.object({ titulo: z.string().trim().min(2).max(80), texto: z.string().trim().min(10).max(1200), assinante: z.string().trim().max(80), cargo: z.string().trim().max(80), fundo_url: url, assinatura_url: url, cor: z.string().regex(/^#[0-9a-f]{6}$/i) }) }));
  await salvarEscola(b);
  return c.json(b);
});
escolaRoutes.post("/arquivo", async (c) => {
  if (!gestao(c.get("viewer"))) throw new AppError(403, "Só a gestão personaliza a escola.");
  const r = await salvarArquivo((await c.req.formData()).get("arquivo"), "escola", "geral");
  if (r.tipo !== "imagem") throw new AppError(422, "Envie uma imagem.");
  return c.json(r, 201);
});

certificadoPublicRoutes.get("/certificado/:codigo", rateLimit("certificado", 60, 60_000), async (c) => c.json(await certificadoPublico(c.req.param("codigo"))));
