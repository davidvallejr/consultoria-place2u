/**
 * Plataforma white label (Place2u Consultoria): venda e administração.
 *  Público (/api/plataforma): planos, checagem de endereço, cadastro (consultoria "aguardando" + login da dona/dono),
 *  checkout da consultoria pendente e o webhook da VallePay (pago ativa, cancelado/reembolso suspende).
 *  Administrador (/api/plataforma-admin, só admins da Place2u): vendas abertas, planos e consultorias.
 */
import { Hono } from "hono";
import { z } from "zod";
import { randomBytes } from "node:crypto";
import { plataforma as P } from "@place2u/domain";
import { comTenant, ehCasa, sqlPlataforma, tenantAtual } from "../db.ts";
import { env } from "../env.ts";
import { body, AppError, notFound } from "../lib/http.ts";
import { hashPassword } from "../lib/auth.ts";
import { rateLimit } from "../lib/ratelimit.ts";
import { consultoriaPorSlug, criarConsultoria, esquecerCache, esquecerPlanos, planos, urlBase } from "./consultorias.service.ts";
import { assinaturaValida, consultoriaDoPayload, ofertaDoPayload } from "./vallepay.ts";

const usosZ = z.array(z.enum(P.USOS.map((u) => u.id) as [P.Uso, ...P.Uso[]])).min(1, "Escolha pelo menos um uso.").max(2);
export const plataformaPublicRoutes = new Hono();
export const plataformaAdminRoutes = new Hono();
type Row = Record<string, any>;
const db = () => sqlPlataforma();
async function config<T>(chave: string, padrao: T): Promise<T> {
  const [r] = await db().unsafe(`SELECT valor FROM plataforma.config WHERE chave = $1`, [chave]);
  return (r?.valor as T) ?? padrao;
}
/** link do checkout do plano com a referência da consultoria (a VallePay devolve no pedido) */
const checkoutDe = (link: string | null, consultoriaId: string) => { if (!link) return null; const u = new URL(link); u.searchParams.set("ref", consultoriaId); return u.toString(); };

// ── público
plataformaPublicRoutes.get("/planos", async (c) => {
  const abertas = await config("vendas_abertas", false);
  const itens = (await planos()).filter((p) => p.ativo).map(({ oferta_vallepay, link_checkout, ...p }) => ({ ...p, modulos_txt: p.modulos.map((m) => P.MODULOS[m as P.Modulo]).filter(Boolean) }));
  return c.json({ vendas_abertas: abertas, planos: abertas ? itens : [], segmentos: P.SEGMENTOS, dominio: env.PLATAFORMA_DOMINIO || "localhost" });
});
plataformaPublicRoutes.get("/endereco/:slug", rateLimit("plataforma-slug", 60, 60_000), async (c) => {
  const slug = P.normalizarSlug(c.req.param("slug"));
  const erro = P.problemaNoSlug(slug);
  if (erro) return c.json({ slug, disponivel: false, erro });
  const ja = await consultoriaPorSlug(slug);
  return c.json({ slug, disponivel: !ja, erro: ja ? "Este endereço já está em uso." : null });
});
plataformaPublicRoutes.post("/cadastro", rateLimit("plataforma-cadastro", 5, 10 * 60_000), async (c) => {
  if (!(await config("vendas_abertas", false))) throw new AppError(403, "As vendas estão fechadas no momento.");
  const b = await body(c, z.object({ nome: z.string().trim().min(2, "Diga seu nome.").max(120), empresa: z.string().trim().min(2, "Diga o nome da consultoria.").max(120),
    email: z.string().trim().toLowerCase().email("E-mail inválido."), telefone: z.string().trim().max(30).optional(), senha: z.string().min(8, "A senha precisa de pelo menos 8 caracteres.").max(200),
    slug: z.string().trim().max(60), plano: z.string().max(40), segmento: z.enum(P.SEGMENTOS.map((s) => s.id) as [P.Segmento, ...P.Segmento[]]).optional(), usos: usosZ.optional() }));
  const plano = (await planos()).find((p) => p.id === b.plano && p.ativo);
  if (!plano) throw new AppError(422, "Escolha um plano.");
  const slug = P.normalizarSlug(b.slug || b.empresa);
  const dias = Number(await config("trial_dias", 0)) || 0;
  let r;
  try {
    r = await criarConsultoria({ slug, nome: b.empresa, plano: plano.id, segmento: b.segmento ?? null, usos: b.usos ?? null, status: "aguardando", trial_ate: dias ? new Date(Date.now() + dias * 86400_000).toISOString().slice(0, 10) : null,
      dono: { nome: b.nome, email: b.email, telefone: b.telefone ?? null, senha_hash: await hashPassword(b.senha) } });
  } catch (e) { throw new AppError(422, (e as Error).message); }
  return c.json({ id: r.id, url: r.url, checkout: checkoutDe(plano.link_checkout, r.id), teste_gratis: dias || null }, 201);
});
/** na consultoria pendente: o link para pagar o plano dela (a tela "assinatura pendente" usa) */
plataformaPublicRoutes.get("/checkout", async (c) => {
  const t = tenantAtual();
  if (ehCasa()) return c.json({ checkout: null });
  const [r] = await db().unsafe(`SELECT c.id, p.link_checkout FROM plataforma.consultorias c LEFT JOIN plataforma.planos p ON p.id = c.plano WHERE c.slug = $1`, [t.slug]);
  return c.json({ checkout: r ? checkoutDe(r.link_checkout, r.id) : null, status: t.status });
});

