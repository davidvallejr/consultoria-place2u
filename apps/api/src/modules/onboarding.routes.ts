/** Onboarding do cliente, lado da equipe: a lista de passos editável, como cada um se apresenta e a situação de cada cliente. */
import { Hono, type Context } from "hono";
import { z } from "zod";
import { isIsoDate, onboarding as O } from "@place2u/domain";
import { sql } from "../db.ts";
import { AppError, body, notFound } from "../lib/http.ts";
import { podeNoContrato, type Viewer } from "../lib/auth.ts";
import { audit } from "../lib/audit.ts";
import { avaliar } from "./dna.service.ts";
import { alvoDoCliente, decisaoDe, equipeParaApresentar, exigirAgenda, lerConfig, liberar, painelDoCS, recomecar, registrarContato, resumoParaEquipe, salvarConfig } from "./onboarding.service.ts";
import { contratoParaAgenda, horariosDoContrato, marcarEncontro } from "./publico.routes.ts";
import { preAgendarEncontros } from "./pre-agenda.service.ts";
import { salvarArquivo } from "./tarefas-mfit.routes.ts";

export const onboardingRoutes = new Hono();
/** Sucesso do cliente e gestão */
export const gere = (v: Viewer) => v.isAdmin || (v.papel !== "cliente" && v.telas?.["/onboarding"] === "editar");
const daEquipe = (c: Context) => { const v = c.get("viewer"); if (["cliente", "prestador"].includes(v.papel)) throw new AppError(403, "Sem acesso."); return v; };
const uuid = (c: Context) => { const id = c.req.param("id") ?? ""; if (!z.string().uuid().safeParse(id).success) throw notFound("Não encontrado."); return id; };

onboardingRoutes.get("/", async (c) => {
  const v = daEquipe(c);
  return c.json({ ...(await lerConfig()), pode_editar: gere(v), eu: v.especialistaId, equipe: await equipeParaApresentar() });
});
onboardingRoutes.put("/", async (c) => {
  const v = daEquipe(c); if (!gere(v)) throw new AppError(403, "Seu perfil só consulta o onboarding.");
  const b = await body(c, z.object({ versao: z.number().int().min(0), passos: z.array(z.record(z.string(), z.unknown())).min(1).max(60) }));
  if (JSON.stringify(b.passos).length > 200_000) throw new AppError(422, "Conteúdo grande demais.");
  for (const p of b.passos as any[]) for (const [onde, u] of [["vídeo", p.video], ["botão", p.link?.url], ...(p.pessoas ?? []).map((x: any) => ["contato", x?.link])] as [string, unknown][])
    if (u && !O.endereco(u)) throw new AppError(422, `Em "${String(p.titulo).slice(0, 60)}", o endereço do ${onde} precisa ser completo e começar com https://`);
  const antes = await lerConfig(), depois = await salvarConfig(b.passos, b.versao);
  await audit(sql, { userId: v.userId, entidade: "onboarding", acao: "editar", antes: antes.passos, depois: depois.passos });
  return c.json(depois);
});

/** cada um escreve a própria apresentação; quem cuida do onboarding escreve a de todos */
async function pessoa(c: Context) {
  const v = daEquipe(c), id = uuid(c);
  if (!gere(v) && v.especialistaId !== id) throw new AppError(403, "Você só muda a sua apresentação.");
  return { v, id };
}
onboardingRoutes.put("/pessoa/:id", async (c) => {
  const { v, id } = await pessoa(c), b = await body(c, z.object({ apresentacao: z.string().trim().max(400).nullable() }));
  const [r] = await sql`UPDATE especialistas SET apresentacao = ${b.apresentacao || null} WHERE id = ${id} AND ativo RETURNING id`;
  if (!r) throw notFound("Pessoa não encontrada.");
  await audit(sql, { userId: v.userId, entidade: "especialista", entidadeId: id, acao: "apresentacao", depois: b });
  return c.json({ ok: true });
});
onboardingRoutes.post("/pessoa/:id/foto", async (c) => {
  const { v, id } = await pessoa(c), f = (await c.req.formData()).get("arquivo");
  if (!(f instanceof File) || !/\.(jpe?g|png|webp)$/i.test(f.name) || !/^image\/(jpeg|png|webp)$/.test(f.type)) throw new AppError(422, "Envie uma foto em JPG, PNG ou WEBP.");
  if (f.size > 8 * 1024 * 1024) throw new AppError(422, "A foto precisa ter até 8 MB.");
  const { url } = await salvarArquivo(f, "equipe", id);
  const [r] = await sql`UPDATE especialistas SET foto_url = ${url} WHERE id = ${id} AND ativo RETURNING id`;
  if (!r) throw notFound("Pessoa não encontrada.");
  await audit(sql, { userId: v.userId, entidade: "especialista", entidadeId: id, acao: "foto", depois: { url } });
  return c.json({ url }, 201);
});

