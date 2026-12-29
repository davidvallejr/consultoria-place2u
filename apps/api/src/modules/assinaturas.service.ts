/**
 * Assinatura pela Autentique — serviço. Um envelope por documento enviado (tabela `assinaturas`).
 *   enviar      → cria o documento lá com os signatários (a pessoa, a empresa e quem mais for preciso)
 *   sincronizar → pergunta à Autentique a situação e, quando muda, dispara o passo seguinte:
 *                 documento de prestador assinado = aceite do documento (e a esteira segue); recusa = aviso à gestão
 * Quem chama o sincronizar: o aviso (webhook) da Autentique e a rodada, a cada 30 minutos por documento em aberto.
 * O aviso nunca é tomado como verdade: ele só diz "olhe este documento", e a situação vem da consulta à API.
 */
import * as AT from "../lib/autentique.ts";
import { sql } from "../db.ts";
import { env } from "../env.ts";
import { AppError, notFound } from "../lib/http.ts";
import { avisar } from "./avisos.service.ts";
import { salvo } from "./integracoes.service.ts";

type Row = Record<string, any>;
export interface ConfigAssinatura extends AT.ConfigAutentique { empresa: AT.Signatario; segredo: string | null }

/** null = integração desligada (sem chave ou sem o e-mail de quem assina pela empresa) */
export async function configAssinatura(): Promise<ConfigAssinatura | null> {
  const c = (await salvo("autentique_api").catch(() => null))?.campos ?? {};
  if (!c.token || !c.empresa_email) return null;
  return { token: c.token, sandbox: (c.modo ?? "").trim().toLowerCase() !== "valendo", url: env.AUTENTIQUE_URL || undefined,
    empresa: { nome: c.empresa_nome?.trim() || "Empresa", email: c.empresa_email.trim() }, segredo: c.webhook_segredo || null };
}

/** o texto do documento como página HTML completa, para ir como arquivo */
export const paginaHtml = (titulo: string, corpo: string) =>
  `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>${titulo.replace(/[<>&"]/g, "")}</title><style>body{font:12pt/1.5 Georgia,serif;margin:2.5cm;color:#111}h1{font-size:15pt;text-align:center}p{text-align:justify;margin:0 0 10pt}</style></head><body>${corpo}</body></html>`;

export async function enviar(b: { titulo: string; arquivo: AT.Arquivo; signatarios: AT.Signatario[]; pj_documento_id?: string | null; prestador_id?: string | null; rh_pessoa_id?: string | null; por: string }) {
  const cfg = await configAssinatura();
  if (!cfg) throw new AppError(409, "A Autentique não está configurada. Preencha a chave e quem assina pela empresa em Configurações › Integrações.");
  try { AT.corpoCriacao(b.titulo, [...b.signatarios, cfg.empresa], { sandbox: cfg.sandbox }); } catch (e) { throw new AppError(422, (e as Error).message); }
  const doc = await AT.criarDocumento(cfg, b.titulo, b.arquivo, [...b.signatarios, cfg.empresa]).catch((e) => { throw new AppError(503, (e as Error).message); });
  const [a] = await sql<Row[]>`INSERT INTO assinaturas ${sql({ autentique_id: doc.id, titulo: b.titulo, pj_documento_id: b.pj_documento_id ?? null, prestador_id: b.prestador_id ?? null, rh_pessoa_id: b.rh_pessoa_id ?? null,
    sandbox: cfg.sandbox, signatarios: sql.json(doc.assinaturas.filter((s) => s.papel) as never), criado_por: b.por } as never)} RETURNING *`;
  if (cfg.sandbox) await avisar(`assinatura-teste:${a!.id}`, `🧪 "${b.titulo}" foi para a Autentique em MODO DE TESTE: a assinatura não tem valor jurídico. Para valer, escreva valendo em Configurações › Integrações › Autentique.`, { discord: true });
  return a!;
}

/** o link em que esta pessoa assina (pelo e-mail dela) */
export const linkDe = (a: Row | null | undefined, email: string | null | undefined) =>
  ((a?.signatarios ?? []) as AT.AssinaturaLida[]).find((s) => s.email && email && s.email.toLowerCase() === email.trim().toLowerCase())?.link ?? null;

