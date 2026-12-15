/** Login por e-mail+senha com sessão em cookie (copiado do Litoral v2, sem empresas/pessoas/permissões por módulo). */
import { createHash, randomBytes } from "node:crypto";
import bcrypt from "bcryptjs";
import { ehCargoLideranca, CARGOS_AGENDA_DE_TODOS } from "@place2u/domain";
import type { Context, MiddlewareHandler } from "hono";
import { getCookie, setCookie, deleteCookie } from "hono/cookie";
import { getConnInfo } from "@hono/node-server/conninfo";
import { ehCasa, sql } from "../db.ts";
import { env, isProd } from "../env.ts";
import { AppError } from "./http.ts";
import { permissoes as PM, tiposUsuario as TU } from "@place2u/domain";

export const COOKIE = "p2u_session";
/** diretoria vendo o painel como outra pessoa (só leitura): id do usuário */
export const COOKIE_VER_COMO = "p2u_ver_como";
const SESSION_DAYS = 30;

export const hashToken = (t: string) => createHash("sha256").update(t).digest("hex");
export const newToken = (bytes = 32) => randomBytes(bytes).toString("base64url");

export async function hashPassword(pw: string) { return bcrypt.hash(pw, 11); }
export async function checkPassword(pw: string, hash: string | null) {
  if (!hash) return false;
  return bcrypt.compare(pw, hash);
}

/** admin = diretoria · head · especialista = consultor/analista · financeiro · administrativo · marketing · closer · prestador (PJ avulso) · cliente.
 *  O que cada um vê: packages/domain/src/permissoes.ts */
export type Papel = PM.Perfil;

export interface Viewer {
  userId: string;
  email: string;
  nome: string;
  papel: Papel;
  /** linha de especialistas ligada a este usuário (só papel especialista) */
  especialistaId: string | null;
  /** cliente ligado a este login (só papel cliente): enxerga apenas o próprio contrato */
  clienteId: string | null;
  sessionId: string;
  isAdmin: boolean;
  /** pode abrir Minhas finanças (na Place2u, marcado pessoa por pessoa) */
  financas: boolean;
  /** vê os valores que o cliente paga; sem isso, só a situação (ativo, pagamento pendente, suspenso) */
  vePagamentos: boolean;
  /** vê e edita a agenda de todo mundo (diretor e head) */
  agendaDeTodos: boolean;
  /** setores da pessoa (o conteúdo que vê) e os que coordena (o conteúdo que constrói) */
  setores: string[];
  coordena: string[];
  /** função contratada da linha de especialistas ligada ao login (Diretor, Gerente, Consultor…) */
  cargo: string | null;
  /** liderança (diretor, gerente, head, supervisor, ou quem coordena setor): convoca reuniões com outras pessoas */
  lider: boolean;
  /** tipo de usuário (consultor, CS, SDR…) e o nível dele em cada tela: só restringe, o alcance dos dados é do papel */
  tipo?: TU.TipoUsuario;
  telas?: TU.MapaTelas;
  /** a diretoria está vendo o painel como esta pessoa (só leitura): nome de quem está olhando */
  verComo?: { nome: string } | null;
}
/** mexe no plano deste contrato: o consultor dele, a gestão e os líderes que cuidam da agenda de todos */
export const podeNoContrato = (v: Viewer, especialistaId: string | null | undefined) =>
  v.papel !== "marketing" && v.papel !== "cliente" && (v.papel !== "especialista" || v.agendaDeTodos || v.especialistaId === especialistaId);
/** liderança não mexe no plano do cliente dos outros: orienta quem conduz (consultor ou CS) a resolver e mostra como.
 *  Valem: a diretoria, o dono do contrato e o Sucesso do cliente (que direciona ferramentas e como usar). */
export const soOrienta = (v: Viewer, especialistaId: string | null | undefined) =>
  !v.isAdmin && v.lider && v.especialistaId !== especialistaId && v.cargo !== "Sucesso do cliente";
export function exigirConduzPlano(v: Viewer, especialistaId: string | null | undefined) {
  if (soOrienta(v, especialistaId)) throw new AppError(403, "A liderança não mexe no plano do cliente: oriente o consultor ou o CS a resolver e mostre como (deixe a orientação no caso S.E.L.O. ou converse com quem conduz).");
}
/** a pessoa para as regras de conteúdo por setor: admin e head = gestão (veem e editam tudo) */
export const pessoaDe = (v: Viewer) => ({ gestao: v.isAdmin || v.papel === "head", setores: v.setores ?? [], coordena: v.coordena ?? [] });

