/**
 * Entrar com Google (OAuth/OpenID), em três passos — o callback do Google chega no endereço global (PUBLIC_URL) e a sessão
 * precisa nascer no endereço da consultoria (white label), então o callback não loga ninguém: deixa um tíquete de uso único.
 *   1. GET  /api/auth/google            (endereço da consultoria) guarda o state e o mesmo state num cookie deste navegador → Google
 *   2. GET  /api/public/google/callback (global) confere o id_token, acha o usuário pelo e-mail verificado → tíquete (2 min)
 *   3. GET  /api/auth/google/concluir   (endereço da consultoria) tíquete + cookie do mesmo navegador → sessão
 * Só entra quem já tem usuário ativo: o e-mail do Google = usuarios.email, ou o e-mail Google da ficha da pessoa (especialistas.email_google).
 * Ninguém se cadastra pelo Google.
 */
import { sql } from "../db.ts";

export const COOKIE_LOGIN_GOOGLE = "p2u_glogin";
export const PREFIXO_STATE = "oauth-login:";
export const PREFIXO_TICKET = "oauth-ticket:";
export const STATE_VALIDADE_MS = 15 * 60_000;
export const TICKET_VALIDADE_MS = 2 * 60_000;

/** Só caminhos do próprio site ("/x", nunca "//outro.com" nem "/\\outro.com"), e nunca de volta para o login. */
export function voltaSegura(v: string | null | undefined): string | null {
  if (!v || !v.startsWith("/") || v.startsWith("//") || v.startsWith("/\\") || v.startsWith("/entrar")) return null;
  return v.slice(0, 500);
}

/** Destino depois de entrar: cliente vai para a área dele; equipe volta para onde estava (ou Hoje). */
export const destinoAposLogin = (papel: string, volta: string | null) => (papel === "cliente" ? "/meu" : voltaSegura(volta) ?? "/hoje");

/** Mensagens da tela de login para cada desfecho (?erro=…). */
export const ERROS_LOGIN_GOOGLE = {
  "google-desligado": "O login com Google ainda não foi ligado neste painel.",
  "google-cancelado": "Login com Google cancelado.",
  "google-expirado": "O login com Google demorou demais. Tente de novo.",
  "google-sem-conta": "Esse e-mail do Google não tem acesso a este painel. Peça ao gestor para cadastrar você.",
  "google-erro": "Não foi possível entrar com Google agora. Tente de novo ou use a senha.",
} as const;
export type ErroLoginGoogle = keyof typeof ERROS_LOGIN_GOOGLE;

/** Usuário ativo dono deste e-mail Google: pelo login ou pelo e-mail Google da ficha. Ambíguo (dois usuários) = ninguém. */
export async function usuarioDoEmailGoogle(email: string): Promise<{ id: string; papel: string } | null> {
  const rows = await sql<{ id: string; papel: string }[]>`
    SELECT DISTINCT u.id, u.papel FROM usuarios u
    WHERE u.ativo AND (u.email = ${email} OR u.id IN (SELECT e.usuario_id FROM especialistas e WHERE e.email_google = ${email} AND e.usuario_id IS NOT NULL))`;
  return rows.length === 1 ? rows[0]! : null;
}
