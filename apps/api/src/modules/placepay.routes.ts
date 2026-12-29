/**
 * PlacePay — rotas.
 *  Painel (/api/placepay): config (gestor), simular/criar pedido (vendedor), mostrar na sala, reenviar WhatsApp, "Recebi", banco de imagens.
 *  Público (/api/public/placepay): o checkout pelo token, "já paguei", pagar no cartão e o webhook do Mercado Pago.
 */
import { veTodosClientes } from "./clientes.routes.ts";
import { ehLideranca } from "./portal-cursos.routes.ts";
import { randomBytes } from "node:crypto";
import { Hono } from "hono";
import { z } from "zod";
import { cobranca as C, placepay as PP, proposta as PR, todaySP } from "@place2u/domain";
import { sql } from "../db.ts";
import { AppError, body, forbidden, notFound } from "../lib/http.ts";
import { hashPassword, requirePode, type Viewer } from "../lib/auth.ts";
import { audit } from "../lib/audit.ts";
import { rateLimit } from "../lib/ratelimit.ts";
import { salvarArquivo } from "./tarefas-mfit.routes.ts";
import {
  cartaoPronto, configPP, criarPedido, enviarLinkWhats, informarPago, linkPedido, marcarPago, mostrarNaSala, pagarNoCartao, gerarBoleto, pixMPPronto, planoDe,
  salvarConfigPP, testarMP, visaoConfig, visaoPublica, webhookMP, consultarMP, planoDosBlocos, type NovoPedido,
  telefoneE164,
} from "./placepay.service.ts";
import { buscarCep, filaDoPedido, prazoDoContrato, salvarDadosContrato } from "./fechamento.service.ts";
import { enviarAgora, situacaoDiscord } from "./dados-discord.service.ts";
import { mostrarPropostaNaSala } from "./sala-sinal.ts";
import { contratoAssinado, contratoGerado, liberarAssinatura, pedirAjuste } from "./contrato-fluxo.service.ts";
import { hashChave } from "./integracao.routes.ts";
import { cancelarCobranca, clientesComCobranca, pagamentosDoCliente, situacaoPagamento, decidirAprovacao, editarCobranca, escolherModalidade, extrato, iniciarAprovacao, lembrarAgora } from "./cobrancas.service.ts";

type Row = Record<string, any>;
export const placepayRoutes = new Hono();
const equipe = (v: Viewer) => { if (!v || v.papel === "cliente" || v.papel === "marketing") throw forbidden(); return v; };
placepayRoutes.use("*", async (c, next) => { equipe(c.get("viewer")); await next(); });

/* ───────── configuração ───────── */

placepayRoutes.get("/config", async (c) => {
  const v = c.get("viewer"); const cfg = await configPP();
  return c.json({
    vendas: { produtos: cfg.produtos, cartao: cfg.cartao, cartao_disponivel: cartaoPronto(cfg), pix_mp_disponivel: pixMPPronto(cfg), pix_chave_ok: !!cfg.pix, confirmacao_padrao: cfg.confirmacao_padrao, formas: PP.FORMAS.map((f) => ({ id: f, rotulo: PP.FORMA_ROTULO[f] })), categorias: [...PP.CATEGORIAS.map((x) => ({ k: x.k, rotulo: x.rotulo })), { k: "geral", rotulo: "Variedades e outros (geral)" }] },
    admin: v.isAdmin ? visaoConfig(cfg) : null,
  });
});
const admin = async (c: any, next: () => Promise<void>) => { requirePode(c.get("viewer"), "cobrancas"); await next(); }; // diretoria e financeiro