/** "Seu plano" da consultoria: o plano atual, o que cada plano libera e o link para mudar (a VallePay troca o plano pela oferta paga) */
plataformaPublicRoutes.get("/upgrade", async (c) => {
  const t = tenantAtual();
  if (ehCasa()) return c.json({ casa: true });
  const [r] = await db().unsafe(`SELECT id FROM plataforma.consultorias WHERE slug = $1`, [t.slug]);
  const itens = (await planos()).filter((p) => p.ativo).map(({ oferta_vallepay, link_checkout, ...p }) => ({ ...p, checkout: r ? checkoutDe(link_checkout, r.id) : null }));
  return c.json({ casa: false, atual: t.plano, limites: t.limites, modulos: t.modulos, planos: itens, nomes: P.MODULOS });
});
/**
 * Pergunta do Caddy (`on_demand_tls { ask … }`) antes de emitir certificado: 200 só para domínio próprio verificado ou
 * subdomínio de uma consultoria que existe — ninguém consegue tirar certificado de domínio alheio pela plataforma.
 */
plataformaPublicRoutes.get("/tls-permitido", async (c) => {
  const d = P.normalizarDominio(c.req.query("domain") ?? "");
  const base = (env.PLATAFORMA_DOMINIO || "localhost").toLowerCase();
  const [proprio] = await db().unsafe(`SELECT 1 FROM plataforma.consultorias WHERE dominio_proprio = $1 AND dominio_verificado_em IS NOT NULL AND status IN ('ativa','aguardando','suspensa')`, [d]);
  if (proprio) return c.body(null, 200);
  const sub = d.endsWith(`.${base}`) ? d.slice(0, -(base.length + 1)) : "";
  if (sub && !sub.includes(".") && (sub === "entrada" || (await consultoriaPorSlug(sub)))) return c.body(null, 200);
  return c.body(null, 404);
});
/** Webhook da VallePay: assinatura conferida, idempotente pela entrega; pago ativa (ou troca de plano), cancelado/reembolso suspende. */
plataformaPublicRoutes.post("/vallepay", async (c) => {
  const corpo = await c.req.text();
  if (!assinaturaValida(env.VALLEPAY_WEBHOOK_SECRET ?? "", corpo, c.req.header("x-litoral-signature"))) throw new AppError(401, "Assinatura inválida.");
  let msg: { id?: string; evento?: string; payload?: Row };
  try { msg = JSON.parse(corpo); } catch { throw new AppError(400, "JSON inválido."); }
  const entrega = String(msg.id ?? c.req.header("x-litoral-delivery") ?? ""), evento = String(msg.evento ?? c.req.header("x-litoral-event") ?? "");
  if (!entrega || !evento) throw new AppError(400, "Faltam id e evento.");
  const consultoriaId = consultoriaDoPayload(msg.payload);
  const [novo] = await db().unsafe(`INSERT INTO plataforma.eventos_pagamento (entrega, evento, consultoria_id, payload) VALUES ($1,$2,$3,$4) ON CONFLICT (entrega) DO NOTHING RETURNING entrega`, [entrega, evento, consultoriaId, msg.payload ?? {}]);
  if (!novo) return c.json({ ok: true, repetido: true }); // a VallePay reenviou: já processado
  try {
    const r = await processarPagamento(evento, consultoriaId, msg.payload ?? {});
    await db().unsafe(`UPDATE plataforma.eventos_pagamento SET processado_em = now(), erro = $2 WHERE entrega = $1`, [entrega, r.erro ?? null]);
    return c.json({ ok: true, ...r });
  } catch (e) {
    await db().unsafe(`UPDATE plataforma.eventos_pagamento SET erro = $2 WHERE entrega = $1`, [entrega, (e as Error).message.slice(0, 500)]);
    throw e;
  }
});

