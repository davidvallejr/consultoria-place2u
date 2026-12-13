/**
 * Todo cliente tem dois acessos: o link sem senha (/c/token) e o usuário dele (/entrar → /meu). O usuário nasce com o cadastro,
 * sem senha: o cliente entra pelo código no WhatsApp e cria a senha dele. Nada é enviado ao cliente por aqui.
 */
import { sql } from "../db.ts";

const EMAIL = "^[^@[:space:],;]+@[^@[:space:],;]+[.][^@[:space:],;]+$";

/** Cria o usuário de quem ainda não tem (um cliente ou todos). Usuário desligado continua desligado. Mesma regra da migração 0068. */
export async function garantirUsuarios(clienteId?: string) {
  const r = await sql`INSERT INTO usuarios (email, nome, papel, cliente_id, vinculo)
    SELECT DISTINCT ON (c.email) c.email, c.nome, 'cliente', c.id, 'dono' FROM clientes c
    WHERE c.email ~ ${EMAIL} AND ${clienteId ? sql`c.id = ${clienteId}` : sql`true`}
      AND NOT EXISTS (SELECT 1 FROM usuarios u WHERE u.cliente_id = c.id AND u.vinculo = 'dono')
    ORDER BY c.email, EXISTS (SELECT 1 FROM contratos k WHERE k.cliente_id = c.id AND k.status = 'ativo') DESC, c.criado_em
    ON CONFLICT DO NOTHING RETURNING id`;
  return r.length;
}

/** Depois de criar ou editar o cadastro. Se o e-mail mudou e o login usava o antigo, o login acompanha (e as sessões caem).
 *  Devolve um aviso quando o e-mail já é de outra pessoa. */
export async function acertarUsuario(clienteId: string, emailAntes?: string | null): Promise<string | null> {
  const [cl] = await sql<{ email: string | null }[]>`SELECT email FROM clientes WHERE id = ${clienteId}`;
  if (!cl?.email) return null;
  const [outro] = await sql`SELECT 1 FROM usuarios WHERE email = ${cl.email} AND NOT (cliente_id IS NOT DISTINCT FROM ${clienteId} AND vinculo IS NOT DISTINCT FROM 'dono')`;
  if (outro) return "Salvo, mas este e-mail já é o login de outra pessoa. Para este cliente ter o usuário dele, use outro e-mail.";
  await garantirUsuarios(clienteId);
  if (emailAntes && emailAntes.toLowerCase() !== cl.email.toLowerCase()) {
    const [u] = await sql<{ id: string }[]>`UPDATE usuarios SET email = ${cl.email} WHERE cliente_id = ${clienteId} AND vinculo = 'dono' AND email = ${emailAntes} RETURNING id`;
    if (u) await sql`DELETE FROM sessoes WHERE usuario_id = ${u.id}`;
  }
  return null;
}
