/**
 * API do PlacePay para o CRM (e o n8n): gerar o link de cobrança a partir do negócio e devolver o contrato.
 * Autenticação: header `x-api-key` com a chave gerada em PlacePay › Configurações › Integração (só o hash fica guardado).
 *
 *  POST /api/public/integracao/placepay/pedidos          → cria o pedido (mesmo corpo do painel + crm_deal_id) e devolve o link
 *  GET  /api/public/integracao/placepay/pedidos/:id      → status, cobranças, aprovação e contrato  (também ?crm_deal_id=)
 *  POST /api/public/integracao/placepay/contrato         → {pedido_id|codigo, evento: gerado|assinado|erro, link_assinatura, pdf_url, documento_id, crm_contrato_id}
 *  POST /api/public/integracao/venda-ganha               → {nome, empresa?, email?, telefone?, cnpj?}: abre o painel do cliente e devolve o link
 */
import { createHash, timingSafeEqual } from "node:crypto";
import { Hono } from "hono";
import { z } from "zod";
import { sql } from "../db.ts";
import { AppError, body, notFound } from "../lib/http.ts";
import { rateLimit } from "../lib/ratelimit.ts";
import { audit } from "../lib/audit.ts";
import { configPP, criarPedido, enviarLinkWhats, linkPedido, mostrarNaSala, type NovoPedido } from "./placepay.service.ts";
import { iniciarAprovacao } from "./cobrancas.service.ts";
import { contratoAssinado, contratoGerado } from "./contrato-fluxo.service.ts";
import { vendaDoCRM } from "./onboarding.service.ts";
import { urlBase } from "../plataforma/consultorias.service.ts";
import { pedidoSchema } from "./placepay.routes.ts";

type Row = Record<string, any>;
export const hashChave = (k: string) => createHash("sha256").update(k).digest("hex");

export const integracaoRoutes = new Hono();
integracaoRoutes.use("*", rateLimit("integracao", 120, 60_000), async (c, next) => {
  const cfg = await configPP();
  const k = c.req.header("x-api-key") ?? "";
  const h = cfg.integracao.chave_hash;
  if (!h || !k || !timingSafeEqual(Buffer.from(hashChave(k)), Buffer.from(h))) throw new AppError(401, "x-api-key inválida.");
  await next();
});

async function visao(where: { id?: string; deal?: string; codigo?: string }) {
  const peds = where.id ? await sql<Row[]>`SELECT * FROM pp_pedidos WHERE id::text = ${where.id}`
    : where.codigo ? await sql<Row[]>`SELECT * FROM pp_pedidos WHERE codigo = ${where.codigo}`
    : await sql<Row[]>`SELECT * FROM pp_pedidos WHERE crm_deal_id = ${where.deal ?? ""} ORDER BY criado_em DESC LIMIT 20`;
  const cobs = peds.length ? await sql<Row[]>`SELECT pedido_id, n, codigo, tipo, centavos, vencimento::text, status, pago_em, pago_centavos, meio FROM pp_cobrancas WHERE pedido_id IN ${sql(peds.map((p) => p.id))} ORDER BY n` : [];
  return peds.map((p) => ({
    id: p.id, codigo: p.codigo, link: linkPedido(p.token), status: p.status, produto: p.produto, total_centavos: p.total_centavos, forma: p.forma, crm_deal_id: p.crm_deal_id,
    aprovacao: { status: p.aprovacao?.status ?? "nao_precisa", decidido_por: p.aprovacao?.decidido_por ?? null }, opcao_escolhida: p.opcao_escolhida,
    contrato: { status: p.contrato?.status ?? null, link_assinatura: p.contrato?.link_assinatura ?? null, ajuste: p.contrato?.ajuste ?? null },
    dados_contrato: p.contrato_dados ?? null,
    cobrancas: cobs.filter((c) => c.pedido_id === p.id).map(({ pedido_id, ...c }) => c),
  }));
}