placepayRoutes.put("/config/pix", admin, async (c) => {
  const b = await body(c, z.object({ chave: z.string().trim().min(5).max(120), tipo: z.enum(["cnpj", "cpf", "email", "telefone", "aleatoria"]), nome: z.string().trim().min(2).max(60), cidade: z.string().trim().min(2).max(40) }));
  if (b.tipo === "cnpj" && b.chave.replace(/\D/g, "").length !== 14) throw new AppError(422, "CNPJ precisa ter 14 dígitos.");
  await salvarConfigPP({ pix: b });
  await audit(sql, { userId: c.get("viewer").userId, entidade: "config", entidadeId: "placepay.pix", acao: "editar", depois: { tipo: b.tipo, final: b.chave.slice(-4) } });
  return c.json({ ok: true });
});
placepayRoutes.put("/config/mp", admin, async (c) => {
  const b = await body(c, z.object({ access_token: z.string().trim().regex(/^(APP_USR|TEST)-/, "O Access Token começa com APP_USR- (produção) ou TEST-.").max(300), public_key: z.string().trim().regex(/^(APP_USR|TEST)-/, "A Public Key começa com APP_USR- ou TEST-.").max(200) }));
  const erro = await testarMP(b.access_token);
  if (erro) throw new AppError(422, erro);
  const atual = (await configPP()).mp;
  await salvarConfigPP({ mp: { pix_ativo: true, cartao_ativo: true, webhook_secret: null, email_padrao: null, ...(atual ?? {}), access_token: b.access_token, public_key: b.public_key } });
  await audit(sql, { userId: c.get("viewer").userId, entidade: "config", entidadeId: "placepay.mp", acao: "editar", depois: { final: b.access_token.slice(-4) } });
  return c.json({ ok: true });
});
placepayRoutes.patch("/config/mp", admin, async (c) => {
  const b = await body(c, z.object({ pix_ativo: z.boolean().optional(), cartao_ativo: z.boolean().optional(), webhook_secret: z.string().trim().max(200).nullable().optional(), email_padrao: z.string().trim().email().nullable().optional().or(z.literal("").transform(() => null)) }));
  const atual = (await configPP()).mp;
  if (!atual) throw new AppError(409, "Cole primeiro o Access Token e a Public Key.");
  await salvarConfigPP({ mp: { ...atual, ...Object.fromEntries(Object.entries(b).filter(([, x]) => x !== undefined)) } });
  return c.json({ ok: true });
});
placepayRoutes.delete("/config/mp", admin, async (c) => { await salvarConfigPP({ mp: null }); return c.json({ ok: true }); });
placepayRoutes.put("/config/cartao", admin, async (c) => {
  const b = await body(c, z.object({ max_parcelas: z.number().int().min(1).max(12), juros_mes_pct: z.number().min(0).max(15), opcoes_sem_juros: z.array(z.number().int().min(1).max(12)).max(12), padrao_sem_juros: z.number().int().min(1).max(12) }));
  const cfg = PP.normalizarConfigCartao(b);
  await salvarConfigPP({ cartao: cfg });
  return c.json({ ok: true, cartao: cfg });
});
placepayRoutes.put("/config/cs", admin, async (c) => {
  const b = await body(c, z.object({ whatsapp: z.string().trim().max(30).nullable(), nome: z.string().trim().max(60).nullable() }));
  if (b.whatsapp && b.whatsapp.replace(/\D/g, "").length < 10) throw new AppError(422, "WhatsApp do CS com DDD (ex.: 11 98888-7777).");
  await salvarConfigPP({ cs: { whatsapp: b.whatsapp || null, nome: b.nome || null } });
  return c.json({ ok: true });
});
placepayRoutes.put("/config/geral", admin, async (c) => {
  const b = await body(c, z.object({
    confirmacao_padrao: z.enum(["manual", "mercadopago"]),
    produtos: z.array(z.object({ id: z.string().trim().min(1).max(40), nome: z.string().trim().min(1).max(60), preco_centavos: z.number().int().positive().nullable(),
      preco_minimo_centavos: z.number().int().positive().nullable().optional(), entrada_minima_centavos: z.number().int().positive().nullable().optional(),
      encontros: z.number().int().min(1).max(60).nullable().optional(), consultor_pct: z.number().min(0).max(100).nullable().optional() })).min(1).max(30),
  }));
  await salvarConfigPP(b);
  return c.json({ ok: true });
});
/** Jurídico: quem valida o contrato no WhatsApp antes de liberar a assinatura. */
placepayRoutes.put("/config/juridico", admin, async (c) => {
  const b = await body(c, z.object({ ativo: z.boolean(), nome: z.string().trim().min(2).max(40), whatsapp: z.string().trim().max(30).nullable() }));
  if (b.ativo && (b.whatsapp ?? "").replace(/\D/g, "").length < 10) throw new AppError(422, "WhatsApp do jurídico com DDD.");
  await salvarConfigPP({ juridico: b });
  return c.json({ ok: true });
});
/** Gera (ou troca) a chave da API do CRM. Mostra uma vez só; aqui fica só o hash. */
placepayRoutes.post("/config/integracao", admin, async (c) => {
  const chave = `pp_${randomBytes(24).toString("base64url")}`;
  await salvarConfigPP({ integracao: { chave_hash: hashChave(chave), final: chave.slice(-4), criada_em: new Date().toISOString() } });
  await audit(sql, { userId: c.get("viewer").userId, entidade: "config", entidadeId: "placepay.integracao", acao: "gerar_chave", depois: { final: chave.slice(-4) } });
  return c.json({ chave });
});
placepayRoutes.delete("/config/integracao", admin, async (c) => { await salvarConfigPP({ integracao: null }); return c.json({ ok: true }); });

/** Tarifas (multa/juros de atraso, taxas dos meios, % do consultor), régua (dias) e aprovação (aprovadores no WhatsApp). */
placepayRoutes.put("/config/tarifas", admin, async (c) => {
  const b = await body(c, z.object({
    tarifas: z.object({ repassar_cartao: z.boolean().default(true), taxa_boleto_centavos: z.number().int().min(0).max(5000).default(349), cobrar_atraso: z.boolean(), multa_pct: z.number().min(0).max(2), juros_mes_pct: z.number().min(0).max(1), taxa_pix_chave_pct: z.number().min(0).max(20), taxa_pix_mp_pct: z.number().min(0).max(20), taxa_cartao_pct: z.number().min(0).max(20), taxa_cartao_parcelado_pct: z.number().min(0).max(20), consultor_pct: z.number().min(0).max(100) }),
    regua: z.object({ antes: z.array(z.number().int().min(1).max(60)).max(8), depois: z.array(z.number().int().min(1).max(60)).max(8) }),
  }));
  await salvarConfigPP(b);
  await audit(sql, { userId: c.get("viewer").userId, entidade: "config", entidadeId: "placepay.tarifas", acao: "editar", depois: b });
  return c.json({ ok: true });
});
placepayRoutes.put("/config/aprovacao", admin, async (c) => {
  const b = await body(c, z.object({ ativa: z.boolean(), sem_minimo_pede: z.boolean(), espera_min: z.number().int().min(1).max(30),
    aprovadores: z.array(z.object({ nome: z.string().trim().min(2).max(40), whatsapp: z.string().trim().max(30).refine((x) => x.replace(/\D/g, "").length >= 10, "WhatsApp com DDD.") })).max(5) }));
  await salvarConfigPP({ aprovacao: b });
  await audit(sql, { userId: c.get("viewer").userId, entidade: "config", entidadeId: "placepay.aprovacao", acao: "editar", depois: { ativa: b.ativa, aprovadores: b.aprovadores.map((a) => a.nome) } });
  return c.json({ ok: true });
});

