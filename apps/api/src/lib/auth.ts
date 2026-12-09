/** Login por e-mail+senha com sessão em cookie (copiado do Litoral v2, sem empresas/pessoas/permissões por módulo). */
import { createHash, randomBytes } from "node:crypto";
import bcrypt from "bcryptjs";
import { ehCargoLideranca } from "@place2u/domain";
import type { Context, MiddlewareHandler } from "hono";
import { getCookie, setCookie, deleteCookie } from "hono/cookie";
import { getConnInfo } from "@hono/node-server/conninfo";
import { sql } from "../db.ts";
import { env, isProd } from "../env.ts";
import { AppError } from "./http.ts";

export const COOKIE = "p2u_session";
const SESSION_DAYS = 30;

export const hashToken = (t: string) => createHash("sha256").update(t).digest("hex");
export const newToken = (bytes = 32) => randomBytes(bytes).toString("base64url");

export async function hashPassword(pw: string) { return bcrypt.hash(pw, 11); }
export async function checkPassword(pw: string, hash: string | null) {
  if (!hash) return false;
  return bcrypt.compare(pw, hash);
}

/** admin = diretor executivo · head = head operacional (agenda de todos) · especialista = consultor/analista · marketing · cliente */
export type Papel = "admin" | "head" | "especialista" | "marketing" | "cliente" | "closer";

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
  /** vê e edita a agenda de todo mundo (diretor e head) */
  agendaDeTodos: boolean;
  /** setores da pessoa (o conteúdo que vê) e os que coordena (o conteúdo que constrói) */
  setores: string[];
  coordena: string[];
  /** função contratada da linha de especialistas ligada ao login (Diretor, Gerente, Consultor…) */
  cargo: string | null;
  /** liderança (diretor, gerente, head, supervisor, ou quem coordena setor): convoca reuniões com outras pessoas */
  lider: boolean;
}
/** a pessoa para as regras de conteúdo por setor: admin e head = gestão (veem e editam tudo) */
export const pessoaDe = (v: Viewer) => ({ gestao: v.isAdmin || v.papel === "head", setores: v.setores ?? [], coordena: v.coordena ?? [] });

export async function createSession(c: Context, userId: string) {
  const token = newToken();
  const expires = new Date(Date.now() + SESSION_DAYS * 86400_000);
  await sql`INSERT INTO sessoes (id, usuario_id, expira_em, ip, user_agent)
    VALUES (${hashToken(token)}, ${userId}, ${expires}, ${clientIp(c)}, ${c.req.header("user-agent")?.slice(0, 300) ?? null})`;
  setCookie(c, COOKIE, token, { httpOnly: true, secure: isProd || env.PUBLIC_URL.startsWith("https://"), sameSite: "Lax", path: "/", expires });
}

export async function destroySession(c: Context) {
  const token = getCookie(c, COOKIE);
  if (token) await sql`DELETE FROM sessoes WHERE id = ${hashToken(token)}`;
  deleteCookie(c, COOKIE, { path: "/" });
}

export function clientIp(c: Context): string | null {
  const h = c.req.header("x-forwarded-for")?.split(",")[0]?.trim() || c.req.header("x-real-ip");
  if (h) return h;
  try { return getConnInfo(c).remote.address?.replace(/^::ffff:/, "") ?? null; } catch { return null; }
}

export async function loadViewer(token: string): Promise<Viewer | null> {
  const [s] = await sql<{ id: string; usuario_id: string; email: string; nome: string; papel: Papel; ativo: boolean; visto_em: Date; especialista_id: string | null; cliente_id: string | null; setores: string[]; coordena: string[]; cargo: string | null }[]>`
    SELECT s.id, s.usuario_id, s.visto_em, u.email, u.nome, u.papel, u.ativo, u.cliente_id, u.setores, u.coordena, e.id AS especialista_id, e.cargo
    FROM sessoes s JOIN usuarios u ON u.id = s.usuario_id LEFT JOIN especialistas e ON e.usuario_id = u.id
    WHERE s.id = ${hashToken(token)} AND s.expira_em > now()`;
  if (!s || !s.ativo) return null;
  if (Date.now() - new Date(s.visto_em).getTime() > 300_000) void sql`UPDATE sessoes SET visto_em = now() WHERE id = ${s.id}`.catch(() => {});
  return { userId: s.usuario_id, email: s.email, nome: s.nome, papel: s.papel, especialistaId: s.especialista_id, clienteId: s.cliente_id, sessionId: s.id, isAdmin: s.papel === "admin", agendaDeTodos: s.papel === "admin" || s.papel === "head", setores: s.setores ?? [], coordena: s.coordena ?? [], cargo: s.cargo ?? null,
    lider: s.papel === "admin" || s.papel === "head" || ehCargoLideranca(s.cargo) || (s.coordena ?? []).length > 0 };
}

declare module "hono" {
  interface ContextVariableMap { viewer: Viewer }
}

/** Exige login. */
export const requireAuth: MiddlewareHandler = async (c, next) => {
  const token = getCookie(c, COOKIE);
  const v = token ? await loadViewer(token) : null;
  if (!v) throw new AppError(401, "Sessão expirada. Entre novamente.");
  // o cliente só entra na área dele: tudo que é do painel da equipe fica fechado
  if (v.papel === "cliente" && !/^\/api\/(cliente|auth)(\/|$)/.test(c.req.path) && c.req.path !== "/api/me") throw new AppError(403, "Esta área é da equipe da Place2u.");
  // o closer só gera e acompanha as próprias cobranças (link /cobrar)
  if (v.papel === "closer" && !/^\/api\/(placepay|auth)(\/|$)/.test(c.req.path) && c.req.path !== "/api/me") throw new AppError(403, "Seu acesso é só ao gerador de cobranças.");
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