integracaoRoutes.post("/placepay/pedidos", async (c) => {
  const b = await body(c, pedidoSchema.extend({ crm_deal_id: z.string().trim().max(80).nullable().optional(), vendedor_email: z.string().email().nullable().optional(),
    whatsapp: z.boolean().default(true), mostrar: z.boolean().default(false) }));
  const { whatsapp, mostrar, vendedor_email, ...dados } = b;
  const [u] = vendedor_email ? await sql<Row[]>`SELECT u.id, e.id AS esp FROM usuarios u LEFT JOIN especialistas e ON e.usuario_id = u.id WHERE lower(u.email) = lower(${vendedor_email})` : [];
  const ped = await criarPedido(dados as NovoPedido & { crm_deal_id?: string | null }, { userId: u?.id ?? null, especialistaId: u?.esp ?? null });
  await audit(sql, { userId: u?.id ?? null, entidade: "pp_pedido", entidadeId: ped.id, acao: "criar_api", depois: { codigo: ped.codigo, total: ped.total_centavos, crm_deal_id: ped.crm_deal_id } });
  if (ped.aprovacao?.status === "aguardando") await iniciarAprovacao(ped.id, { mostrar, whatsapp });
  else {
    if (mostrar && ped.evento_id) await mostrarNaSala(ped.id, true).catch(() => null);
    if (whatsapp) await enviarLinkWhats(ped.id);
  }
  return c.json((await visao({ id: ped.id }))[0], 201);
});
integracaoRoutes.get("/placepay/pedidos", async (c) => {
  const deal = c.req.query("crm_deal_id");
  if (!deal) throw new AppError(422, "Informe ?crm_deal_id=");
  return c.json({ itens: await visao({ deal }) });
});
integracaoRoutes.get("/placepay/pedidos/:id", async (c) => {
  const [p] = await visao({ id: c.req.param("id") });
  if (!p) throw notFound();
  return c.json(p);
});
integracaoRoutes.post("/placepay/contrato", async (c) => {
  const b = await body(c, z.object({ pedido_id: z.string().uuid().optional(), codigo: z.string().max(20).optional(), evento: z.enum(["gerado", "assinado", "erro"]),
    link_assinatura: z.string().url().max(500).optional(), pdf_url: z.string().url().max(500).nullable().optional(), documento_id: z.string().max(120).nullable().optional(),
    crm_contrato_id: z.string().max(120).nullable().optional(), erro: z.string().max(300).optional() }));
  const [p] = b.pedido_id ? await sql<Row[]>`SELECT id FROM pp_pedidos WHERE id = ${b.pedido_id}` : b.codigo ? await sql<Row[]>`SELECT id FROM pp_pedidos WHERE codigo = ${b.codigo}` : [];
  if (!p) throw notFound("Pedido não encontrado (pedido_id ou codigo).");
  if (b.evento === "gerado") { if (!b.link_assinatura) throw new AppError(422, "link_assinatura é obrigatório no evento gerado."); return c.json(await contratoGerado(p.id, { link_assinatura: b.link_assinatura, pdf_url: b.pdf_url, documento_id: b.documento_id, crm_contrato_id: b.crm_contrato_id })); }
  if (b.evento === "assinado") return c.json(await contratoAssinado(p.id));
  await sql`UPDATE pp_pedidos SET contrato = contrato || ${sql.json({ status: "erro", erro: b.erro ?? "erro no CRM" })} WHERE id = ${p.id} AND coalesce(contrato->>'status','') <> 'assinado'`;
  return c.json({ status: "erro" });
});

/** negócio ganho no CRM: o painel do cliente nasce com o onboarding aberto. Nada é enviado ao cliente por aqui. */
integracaoRoutes.post("/venda-ganha", async (c) => {
  const b = await body(c, z.object({ nome: z.string().trim().min(2).max(120), empresa: z.string().trim().max(120).nullish(), email: z.string().trim().toLowerCase().email().nullish(), telefone: z.string().trim().max(30).nullish(), cnpj: z.string().trim().max(20).nullish() })
    .refine((x) => x.email || x.telefone || x.cnpj, "Informe e-mail, telefone ou CNPJ."));
  const r = await vendaDoCRM({ ...b, documento: b.cnpj });
  await audit(sql, { origem: "integracao", entidade: "cliente", entidadeId: r.cliente_id, acao: r.novo ? "criar_venda" : "venda_ganha" });
  return c.json({ cliente_id: r.cliente_id, novo: r.novo, link: `${urlBase()}/c/${r.token}` }, r.novo ? 201 : 200);
});
