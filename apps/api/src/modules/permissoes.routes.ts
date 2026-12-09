/**
 * Configurações › Permissões (diretoria): usuários por perfil, trocar o perfil de alguém, "ver como" uma pessoa
 * (só leitura) e criar os logins que faltam para a equipe e os prestadores PJ.
 * Sem senha: a pessoa entra com o Google ou com o código de 6 dígitos no WhatsApp cadastrado.
 */
import { Hono } from "hono";
import { setCookie, deleteCookie } from "hono/cookie";
import { z } from "zod";
import { sql } from "../db.ts";
import { audit } from "../lib/audit.ts";
import { body, notFound, AppError } from "../lib/http.ts";
import { COOKIE_VER_COMO, requireAdmin, type Viewer } from "../lib/auth.ts";
import { env, isProd } from "../env.ts";
import { conferirLimite } from "../plataforma/consultorias.service.ts";

type Row = Record<string, any>;
export const permissoesRoutes = new Hono();
const diretoria = (v: Viewer) => { if (v.verComo) throw new AppError(403, "Saia do modo \"ver como\" para mexer nas permissões."); requireAdmin(v); return v; };

/** quem ainda não tem login: equipe sem usuário e prestadores PJ avulsos (sem pessoa no painel) */
const semLogin = () => sql<Row[]>`
  SELECT 'equipe' AS origem, e.id, e.nome, e.email_google AS email, e.cargo AS detalhe FROM especialistas e
    WHERE e.ativo AND e.usuario_id IS NULL
  UNION ALL
  SELECT 'pj', p.id, p.nome, p.email::text, coalesce(p.cargo, p.atividade) FROM pj_prestadores p
    WHERE p.status <> 'inativo' AND p.especialista_id IS NULL AND NOT EXISTS (SELECT 1 FROM usuarios u WHERE u.email = p.email)
  ORDER BY 3`;

permissoesRoutes.get("/", async (c) => {
  diretoria(c.get("viewer"));
  const usuarios = await sql<Row[]>`SELECT u.id, u.nome, u.email, u.papel, u.ativo, u.ultimo_login, e.id AS especialista_id, e.cargo
    FROM usuarios u LEFT JOIN especialistas e ON e.usuario_id = u.id WHERE u.papel <> 'cliente' ORDER BY u.ativo DESC, u.nome`;
  return c.json({ usuarios, sem_login: await semLogin() });
});

permissoesRoutes.patch("/usuarios/:id", async (c) => {
  const v = diretoria(c.get("viewer"));
  const b = await body(c, z.object({ papel: z.enum(["admin", "head", "especialista", "financeiro", "administrativo", "marketing", "closer", "prestador"]).optional(), ativo: z.boolean().optional() }));
  if (c.req.param("id") === v.userId) throw new AppError(422, "Você não muda o próprio perfil por aqui (evita ficar sem acesso).");
  const [antes] = await sql<Row[]>`SELECT id, papel, ativo FROM usuarios WHERE id = ${c.req.param("id")} AND papel <> 'cliente'`;
  if (!antes) throw notFound("Usuário não encontrado.");
  const [r] = await sql<Row[]>`UPDATE usuarios SET ${sql(b as Row)} WHERE id = ${antes.id} RETURNING id, papel, ativo`;
  if (b.ativo === false) await sql`DELETE FROM sessoes WHERE usuario_id = ${antes.id}`; // desativado sai na hora
  await audit(sql, { userId: v.userId, entidade: "usuario", entidadeId: antes.id, acao: "permissao", antes, depois: r });
  return c.json(r);
});

/** cria o login de quem falta (sem senha). Equipe → consultor/analista; PJ avulso → prestador (só as próprias notas). */
permissoesRoutes.post("/criar-logins", async (c) => {
  const v = diretoria(c.get("viewer"));
  const faltam = (await semLogin()).filter((p) => p.email);
  let criados = 0;
  for (const p of faltam) {
    await conferirLimite("equipe");
    await sql.begin(async (tx) => {
      const [u] = await tx<Row[]>`INSERT INTO usuarios (email, nome, papel) VALUES (${p.email}, ${p.nome}, ${p.origem === "pj" ? "prestador" : "especialista"})
        ON CONFLICT (email) DO NOTHING RETURNING id`;
      if (!u) return; // e-mail já é de alguém: não mexe
      if (p.origem === "equipe") await tx`UPDATE especialistas SET usuario_id = ${u.id} WHERE id = ${p.id} AND usuario_id IS NULL`;
      criados++;
    });
  }
  await audit(sql, { userId: v.userId, entidade: "usuario", entidadeId: v.userId, acao: "criar-logins", depois: { criados } });
  return c.json({ criados, sem_email: (await semLogin()).filter((p) => !p.email).length });
});

/** diretoria: ver o painel como outra pessoa (só leitura). usuarioId null = voltar ao próprio. */
export const verComoRoutes = new Hono();
verComoRoutes.post("/", async (c) => {
  const v = c.get("viewer");
  if (!v.isAdmin && !v.verComo) throw new AppError(403, "Só a diretoria usa o \"ver como\".");
  const b = await body(c, z.object({ usuarioId: z.string().uuid().nullable() }));
  if (!b.usuarioId) { deleteCookie(c, COOKIE_VER_COMO, { path: "/" }); return c.json({ ok: true }); }
  if (v.verComo) throw new AppError(422, "Saia do modo atual antes de ver como outra pessoa.");
  const [u] = await sql<Row[]>`SELECT id, nome FROM usuarios WHERE id = ${b.usuarioId} AND papel <> 'cliente'`;
  if (!u) throw notFound("Usuário não encontrado.");
  setCookie(c, COOKIE_VER_COMO, u.id, { httpOnly: true, secure: isProd || env.PUBLIC_URL.startsWith("https://"), sameSite: "Lax", path: "/", maxAge: 4 * 3600 });
  await audit(sql, { userId: v.userId, entidade: "usuario", entidadeId: u.id, acao: "ver-como" });
  return c.json({ ok: true, nome: u.nome });
});