/* ───────── vender ───────── */

const dia = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const meioBloco = z.enum(["pix", "cartao", "livre"]).optional();
const blocoSchema = z.discriminatedUnion("tipo", [
  z.object({ tipo: z.literal("avulsa"), centavos: z.number().int().min(100).max(100_000_000), vencimento: dia, meio: meioBloco, descricao: z.string().trim().max(80).nullable().optional() }),
  z.object({ tipo: z.literal("serie"), n: z.number().int().min(1).max(60), inicio: dia, a_cada: z.enum(["semana", "quinzena", "mes"]), total_centavos: z.number().int().min(100).nullable().optional(),
    centavos_cada: z.number().int().min(100).nullable().optional(), meio: meioBloco, descricao: z.string().trim().max(80).nullable().optional(), pular_ocupadas: z.boolean().optional() }),
]);
export const pedidoSchema = z.object({
  produto: z.string().trim().min(1).max(80), descricao: z.string().trim().max(300).nullable().optional(),
  total_centavos: z.number().int().min(100).max(100_000_000), forma: z.enum(["avista", "hibrido", "playparcela", "recorrente", "semanal", "personalizado"]),
  confirmacao: z.enum(["manual", "mercadopago"]).optional(), aceita_cartao: z.boolean().optional(), cartao_sem_juros_ate: z.number().int().min(1).max(12).optional(),
  pix_centavos: z.number().int().nullable().optional(), data_limite: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  meses: z.number().int().min(2).max(36).nullable().optional(), primeiro: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  nome: z.string().trim().min(2, "Nome do cliente.").max(120), telefone: z.string().trim().max(30).nullable().optional(), email: z.string().trim().email("E-mail inválido.").nullable().optional().or(z.literal("").transform(() => null)),
  documento: z.string().trim().max(20).nullable().optional(), canais: z.array(z.string().max(5)).max(4).optional(), categoria: z.string().max(30).nullable().optional(),
  cliente_id: z.string().uuid().nullable().optional(), evento_id: z.string().uuid().nullable().optional(),
  entrada_centavos: z.number().int().min(100).max(100_000_000).nullable().optional(), ultimo_encontro: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  exigir_dados: z.boolean().optional(),
  blocos: z.array(blocoSchema).max(20).nullable().optional(),
  opcoes: z.array(z.object({ id: z.string().max(20), rotulo: z.string().trim().max(60), recomendada: z.boolean().optional(), blocos: z.array(blocoSchema).min(1).max(20) })).max(3).nullable().optional(),
  encontros: z.number().int().min(1).max(60).nullable().optional(), consultor_pct: z.number().min(0).max(100).nullable().optional(),
});

placepayRoutes.post("/simular", async (c) => {
  // a prévia não depende dos dados do cliente (o vendedor pode ainda não ter preenchido)
  const b = await body(c, pedidoSchema.omit({ nome: true, email: true, telefone: true, documento: true, cliente_id: true, evento_id: true }));
  const cfg = await configPP();
  const parcelas = planoDe({ ...b, nome: "-" } as NovoPedido);
  // modalidades: a prévia de cada uma + a aprovação que vai precisar
  const prod = cfg.produtos.find((x) => x.nome.trim().toLowerCase() === b.produto.trim().toLowerCase()) ?? null;
  const modalidades = b.forma === "personalizado" && b.opcoes && b.opcoes.length > 1
    ? b.opcoes.map((o, i) => { try { const pl = planoDosBlocos({ ...b, nome: "-" } as NovoPedido, o.blocos); return { id: o.id, rotulo: o.rotulo || `Modalidade ${i + 1}`, parcelas: pl, entrada_centavos: C.entradaDoPlano(pl) }; } catch (e) { return { id: o.id, rotulo: o.rotulo || `Modalidade ${i + 1}`, erro: (e as Error).message }; } })
    : null;
  const entradas = modalidades ? modalidades.flatMap((m) => ("entrada_centavos" in m ? [m.entrada_centavos!] : [])) : [C.entradaDoPlano(parcelas)];
  const aprov = C.analisarAprovacao({ produto: prod, totalCent: b.total_centavos, entradaCent: entradas.length ? Math.min(...entradas) : 0, semMinimoPede: cfg.aprovacao.sem_minimo_pede });
  const encontros = b.encontros ?? prod?.encontros ?? null;
  const regras = PP.regrasCartaoDoPedido(cfg.cartao, b.cartao_sem_juros_ate, { repasse: cfg.tarifas });
  return c.json({ parcelas, cartao: PP.tabelaCartao(parcelas[0]?.forma === "cartao" ? parcelas[0].centavos : parcelas.find((p) => p.forma === "cartao")?.centavos ?? parcelas[0].centavos, regras), sem_juros_ate: regras.semJurosAte, tema: PP.temaDosCanais(b.canais),
    modalidades, aprovacao: cfg.aprovacao.ativa ? aprov : { precisa: false, motivos: [] }, produto: prod,
    liberacao: encontros ? C.liberacaoEncontros({ totalCent: b.total_centavos, pagoCent: 0, encontros }).marcos : null });
});

