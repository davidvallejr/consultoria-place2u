/**
 * Gravações → APP Place2u → Google Drive (o APP já tem as pastas configuradas). Contrato: docs/integracao-app-place2u-gravacoes.md
 *
 *  1. Gravação salva no servidor → pedirArquivamento: POST <url do APP> com os dados da reunião, o caminho sugerido no Drive e um
 *     link assinado (7 dias) para baixar o áudio. Corpo assinado com HMAC-SHA256 (cabeçalho X-Place-Assinatura) usando o token.
 *  2. O APP baixa (GET /api/public/gravacoes/:evento/arquivo?exp=&sig=), sobe no Drive e responde na hora com { drive_file_id }
 *     ou depois chama POST /api/public/gravacoes/:evento/drive (Authorization: Bearer <token>) com { drive_file_id, drive_link? }.
 *  3. Confirmado → o player do sistema toca pelo Drive. Opcional: apagar a cópia do servidor N dias depois (apagar_local_dias).
 *  Job a cada 15 min: reenvia pendentes/falhas (até 8 tentativas) e faz a limpeza local. Sem url+token configurados, nada acontece.
 */
import { createHmac, timingSafeEqual } from "node:crypto";
import { rm } from "node:fs/promises";
import { join } from "node:path";
import { drivePastas as DP } from "@place2u/domain";
import { sql } from "../db.ts";
import { env } from "../env.ts";
import { pastaUploads } from "../plataforma/consultorias.service.ts";
import { salvo } from "./integracoes.service.ts";

type Row = Record<string, any>;
const VALIDADE_S = 7 * 86400, MAX_TENTATIVAS = 8;

export async function configAPP() {
  const s = await salvo("app_place2u");
  const url = s.campos.url?.trim(), token = s.campos.token?.trim();
  const dias = Number(s.campos.apagar_local_dias || 0);
  return url && token ? { url, token, apagarDias: Number.isFinite(dias) && dias > 0 ? Math.min(dias, 365) : 0 } : null;
}
export const appAtivo = async () => !!(await configAPP());

const hmac = (token: string, txt: string) => createHmac("sha256", token).update(txt).digest("hex");
const iguais = (a: string, b: string) => { const x = Buffer.from(a), y = Buffer.from(b); return x.length === y.length && timingSafeEqual(x, y); };

export function linkArquivo(token: string, eventoId: string, agora = Date.now()) {
  const exp = Math.floor(agora / 1000) + VALIDADE_S;
  return `${env.PUBLIC_URL}/api/public/gravacoes/${eventoId}/arquivo?exp=${exp}&sig=${hmac(token, `${eventoId}.${exp}`)}`;
}
export async function conferirLink(eventoId: string, exp: string | undefined, sig: string | undefined) {
  const cfg = await configAPP();
  if (!cfg || !exp || !sig || Number(exp) * 1000 < Date.now()) return false;
  return iguais(sig, hmac(cfg.token, `${eventoId}.${exp}`));
}
export async function conferirToken(auth: string | undefined) {
  const cfg = await configAPP(), t = auth?.replace(/^Bearer\s+/i, "").trim();
  return !!cfg && !!t && iguais(t, cfg.token);
}

/** o pacote que vai ao APP: quem, quando, de quem é, onde guardar e como baixar */
export async function pacote(eventoId: string, token: string) {
  const [ev] = await sql<Row[]>`SELECT ev.id, ev.tipo, ev.inicio, ev.fim, ev.titulo, ev.participantes, e.nome AS pessoa, e.email_google, cl.id AS cliente_id, cl.nome AS cliente_nome, cl.empresa, cl.cnpj,
      g.arquivo_url, g.transcricao IS NOT NULL AS tem_transcricao
    FROM eventos ev JOIN especialistas e ON e.id = ev.especialista_id LEFT JOIN clientes cl ON cl.id = ev.cliente_id JOIN gravacoes g ON g.evento_id = ev.id WHERE ev.id = ${eventoId}`;
  if (!ev?.arquivo_url?.startsWith("/files/")) return null;
  const parts = ev.participantes?.length ? (await sql<{ nome: string }[]>`SELECT nome FROM especialistas WHERE id = ANY(${ev.participantes})`).map((p) => p.nome) : [];
  const plano = DP.caminhosDrive({ id: ev.id, tipo: ev.tipo, inicio: new Date(ev.inicio).toISOString(), titulo: ev.titulo, pessoa: ev.pessoa, participantes: parts, cliente: ev.cliente_id ? { id: ev.cliente_id, nome: ev.cliente_nome, empresa: ev.empresa } : null });
  const ext = String(ev.arquivo_url).split(".").pop() ?? "webm";
  return {
    versao: 1, evento: "gravacao.pronta", evento_id: ev.id,
    reuniao: { tipo: ev.tipo, titulo: ev.titulo, inicio: new Date(ev.inicio).toISOString(), fim: new Date(ev.fim).toISOString(), conduziu: ev.pessoa, conduziu_email: ev.email_google ?? null, participantes: parts },
    cliente: ev.cliente_id ? { id: ev.cliente_id, nome: ev.cliente_nome, empresa: ev.empresa ?? null, cnpj: ev.cnpj ?? null } : null,
    arquivo: { nome: `${plano.arquivo}.${ext}`, mime: ext === "webm" ? "audio/webm" : ext === "mp4" ? "video/mp4" : "application/octet-stream", baixar_url: linkArquivo(token, ev.id), expira_em: new Date(Date.now() + VALIDADE_S * 1000).toISOString() },
    drive_sugerido: { pasta: plano.principal, atalhos: plano.atalhos },
    confirmar_url: `${env.PUBLIC_URL}/api/public/gravacoes/${ev.id}/drive`,
  };
}