/** quem está entrando: o CS e a gestão veem todos; o consultor, os dele */
onboardingRoutes.get("/clientes", async (c) => {
  const v = daEquipe(c), todos = v.isAdmin || v.papel === "head" || v.agendaDeTodos || gere(v);
  if (v.papel === "marketing" || (!todos && !v.especialistaId)) throw new AppError(403, "Sem carteira.");
  return c.json({ items: await painelDoCS(todos ? null : v.especialistaId) });
});

async function cliente(c: Context) {
  const v = daEquipe(c), a = await alvoDoCliente(uuid(c));
  if (!a) throw notFound("Cliente não encontrado.");
  if (v.papel === "marketing" || !(gere(v) || a.ativos.some((k) => podeNoContrato(v, k.especialista_id)))) throw new AppError(403, "Cliente de outro consultor.");
  return { v, a };
}
onboardingRoutes.get("/cliente/:id", async (c) => c.json(await resumoParaEquipe((await cliente(c)).a)));
for (const [rota, fazer] of [["liberar", (a, v) => liberar(a, v.userId)], ["recomecar", (a) => recomecar(a)]] as [string, (a: NonNullable<Awaited<ReturnType<typeof alvoDoCliente>>>, v: Viewer) => Promise<void>][])
  onboardingRoutes.post(`/cliente/:id/${rota}`, async (c) => {
    const { v, a } = await cliente(c);
    await fazer(a, v); await audit(sql, { userId: v.userId, entidade: "onboarding", entidadeId: a.cliente.id, acao: rota });
    return c.json(await resumoParaEquipe(a));
  });

/** o CS chamou o cliente: o que travou, para não perguntar duas vezes */
onboardingRoutes.post("/cliente/:id/contato", async (c) => {
  const { v, a } = await cliente(c), b = await body(c, z.object({ motivo: z.enum(Object.keys(O.DIFICULDADES) as [O.Dificuldade, ...O.Dificuldade[]]), nota: z.string().trim().max(600).nullish() }));
  if (b.motivo === "pediu_ajuda") throw new AppError(422, "Escolha o que aconteceu.");
  if (b.motivo === "outro" && !b.nota) throw new AppError(422, "Conte em uma frase o que aconteceu.");
  await registrarContato(a.cliente.id, { motivo: b.motivo, nota: b.nota || null }, { id: v.userId, nome: v.nome });
  return c.json({ ok: true }, 201);
});
/** a decisão sugerida serviu? Se não, a correção vai para a diretoria aprovar */
onboardingRoutes.post("/cliente/:id/decisao", async (c) => {
  const { v, a } = await cliente(c), b = await body(c, z.object({ causa: z.string(), certa: z.boolean(), faria: z.string().trim().max(600).nullish(), motivo: z.string().trim().max(600).nullish() }));
  if (!b.certa && ((b.faria?.length ?? 0) < 10 || (b.motivo?.length ?? 0) < 5)) throw new AppError(422, "Conte o que você faria e por quê.");
  const d = await decisaoDe(a);
  if (!d || d.causa !== b.causa) throw new AppError(409, "A situação deste cliente mudou. Atualize a página.");
  await avaliar(a.cliente.id, d, b, { id: v.userId, nome: v.nome });
  return c.json({ ok: true }, 201);
});
/** concluiu a entrada: abre a agenda do consultor escolhido também para o CS */
const agenda = async (c: Context) => {
  const { v, a } = await cliente(c), s = await resumoParaEquipe(a), r = await contratoParaAgenda(a.cliente.id);
  if (s.etapa === "perfil") throw new AppError(409, "A agenda abre quando o cliente terminar o onboarding.", "onboarding");
  if (!r.contrato) throw new AppError(409, "Primeiro crie o contrato e escolha o consultor.");
  await exigirAgenda(a);
  return { v, r };
};
onboardingRoutes.get("/cliente/:id/slots", async (c) => { const { r } = await agenda(c), de = c.req.query("de"); return c.json(await horariosDoContrato(r.contrato, de && isIsoDate(de) ? de : undefined)); });
onboardingRoutes.post("/cliente/:id/agendar", async (c) => {
  const { v, r } = await agenda(c), b = await body(c, z.object({ inicio: z.string().datetime({ offset: true }) }));
  return c.json(await marcarEncontro(r, b.inicio, { origem: "painel", userId: v.userId }), 201);
});
/** todos os encontros do contrato de uma vez, nos primeiros horários livres */
onboardingRoutes.post("/cliente/:id/agendar-todos", async (c) => {
  const { v, r } = await agenda(c), [tem] = await sql`SELECT 1 FROM eventos WHERE (contrato_id = ${r.contrato!.id} OR cliente_id = ${r.cliente.id}) AND status = 'marcado' AND fim > now() LIMIT 1`;
  if (tem) throw new AppError(409, "Este contrato já tem encontro marcado. Marque os próximos pela agenda.");
  return c.json(await preAgendarEncontros(r.contrato!.id, v.userId), 201);
});
