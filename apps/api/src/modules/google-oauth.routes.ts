/**
 * "Conectar minha agenda Google": cada pessoa autoriza uma vez (OAuth) e o painel passa a ler a agenda dela — livre/ocupado
 * e sync — mesmo fora do Workspace. Tokens ficam em especialistas.google_oauth. Callback público em /api/public/google/callback.
 */
import { Hono, type Context } from "hono";
import { z } from "zod";
import { comTenant, PLACE2U, sql, tenantAtual } from "../db.ts";
import { consultoriaPorSlug, urlBase } from "../plataforma/consultorias.service.ts";
import { env } from "../env.ts";
import { AppError, query } from "../lib/http.ts";
import { newToken } from "../lib/auth.ts";
import { audit } from "../lib/audit.ts";
import { emailDoLoginGoogle, googleAtivo, limparCacheOAuth, oauthAtivo, trocarCodigoAgenda, urlConectarAgenda } from "./google.service.ts";
import { PREFIXO_STATE, PREFIXO_TICKET, STATE_VALIDADE_MS, usuarioDoEmailGoogle, type ErroLoginGoogle } from "./google-login.service.ts";

export const googleOAuthRoutes = new Hono();       // /api/google (logado)
export const googleOAuthPublicRoutes = new Hono(); // /api/public/google (callback)

googleOAuthRoutes.get("/status", (c) => c.json({ disponivel: oauthAtivo(), workspace: googleAtivo() }));

/** gera a URL de autorização para a pessoa logada (state de uso único guardado em config) */
googleOAuthRoutes.post("/conectar", async (c) => {
  const v = c.get("viewer");
  if (!oauthAtivo()) throw new AppError(503, "Conexão por pessoa desligada: faltam GOOGLE_OAUTH_CLIENT_ID/SECRET no servidor.");
  if (!v.especialistaId) throw new AppError(422, "Este login não está ligado a uma pessoa da equipe.");
  // white label: o callback chega no endereço global; o slug da consultoria vai no state para voltar ao schema certo
  const state = `${tenantAtual().slug}.${newToken(24)}`;
  await sql`INSERT INTO config (chave, valor) VALUES (${"oauth-state:" + state}, ${sql.json({ especialista_id: v.especialistaId, em: Date.now() })})`;
  return c.json({ url: urlConectarAgenda(state) });
});

googleOAuthPublicRoutes.get("/callback", async (c) => {
  const q = query(c, z.object({ code: z.string().optional(), state: z.string().optional(), error: z.string().optional() }));
  const slug = q.state?.split(".")[0] ?? "place2u";
  const t = slug === "place2u" ? PLACE2U : await consultoriaPorSlug(slug);
  if (!t) return c.redirect(`${env.PUBLIC_URL}/hoje?google=erro`);
  return comTenant(t, () => callback(c, q));
});
async function callback(c: Context, q: { code?: string; state?: string; error?: string }) {
  // mesmo redirect para os dois usos: state de "Entrar com Google" → passo 2 do login (google-login.service.ts)
  const [login] = q.state ? await sql<{ valor: { em: number; volta: string | null } }[]>`DELETE FROM config WHERE chave = ${PREFIXO_STATE + q.state} RETURNING valor` : [];
  if (login) return callbackLogin(c, q, login.valor);
  const [st] = q.state ? await sql<{ valor: { especialista_id: string; em: number } }[]>`DELETE FROM config WHERE chave = ${"oauth-state:" + q.state} RETURNING valor` : [];
  const volta = (msg: string) => c.redirect(`${urlBase()}${st ? `/especialistas/${st.valor.especialista_id}` : "/hoje"}?google=${encodeURIComponent(msg)}`);
  if (q.error || !q.code || !st) return volta("cancelado");
  if (Date.now() - st.valor.em > 15 * 60_000) return volta("expirado");
  try {
    const { tokens, email } = await trocarCodigoAgenda(q.code);
    if (!tokens.refresh_token) return volta("sem-refresh");
    await sql`UPDATE especialistas SET google_oauth = ${sql.json(tokens as never)}, google_oauth_em = now(), email_google = coalesce(email_google, ${email}) WHERE id = ${st.valor.especialista_id}`;
    limparCacheOAuth();
    await audit(sql, { origem: "google", entidade: "especialista", entidadeId: st.valor.especialista_id, acao: "conectar_agenda", depois: { email } });
    return c.redirect(`${urlBase()}/especialistas/${st.valor.especialista_id}?google=ok`);
  } catch (e) { console.error("[google] oauth callback:", (e as Error).message); return volta("erro"); }
}

/** Login: confere o id_token e deixa um tíquete de 2 min que só o navegador com o cookie do state troca por sessão (no endereço da consultoria). */
async function callbackLogin(c: Context, q: { code?: string; state?: string; error?: string }, st: { em: number; volta: string | null }) {
  const para = (erro: ErroLoginGoogle) => c.redirect(`${urlBase()}/entrar?erro=${erro}`);
  if (q.error || !q.code) return para("google-cancelado");
  if (Date.now() - st.em > STATE_VALIDADE_MS) return para("google-expirado");
  try {
    const email = await emailDoLoginGoogle(q.code);
    const u = email ? await usuarioDoEmailGoogle(email) : null;
    if (!u) {
      await audit(sql, { origem: "google", entidade: "usuario", acao: "login_google_negado", depois: { email } });
      return para("google-sem-conta");
    }
    const ticket = newToken(24);
    await sql`INSERT INTO config (chave, valor) VALUES (${PREFIXO_TICKET + ticket}, ${sql.json({ usuario_id: u.id, papel: u.papel, state: q.state!, volta: st.volta, em: Date.now() })})`;
    return c.redirect(`${urlBase()}/api/auth/google/concluir?t=${ticket}`);
  } catch (e) { console.error("[google] login callback:", (e as Error).message); return para("google-erro"); }
}

/** só a gestão desconecta: depois de atrelada, a agenda do prestador fica indexada no painel (ele mesmo não remove) */
googleOAuthRoutes.delete("/conectar/:id", async (c) => {
  const v = c.get("viewer"); const id = c.req.param("id");
  if (!v.isAdmin) throw new AppError(403, "Agenda atrelada: só a diretoria desconecta. Fale com a gestão se precisar trocar a conta.");
  await sql`UPDATE especialistas SET google_oauth = NULL, google_oauth_em = NULL WHERE id = ${id}`;
  limparCacheOAuth();
  await audit(sql, { userId: v.userId, entidade: "especialista", entidadeId: id, acao: "desconectar_agenda" });
  return c.json({ ok: true });
});
