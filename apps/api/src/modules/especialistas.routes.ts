import { Hono } from "hono";
import { z } from "zod";
import { CARGOS, CARGOS_CRM, DIAS_SEMANA, funcaoDoCargo, SETORES, TIPOS_EVENTO, permissoes as P } from "@place2u/domain";
import { sql } from "../db.ts";
import { body, notFound, AppError } from "../lib/http.ts";
import { hashPassword, requirePode, type Viewer } from "../lib/auth.ts";
import { audit } from "../lib/audit.ts";
import { conferirLimite } from "../plataforma/consultorias.service.ts";
import { distribuicao as Distrib } from "@place2u/domain";
const NIVEIS_FILA = Distrib.NIVEIS as unknown as [Distrib.Nivel, ...Distrib.Nivel[]];

export const especialistasRoutes = new Hono();

const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "hora inválida (HH:mm)");
const faixa = z.object({ ini: hhmm, fim: hhmm, tipos: z.array(z.enum(TIPOS_EVENTO as [string, ...string[]])).min(1, "escolha ao menos um tipo") })
  .refine((f) => f.ini < f.fim, "a faixa precisa terminar depois de começar");
export const janelasSchema = z.object(Object.fromEntries(DIAS_SEMANA.map((d) => [d, z.array(faixa).max(6).optional()])) as Record<(typeof DIAS_SEMANA)[number], z.ZodOptional<z.ZodArray<typeof faixa>>>);

const COLS = sql`e.id, e.nome, e.email_google, e.telefone, e.funcao, e.canais, e.cor, e.foto_url, e.ativo, e.ordem, e.janelas, e.usuario_id, u.email AS login_email, u.papel, u.setores, u.coordena, e.cargo, e.area, e.capacidade, e.responde_a, e.nivel_fila, e.capacidade_consultoria, (e.google_oauth IS NOT NULL) AS google_conectado,
  (SELECT count(*)::int FROM contratos k WHERE k.especialista_id = e.id AND k.status = 'ativo') AS clientes_ativos`;
/** cargo é o campo do painel (CARGOS); os do CRM (importar-crm) seguem aceitos para não quebrar quem já os tem */
const CARGO_ACEITO = [...CARGOS, ...CARGOS_CRM] as unknown as [string, ...string[]];

especialistasRoutes.get("/", async (c) => {
  const rows = await sql`SELECT ${COLS} FROM especialistas e LEFT JOIN usuarios u ON u.id = e.usuario_id ORDER BY e.funcao = 'especialista' DESC, e.ordem, e.nome`;
  return c.json({ items: rows });
});

especialistasRoutes.get("/:id", async (c) => {
  const [e] = await sql`SELECT ${COLS} FROM especialistas e LEFT JOIN usuarios u ON u.id = e.usuario_id WHERE e.id = ${c.req.param("id")}`;
  if (!e) throw notFound("Especialista não encontrado.");
  return c.json(e);
});