export async function createSession(c: Context, userId: string) {
  const token = newToken();
  const expires = new Date(Date.now() + SESSION_DAYS * 86400_000);
  await sql`INSERT INTO sessoes (id, usuario_id, expira_em, ip, user_agent)
    VALUES (${hashToken(token)}, ${userId}, ${expires}, ${clientIp(c)}, ${c.req.header("user-agent")?.slice(0, 300) ?? null})`;
  setCookie(c, COOKIE, token, { httpOnly: true, secure: isProd || env.PUBLIC_URL.startsWith("https://"), sameSite: "Lax", path: "/", expires });
  // de onde entrou (país/estado/cidade pela Cloudflare) — painel Ao vivo e acessos
  const caminho = c.req.path, origem = caminho.includes("/codigo") ? "codigo" : caminho.includes("/google") ? "google" : "login";
  void sql<{ nome: string; cliente_id: string | null }[]>`SELECT nome, cliente_id FROM usuarios WHERE id = ${userId}`
    .then(([u]) => import("./geo.ts").then((g) => g.registrarAcesso(c, { usuario_id: userId, cliente_id: u?.cliente_id ?? null, nome: u?.nome ?? "?" }, origem)))
    .catch(() => undefined);
}

export async function destroySession(c: Context) {
  const token = getCookie(c, COOKIE);
  if (token) await sql`DELETE FROM sessoes WHERE id = ${hashToken(token)}`;
  deleteCookie(c, COOKIE, { path: "/" });
}

/** IP de quem chamou. O começo do X-Forwarded-For vem do próprio visitante (dá para inventar); valem o da Cloudflare, que ela
 *  sempre sobrescreve, ou o último da lista, escrito pelo nosso proxy.
 *  ponytail: confia que o servidor só recebe pela Cloudflare/proxy; a porta 3110 aberta na internet fura isto (fechar no firewall). */
export function clientIp(c: Context): string | null {
  const h = c.req.header("cf-connecting-ip") || c.req.header("x-forwarded-for")?.split(",").at(-1)?.trim() || c.req.header("x-real-ip");
  if (h) return h;
  try { return getConnInfo(c).remote.address?.replace(/^::ffff:/, "") ?? null; } catch { return null; }
}

/** o que a diretoria gravou em Configurações › Permissões (uma linha só, pela chave primária) */
const TELAS_CONFIG = () => sql`(SELECT valor FROM config WHERE chave = 'telas_por_tipo') AS telas_config`;
type LinhaViewer = { usuario_id: string; email: string; nome: string; papel: Papel; ativo: boolean; especialista_id: string | null; cliente_id: string | null; setores: string[]; coordena: string[]; cargo: string | null; tipo_uso: string | null; financas: boolean; ve_pagamentos: boolean | null; telas_config: TU.ConfigTelas | null };
/** valores de pagamento: a marca da pessoa manda; sem marca, quem tem a tela Cobranças. Desmarcado também perde a tela Cobranças. */
const comPagamentos = (s: LinhaViewer, v: Omit<Viewer, "vePagamentos">): Viewer => {
  const tem = v.isAdmin || (s.ve_pagamentos ?? v.telas?.["/placepay"] !== "nao");
  return { ...v, vePagamentos: tem, telas: tem ? v.telas : { ...v.telas, "/placepay": "nao" } };
};
const montar = (s: LinhaViewer, sessionId: string): Viewer => comPagamentos(s, { userId: s.usuario_id, email: s.email, nome: s.nome, papel: s.papel, especialistaId: s.especialista_id, clienteId: s.cliente_id, sessionId, isAdmin: s.papel === "admin", agendaDeTodos: s.papel === "admin" || s.papel === "head" || (CARGOS_AGENDA_DE_TODOS as readonly string[]).includes(s.cargo ?? ""), setores: s.setores ?? [], coordena: s.coordena ?? [], cargo: s.cargo ?? null,
  lider: s.papel === "admin" || s.papel === "head" || ehCargoLideranca(s.cargo) || (s.coordena ?? []).length > 0,
  tipo: TU.tipoDoUsuario(s), financas: !ehCasa() || s.financas,
  // Finanças é liberada por pessoa, não por tipo: nem a diretoria vê sem a marca
  telas: { ...TU.telasDoTipo(TU.tipoDoUsuario(s), s.telas_config, ehCasa()), ...(ehCasa() && !s.financas ? { "/financeiro": "nao" as const } : {}) } });

