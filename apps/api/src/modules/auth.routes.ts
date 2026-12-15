import { Hono, type Context } from "hono";
import { getCookie, setCookie, deleteCookie } from "hono/cookie";
import { z } from "zod";
import { sql, tenantAtual } from "../db.ts";
import { env, isProd } from "../env.ts";
import { body, AppError } from "../lib/http.ts";
import { checkPassword, createSession, destroySession, hashPassword, newToken, requireAuth, sameOriginWrites } from "../lib/auth.ts";
import { rateLimit } from "../lib/ratelimit.ts";
import { audit } from "../lib/audit.ts";
import { oauthAtivo, urlEntrarComGoogle } from "./google.service.ts";
import { COOKIE_LOGIN_GOOGLE, destinoAposLogin, PREFIXO_STATE, PREFIXO_TICKET, STATE_VALIDADE_MS, TICKET_VALIDADE_MS, voltaSegura, type ErroLoginGoogle } from "./google-login.service.ts";

export const authRoutes = new Hono();

authRoutes.post("/login", rateLimit("login", 10, 10 * 60_000, true), sameOriginWrites, async (c) => {
  const b = await body(c, z.object({ email: z.string().trim().toLowerCase().email("E-mail inválido."), senha: z.string().min(1, "Informe a senha.").max(200) }));
  const [u] = await sql<{ id: string; senha_hash: string | null; ativo: boolean; bloqueado_ate: Date | null }[]>`
    SELECT id, senha_hash, ativo, bloqueado_ate FROM usuarios WHERE email = ${b.email}`;
  if (u?.bloqueado_ate && u.bloqueado_ate > new Date()) throw new AppError(429, "Muitas tentativas erradas. Tente de novo em 15 minutos.");
  const ok = u && u.ativo && (await checkPassword(b.senha, u.senha_hash));
  if (!ok) {
    if (u) await sql`UPDATE usuarios SET tentativas_erradas = tentativas_erradas + 1,
      bloqueado_ate = CASE WHEN tentativas_erradas + 1 >= 8 THEN now() + interval '15 minutes' ELSE bloqueado_ate END WHERE id = ${u.id}`;
    throw new AppError(401, "E-mail ou senha incorretos.");
  }
  await sql`UPDATE usuarios SET tentativas_erradas = 0, bloqueado_ate = NULL, ultimo_login = now() WHERE id = ${u.id}`;
  await createSession(c, u.id);
  return c.json({ ok: true });
});

/** Login sem senha: código de 6 dígitos no WhatsApp cadastrado (layout e regra do fork). */
authRoutes.post("/codigo", rateLimit("login-codigo", 6, 10 * 60_000), sameOriginWrites, async (c) => {
  const b = await body(c, z.object({ email: z.string().trim().toLowerCase().email("E-mail inválido.") }));
  const { pedirCodigoLogin } = await import("./login-codigo.service.ts");
  await pedirCodigoLogin(b.email);
  return c.json({ ok: true });
});
authRoutes.post("/codigo/entrar", rateLimit("login-codigo-entrar", 15, 10 * 60_000), sameOriginWrites, async (c) => {
  const b = await body(c, z.object({ email: z.string().trim().toLowerCase().email("E-mail inválido."), codigo: z.string().trim().min(6).max(12) }));
  const { conferirCodigoLogin } = await import("./login-codigo.service.ts");
  await createSession(c, await conferirCodigoLogin(b.email, b.codigo));
  return c.json({ ok: true });
});

// ── Entrar com Google (passos 1 e 3; o 2 é o callback em google-oauth.routes.ts). Fluxo e regras em google-login.service.ts.
const cookieLogin = { httpOnly: true, secure: isProd || env.PUBLIC_URL.startsWith("https://"), sameSite: "Lax" as const, path: "/api/auth/google" };
const paraLogin = (c: Context, erro: ErroLoginGoogle) => c.redirect(`/entrar?erro=${erro}`);

authRoutes.get("/google/status", (c) => c.json({ login: oauthAtivo() }));

authRoutes.get("/google", rateLimit("login-google", 20, 10 * 60_000), async (c) => {
  if (!oauthAtivo()) return paraLogin(c, "google-desligado");
  // white label: o slug no state leva o callback (endereço global) de volta ao schema desta consultoria
  const state = `${tenantAtual().slug}.${newToken(24)}`;
  // faxina: logins começados e não terminados (state e tíquetes velhos)
  await sql`DELETE FROM config WHERE (chave LIKE ${PREFIXO_STATE + "%"} OR chave LIKE ${PREFIXO_TICKET + "%"}) AND atualizado_em < now() - interval '1 hour'`;
  await sql`INSERT INTO config (chave, valor) VALUES (${PREFIXO_STATE + state}, ${sql.json({ em: Date.now(), volta: voltaSegura(c.req.query("volta")) })})`;
  setCookie(c, COOKIE_LOGIN_GOOGLE, state, { ...cookieLogin, maxAge: STATE_VALIDADE_MS / 1000 });
  return c.redirect(urlEntrarComGoogle(state));
});