placepayRoutes.post("/pedidos", async (c) => {
  const v = c.get("viewer");
  const b = await body(c, pedidoSchema.extend({ mostrar: z.boolean().default(false), whatsapp: z.boolean().default(true) }));
  const { mostrar, whatsapp, ...dados } = b;
  const ped = await criarPedido(dados as NovoPedido, { userId: v.userId, especialistaId: v.especialistaId });
  await audit(sql, { userId: v.userId, entidade: "pp_pedido", entidadeId: ped.id, acao: "criar", depois: { codigo: ped.codigo, total: ped.total_centavos, forma: ped.forma } });
  if (ped.aprovacao?.status === "aguardando") { // o gestor decide; o link vai ao cliente (tela/WhatsApp) quando aprovar
    const r = await iniciarAprovacao(ped.id, { mostrar, whatsapp });
    return c.json({ id: ped.id, codigo: ped.codigo, token: ped.token, link: linkPedido(ped.token), aprovacao: { status: "aguardando", motivos: ped.aprovacao.motivos, aviso: r.aviso }, sala: null, whatsapp: null });
  }
  const sala = mostrar && ped.evento_id ? await mostrarNaSala(ped.id, true).catch((e) => ({ erro: (e as Error).message })) : null;
  const whats = whatsapp ? await enviarLinkWhats(ped.id) : null;
  return c.json({ id: ped.id, codigo: ped.codigo, token: ped.token, link: linkPedido(ped.token), sala, whatsapp: whats });
});

/** vendas do portal de cursos: só diretoria, heads e financeiro enxergam */
const semPortal = (v: Viewer) => !ehLideranca(v) && v.papel !== "financeiro";
async function pedidoComCobrancas(where: { id?: string; evento?: string; criadoPor?: string | null; semPortal?: boolean }) {
  const peds = where.id ? await sql<Row[]>`SELECT * FROM pp_pedidos WHERE id = ${where.id} AND (origem IS NULL OR NOT ${!!where.semPortal}) AND (${where.criadoPor ?? null}::uuid IS NULL OR criado_por = ${where.criadoPor ?? null}::uuid)`
    : where.evento ? await sql<Row[]>`SELECT * FROM pp_pedidos WHERE evento_id = ${where.evento} ORDER BY criado_em DESC`
    : await sql<Row[]>`SELECT * FROM pp_pedidos WHERE (origem IS NULL OR NOT ${!!where.semPortal}) AND (${where.criadoPor ?? null}::uuid IS NULL OR criado_por = ${where.criadoPor ?? null}::uuid) ORDER BY criado_em DESC LIMIT 200`;
  if (!peds.length) return [];
  const cobs = await sql<Row[]>`SELECT id, pedido_id, n, codigo, tipo, meio_fixo, centavos, vencimento, status, pago_em, pago_centavos, meio, parcelas_cartao, informado_em FROM pp_cobrancas WHERE pedido_id IN ${sql(peds.map((p) => p.id))} ORDER BY n`;
  const hoje = todaySP(), discord = await situacaoDiscord(peds.map((p) => p.id));
  return peds.map(({ token, ...p }) => ({ ...p, discord: discord.get(p.id) ?? null, link: linkPedido(token), cobrancas: cobs.filter((x) => x.pedido_id === p.id).map((x) => ({ ...x, vencida: x.status === "pendente" && x.vencimento < hoje })) }));
}
/** o closer só vê o que ele mesmo criou */
const soMeus = (v: Viewer) => (v.papel === "closer" ? v.userId : null);
placepayRoutes.get("/pedidos", async (c) => c.json({ itens: await pedidoComCobrancas({ evento: soMeus(c.get("viewer")) ? undefined : c.req.query("evento_id") || undefined, criadoPor: soMeus(c.get("viewer")), semPortal: semPortal(c.get("viewer")) }) }));
placepayRoutes.get("/pedidos/:id", async (c) => { const [p] = await pedidoComCobrancas({ id: c.req.param("id"), criadoPor: soMeus(c.get("viewer")), semPortal: semPortal(c.get("viewer")) }); if (!p) throw notFound(); return c.json({ ...p, integracoes: await filaDoPedido(c.req.param("id")) }); });