export async function loadViewer(token: string, verComo?: string | null): Promise<Viewer | null> {
  const [s] = await sql<(LinhaViewer & { id: string; visto_em: Date })[]>`
    SELECT s.id, s.usuario_id, s.visto_em, u.email, u.nome, u.papel, u.ativo, u.cliente_id, u.setores, u.coordena, u.tipo_uso, u.financas, u.ve_pagamentos, ${TELAS_CONFIG()}, e.id AS especialista_id, e.cargo
    FROM sessoes s JOIN usuarios u ON u.id = s.usuario_id LEFT JOIN especialistas e ON e.usuario_id = u.id
    WHERE s.id = ${hashToken(token)} AND s.expira_em > now()`;
  if (!s || !s.ativo) return null;
  if (Date.now() - new Date(s.visto_em).getTime() > 300_000) void sql`UPDATE sessoes SET visto_em = now() WHERE id = ${s.id}`.catch(() => {});
  const v = montar(s, s.id);
  // diretoria vendo como outra pessoa: o painel inteiro passa a responder como ela (as escritas ficam travadas em requireAuth)
  if (v.isAdmin && verComo && /^[0-9a-f-]{36}$/i.test(verComo) && verComo !== v.userId) {
    const [o] = await sql<LinhaViewer[]>`SELECT u.id AS usuario_id, u.email, u.nome, u.papel, u.ativo, u.cliente_id, u.setores, u.coordena, u.tipo_uso, u.financas, u.ve_pagamentos, ${TELAS_CONFIG()}, e.id AS especialista_id, e.cargo
      FROM usuarios u LEFT JOIN especialistas e ON e.usuario_id = u.id WHERE u.id = ${verComo} AND u.papel <> 'cliente'`;
    if (o) return { ...montar(o, s.id), verComo: { nome: v.nome } };
  }
  return v;
}

declare module "hono" {
  interface ContextVariableMap { viewer: Viewer }
}

/** Exige login. */
export const requireAuth: MiddlewareHandler = async (c, next) => {
  const token = getCookie(c, COOKIE);
  const v = token ? await loadViewer(token, getCookie(c, COOKIE_VER_COMO)) : null;
  if (!v) throw new AppError(401, "Sessão expirada. Entre novamente.");
  // ver como: só leitura (a não ser sair do modo)
  if (v.verComo && !["GET", "HEAD"].includes(c.req.method) && c.req.path !== "/api/ver-como" && c.req.path !== "/api/auth/logout") throw new AppError(403, `Você está vendo o painel como ${v.nome}: só leitura.`);
  // financeiro, administrativo e prestador: a tabela de permissões decide área por área
  const trava = PM.bloqueio(v.papel, c.req.path, c.req.method);
  if (trava) throw new AppError(403, trava);
  // o cliente só entra na área dele: tudo que é do painel da equipe fica fechado
  if (v.papel === "cliente" && !/^\/api\/(cliente|auth)(\/|$)/.test(c.req.path) && c.req.path !== "/api/me") throw new AppError(403, "Esta área é da equipe da Place2u.");
  // o closer só gera e acompanha as próprias cobranças (link /cobrar)
  if (v.papel === "closer" && !/^\/api\/(placepay|auth|financas)(\/|$)/.test(c.req.path) && c.req.path !== "/api/me") throw new AppError(403, "Seu acesso é só ao gerador de cobranças.");
  // o tipo de usuário restringe telas (closer, prestador e cliente já têm área própria acima)
  if (!v.isAdmin && v.telas && !["closer", "prestador", "cliente"].includes(v.papel)) { const t = TU.bloqueioTela(v.telas, c.req.path, c.req.method); if (t) throw new AppError(403, t); }
  c.set("viewer", v);
  await next();
};

/** Proteção CSRF: toda escrita autenticada precisa vir do próprio site em JSON (ou multipart no upload). */
export const sameOriginWrites: MiddlewareHandler = async (c, next) => {
  if (!["GET", "HEAD", "OPTIONS"].includes(c.req.method)) {
    const ct = c.req.header("content-type") || "";
    if (!ct.startsWith("application/json") && !ct.startsWith("multipart/form-data")) throw new AppError(400, "Tipo de conteúdo não aceito.");
    if (c.req.header("x-requested-with") !== "place2u") throw new AppError(403, "Requisição de origem desconhecida.");
  }
  await next();
};

export function requireAdmin(v: Viewer) {
  if (!v.isAdmin) throw new AppError(403, "Apenas o gestor pode fazer isso.");
}
/** exige "vê e altera" na área (diretoria sempre pode) */
export function requirePode(v: Viewer, area: PM.Area) {
  if (!v.isAdmin && !PM.gere(v.papel, area)) throw new AppError(403, "Seu perfil não altera esta área.");
}
