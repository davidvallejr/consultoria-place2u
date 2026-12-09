/**
 * Termos de uso com aceite obrigatório. Cada publicação é uma versão nova (texto + SHA-256). Quem ainda não aceitou a versão
 * em vigor do seu público (clientes ou equipe) vê o aviso; a partir de `obrigatorio_desde` o aviso bloqueia o painel até aceitar.
 * O aceite guarda quem, quando, IP, navegador e o hash do texto aceito (prova do que foi aceito).
 */
import { createHash } from "node:crypto";
import { sql } from "../db.ts";
import { AppError, notFound } from "../lib/http.ts";
import { todaySP } from "@place2u/domain";

type Row = Record<string, any>;
export type Publico = "clientes" | "equipe";
export const sha256 = (t: string) => createHash("sha256").update(t).digest("hex");

/** a versão em vigor (a última publicada) do público */
export async function termoVigente(publico: Publico): Promise<Row | null> {
  const [t] = await sql<Row[]>`SELECT id, publico, versao, titulo, resumo, hash, obrigatorio_desde, publicado_em FROM termos WHERE publico = ${publico} AND publicado_em IS NOT NULL ORDER BY versao DESC LIMIT 1`;
  return t ?? null;
}

/** pendência de quem está entrando: null = nada a aceitar */
export async function pendente(publico: Publico, quem: { cliente_id?: string | null; usuario_id?: string | null }) {
  const t = await termoVigente(publico); if (!t) return null;
  const [ok] = quem.cliente_id
    ? await sql`SELECT 1 FROM termos_aceites WHERE termo_id = ${t.id} AND cliente_id = ${quem.cliente_id}`
    : await sql`SELECT 1 FROM termos_aceites WHERE termo_id = ${t.id} AND usuario_id = ${quem.usuario_id ?? null} AND cliente_id IS NULL`;
  if (ok) return null;
  const desde = new Date(t.obrigatorio_desde).toISOString().slice(0, 10);
  return { id: t.id, versao: t.versao, titulo: t.titulo, resumo: String(t.resumo ?? "").split("\n").map((s) => s.trim()).filter(Boolean), obrigatorio_desde: desde, bloqueia: todaySP() >= desde, link: `/termos/${t.id}` };
}

export async function aceitar(termoId: string, quem: { cliente_id?: string | null; usuario_id?: string | null; nome: string; ip: string | null; ua: string | null }) {
  const [t] = await sql<Row[]>`SELECT id, hash FROM termos WHERE id = ${termoId} AND publicado_em IS NOT NULL`;
  if (!t) throw notFound("Termo não encontrado.");
  if (!quem.cliente_id && !quem.usuario_id) throw new AppError(403, "Entre no painel para aceitar.");
  await sql`INSERT INTO termos_aceites (termo_id, cliente_id, usuario_id, nome, ip, user_agent, hash)
    VALUES (${t.id}, ${quem.cliente_id ?? null}, ${quem.usuario_id ?? null}, ${quem.nome.slice(0, 120)}, ${quem.ip}, ${(quem.ua ?? "").slice(0, 300)}, ${t.hash})
    ON CONFLICT DO NOTHING`;
  return { ok: true };
}

export async function textoPublico(id: string) {
  const [t] = await sql<Row[]>`SELECT id, publico, versao, titulo, resumo, texto, hash, obrigatorio_desde, publicado_em FROM termos WHERE id = ${id} AND publicado_em IS NOT NULL`;
  if (!t) throw notFound("Termo não encontrado.");
  return t;
}