async function processarPagamento(evento: string, consultoriaId: string | null, payload: Row): Promise<{ status?: string; erro?: string }> {
  const ev = P.eventoDaVallePay(evento);
  if (!ev) return { erro: `evento ignorado: ${evento}` };
  if (!consultoriaId) return { erro: "pedido sem a referência da consultoria (origem_id/ref)" };
  const [k] = await db().unsafe(`SELECT * FROM plataforma.consultorias WHERE id = $1`, [consultoriaId]);
  if (!k) return { erro: "consultoria não encontrada" };
  const novo = P.proximoStatus(k.status, ev);
  // troca de plano: a oferta paga define o plano (upgrade/downgrade)
  const oferta = ofertaDoPayload(payload);
  const plano = ev === "pago" && oferta ? (await planos()).find((p) => p.oferta_vallepay === oferta)?.id ?? null : null;
  await db().unsafe(`UPDATE plataforma.consultorias SET status = $2, plano = coalesce($3, plano),
    ativada_em = CASE WHEN $2 = 'ativa' AND status <> 'ativa' THEN now() ELSE ativada_em END,
    suspensa_em = CASE WHEN $2 = 'suspensa' AND status <> 'suspensa' THEN now() ELSE suspensa_em END WHERE id = $1`, [k.id, novo, plano]);
  esquecerCache();
  if (novo === "ativa" && k.status !== "ativa" && k.dono_email) await avisarAtivacao(k.slug, k.dono_email, k.dono_nome);
  return { status: novo };
}
/** "seu espaço está pronto": e-mail para quem comprou (sem SMTP configurado, fica só no log) */
async function avisarAtivacao(slug: string, email: string, nome: string | null) {
  const t = await consultoriaPorSlug(slug);
  if (!t) return;
  await comTenant(t, async () => {
    const url = urlBase();
    try {
      const { enviarEmail } = await import("../modules/email.service.ts");
      await enviarEmail(email, "Seu espaço está pronto", `Olá${nome ? `, ${nome.split(" ")[0]}` : ""}!\n\nO pagamento foi confirmado e o espaço da ${t.nome} está pronto:\n${url}\n\nEntre com o e-mail e a senha que você cadastrou.\n\nPlace2u Consultoria`);
    } catch (e) { console.log(`[plataforma] ${slug} ativa — e-mail não saiu (${(e as Error).message}). Acesso: ${url}`); }
  });
}