authRoutes.get("/google/concluir", rateLimit("login-google-concluir", 20, 10 * 60_000), async (c) => {
  const ticket = c.req.query("t") ?? "";
  const cookie = getCookie(c, COOKIE_LOGIN_GOOGLE);
  deleteCookie(c, COOKIE_LOGIN_GOOGLE, { path: cookieLogin.path });
  const [t] = ticket ? await sql<{ valor: { usuario_id: string; papel: string; state: string; volta: string | null; em: number } }[]>`
    DELETE FROM config WHERE chave = ${PREFIXO_TICKET + ticket} RETURNING valor` : [];
  // o tíquete só vale no mesmo navegador que começou (cookie com o state) e por 2 minutos
  if (!t || !cookie || t.valor.state !== cookie) return paraLogin(c, "google-erro");
  if (Date.now() - t.valor.em > TICKET_VALIDADE_MS) return paraLogin(c, "google-expirado");
  const [u] = await sql<{ id: string; papel: string }[]>`SELECT id, papel FROM usuarios WHERE id = ${t.valor.usuario_id} AND ativo`;
  if (!u) return paraLogin(c, "google-sem-conta");
  await sql`UPDATE usuarios SET tentativas_erradas = 0, bloqueado_ate = NULL, ultimo_login = now() WHERE id = ${u.id}`;
  await createSession(c, u.id);
  await audit(sql, { userId: u.id, origem: "google", entidade: "usuario", entidadeId: u.id, acao: "login_google" });
  return c.redirect(destinoAposLogin(u.papel, t.valor.volta));
});

// ── link de uso único (WhatsApp) para o cliente criar a própria senha
authRoutes.get("/convite/:token", rateLimit("convite-senha-ver", 30, 10 * 60_000), async (c) => {
  const { verConvite } = await import("./convite-senha.service.ts");
  return c.json(await verConvite(c.req.param("token")));
});
authRoutes.post("/convite/:token", rateLimit("convite-senha", 10, 10 * 60_000), sameOriginWrites, async (c) => {
  const b = await body(c, z.object({ nova: z.string().min(8, "A senha precisa de pelo menos 8 caracteres.").max(200) }));
  const { usarConvite } = await import("./convite-senha.service.ts");
  const u = await usarConvite(c.req.param("token"), b.nova);
  await createSession(c, u.usuarioId);
  return c.json({ ok: true, destino: destinoAposLogin(u.papel, null) });
});

authRoutes.post("/logout", sameOriginWrites, async (c) => {
  await destroySession(c);
  return c.json({ ok: true });
});

authRoutes.get("/me", requireAuth, async (c) => {
  const v = c.get("viewer");
  const [u] = await sql<{ tem: boolean }[]>`SELECT senha_hash IS NOT NULL AS tem FROM usuarios WHERE id = ${v.userId}`;
  return c.json({ id: v.userId, email: v.email, nome: v.nome, papel: v.papel, especialistaId: v.especialistaId, clienteId: v.clienteId, isAdmin: v.isAdmin, temSenha: !!u?.tem });
});

authRoutes.post("/password", requireAuth, sameOriginWrites, async (c) => {
  const v = c.get("viewer");
  const b = await body(c, z.object({ atual: z.string().max(200).default(""), nova: z.string().min(8, "A nova senha precisa de pelo menos 8 caracteres.").max(200) }));
  const [u] = await sql<{ senha_hash: string | null }[]>`SELECT senha_hash FROM usuarios WHERE id = ${v.userId}`;
  if (v.verComo) throw new AppError(403, "Você está vendo como outra pessoa. Volte para o seu usuário para trocar a senha.");
  // quem entrou só pelo código no WhatsApp ainda não tem senha: cria a primeira sem informar a atual
  if (u?.senha_hash && !(await checkPassword(b.atual, u.senha_hash))) throw new AppError(401, "Senha atual incorreta.");
  await sql`UPDATE usuarios SET senha_hash = ${await hashPassword(b.nova)} WHERE id = ${v.userId}`;
  await sql`DELETE FROM sessoes WHERE usuario_id = ${v.userId} AND id <> ${v.sessionId}`;
  return c.json({ ok: true });
});