/** Baixa manual, cancelar e mudar cobrança são do financeiro/vendedor da casa — o closer externo só gera e acompanha. */
function naoCloser(v: Viewer) { if (v.papel === "closer") throw forbidden("Peça ao financeiro: o closer não dá baixa nem altera cobranças."); }
async function podeMexer(v: Viewer, pedidoId: string) {
  const [p] = await sql<Row[]>`SELECT * FROM pp_pedidos WHERE id = ${pedidoId}`;
  if (!p) throw notFound();
  if (!(v.isAdmin || v.papel === "head" || p.criado_por === v.userId || (v.especialistaId && p.vendedor_id === v.especialistaId))) throw forbidden("Só o vendedor do pedido ou a gestão.");
  return p;
}
placepayRoutes.post("/pedidos/:id/mostrar", async (c) => {
  await podeMexer(c.get("viewer"), c.req.param("id"));
  const b = await body(c, z.object({ abrir: z.boolean() }));
  return c.json(await mostrarNaSala(c.req.param("id"), b.abrir));
});
/** Reunião comercial: o closer mostra (e vai ajustando) a proposta na tela do cliente; `dados: null` fecha. */
placepayRoutes.post("/proposta/sala", async (c) => {
  const v = c.get("viewer");
  const b = await body(c, z.object({ evento_id: z.string().min(1), dados: z.record(z.string(), z.unknown()).nullable() }));
  const [ev] = await sql<Row[]>`SELECT sala, especialista_id FROM eventos WHERE id = ${b.evento_id} AND status <> 'cancelado'`;
  if (!ev) throw notFound("Reunião não encontrada.");
  if (!ev.sala) throw new AppError(409, "Esta reunião não tem sala.");
  if (!(v.agendaDeTodos || v.papel === "closer" || v.especialistaId === ev.especialista_id)) throw forbidden("Só quem conduz a reunião, o closer ou a gestão.");
  if (b.dados) {
    if (JSON.stringify(b.dados).length > 60_000) throw new AppError(400, "Proposta grande demais.");
    const erros = PR.validar(b.dados as unknown as PR.DadosProposta);
    if (erros.length) throw new AppError(422, erros[0]);
  }
  // o que foi mostrado ao cliente fica guardado na reunião (card de Reuniões realizadas)
  if (b.dados) await sql`UPDATE eventos SET proposta = ${sql.json(b.dados as never)}, proposta_em = now() WHERE id = ${b.evento_id}`;
  return c.json({ convidados: mostrarPropostaNaSala(ev.sala, b.dados) });
});
/** Manda (ou manda de novo) ao canal Aquisição do Discord o que o cliente preencheu. */
placepayRoutes.post("/pedidos/:id/discord", async (c) => {
  const v = c.get("viewer"), p = await podeMexer(v, c.req.param("id"));
  await enviarAgora(p.id);
  await audit(sql, { userId: v.userId, entidade: "pp_pedido", entidadeId: p.id, acao: "dados_discord" });
  return c.json({ ok: true });
});
placepayRoutes.post("/pedidos/:id/whatsapp", async (c) => { await podeMexer(c.get("viewer"), c.req.param("id")); return c.json(await enviarLinkWhats(c.req.param("id"))); });
placepayRoutes.post("/pedidos/:id/cancelar", async (c) => {
  const v = c.get("viewer"); naoCloser(v); await podeMexer(v, c.req.param("id"));
  await sql.begin(async (tx) => {
    await tx`UPDATE pp_pedidos SET status = 'cancelado', atualizado_em = now() WHERE id = ${c.req.param("id")} AND status <> 'pago'`;
    await tx`UPDATE pp_cobrancas SET status = 'cancelado' WHERE pedido_id = ${c.req.param("id")} AND status IN ('pendente','em_analise')`;
    await tx`UPDATE pp_regua SET status = 'cancelado' WHERE status = 'agendado' AND cobranca_id IN (SELECT id FROM pp_cobrancas WHERE pedido_id = ${c.req.param("id")})`;
  });
  await mostrarNaSala(c.req.param("id"), false).catch(() => null);
  await audit(sql, { userId: v.userId, entidade: "pp_pedido", entidadeId: c.req.param("id"), acao: "cancelar" });
  return c.json({ ok: true });
});
/** "Recebi": o vendedor viu o Pix cair no banco (Pix na chave CNPJ). Também serve para o Pix automático que demorou. */
placepayRoutes.post("/cobrancas/:id/recebi", async (c) => {
  const v = c.get("viewer");
  const [cob] = await sql<Row[]>`SELECT * FROM pp_cobrancas WHERE id = ${c.req.param("id")}`;
  if (!cob) throw notFound();
  naoCloser(v);
  await podeMexer(v, cob.pedido_id);
  const r = await marcarPago(cob.id, { meio: cob.mp_id ? "pix_mp" : "pix_chave", por: v.userId });
  await audit(sql, { userId: v.userId, entidade: "pp_cobranca", entidadeId: cob.id, acao: "baixa_manual", depois: { codigo: cob.codigo, centavos: cob.centavos } });
  return c.json({ ok: true, ja: r.ja });
});
placepayRoutes.post("/cobrancas/:id/consultar", async (c) => {
  const [cob] = await sql<Row[]>`SELECT * FROM pp_cobrancas WHERE id = ${c.req.param("id")}`;
  if (!cob) throw notFound();
  return c.json((await consultarMP(await configPP(), cob)) ?? { status: "sem_mercado_pago" });
});

/* ───────── gerenciador de cobranças (extrato) ───────── */

placepayRoutes.get("/cobrancas", async (c) => {
  const q = c.req.query();
  const d = (x?: string) => (x && /^\d{4}-\d{2}-\d{2}$/.test(x) ? x : null);
  return c.json(await extrato({ semPortal: semPortal(c.get("viewer")), situacao: q.situacao || null, de: d(q.de), ate: d(q.ate), q: q.q?.slice(0, 80) || null, pedido: q.pedido && /^[0-9a-f-]{36}$/.test(q.pedido) ? q.pedido : null, cliente: q.cliente?.slice(0, 80) || null, campo: q.campo === "pago_em" ? "pago_em" : "vencimento", criadoPor: soMeus(c.get("viewer")) }));
});
placepayRoutes.get("/clientes", async (c) => {
  const v = c.get("viewer"), itens = await clientesComCobranca(soMeus(v), semPortal(v));
  if (veTodosClientes(v)) return c.json({ itens });
  // o link abre o painel do cliente sem senha: só o de quem é da carteira da pessoa ou comprou com ela
  const dele = new Set((await sql<{ id: string }[]>`SELECT cliente_id AS id FROM contratos WHERE especialista_id = ${v.especialistaId} UNION SELECT cliente_id FROM pp_pedidos WHERE criado_por = ${v.userId} AND cliente_id IS NOT NULL`).map((r) => r.id));
  return c.json({ itens: itens.map((i) => (i.cliente_id && dele.has(i.cliente_id) ? i : { ...i, link_painel: null })) });
});
/** Pagamentos de um cliente cadastrado (ficha do cliente na equipe). */
placepayRoutes.get("/clientes/:clienteId/pagamentos", async (c) => {
  const v = c.get("viewer"); naoCloser(v);
  const itens = await pagamentosDoCliente(c.req.param("clienteId")), situacao = situacaoPagamento(itens);
  // quem executa (consultor, analista, CS) e não tem a tela Cobranças recebe só a situação, nunca os valores
  return c.json(!v.vePagamentos ? { itens: [], situacao, so_situacao: true } : { itens, situacao });
});