export async function sincronizar(autentiqueId: string): Promise<AT.Situacao | null> {
  const [a] = await sql<Row[]>`SELECT * FROM assinaturas WHERE autentique_id = ${autentiqueId} AND status = 'enviado'`;
  const cfg = a ? await configAssinatura() : null;
  if (!a || !cfg) return null;
  const doc = await AT.consultarDocumento(cfg, autentiqueId), sit = AT.situacao(doc), quem = doc.assinaturas.filter((s) => s.papel);
  // a mudança de situação acontece uma vez só: o UPDATE confere que ainda estava "enviado"
  const [mudou] = await sql<Row[]>`UPDATE assinaturas SET signatarios = ${sql.json(quem as never)}, consultado_em = now(),
      status = ${sit === "pendente" ? "enviado" : sit}, pdf_assinado = ${doc.pdf_assinado}, concluido_em = ${sit === "pendente" ? null : sql`now()`}
    WHERE id = ${a.id} AND status = 'enviado' RETURNING *`;
  if (!mudou || sit === "pendente") return sit;
  if (sit === "assinado") {
    if (a.pj_documento_id) await (await import("./prestadores-esteira.service.ts")).aceitarPelaAutentique(a.pj_documento_id, { ...mudou, signatarios: quem });
    else await avisar(`assinatura-ok:${a.id}`, `✍️ "${a.titulo}" foi assinado por todos na Autentique${a.sandbox ? " (modo de teste)" : ""}.`, { discord: true });
  } else {
    const r = quem.find((s) => s.recusou_em);
    if (a.prestador_id) await sql`INSERT INTO pj_eventos (prestador_id, tipo, detalhe) VALUES (${a.prestador_id}, 'documento_recusado', ${`"${a.titulo}" recusado na Autentique por ${r?.nome ?? r?.email ?? "um signatário"}${r?.motivo ? `: ${r.motivo}` : ""}`})`;
    await avisar(`assinatura-recusada:${a.id}`, `⛔ "${a.titulo}" foi recusado na Autentique por ${r?.nome ?? r?.email ?? "um signatário"}${r?.motivo ? `: ${r.motivo}` : ""}. Ajuste e gere de novo.`, { discord: true });
  }
  return sit;
}

/** o documento saiu de cena aqui (cancelado ou refeito): para de acompanhar. Na Autentique ele continua até alguém apagar lá. */
export const pararDeAcompanhar = (pjDocumentoId: string) => sql`UPDATE assinaturas SET status = 'cancelado', concluido_em = now() WHERE pj_documento_id = ${pjDocumentoId} AND status = 'enviado'`;

/** aviso da Autentique: confere a origem (se há segredo) e manda olhar os documentos citados que são nossos */
export async function receberAviso(corpoBruto: string, cabecalho: string | undefined) {
  const cfg = await configAssinatura();
  if (!cfg) return { ok: false };
  if (cfg.segredo && !AT.webhookValido(corpoBruto, cabecalho, cfg.segredo)) throw new AppError(401, "Assinatura do aviso inválida.");
  let corpo: unknown = null; try { corpo = JSON.parse(corpoBruto); } catch { return { ok: false }; }
  for (const id of AT.idsDoWebhook(corpo).slice(0, 5)) await sincronizar(id).catch((e) => console.error("[autentique] aviso", id, (e as Error).message));
  return { ok: true };
}

/** rodada: cada documento em aberto é consultado no máximo a cada 30 minutos, por até 90 dias */
export async function rodadaAssinaturas() {
  if (!(await configAssinatura())) return { consultados: 0 };
  const abertos = await sql<Row[]>`SELECT autentique_id FROM assinaturas WHERE status = 'enviado' AND criado_em > now() - interval '90 days' AND (consultado_em IS NULL OR consultado_em < now() - interval '30 minutes') ORDER BY consultado_em NULLS FIRST LIMIT 20`;
  for (const a of abertos) await sincronizar(a.autentique_id).catch((e) => console.error("[autentique] rodada", a.autentique_id, (e as Error).message));
  return { consultados: abertos.length };
}

/* ───────── RH: o PDF que veio pronto (contrato de trabalho, termo de estágio) ───────── */

export async function enviarDoRH(pessoaId: string, b: { titulo: string; arquivo: AT.Arquivo; outros: AT.Signatario[] }, por: string) {
  const [p] = await sql<Row[]>`SELECT id, nome, email FROM rh_pessoas WHERE id = ${pessoaId}`;
  if (!p) throw notFound("Pessoa não encontrada.");
  if (!p.email) throw new AppError(422, "Preencha o e-mail da pessoa no cadastro: é por ele que ela assina.");
  return enviar({ titulo: `${b.titulo} — ${p.nome}`, arquivo: b.arquivo, signatarios: [{ nome: p.nome, email: p.email }, ...b.outros], rh_pessoa_id: p.id, por });
}
export const assinaturasDoRH = () => sql<Row[]>`SELECT id, rh_pessoa_id, titulo, status, sandbox, signatarios, pdf_assinado, criado_em, concluido_em FROM assinaturas WHERE rh_pessoa_id IS NOT NULL ORDER BY criado_em DESC LIMIT 200`;
/** "Atualizar agora" na tela */
export async function atualizar(id: string) {
  const [a] = await sql<Row[]>`SELECT autentique_id FROM assinaturas WHERE id = ${id}`;
  if (!a) throw notFound("Envio não encontrado.");
  return { situacao: await sincronizar(a.autentique_id).catch((e) => { throw new AppError(503, (e as Error).message); }) };
}
