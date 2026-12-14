/** O jogo do cliente visto pela equipe: o progresso da carteira, a trilha de cada cliente e a conferência da estratégia. */
import { Hono } from "hono";
import { z } from "zod";
import { evolucao as Ev, jogo as J, jornada as Jo, normalizarNicho, UFS } from "@place2u/domain";
import { sql } from "../db.ts";
import { body, notFound, AppError } from "../lib/http.ts";
import { podeNoContrato, type Viewer } from "../lib/auth.ts";
import { audit } from "../lib/audit.ts";
import { jogoDaEquipe, missoesParaPor, porMissao, progresso, reconhecer, salvarPersonagem, tirarMissao, treinar } from "./jogo.service.ts";

export const jogoRoutes = new Hono();
type Row = Record<string, any>;
const gestao = (v: Viewer) => v.isAdmin || v.papel === "head";
const chaves = <T extends object>(o: T) => Object.keys(o) as [keyof T & string, ...(keyof T & string)[]];
export const avatarSchema = z.enum(J.AVATARES.map((a) => a.id) as [J.AvatarId, ...J.AvatarId[]]);
export const personagemSchema = z.object({
  avatar: avatarSchema.nullish(),
  base: z.enum(chaves(J.BASES)).optional(), modelo: z.enum(chaves(J.MODELOS)), estrutura: z.enum(chaves(J.ESTRUTURAS)), momento: z.enum(chaves(J.MOMENTOS_JOGO)), estilo: z.enum(chaves(J.ESTILOS)),
  canais: z.array(z.enum(J.CANAIS_JOGO)).min(1, "Escolha ao menos um canal.").max(4), uf: z.enum(UFS as [string, ...string[]]).nullable(), nicho: z.string().trim().max(60).nullable(),
}).transform((p) => ({ ...p, nicho: normalizarNicho(p.nicho) ?? (p.nicho || null) }));
export const treinandoSchema = z.object({ habilidade: z.enum(Ev.HABILIDADES).nullable() });
const FASE = z.enum(Jo.ETAPAS.map((e) => e.id) as [string, ...string[]]);
/** quem ajuda a estruturar: especialistas e liderança técnica */
const CARGO_APOIO = "(especialista|supervisor|head|gerente|diretor)";

/** o contrato e o papel de quem pede: consultor dele, especialista de apoio ou gestão */
async function contratoDe(v: Viewer, id: string) {
  if (!z.string().uuid().safeParse(id).success) throw notFound("Contrato não encontrado.");
  const [k] = await sql<Row[]>`SELECT k.id, k.cliente_id, k.especialista_id, j.apoio_id, j.validacao, coalesce(cl.empresa, cl.nome) AS cliente FROM contratos k JOIN clientes cl ON cl.id = k.cliente_id LEFT JOIN jogos j ON j.contrato_id = k.id WHERE k.id = ${id}`;
  if (!k) throw notFound("Contrato não encontrado.");
  const apoio = !!k.apoio_id && k.apoio_id === v.especialistaId && v.papel !== "cliente";
  if (!apoio && !podeNoContrato(v, k.especialista_id)) throw new AppError(403, "Cliente de outro consultor.");
  // quem confere não pode ser quem montou
  return { ...k, id: k.id as string, apoio, confere: v.isAdmin || ((apoio || gestao(v)) && k.especialista_id !== v.especialistaId) } as Row & { id: string; apoio: boolean; confere: boolean };
}
const anotar = (v: Viewer, id: string, acao: string, depois: unknown) => audit(sql, { userId: v.userId, entidade: "jogo", entidadeId: id, acao, depois });
const avisar = (quem: string, titulo: string, texto: string, link: string) => sql`INSERT INTO notificacoes (especialista_id, tipo, titulo, texto, link) SELECT id, 'trilha', ${titulo.slice(0, 200)}, ${texto}, ${link} FROM especialistas WHERE id = ${quem} AND ativo`;