/* ───────── closers: acesso só ao gerador de cobranças (/cobrar) ───────── */
placepayRoutes.get("/closers", admin, async (c) => c.json({ itens: await sql`SELECT u.id, u.nome, u.email, u.ativo, u.criado_em,
  (SELECT count(*)::int FROM pp_pedidos p WHERE p.criado_por = u.id) AS pedidos FROM usuarios u WHERE u.papel = 'closer' ORDER BY u.nome` }));
placepayRoutes.post("/closers", admin, async (c) => {
  const b = await body(c, z.object({ nome: z.string().trim().min(2).max(80), email: z.string().trim().toLowerCase().email(), senha: z.string().min(8, "Senha com pelo menos 8 caracteres.").max(100) }));
  const [ja] = await sql<Row[]>`SELECT id, papel FROM usuarios WHERE lower(email) = ${b.email}`;
  if (ja && ja.papel !== "closer") throw new AppError(409, "Esse e-mail já é de outra pessoa da equipe.");
  const hash = await hashPassword(b.senha);
  const [u] = ja ? await sql<Row[]>`UPDATE usuarios SET nome = ${b.nome}, senha_hash = ${hash}, ativo = true, tentativas_erradas = 0, bloqueado_ate = NULL WHERE id = ${ja.id} RETURNING id`
    : await sql<Row[]>`INSERT INTO usuarios (email, nome, senha_hash, papel) VALUES (${b.email}, ${b.nome}, ${hash}, 'closer') RETURNING id`;
  await audit(sql, { userId: c.get("viewer").userId, entidade: "usuario", entidadeId: u.id, acao: ja ? "closer_senha" : "closer_criar", depois: { email: b.email } });
  return c.json({ ok: true, id: u.id });
});
placepayRoutes.patch("/closers/:id", admin, async (c) => {
  const b = await body(c, z.object({ ativo: z.boolean() }));
  await sql`UPDATE usuarios SET ativo = ${b.ativo} WHERE id = ${c.req.param("id")} AND papel = 'closer'`;
  if (!b.ativo) await sql`DELETE FROM sessoes WHERE usuario_id = ${c.req.param("id")}`;
  return c.json({ ok: true });
});
async function cobDoVendedor(c: any) {
  const [cob] = await sql<Row[]>`SELECT pedido_id FROM pp_cobrancas WHERE id = ${c.req.param("id")}`;
  if (!cob) throw notFound();
  await podeMexer(c.get("viewer"), cob.pedido_id);
}
placepayRoutes.post("/cobrancas/:id/lembrar", async (c) => { await cobDoVendedor(c); return c.json(await lembrarAgora(c.req.param("id"))); });
placepayRoutes.patch("/cobrancas/:id", async (c) => {
  naoCloser(c.get("viewer")); await cobDoVendedor(c);
  const b = await body(c, z.object({ vencimento: dia.nullable().optional(), centavos: z.number().int().min(100).max(100_000_000).nullable().optional(), descricao: z.string().trim().max(80).nullable().optional() }));
  // descrição (o que aparece para o cliente nesta parcela) muda a qualquer momento; valor e vencimento só em cobrança pendente
  if (b.descricao !== undefined) await sql`UPDATE pp_cobrancas SET descricao = ${b.descricao || null} WHERE id = ${c.req.param("id")}`;
  const r = b.vencimento != null || b.centavos != null ? await editarCobranca(c.req.param("id"), { vencimento: b.vencimento, centavos: b.centavos }) : { ok: true };
  await audit(sql, { userId: c.get("viewer").userId, entidade: "pp_cobranca", entidadeId: c.req.param("id"), acao: "editar", depois: b });
  return c.json(r);
});
/** Edita os dados da venda: cliente (nome, WhatsApp, e-mail, CPF/CNPJ), produto e descrição. Valores e datas = em cada cobrança. */
placepayRoutes.patch("/pedidos/:id", async (c) => {
  const v = c.get("viewer"); naoCloser(v); const antes = await podeMexer(v, c.req.param("id"));
  const b = await body(c, z.object({
    nome: z.string().trim().min(2, "Nome do cliente.").max(120).optional(), telefone: z.string().trim().max(30).nullable().optional(),
    email: z.string().trim().email("E-mail inválido.").nullable().optional().or(z.literal("").transform(() => null)), documento: z.string().trim().max(20).nullable().optional(),
    produto: z.string().trim().min(1).max(80).optional(), descricao: z.string().trim().max(300).nullable().optional(),
  }));
  const so = (x: string | null | undefined) => (x == null ? x : x.replace(/\D/g, "") || null);
  const novo = { nome: b.nome ?? antes.nome, telefone: b.telefone !== undefined ? (b.telefone ? telefoneE164(b.telefone) ?? so(b.telefone) : null) : antes.telefone, email: b.email !== undefined ? b.email : antes.email,
    documento: b.documento !== undefined ? so(b.documento) : antes.documento, produto: b.produto ?? antes.produto, descricao: b.descricao !== undefined ? b.descricao || null : antes.descricao };
  await sql`UPDATE pp_pedidos SET nome = ${novo.nome}, telefone = ${novo.telefone}, email = ${novo.email}, documento = ${novo.documento}, produto = ${novo.produto}, descricao = ${novo.descricao}, atualizado_em = now() WHERE id = ${antes.id}`;
  await audit(sql, { userId: v.userId, entidade: "pp_pedido", entidadeId: antes.id, acao: "editar", antes: { nome: antes.nome, telefone: antes.telefone, email: antes.email, documento: antes.documento, produto: antes.produto, descricao: antes.descricao }, depois: novo });
  return c.json({ ok: true });
});
/** PR-08: link da NF da cobrança; vai junto no lembrete e no "vence hoje". */
placepayRoutes.post("/cobrancas/:id/nf", async (c) => {
  naoCloser(c.get("viewer")); await cobDoVendedor(c);
  const b = await body(c, z.object({ nf_url: z.string().trim().url().max(500).nullable() }));
  await sql`UPDATE pp_cobrancas SET nf_url = ${b.nf_url} WHERE id = ${c.req.param("id")}`;
  await audit(sql, { userId: c.get("viewer").userId, entidade: "pp_cobranca", entidadeId: c.req.param("id"), acao: "nf", depois: b });
  return c.json({ ok: true });
});
placepayRoutes.post("/cobrancas/:id/cancelar", async (c) => {
  naoCloser(c.get("viewer")); await cobDoVendedor(c);
  const r = await cancelarCobranca(c.req.param("id"));
  await audit(sql, { userId: c.get("viewer").userId, entidade: "pp_cobranca", entidadeId: c.req.param("id"), acao: "cancelar" });
  return c.json(r);
});
/* ───────── contrato: colar o link (enquanto o CRM não devolve sozinho), jurídico e assinatura ───────── */
placepayRoutes.post("/pedidos/:id/contrato", admin, async (c) => {
  const b = await body(c, z.object({ link_assinatura: z.string().url().max(500), pdf_url: z.string().url().max(500).nullable().optional() }));
  const r = await contratoGerado(c.req.param("id"), b);
  await audit(sql, { userId: c.get("viewer").userId, entidade: "pp_pedido", entidadeId: c.req.param("id"), acao: "contrato_gerado" });
  return c.json(r);
});
placepayRoutes.post("/pedidos/:id/juridico", admin, async (c) => {
  const v = c.get("viewer");
  const b = await body(c, z.object({ decisao: z.enum(["ok", "ajuste"]), obs: z.string().trim().max(500).nullable().optional() }));
  const [u] = await sql<{ nome: string }[]>`SELECT nome FROM usuarios WHERE id = ${v.userId}`;
  const r = b.decisao === "ok" ? await liberarAssinatura(c.req.param("id"), u?.nome ?? "gestor") : await pedirAjuste(c.req.param("id"), u?.nome ?? "gestor", b.obs ?? null);
  await audit(sql, { userId: v.userId, entidade: "pp_pedido", entidadeId: c.req.param("id"), acao: `juridico_${b.decisao}` });
  return c.json(r);
});
placepayRoutes.post("/pedidos/:id/assinado", admin, async (c) => c.json(await contratoAssinado(c.req.param("id"))));

