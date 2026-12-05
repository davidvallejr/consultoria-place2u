import { Hono } from "hono";
import { z } from "zod";
import { sql } from "../db.ts";
import { body, AppError } from "../lib/http.ts";
import { checkPassword, createSession, destroySession, hashPassword, requireAuth, sameOriginWrites } from "../lib/auth.ts";
import { rateLimit } from "../lib/ratelimit.ts";

export const authRoutes = new Hono();

authRoutes.post("/login", rateLimit("login", 10, 10 * 60_000), sameOriginWrites, async (c) => {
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

authRoutes.post("/logout", sameOriginWrites, async (c) => {
  await destroySession(c);
  return c.json({ ok: true });
});

authRoutes.get("/me", requireAuth, async (c) => {
  const v = c.get("viewer");
  return c.json({ id: v.userId, email: v.email, nome: v.nome, papel: v.papel, especialistaId: v.especialistaId, clienteId: v.clienteId, isAdmin: v.isAdmin });
});

authRoutes.post("/password", requireAuth, sameOriginWrites, async (c) => {
  const v = c.get("viewer");
  const b = await body(c, z.object({ atual: z.string().min(1), nova: z.string().min(8, "A nova senha precisa de pelo menos 8 caracteres.").max(200) }));
  const [u] = await sql<{ senha_hash: string | null }[]>`SELECT senha_hash FROM usuarios WHERE id = ${v.userId}`;
  if (!(await checkPassword(b.atual, u?.senha_hash ?? null))) throw new AppError(401, "Senha atual incorreta.");
  await sql`UPDATE usuarios SET senha_hash = ${await hashPassword(b.nova)} WHERE id = ${v.userId}`;
  await sql`DELETE FROM sessoes WHERE usuario_id = ${v.userId} AND id <> ${v.sessionId}`;
  return c.json({ ok: true });
});
