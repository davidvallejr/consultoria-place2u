/**
 * Configurações › Permissões (diretoria): usuários por perfil, trocar o perfil de alguém, "ver como" uma pessoa
 * (só leitura) e criar os logins que faltam para a equipe e os prestadores PJ.
 * Sem senha: a pessoa entra com o Google ou com o código de 6 dígitos no WhatsApp cadastrado.
 */
import { Hono } from "hono";
import { setCookie, deleteCookie } from "hono/cookie";
import { z } from "zod";
import { tiposUsuario as TU } from "@place2u/domain";
import { ehCasa, sql } from "../db.ts";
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
  const usuarios = await sql<Row[]>`SELECT u.id, u.nome, u.email, u.papel, u.ativo, u.ultimo_login, u.tipo_uso, u.financas, u.ve_pagamentos, e.id AS especialista_id, e.cargo,
      (SELECT count(*)::int FROM contratos k WHERE k.especialista_id = e.id AND k.status = 'ativo') AS contratos,
      (e.google_oauth IS NOT NULL OR EXISTS (SELECT 1 FROM agendas_externas a WHERE a.especialista_id = e.id)) AS agenda
    FROM usuarios u LEFT JOIN especialistas e ON e.usuario_id = u.id WHERE u.papel <> 'cliente' ORDER BY u.ativo DESC, u.nome`;
  return c.json({ usuarios: usuarios.map((u) => ({ ...u, tipo: TU.tipoDoUsuario(u as { papel: string }) })), sem_login: await semLogin(), telas: await telasPorTipo() });
});

const lerConfig = async () => ((await sql<Row[]>`SELECT valor FROM config WHERE chave = 'telas_por_tipo'`)[0]?.valor ?? {}) as TU.ConfigTelas;
/** o que cada tipo vê agora e o padrão (para "voltar ao padrão") */
async function telasPorTipo() {
  const cfg = await lerConfig();
  return Object.fromEntries(TU.TIPOS_USUARIO.map((t) => [t.id, { atual: TU.telasDoTipo(t.id, cfg, ehCasa()), padrao: TU.telasDoTipo(t.id, null, ehCasa()) }]));
}

/** o que um tipo de usuário vê, tela por tela (vale na próxima ação de cada pessoa, sem novo login) */
permissoesRoutes.put("/telas/:tipo", async (c) => {
  const v = diretoria(c.get("viewer"));
  const tipo = c.req.param("tipo");
  if (!TU.ehTipo(tipo)) throw notFound("Tipo de usuário não encontrado.");
  if (tipo === "diretoria") throw new AppError(422, "A diretoria sempre vê tudo (evita ficar sem acesso).");
  const b = await body(c, z.object({ telas: z.record(z.string(), z.enum(["nao", "ver", "editar"])) }));
  await sql.begin(async (tx) => {
    await tx`INSERT INTO config (chave, valor) VALUES ('telas_por_tipo', '{}'::jsonb) ON CONFLICT (chave) DO NOTHING`;
    const [linha] = await tx<Row[]>`SELECT valor FROM config WHERE chave = 'telas_por_tipo' FOR UPDATE`; // duas edições ao mesmo tempo não se apagam
    const antes = (linha!.valor ?? {}) as TU.ConfigTelas;
    const novo = { ...antes, [tipo]: TU.diferencas(tipo, b.telas, ehCasa()) };
    await tx`UPDATE config SET valor = ${tx.json(novo as never)} WHERE chave = 'telas_por_tipo'`;
    await audit(tx, { userId: v.userId, entidade: "config", acao: `telas:${tipo}`, antes: antes[tipo] ?? {}, depois: novo[tipo] });
  });
  return c.json(await telasPorTipo());
});

permissoesRoutes.patch("/usuarios/:id", async (c) => {
  const v = diretoria(c.get("viewer"));
  const b = await body(c, z.object({ papel: z.enum(["admin", "head", "especialista", "financeiro", "administrativo", "marketing", "closer", "prestador"]).optional(), ativo: z.boolean().optional(),
    /** Minhas finanças; e ver os valores que os clientes pagam (null = padrão do tipo) */ financas: z.boolean().optional(), ve_pagamentos: z.boolean().nullable().optional(),
    /** null = automático, pelo cargo */ tipo_uso: z.string().refine((t) => TU.ehTipo(t) && t !== "diretoria", "Tipo de usuário inválido.").nullable().optional() }));
  if (!Object.keys(b).length) throw new AppError(400, "Nada para alterar.");
  if (c.req.param("id") === v.userId) throw new AppError(422, "Você não muda o próprio perfil por aqui (evita ficar sem acesso).");
  const [antes] = await sql<Row[]>`SELECT id, papel, ativo, tipo_uso, financas, ve_pagamentos FROM usuarios WHERE id = ${c.req.param("id")} AND papel <> 'cliente'`;
  if (!antes) throw notFound("Usuário não encontrado.");
  const [r] = await sql<Row[]>`UPDATE usuarios SET ${sql(b as Row)} WHERE id = ${antes.id} RETURNING id, papel, ativo, tipo_uso, financas, ve_pagamentos`;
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