// ── administrador da plataforma (só a Place2u)
plataformaAdminRoutes.use("*", async (c, next) => {
  if (!ehCasa() || !c.get("viewer").isAdmin) throw new AppError(403, "Só o administrador da Place2u Consultoria.");
  await next();
});
plataformaAdminRoutes.get("/", async (c) => {
  const consultorias = await db().unsafe(`SELECT c.*, p.nome AS plano_nome FROM plataforma.consultorias c LEFT JOIN plataforma.planos p ON p.id = c.plano ORDER BY c.criado_em DESC`);
  // uso de cada uma (pessoas da equipe, clientes) direto no schema dela
  for (const k of consultorias) {
    const sch = P.schemaDoSlug(k.slug);
    const [u] = await db().unsafe(`SELECT (SELECT count(*)::int FROM ${sch}.usuarios WHERE papel <> 'cliente' AND ativo) AS equipe, (SELECT count(*)::int FROM ${sch}.clientes) AS clientes,
      (SELECT max(visto_em) FROM ${sch}.sessoes) AS ultimo_acesso`).catch(() => [{ equipe: null, clientes: null, ultimo_acesso: null }]);
    Object.assign(k, u);
  }
  const eventos = await db().unsafe(`SELECT entrega, evento, consultoria_id, recebido_em, processado_em, erro FROM plataforma.eventos_pagamento ORDER BY recebido_em DESC LIMIT 30`);
  return c.json({ vendas_abertas: await config("vendas_abertas", false), trial_dias: Number(await config("trial_dias", 0)) || 0, webhook_configurado: !!env.VALLEPAY_WEBHOOK_SECRET,
    dominio: env.PLATAFORMA_DOMINIO || "localhost", planos: await db().unsafe(`SELECT * FROM plataforma.planos ORDER BY ordem`), consultorias, eventos, modulos: P.MODULOS });
});
plataformaAdminRoutes.put("/config", async (c) => {
  const b = await body(c, z.object({ vendas_abertas: z.boolean().optional(), trial_dias: z.number().int().min(0).max(60).optional() }));
  for (const [k, v] of Object.entries(b)) if (v !== undefined) await db().unsafe(`INSERT INTO plataforma.config (chave, valor) VALUES ($1, $2) ON CONFLICT (chave) DO UPDATE SET valor = EXCLUDED.valor, atualizado_em = now()`, [k, JSON.stringify(v)]);
  return c.json({ ok: true });
});
plataformaAdminRoutes.put("/planos/:id", async (c) => {
  const id = c.req.param("id");
  if (!/^[a-z0-9-]{2,40}$/.test(id)) throw new AppError(422, "Id do plano: letras minúsculas, números e hífen.");
  const b = await body(c, z.object({ nome: z.string().trim().min(2).max(60), preco_centavos: z.number().int().min(0).max(100_000_000), modulos: z.array(z.enum(Object.keys(P.MODULOS) as [P.Modulo, ...P.Modulo[]])).max(20),
    limite_equipe: z.number().int().min(1).max(10_000).nullable(), limite_clientes: z.number().int().min(1).max(100_000).nullable(), oferta_vallepay: z.string().trim().max(120).nullable(),
    link_checkout: z.string().trim().url("Link do checkout inválido.").nullable().or(z.literal("").transform(() => null)), ordem: z.number().int().min(0).max(99), ativo: z.boolean() }));
  await db().unsafe(`INSERT INTO plataforma.planos (id, nome, preco_centavos, modulos, limite_equipe, limite_clientes, oferta_vallepay, link_checkout, ordem, ativo) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
    ON CONFLICT (id) DO UPDATE SET nome = EXCLUDED.nome, preco_centavos = EXCLUDED.preco_centavos, modulos = EXCLUDED.modulos, limite_equipe = EXCLUDED.limite_equipe, limite_clientes = EXCLUDED.limite_clientes,
      oferta_vallepay = EXCLUDED.oferta_vallepay, link_checkout = EXCLUDED.link_checkout, ordem = EXCLUDED.ordem, ativo = EXCLUDED.ativo`,
    [id, b.nome, b.preco_centavos, b.modulos.includes("base") ? b.modulos : ["base", ...b.modulos], b.limite_equipe, b.limite_clientes, b.oferta_vallepay || null, b.link_checkout, b.ordem, b.ativo]);
  esquecerPlanos(); esquecerCache();
  return c.json({ ok: true });
});
/** criar à mão (venda fora do checkout, parceiro, cortesia): já ativa, senha temporária aparece uma vez */
plataformaAdminRoutes.post("/consultorias", async (c) => {
  const b = await body(c, z.object({ empresa: z.string().trim().min(2).max(120), slug: z.string().trim().max(60).optional(), plano: z.string().max(40), nome: z.string().trim().min(2).max(120), email: z.string().trim().toLowerCase().email() }));
  const senha = randomBytes(9).toString("base64url");
  try {
    const r = await criarConsultoria({ slug: P.normalizarSlug(b.slug || b.empresa), nome: b.empresa, plano: b.plano, status: "ativa", dono: { nome: b.nome, email: b.email, senha_hash: await hashPassword(senha) } });
    return c.json({ ...r, email: b.email, senha }, 201);
  } catch (e) { throw new AppError(422, (e as Error).message); }
});
plataformaAdminRoutes.patch("/consultorias/:id", async (c) => {
  const b = await body(c, z.object({ plano: z.string().max(40).optional(), status: z.enum(["ativa", "suspensa", "cancelada"]).optional() }));
  const [k] = await db().unsafe(`UPDATE plataforma.consultorias SET plano = coalesce($2, plano), status = coalesce($3, status),
    ativada_em = CASE WHEN $3 = 'ativa' AND status <> 'ativa' THEN now() ELSE ativada_em END, suspensa_em = CASE WHEN $3 = 'suspensa' AND status <> 'suspensa' THEN now() ELSE suspensa_em END
    WHERE id = $1 RETURNING id`, [c.req.param("id"), b.plano ?? null, b.status ?? null]);
  if (!k) throw notFound("Consultoria não encontrada.");
  esquecerCache();
  return c.json({ ok: true });
});