/** Gestor aprova/recusa pelo painel (o mesmo que responder SIM/NÃO no WhatsApp). */
placepayRoutes.post("/pedidos/:id/aprovacao", admin, async (c) => {
  const v = c.get("viewer");
  const b = await body(c, z.object({ decisao: z.enum(["aprovado", "recusado"]) }));
  const [u] = await sql<{ nome: string }[]>`SELECT nome FROM usuarios WHERE id = ${v.userId}`;
  const r = await decidirAprovacao(c.req.param("id"), b.decisao, u?.nome ?? "gestor");
  if (!r) throw new AppError(409, "Essa aprovação já foi decidida.");
  await audit(sql, { userId: v.userId, entidade: "pp_pedido", entidadeId: c.req.param("id"), acao: `aprovacao_${b.decisao}` });
  return c.json({ ok: true });
});

/** Dados do cliente da reunião para pré-preencher o pedido (nome, WhatsApp, canais do contrato, categoria pelo nicho). */
placepayRoutes.get("/contexto/:eventoId", async (c) => {
  const [ev] = await sql<Row[]>`SELECT ev.id, ev.cliente_id, ev.contrato_id, ev.titulo, ev.participantes, cl.nome, cl.empresa, cl.email, cl.telefone, cl.cnpj, coalesce(nullif(cl.nicho, ''), nullif(ev.ficha->'nicho'->>'valor', '')) AS nicho -- lead ainda sem cadastro: o nicho anotado na ficha da reunião
    FROM eventos ev LEFT JOIN clientes cl ON cl.id = ev.cliente_id WHERE ev.id = ${c.req.param("eventoId")}`;
  if (!ev) throw notFound();
  const [ct] = ev.cliente_id ? await sql<{ canais: string[] }[]>`SELECT canais FROM contratos WHERE (${ev.contrato_id}::uuid IS NOT NULL AND id = ${ev.contrato_id}) OR (${ev.contrato_id}::uuid IS NULL AND cliente_id = ${ev.cliente_id}) ORDER BY criado_em DESC LIMIT 1` : [];
  const prazo = await prazoDoContrato({ contratoId: ev.contrato_id, clienteId: ev.cliente_id });
  return c.json({ ...prazo, cliente_id: ev.cliente_id, nome: ev.empresa || ev.nome || "", email: ev.email ?? "", telefone: ev.telefone ?? "", documento: ev.cnpj ?? "", canais: ct?.canais ?? [], categoria: PP.categoriaDoNicho(ev.nicho), nicho: ev.nicho ?? null,
    pedidos: await pedidoComCobrancas({ evento: ev.id }) });
});