const criar = z.object({
  nome: z.string().trim().min(2).max(120),
  email_google: z.string().trim().toLowerCase().email("E-mail inválido.").nullable(),
  /** consultor atende o cliente; especialista recebe escalação e dá treinamento. Com cargo, vem dele (funcaoDoCargo). */
  funcao: z.enum(["consultor", "especialista"]).default("consultor"),
  /** squads: canais que atende (ML, SHO, AMZ, TTK, Legacy) */
  canais: z.array(z.enum(["ML", "SHO", "AMZ", "TTK", "Legacy"])).max(5).default([]),
  /** WhatsApp para lembretes (DDD + número) */
  telefone: z.string().trim().max(30).nullable().optional(),
  cor: z.string().regex(/^#[0-9a-fA-F]{6}$/, "cor em hex (#rrggbb)").default("#0d607d"),
  foto_url: z.string().url().nullable().optional(),
  ordem: z.number().int().min(0).max(999).default(0),
  janelas: janelasSchema.default({}),
  /** cargo na equipe (define a função), a área que cuida, capacidade de carteira e a quem o analista responde */
  cargo: z.enum(CARGO_ACEITO).nullable().optional(),
  area: z.string().trim().max(120).nullable().optional(),
  capacidade: z.number().int().min(0).max(500).nullable().optional(),
  responde_a: z.string().uuid().nullable().optional(),
  /** nível na fila das consultorias (consultoria → especialista → assessoria → head → analista → externo); null = não recebe */
  nivel_fila: z.enum(NIVEIS_FILA).nullable().optional(),
  capacidade_consultoria: z.number().int().min(0).max(500).nullable().optional(),
  /** papel no painel (quem tem login): admin = diretor executivo, head = head operacional, especialista = consultor/analista, marketing */
  papel: z.enum(["admin", "head", "especialista", "financeiro", "administrativo", "marketing"]).optional(),
  /** conteúdo por setor: setores que a pessoa vê e os que coordena (constrói o playbook) — só quem tem login */
  setores: z.array(z.enum(SETORES.map((s) => s.id) as [string, ...string[]])).max(10).optional(),
  coordena: z.array(z.enum(SETORES.map((s) => s.id) as [string, ...string[]])).max(10).optional(),
  /** senha de acesso ao painel (cria o usuário com papel especialista; o login é o próprio e-mail do Google) */
  senha: z.string().min(8, "A senha precisa de pelo menos 8 caracteres.").max(200).optional(),
});

/** novas contratações (administrativo): cadastra e cria login, mas perfil de acesso e senha de quem já tem login são da diretoria */
async function travaDoCadastro(v: Viewer, b: { papel?: string; senha?: string }, email: string | null | undefined) {
  if (v.isAdmin) return;
  if (b.papel && b.papel !== "especialista") throw new AppError(403, "Só a diretoria define o perfil de acesso.");
  if (b.senha && email && (await sql`SELECT 1 FROM usuarios WHERE email = ${email}`).length) throw new AppError(403, "Este e-mail já tem login. Só a diretoria troca a senha.");
}

especialistasRoutes.post("/", async (c) => {
  const v = c.get("viewer"); requirePode(v, "equipe");
  const b = await body(c, criar);
  await travaDoCadastro(v, b, b.email_google);
  if (b.cargo) b.funcao = funcaoDoCargo(b.cargo);
  if (b.senha) await conferirLimite("equipe"); // limite do plano da consultoria
  const id = await sql.begin(async (tx) => {
    let usuario_id: string | null = null;
    if (b.senha) {
      const [u] = await tx`INSERT INTO usuarios (email, nome, senha_hash, papel) VALUES (${b.email_google}, ${b.nome}, ${await hashPassword(b.senha)}, ${b.papel ?? 'especialista'})
        ON CONFLICT (email) DO UPDATE SET nome = EXCLUDED.nome, senha_hash = EXCLUDED.senha_hash RETURNING id`;
      usuario_id = u.id;
    }
    const [e] = await tx`INSERT INTO especialistas ${tx({ nome: b.nome, email_google: b.email_google, telefone: b.telefone ?? null, funcao: b.funcao, canais: b.canais, cor: b.cor, foto_url: b.foto_url ?? null, ordem: b.ordem, janelas: tx.json(b.janelas as never), usuario_id, cargo: b.cargo ?? null, area: b.area ?? null, capacidade: b.capacidade ?? null, responde_a: b.responde_a ?? null })} RETURNING id`;
    await audit(tx, { userId: v.userId, entidade: "especialista", entidadeId: e.id, acao: "criar", depois: b });
    return e.id as string;
  });
  return c.json({ id }, 201);
});

especialistasRoutes.patch("/:id", async (c) => {
  const v = c.get("viewer");
  const id = c.req.param("id");
  // o especialista só mexe nas próprias janelas; o resto é do gestor
  const souEu = v.especialistaId === id;
  const gere = v.isAdmin || P.gere(v.papel, "equipe");
  if (!gere && !souEu) throw new AppError(403, "Você só pode editar a sua própria agenda.");
  const b = await body(c, gere ? criar.partial().extend({ ativo: z.boolean().optional() }) : z.object({ janelas: janelasSchema }));
  const [antes] = await sql`SELECT * FROM especialistas WHERE id = ${id}`;
  if (!antes) throw notFound("Especialista não encontrado.");
  if (!v.isAdmin && antes.usuario_id && ("senha" in b || "papel" in b || "setores" in b || "coordena" in b)) throw new AppError(403, "Perfil, senha e setores de quem já tem acesso são da diretoria.");
  await travaDoCadastro(v, b as { papel?: string; senha?: string }, (b as { email_google?: string }).email_google ?? antes.email_google);
  await sql.begin(async (tx) => {
    const { senha, janelas, papel, setores, coordena, ...resto } = b as z.infer<typeof criar> & { ativo?: boolean };
    if ((setores || coordena) && antes.usuario_id) await tx`UPDATE usuarios SET ${tx({ ...(setores ? { setores } : {}), ...(coordena ? { coordena } : {}) })} WHERE id = ${antes.usuario_id} AND papel <> 'cliente'`;
    const campos: Record<string, unknown> = { ...resto };
    if (resto.cargo) campos.funcao = funcaoDoCargo(resto.cargo); // o cargo manda na função
    if (papel && antes.usuario_id) await tx`UPDATE usuarios SET papel = ${papel} WHERE id = ${antes.usuario_id} AND papel <> 'cliente'`;
    if (janelas) campos.janelas = tx.json(janelas as never);
    if (senha && !antes.usuario_id) await conferirLimite("equipe");
    if (senha) {
      const [u] = await tx`INSERT INTO usuarios (email, nome, senha_hash, papel) VALUES (${resto.email_google ?? antes.email_google}, ${resto.nome ?? antes.nome}, ${await hashPassword(senha)}, ${papel ?? 'especialista'})
        ON CONFLICT (email) DO UPDATE SET senha_hash = EXCLUDED.senha_hash, ativo = true, papel = coalesce(${papel ?? null}, usuarios.papel) RETURNING id`;
      campos.usuario_id = u.id;
    }
    if (Object.keys(campos).length) await tx`UPDATE especialistas SET ${tx(campos)} WHERE id = ${id}`;
    await audit(tx, { userId: v.userId, entidade: "especialista", entidadeId: id, acao: "editar", antes: { janelas: antes.janelas }, depois: { ...resto, janelas } });
  });
  return c.json({ ok: true });
});

// ═══════════════ Agenda iCal individual (o link da própria agenda + agendas de fora) ═══════════════
// Cada pessoa cuida da dela; diretoria/gestão da equipe também consegue (para ajudar quem não acha o link).
function podeAgendaDe(v: Viewer, id: string) {
  if (v.especialistaId === id || v.isAdmin || P.gere(v.papel, "equipe")) return;
  throw new AppError(403, "A agenda é individual: só a própria pessoa (ou a diretoria) mexe.");
}
/** o link abre a agenda inteira, com as datas pessoais: só a própria pessoa e a diretoria recebem o endereço */
const linkPara = (v: Viewer, id: string, link: string) => (v.especialistaId === id || v.isAdmin ? link : null);
async function existe(id: string) {
  const [e] = await sql<{ id: string; ical_token: string; nome: string }[]>`SELECT id, ical_token, nome FROM especialistas WHERE id = ${id}`;
  if (!e) throw notFound("Pessoa não encontrada.");
  return e;
}

/** gestão: quem da equipe está com a agenda chegando certa (agenda-ical.service situacaoDasAgendas) */
especialistasRoutes.get("/agendas/situacao", async (c) => {
  const v = c.get("viewer");
  if (!v.isAdmin && !P.gere(v.papel, "equipe")) throw new AppError(403, "Só a diretoria e a gestão da equipe veem isto.");
  const { situacaoDasAgendas } = await import("./agenda-ical.service.ts");
  return c.json({ pessoas: await situacaoDasAgendas() });
});

especialistasRoutes.get("/:id/ical", async (c) => {
  const v = c.get("viewer"); const id = c.req.param("id"); podeAgendaDe(v, id);
  const e = await existe(id);
  const { urlFeed, listarAgendas, MAX_AGENDAS } = await import("./agenda-ical.service.ts");
  return c.json({ link: linkPara(v, id, urlFeed(e.ical_token)), agendas: await listarAgendas(id), max: MAX_AGENDAS });
});

especialistasRoutes.post("/:id/ical/novo-link", async (c) => {
  const v = c.get("viewer"); const id = c.req.param("id"); podeAgendaDe(v, id);
  await existe(id);
  const [e] = await sql<{ ical_token: string }[]>`UPDATE especialistas SET ical_token = novo_token(32) WHERE id = ${id} RETURNING ical_token`;
  await audit(sql, { userId: v.userId, acao: "ical_novo_link", entidade: "especialista", entidadeId: id });
  const { urlFeed } = await import("./agenda-ical.service.ts");
  return c.json({ link: linkPara(v, id, urlFeed(e!.ical_token)) });
});

especialistasRoutes.post("/:id/ical/agendas", async (c) => {
  const v = c.get("viewer"); const id = c.req.param("id"); podeAgendaDe(v, id);
  await existe(id);
  const b = await body(c, z.object({ nome: z.string().trim().min(1).max(80), url: z.string().trim().min(10).max(2000), trabalho: z.boolean().default(false) }));
  const { adicionarAgenda } = await import("./agenda-ical.service.ts");
  const r = await adicionarAgenda(id, b, v.userId);
  await audit(sql, { userId: v.userId, acao: "ical_agenda_adicionada", entidade: "especialista", entidadeId: id, depois: { agenda: r.id, nome: b.nome } });
  return c.json(r, 201);
});

especialistasRoutes.post("/:id/ical/agendas/:aid/sincronizar", async (c) => {
  const v = c.get("viewer"); const id = c.req.param("id"); podeAgendaDe(v, id);
  const [a] = await sql`SELECT id FROM agendas_externas WHERE id = ${c.req.param("aid")} AND especialista_id = ${id}`;
  if (!a) throw notFound("Agenda não encontrada.");
  const { sincronizarAgenda } = await import("./agenda-ical.service.ts");
  return c.json(await sincronizarAgenda(a.id));
});

especialistasRoutes.patch("/:id/ical/agendas/:aid", async (c) => {
  const v = c.get("viewer"); const id = c.req.param("id"); podeAgendaDe(v, id);
  const b = await body(c, z.object({ ativo: z.boolean().optional(), trabalho: z.boolean().optional(), nome: z.string().trim().min(1).max(80).optional() }));
  const [a] = await sql`UPDATE agendas_externas SET ${sql(b as Record<string, unknown>)} WHERE id = ${c.req.param("aid")} AND especialista_id = ${id} RETURNING id`;
  if (!a) throw notFound("Agenda não encontrada.");
  return c.json({ ok: true });
});

especialistasRoutes.delete("/:id/ical/agendas/:aid", async (c) => {
  const v = c.get("viewer"); const id = c.req.param("id"); podeAgendaDe(v, id);
  const [a] = await sql`DELETE FROM agendas_externas WHERE id = ${c.req.param("aid")} AND especialista_id = ${id} RETURNING id`;
  if (a) await sql`UPDATE eventos SET status = 'cancelado', atualizado_em = now() WHERE especialista_id = ${id} AND origem = 'google_sync' AND ical_uid LIKE ${`${a.id}:%`} AND status = 'marcado' AND inicio > now()`;
  if (!a) throw notFound("Agenda não encontrada.");
  await audit(sql, { userId: v.userId, acao: "ical_agenda_removida", entidade: "especialista", entidadeId: id, depois: { agenda: a.id } });
  return c.json({ ok: true });
});
