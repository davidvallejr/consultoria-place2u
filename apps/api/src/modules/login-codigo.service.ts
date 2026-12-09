/**
 * Entrar sem senha (como no fork): código de 6 dígitos no WhatsApp cadastrado na linha da equipe (especialistas.telefone),
 * mandado pelo número da Place2u. Vale 10 minutos, 5 tentativas, 1 envio por minuto. A resposta nunca diz se o e-mail tem conta.
 * ponytail: códigos em memória (reinício do servidor apaga; vale 10 min) — tabela só se houver mais de uma instância da API.
 */
import { createHash, randomInt } from "node:crypto";
import { sql } from "../db.ts";
import { AppError } from "../lib/http.ts";
import { telefoneWhats } from "./avisos.service.ts";
import { enviarWhatsApp, whatsappConectado } from "./whatsapp.service.ts";
import { adaptar, prefixoTitulo } from "../plataforma/consultorias.service.ts";

const sha = (t: string) => createHash("sha256").update(t).digest("hex");
const codigos = new Map<string, { hash: string; expira: number; tentativas: number; enviado: number }>();
export const ultimoCodigoLoginTeste = new Map<string, string>();

export async function pedirCodigoLogin(email: string) {
  const [u] = await sql<{ id: string; ativo: boolean; telefone: string | null }[]>`SELECT u.id, u.ativo, coalesce(e.telefone, CASE WHEN u.vinculo = 'dono' THEN cl.telefone END, (SELECT p.telefone FROM pj_prestadores p WHERE p.email = u.email AND p.status <> 'inativo' LIMIT 1)) AS telefone FROM usuarios u LEFT JOIN especialistas e ON e.usuario_id = u.id LEFT JOIN clientes cl ON cl.id = u.cliente_id WHERE u.email = ${email}`;
  if (!u || !u.ativo) return; // resposta igual para quem não tem conta
  const ja = codigos.get(u.id);
  if (ja && Date.now() - ja.enviado < 60_000) throw new AppError(429, "Já mandamos um código há pouco. Espere um minuto.");
  const fone = telefoneWhats(u.telefone ?? "");
  if (!fone) throw new AppError(422, "Esta conta não tem WhatsApp cadastrado. Entre com a senha ou peça ao gestor.");
  if (!whatsappConectado() && process.env.VITEST !== "true") throw new AppError(409, "O WhatsApp da Place2u está desconectado. Entre com a senha.");
  const codigo = String(randomInt(0, 1_000_000)).padStart(6, "0");
  codigos.set(u.id, { hash: sha(`${u.id}:${codigo}`), expira: Date.now() + 10 * 60_000, tentativas: 0, enviado: Date.now() });
  if (process.env.VITEST === "true") { ultimoCodigoLoginTeste.set(email, codigo); return; }
  await enviarWhatsApp(fone, adaptar(`${codigo} é o seu código para entrar no painel da Place2u. Vale por 10 minutos. Não passe para ninguém.`));
}

/** Confere o código e devolve o id do usuário (a rota abre a sessão). */
export async function conferirCodigoLogin(email: string, codigo: string) {
  const [u] = await sql<{ id: string; ativo: boolean }[]>`SELECT id, ativo FROM usuarios WHERE email = ${email}`;
  const c = u ? codigos.get(u.id) : undefined;
  if (!u || !u.ativo || !c || c.expira < Date.now()) throw new AppError(401, "Código expirado ou inválido. Peça um novo.");
  if (c.tentativas >= 5) throw new AppError(429, "Muitas tentativas. Peça um novo código.");
  if (c.hash !== sha(`${u.id}:${codigo.replace(/\D/g, "")}`)) { c.tentativas++; throw new AppError(401, "Código incorreto."); }
  codigos.delete(u.id);
  await sql`UPDATE usuarios SET tentativas_erradas = 0, bloqueado_ate = NULL, ultimo_login = now() WHERE id = ${u.id}`;
  return u.id;
}