/* ───────── banco de imagens ───────── */

placepayRoutes.get("/imagens", async (c) => c.json({ itens: await sql`SELECT id, categoria, arquivo, titulo FROM pp_imagens ORDER BY categoria, criado_em DESC` }));
placepayRoutes.post("/imagens", admin, async (c) => {
  const form = await c.req.formData().catch(() => { throw new AppError(400, "Envie como multipart/form-data."); });
  const categoria = String(form.get("categoria") ?? "geral");
  if (![...PP.CATEGORIAS.map((x) => x.k), "geral"].includes(categoria)) throw new AppError(422, "Categoria inválida.");
  const f = form.get("arquivo");
  if (!(f instanceof File) || !f.type.startsWith("image/")) throw new AppError(422, "Envie uma imagem (jpg, png ou webp).");
  const r = await salvarArquivo(f, "placepay", categoria);
  const [img] = await sql<Row[]>`INSERT INTO pp_imagens (categoria, arquivo, titulo) VALUES (${categoria}, ${r.url}, ${String(form.get("titulo") ?? "").slice(0, 80) || null}) RETURNING id, categoria, arquivo, titulo`;
  return c.json(img);
});
placepayRoutes.delete("/imagens/:id", admin, async (c) => { await sql`DELETE FROM pp_imagens WHERE id = ${c.req.param("id")}`; return c.json({ ok: true }); });

/* ───────── público ───────── */

export const placepayPublicRoutes = new Hono();
placepayPublicRoutes.get("/placepay/p/:token", rateLimit("pp-ver", 240, 60_000), async (c) => c.json(await visaoPublica(c.req.param("token"))));
placepayPublicRoutes.post("/placepay/p/:token/ja-paguei", rateLimit("pp-ja", 20, 60_000), async (c) => {
  const b = await body(c, z.object({ codigo: z.string().max(20) }));
  return c.json(await informarPago(c.req.param("token"), b.codigo));
});
placepayPublicRoutes.post("/placepay/p/:token/cartao", rateLimit("pp-cartao", 10, 10 * 60_000), async (c) => {
  const b = await body(c, z.object({ codigo: z.string().max(20), n: z.number().int().min(1).max(12), card_token: z.string().min(8).max(200), payment_method_id: z.string().max(40),
    issuer_id: z.union([z.string(), z.number()]).nullable().optional(), email: z.string().email("E-mail inválido."), doc_tipo: z.string().max(10).nullable().optional(), doc_numero: z.string().max(20).nullable().optional() }));
  return c.json(await pagarNoCartao(c.req.param("token"), b));
});
/** Boleto da parcela em aberto: os dados do pagador vêm do contrato; se faltarem, o cliente preenche aqui. */
placepayPublicRoutes.post("/placepay/p/:token/boleto", rateLimit("pp-boleto", 8, 10 * 60_000), async (c) => {
  const b = await body(c, z.object({ codigo: z.string().max(20), pagador: z.object({ nome: z.string().trim().min(3, "Informe o nome.").max(120), documento: z.string().max(20), email: z.string().trim().email("E-mail inválido."),
    endereco: z.object({ cep: z.string().max(10), logradouro: z.string().trim().min(2, "Informe a rua.").max(120), numero: z.string().trim().min(1, "Informe o número.").max(12), bairro: z.string().trim().min(2, "Informe o bairro.").max(80), cidade: z.string().trim().min(2, "Informe a cidade.").max(80), uf: z.string().trim().length(2, "Informe a UF.") }) }).nullish() }));
  return c.json(await gerarBoleto(c.req.param("token"), b));
});
/** O cliente escolhe a modalidade (as cobranças nascem aqui). */
placepayPublicRoutes.post("/placepay/p/:token/escolher", rateLimit("pp-escolher", 20, 10 * 60_000), async (c) => {
  const b = await body(c, z.object({ opcao: z.string().max(20) }));
  return c.json(await escolherModalidade(c.req.param("token"), b.opcao));
});
/** Dados do contrato (antes de pagar). Validação no domínio; os erros voltam por campo para a tela. */
placepayPublicRoutes.post("/placepay/p/:token/dados", rateLimit("pp-dados", 20, 10 * 60_000), async (c) => {
  const b = (await c.req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!b || typeof b !== "object" || JSON.stringify(b).length > 4000) throw new AppError(400, "Dados inválidos.");
  const r = await salvarDadosContrato(c.req.param("token"), b);
  return c.json(r); // erros por campo voltam com 200 para a tela mostrar ao lado de cada campo
});
placepayPublicRoutes.get("/placepay/cep/:cep", rateLimit("pp-cep", 30, 60_000), async (c) => c.json(await buscarCep(c.req.param("cep"))));
placepayPublicRoutes.get("/placepay/webhook/mercadopago", (c) => c.json({ ok: true }));
placepayPublicRoutes.post("/placepay/webhook/mercadopago", rateLimit("pp-webhook", 600, 60_000), async (c) => {
  const corpo = (await c.req.json().catch(() => ({}))) as Row;
  const dataId = String(c.req.query("data.id") ?? corpo?.data?.id ?? c.req.query("id") ?? "") || null;
  const tipo = c.req.query("type") ?? corpo?.type ?? c.req.query("topic") ?? corpo?.topic;
  if (tipo && tipo !== "payment") return c.json({ ok: true, ignorado: true });
  return c.json(await webhookMP({ dataId, xSignature: c.req.header("x-signature") ?? null, xRequestId: c.req.header("x-request-id") ?? null }));
});