/** avisa o APP (ou marca pendente para o job tentar de novo); devolve true se o APP aceitou */
export async function pedirArquivamento(eventoId: string): Promise<boolean> {
  const cfg = await configAPP(); if (!cfg) return false;
  const p = await pacote(eventoId, cfg.token);
  if (!p) return false;
  const corpo = JSON.stringify(p);
  await sql`UPDATE gravacoes SET drive_status = coalesce(drive_status, 'pendente'), drive_pedido_em = now(), drive_tentativas = drive_tentativas + 1 WHERE evento_id = ${eventoId}`;
  try {
    const r = await fetch(cfg.url, { method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${cfg.token}`, "x-place-assinatura": `sha256=${hmac(cfg.token, corpo)}`, "x-place-evento": "gravacao.pronta" }, body: corpo, signal: AbortSignal.timeout(30_000) });
    if (!r.ok) throw new Error(`APP respondeu ${r.status}: ${(await r.text()).slice(0, 200)}`);
    const j = await r.json().catch(() => ({})) as Row;
    if (typeof j.drive_file_id === "string" && j.drive_file_id) await confirmar(eventoId, j.drive_file_id, typeof j.drive_link === "string" ? j.drive_link : null);
    else await sql`UPDATE gravacoes SET drive_status = 'enviado', drive_erro = NULL WHERE evento_id = ${eventoId} AND drive_status <> 'confirmado'`;
    return true;
  } catch (e) {
    await sql`UPDATE gravacoes SET drive_status = 'falhou', drive_erro = ${(e as Error).message.slice(0, 300)} WHERE evento_id = ${eventoId} AND drive_status <> 'confirmado'`;
    return false;
  }
}

export async function confirmar(eventoId: string, fileId: string, link: string | null) {
  if (!/^[\w-]{10,200}$/.test(fileId)) throw new Error("drive_file_id inválido");
  const linkOk = link && /^https:\/\/(drive|docs)\.google\.com\//.test(link) ? link : `https://drive.google.com/file/d/${fileId}/view`;
  const [g] = await sql<Row[]>`UPDATE gravacoes SET drive_file_id = ${fileId}, drive_link = ${linkOk}, drive_status = 'confirmado', drive_confirmado_em = now(), drive_erro = NULL
    WHERE evento_id = ${eventoId} RETURNING evento_id`;
  return !!g;
}

/** job: reenvia o que não chegou; com apagar_local_dias, tira do disco do servidor o que já está confirmado no Drive há N dias */
export async function rodarArquivamento() {
  const cfg = await configAPP(); if (!cfg) return;
  // gravações com áudio no servidor que ainda não entraram no caminho (inclui as antigas, uma vez configurado)
  const novas = await sql<Row[]>`SELECT evento_id FROM gravacoes WHERE arquivo_url LIKE '/files/%' AND drive_status IS NULL AND drive_file_id IS NULL AND local_apagado_em IS NULL ORDER BY criado_em LIMIT 20`;
  const repetir = await sql<Row[]>`SELECT evento_id FROM gravacoes WHERE drive_status IN ('pendente', 'falhou') AND drive_tentativas < ${MAX_TENTATIVAS}
    AND (drive_pedido_em IS NULL OR drive_pedido_em < now() - make_interval(mins => 15 * drive_tentativas)) ORDER BY drive_pedido_em NULLS FIRST LIMIT 20`;
  for (const g of [...novas, ...repetir]) await pedirArquivamento(g.evento_id);
  if (cfg.apagarDias) {
    const velhas = await sql<Row[]>`SELECT evento_id, arquivo_url FROM gravacoes WHERE drive_status = 'confirmado' AND local_apagado_em IS NULL AND arquivo_url LIKE '/files/%'
      AND drive_confirmado_em < now() - make_interval(days => ${cfg.apagarDias}) LIMIT 50`;
    for (const g of velhas) {
      await rm(join(pastaUploads(), String(g.arquivo_url).replace(/^\/files\//, "")), { force: true });
      await sql`UPDATE gravacoes SET local_apagado_em = now() WHERE evento_id = ${g.evento_id}`;
    }
  }
}

export async function resumoArquivamento() {
  const [r] = await sql<Row[]>`SELECT count(*) FILTER (WHERE drive_status = 'confirmado')::int AS confirmadas, count(*) FILTER (WHERE drive_status IN ('pendente','enviado'))::int AS andando,
    count(*) FILTER (WHERE drive_status = 'falhou')::int AS falhas, max(drive_confirmado_em) AS ultima FROM gravacoes`;
  return r;
}