/** a minha carteira: os clientes que atendo e os que ajudo a estruturar, e o meu próprio personagem */
jogoRoutes.get("/meus", async (c) => {
  const v = c.get("viewer");
  if (!v.especialistaId || v.papel === "cliente" || v.papel === "marketing") throw new AppError(403, "Sem carteira.");
  const p = await progresso(v.especialistaId);
  return c.json({ clientes: p.clientes, eu: p.consultores.find((x) => x.id === v.especialistaId) ?? null });
});
/** o time inteiro: cada consultor e os clientes dele */
jogoRoutes.get("/time", async (c) => {
  const v = c.get("viewer");
  if (!gestao(v)) throw new AppError(403, "Só a gestão vê o progresso do time.");
  return c.json(await progresso(null));
});
jogoRoutes.get("/apoios", async (c) => {
  const v = c.get("viewer"); if (v.papel === "cliente" || v.papel === "marketing") throw new AppError(403, "Sem acesso.");
  return c.json({ items: await sql`SELECT id, nome, cargo FROM especialistas WHERE ativo AND cargo ~* ${CARGO_APOIO} ORDER BY nome` });
});
const completo = async (v: Viewer, k: { id: string; confere: boolean }) => ({ ...(await jogoDaEquipe(k.id)), confere: k.confere });
jogoRoutes.get("/contrato/:id", async (c) => { const v = c.get("viewer"); return c.json(await completo(v, await contratoDe(v, c.req.param("id")))); });
jogoRoutes.get("/contrato/:id/missoes", async (c) => c.json({ items: await missoesParaPor((await contratoDe(c.get("viewer"), c.req.param("id"))).id) }));
jogoRoutes.put("/contrato/:id/personagem", async (c) => {
  const v = c.get("viewer"), k = await contratoDe(v, c.req.param("id")), p = await body(c, personagemSchema);
  await salvarPersonagem(k.id, p as J.Personagem); await anotar(v, k.id, "personagem", p);
  return c.json(await completo(v, k));
});
jogoRoutes.post("/contrato/:id/missao", async (c) => {
  const v = c.get("viewer"), k = await contratoDe(v, c.req.param("id")), b = await body(c, z.object({ treino_id: z.string().min(1).max(80), fase: FASE }));
  await porMissao(k.id, b.treino_id, b.fase, k.confere); await anotar(v, k.id, "missao_posta", b);
  return c.json(await completo(v, k));
});
jogoRoutes.delete("/contrato/:id/missao/:treino", async (c) => {
  const v = c.get("viewer"), k = await contratoDe(v, c.req.param("id"));
  await tirarMissao(k.id, c.req.param("treino"), k.confere); await anotar(v, k.id, "missao_tirada", { treino_id: c.req.param("treino") });
  return c.json(await completo(v, k));
});
/** a equipe confirma o que viu o cliente fazer; quem escreveu (ou a gestão) pode tirar */
jogoRoutes.post("/contrato/:id/reconhecer", async (c) => {
  const v = c.get("viewer"), k = await contratoDe(v, c.req.param("id")), b = await body(c, z.object({ habilidade: z.enum(Ev.HABILIDADES), motivo: z.string().trim().min(Ev.MOTIVO_MIN, "Conte o que ele fez, com pelo menos 10 letras.").max(400) }));
  await reconhecer(k.id, b, { id: v.userId, nome: v.nome }); await anotar(v, k.id, "reconheceu", b);
  return c.json(await completo(v, k), 201);
});
jogoRoutes.delete("/contrato/:id/reconhecer/:rid", async (c) => {
  const v = c.get("viewer"), k = await contratoDe(v, c.req.param("id")), rid = c.req.param("rid");
  const [r] = z.string().uuid().safeParse(rid).success ? await sql<Row[]>`DELETE FROM jogo_reconhecimentos WHERE id = ${rid} AND contrato_id = ${k.id} AND (por = ${v.userId} OR ${gestao(v)}) RETURNING habilidade, motivo` : [];
  if (!r) throw new AppError(403, "Só quem reconheceu ou a gestão pode tirar.");
  await anotar(v, k.id, "reconhecimento_tirado", r);
  return c.json(await completo(v, k));
});
jogoRoutes.put("/contrato/:id/treinando", async (c) => {
  const v = c.get("viewer"), k = await contratoDe(v, c.req.param("id")), b = await body(c, treinandoSchema);
  await treinar(k.id, b.habilidade, false); await anotar(v, k.id, "treinando", b);
  return c.json(await completo(v, k));
});
/** abre uma etapa antes da hora (o cliente já tem aquilo resolvido) */
jogoRoutes.post("/contrato/:id/abrir", async (c) => {
  const v = c.get("viewer"), k = await contratoDe(v, c.req.param("id")), b = await body(c, z.object({ fase: FASE }));
  const ordem = Jo.ETAPAS.map((e) => e.id);
  await sql`UPDATE jogos SET aberta_ate = ${b.fase}, atualizado_em = now() WHERE contrato_id = ${k.id} AND array_position(${ordem}::text[], aberta_ate) < array_position(${ordem}::text[], ${b.fase})`;
  await anotar(v, k.id, "etapa_aberta", b);
  return c.json(await completo(v, k));
});
/** o consultor pede a conferência a um especialista; o especialista (ou a gestão) confere */
jogoRoutes.post("/contrato/:id/validacao", async (c) => {
  const v = c.get("viewer"), k = await contratoDe(v, c.req.param("id")), b = await body(c, z.object({ acao: z.enum(["pedir", "validar", "devolver"]), apoio_id: z.string().uuid().nullish(), recado: z.string().trim().max(500).nullish() }));
  if (!k.validacao) throw new AppError(409, "Primeiro responda as perguntas do cliente: é delas que sai a trilha.");
  const link = `/clientes/${k.cliente_id}?aba=jornada`;
  if (b.acao === "pedir") {
    const [a] = b.apoio_id ? await sql<Row[]>`SELECT id, nome FROM especialistas WHERE id = ${b.apoio_id} AND ativo AND cargo ~* ${CARGO_APOIO}` : [];
    if (!a) throw new AppError(422, "Escolha o especialista que vai conferir a trilha.");
    if (a.id === k.especialista_id) throw new AppError(422, "Escolha outra pessoa: quem monta a trilha não confere a própria.");
    await sql`UPDATE jogos SET validacao = 'pedida', apoio_id = ${a.id}, validada_por = NULL, validada_em = NULL WHERE contrato_id = ${k.id}`;
    await avisar(a.id, `Conferir a trilha de ${k.cliente}`, b.recado || `${v.nome} pediu a sua conferência da estratégia.`, `/trilhas/${k.id}`);
  } else {
    if (!k.confere) throw new AppError(403, "Quem confere a trilha é o especialista escolhido ou a gestão.");
    if (b.acao === "devolver" && !b.recado) throw new AppError(422, "Diga o que precisa mudar.");
    await (b.acao === "validar" ? sql`UPDATE jogos SET validacao = 'validada', validada_por = ${v.userId}, validada_em = now() WHERE contrato_id = ${k.id}` : sql`UPDATE jogos SET validacao = 'montando', validada_por = NULL, validada_em = NULL WHERE contrato_id = ${k.id}`);
    await avisar(k.especialista_id, b.acao === "validar" ? `Trilha de ${k.cliente} validada` : `Trilha de ${k.cliente}: ajustar`, b.recado || `Conferida por ${v.nome}.`, link);
  }
  await anotar(v, k.id, `trilha_${b.acao}`, b);
  return c.json(await completo(v, await contratoDe(v, k.id)));
});
