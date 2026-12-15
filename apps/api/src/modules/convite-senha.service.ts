/** Convite para o cliente criar a própria senha: link de uso único, 72 h, enviado pelo WhatsApp do sistema. */
import { createHash } from "node:crypto";
import { sql, tenantAtual } from "../db.ts";
import { AppError, notFound } from "../lib/http.ts";
import { hashPassword, newToken } from "../lib/auth.ts";
import { audit } from "../lib/audit.ts";
import { urlBase } from "../plataforma/consultorias.service.ts";
import { telefoneWhats } from "./avisos.service.ts";
import { enviarWhatsApp, whatsappConectado } from "./whatsapp.service.ts";

export const VALIDADE_HORAS = 72;
const hash = (t: string) => createHash("sha256").update(t).digest("hex");
type Row = Record<string, any>;

/** Cria (ou reaproveita) o usuário dono do cliente, gera o link e manda no WhatsApp do cadastro. */
export async function enviarConviteSenha(clienteId: string, quem: string, emailNovo?: string) {
  const [cl] = await sql<Row[]>`SELECT id, nome, email, telefone FROM clientes WHERE id = ${clienteId}`;
  if (!cl) throw notFound("Cliente não encontrado.");
  const fone = telefoneWhats(cl.telefone);
  if (!fone) throw new AppError(422, "Cliente sem WhatsApp no cadastro. Preencha o telefone e tente de novo.");
  if (!whatsappConectado()) throw new AppError(503, "O WhatsApp do sistema está desconectado. Conecte em WhatsApp e tente de novo.");
  let [u] = await sql<Row[]>`SELECT id, email, ativo FROM usuarios WHERE cliente_id = ${clienteId} AND vinculo = 'dono'`;
  if (!u) {
    const email = emailNovo ?? cl.email;
    if (!email) throw new AppError(422, "Cliente sem e-mail: informe um e-mail para o acesso.");
    const [outro] = await sql<Row[]>`SELECT id FROM usuarios WHERE email = ${email} AND cliente_id IS DISTINCT FROM ${clienteId}`;
    if (outro) throw new AppError(409, "Este e-mail já é de outro usuário.");
    [u] = await sql<Row[]>`INSERT INTO usuarios (email, nome, papel, cliente_id, vinculo) VALUES (${email}, ${cl.nome}, 'cliente', ${clienteId}, 'dono') RETURNING id, email, ativo`;
  } else if (!u.ativo) throw new AppError(409, "O usuário deste cliente está desligado. Religue antes de mandar o link.");
  const token = newToken(24);
  // um link vale por vez: o anterior, se não usado, para de valer
  await sql`DELETE FROM convites_senha WHERE usuario_id = ${u.id} AND usado_em IS NULL`;
  await sql`INSERT INTO convites_senha (token_hash, usuario_id, criado_por, expira_em) VALUES (${hash(token)}, ${u.id}, ${quem}, now() + ${`${VALIDADE_HORAS} hours`}::interval)`;
  const link = `${urlBase()}/criar-senha/${token}`, primeiro = String(cl.nome ?? "").split(" ")[0];
  const texto = `Olá${primeiro ? `, ${primeiro}` : ""}! Seu painel da ${tenantAtual().nome} está pronto.\n\nCrie a sua senha por este link (vale ${VALIDADE_HORAS} horas e só funciona uma vez):\n${link}\n\nSeu login é o e-mail ${u.email}. Depois é só entrar em ${urlBase()}/entrar`;
  try { await enviarWhatsApp(fone, texto); }
  catch (e) { await sql`DELETE FROM convites_senha WHERE token_hash = ${hash(token)}`; throw new AppError(503, `Não consegui enviar no WhatsApp: ${(e as Error).message}`); }
  await audit(sql, { userId: quem, origem: "painel", entidade: "cliente", entidadeId: clienteId, acao: "convite_senha_whatsapp" });
  return { enviado: true, telefone: `…${fone.slice(-4)}`, email: u.email as string, expira_horas: VALIDADE_HORAS };
}

async function convite(token: string) {
  const [c] = await sql<Row[]>`SELECT cs.token_hash, cs.usuario_id, cs.expira_em, cs.usado_em, u.email, u.nome, u.ativo, u.papel, cl.nome AS cliente_nome, cl.empresa, cl.telefone FROM convites_senha cs JOIN usuarios u ON u.id = cs.usuario_id LEFT JOIN clientes cl ON cl.id = u.cliente_id WHERE cs.token_hash = ${hash(token)}`;
  if (!c || c.usado_em || !c.ativo) throw new AppError(410, "Este link já foi usado ou não vale mais. Peça um novo para a equipe.");
  if (new Date(c.expira_em) < new Date()) throw new AppError(410, "Este link venceu. Peça um novo para a equipe.");
  return c;
}
/** o que a tela do link mostra: o login e os dados do cadastro, para ele conferir antes de criar a senha */
export async function verConvite(token: string) {
  const c = await convite(token);
  return { email: c.email as string, nome: String(c.nome ?? "").split(" ")[0], cadastro: { nome: (c.cliente_nome ?? c.nome ?? null) as string | null, empresa: (c.empresa ?? null) as string | null, telefone: (c.telefone ?? null) as string | null } };
}
/** grava a senha, queima o link e derruba sessões antigas; devolve o usuário para abrir a sessão */
export async function usarConvite(token: string, nova: string) {
  const c = await convite(token);
  const [ok] = await sql<Row[]>`UPDATE convites_senha SET usado_em = now() WHERE token_hash = ${c.token_hash} AND usado_em IS NULL RETURNING 1`;
  if (!ok) throw new AppError(410, "Este link já foi usado. Peça um novo para a equipe.");
  await sql`UPDATE usuarios SET senha_hash = ${await hashPassword(nova)}, tentativas_erradas = 0, bloqueado_ate = NULL, ultimo_login = now() WHERE id = ${c.usuario_id}`;
  await sql`DELETE FROM sessoes WHERE usuario_id = ${c.usuario_id}`;
  await audit(sql, { userId: c.usuario_id, origem: "convite", entidade: "usuario", entidadeId: c.usuario_id, acao: "criou_senha_pelo_link" });
  return { usuarioId: c.usuario_id as string, papel: c.papel as string };
}
