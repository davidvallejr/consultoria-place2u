/**
 * PlacePay — pagamento da Place2u (portado do VallePay do Litoral, regras em packages/domain/src/placepay.ts).
 *
 *  Pedido (pp_pedidos) → cobranças (pp_cobrancas) → régua (pp_regua, estilo Asaas).
 *  Pix: na chave CNPJ da Place2u (BR Code estático; baixa pelo botão "Recebi" do vendedor) OU Pix do Mercado Pago
 *       (confirma sozinho). O vendedor escolhe por pedido; o gestor liga/desliga o Mercado Pago em Configurações › PlacePay.
 *  Cartão: Mercado Pago (Card Payment Brick no navegador → token → POST /v1/payments aqui). A Place2u assume os juros até N×
 *       (o vendedor escolhe entre as opções liberadas); acima disso o cliente paga juros (tabela Price da config).
 *       IMPORTANTE: no Mercado Pago o parcelamento deve ficar "por conta do vendedor", senão o cliente paga juros 2×.
 *  Valores: sempre calculados aqui, em centavos. O navegador só mostra.
 *  Confirmação ao vivo: pago/“já paguei” vira mensagem na sala (sala-sinal) e no WhatsApp do cliente.
 */
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import QRCode from "qrcode";
import { cobranca as C, fechamento as PF, placepay as PP, todaySP } from "@place2u/domain";
import { sql, type Tx } from "../db.ts";
import { AppError, notFound } from "../lib/http.ts";
import { urlBase } from "../plataforma/consultorias.service.ts";
import { enviarAutomatico, enviarWhatsApp, statusWhatsApp } from "./whatsapp.service.ts";
import { avisarSalaPlacePay, mostrarCheckoutNaSala } from "./sala-sinal.ts";
import { aoPagarCobranca, exigirDadosAntesDePagar, visaoFechamento } from "./fechamento.service.ts";

type Row = Record<string, any>;
const MP = "https://api.mercadopago.com";

/* ═══════════════ Configuração ═══════════════ */

export interface ConfigPP {
  pix: { chave: string; tipo: "cnpj" | "cpf" | "email" | "telefone" | "aleatoria"; nome: string; cidade: string } | null;
  mp: { public_key: string; access_token: string; webhook_secret: string | null; pix_ativo: boolean; cartao_ativo: boolean; email_padrao: string | null } | null;
  cartao: PP.ConfigCartao;
  /** catálogo: preço cheio, mínimos (abaixo pede aprovação do gestor), encontros e % do consultor */
  produtos: ProdutoPP[];
  tarifas: C.Tarifas;
  regua: { antes: number[]; depois: number[] };
  /** aprovação da entrada: o 1º aprovador recebe no WhatsApp; sem resposta em `espera_min`, vai para o próximo */
  aprovacao: { ativa: boolean; sem_minimo_pede: boolean; espera_min: number; aprovadores: { nome: string; whatsapp: string }[] };
  /** jurídico: valida o contrato no WhatsApp antes de liberar a assinatura ao cliente */
  juridico: { ativo: boolean; nome: string; whatsapp: string | null };
  /** API para o CRM (só o hash da chave fica guardado) */
  integracao: { chave_hash: string | null; final: string | null; criada_em: string | null };
  confirmacao_padrao: "manual" | "mercadopago";
  /** WhatsApp do CS: o botão da tela de obrigado (vazio = o número da Place2u conectado ao sistema) */
  cs: { whatsapp: string | null; nome: string | null };
}
export interface ProdutoPP { id: string; nome: string; preco_centavos: number | null; preco_minimo_centavos?: number | null; entrada_minima_centavos?: number | null; encontros?: number | null; consultor_pct?: number | null }
const PRODUTOS_PADRAO: ProdutoPP[] = [{ id: "aquisicao", nome: "Aquisição", preco_centavos: null }, { id: "growth", nome: "Growth", preco_centavos: null }];
const diasRegua = (v: unknown, d: number[]) => Array.isArray(v) ? [...new Set(v.map(Number).filter((n) => Number.isInteger(n) && n >= 1 && n <= 60))].sort((a, b) => a - b).slice(0, 8) : d;

export async function configPP(): Promise<ConfigPP> {
  const [r] = await sql<{ valor: Row }[]>`SELECT valor FROM config WHERE chave = 'placepay'`;
  const v = r?.valor ?? {};
  return {
    pix: v.pix?.chave ? v.pix : null,
    mp: v.mp?.access_token ? { pix_ativo: true, cartao_ativo: true, webhook_secret: null, email_padrao: null, ...v.mp } : null,
    cartao: PP.normalizarConfigCartao(v.cartao),
    produtos: Array.isArray(v.produtos) && v.produtos.length ? v.produtos : PRODUTOS_PADRAO,
    confirmacao_padrao: v.confirmacao_padrao === "mercadopago" ? "mercadopago" : "manual",
    cs: { whatsapp: v.cs?.whatsapp || null, nome: v.cs?.nome || null },
    tarifas: C.normalizarTarifas(v.tarifas),
    regua: { antes: diasRegua(v.regua?.antes, PP.REGUA_PADRAO.antes), depois: diasRegua(v.regua?.depois, PP.REGUA_PADRAO.depois) },
    juridico: { ativo: !!v.juridico?.ativo, nome: v.juridico?.nome || "Jurídico", whatsapp: v.juridico?.whatsapp || null },
    integracao: { chave_hash: v.integracao?.chave_hash ?? null, final: v.integracao?.final ?? null, criada_em: v.integracao?.criada_em ?? null },
    aprovacao: {
      ativa: v.aprovacao?.ativa ?? false, sem_minimo_pede: v.aprovacao?.sem_minimo_pede ?? true,
      espera_min: Math.max(1, Math.min(30, Number(v.aprovacao?.espera_min) || 2)),
      aprovadores: Array.isArray(v.aprovacao?.aprovadores) ? v.aprovacao.aprovadores.filter((a: Row) => a?.whatsapp) : [],
    },
  };
}
export async function salvarConfigPP(parcial: Partial<Record<string, unknown>>) {
  const [r] = await sql<{ valor: Row }[]>`SELECT valor FROM config WHERE chave = 'placepay'`;
  const novo = { ...(r?.valor ?? {}), ...parcial };
  await sql`INSERT INTO config (chave, valor) VALUES ('placepay', ${sql.json(novo)}) ON CONFLICT (chave) DO UPDATE SET valor = EXCLUDED.valor, atualizado_em = now()`;
}
/** O que o painel vê (segredos só com os 4 últimos caracteres). */
export function visaoConfig(c: ConfigPP) {
  return {
    pix: c.pix, cartao: c.cartao, produtos: c.produtos, confirmacao_padrao: c.confirmacao_padrao, cs: c.cs, whatsapp_conectado: statusWhatsApp().numero,
    tarifas: c.tarifas, regua: c.regua, aprovacao: c.aprovacao, juridico: c.juridico,
    integracao: { ativa: !!c.integracao.chave_hash, final: c.integracao.final, criada_em: c.integracao.criada_em, base: `${urlBase()}/api/public/integracao` },
    mp: c.mp ? { public_key: c.mp.public_key, final: c.mp.access_token.slice(-4), teste: c.mp.access_token.startsWith("TEST-"), webhook: !!c.mp.webhook_secret, pix_ativo: c.mp.pix_ativo, cartao_ativo: c.mp.cartao_ativo, email_padrao: c.mp.email_padrao } : null,
    webhook_url: `${urlBase()}/api/public/placepay/webhook/mercadopago`,
  };
}
export const mpPronto = (c: ConfigPP) => !!c.mp?.access_token;
export const cartaoPronto = (c: ConfigPP) => mpPronto(c) && !!c.mp!.public_key && c.mp!.cartao_ativo;
export const pixMPPronto = (c: ConfigPP) => mpPronto(c) && c.mp!.pix_ativo;

async function mp<T = Row>(c: ConfigPP, metodo: string, caminho: string, corpo?: unknown, idem?: string): Promise<T> {
  if (!c.mp) throw new AppError(409, "Mercado Pago não configurado (Configurações › PlacePay).");
  const r = await fetch(`${MP}${caminho}`, {
    method: metodo, signal: AbortSignal.timeout(20_000),
    headers: { authorization: `Bearer ${c.mp.access_token}`, "content-type": "application/json", ...(idem ? { "x-idempotency-key": idem } : {}) },
    body: corpo == null ? undefined : JSON.stringify(corpo),
  });
  const j = (await r.json().catch(() => ({}))) as Row;
  if (!r.ok) throw new AppError(503, `Mercado Pago recusou: ${j?.message || j?.error || r.status}`);
  return j as T;
}
export async function testarMP(token: string): Promise<string | null> {
  const r = await fetch(`${MP}/users/me`, { headers: { authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(15_000) }).catch(() => null);
  if (!r) return "Não consegui falar com o Mercado Pago agora.";
  if (!r.ok) return "O Mercado Pago recusou este Access Token.";
  return null;
}

/* ═══════════════ Criar pedido ═══════════════ */

export interface NovoPedido {
  produto: string; descricao?: string | null; total_centavos: number; forma: PP.Forma;
  confirmacao?: "manual" | "mercadopago"; aceita_cartao?: boolean; cartao_sem_juros_ate?: number;
  pix_centavos?: number | null; data_limite?: string | null; meses?: number | null; primeiro?: string | null;
  nome: string; telefone?: string | null; email?: string | null; documento?: string | null;
  canais?: string[]; categoria?: string | null; cliente_id?: string | null; evento_id?: string | null;
  /** semanal: entrada fixa em reais; a data-limite vem do último encontro (− 7 dias) ou de data_limite */
  entrada_centavos?: number | null; ultimo_encontro?: string | null;
  /** o cliente preenche os dados do contrato antes de pagar (abre o contrato no CRM quando a entrada é paga) */
  exigir_dados?: boolean;
  /** personalizado: blocos (avulsas + séries); ou até 3 modalidades para o cliente escolher no checkout */
  blocos?: C.Bloco[] | null;
  opcoes?: { id: string; rotulo: string; recomendada?: boolean; blocos: C.Bloco[] }[] | null;
  /** encontros do contrato (liberação progressiva) e % do consultor; vazio = o do produto */
  encontros?: number | null; consultor_pct?: number | null;
}

export function telefoneE164(t: string | null | undefined): string | null {
  const d = (t ?? "").replace(/\D/g, "");
  if (d.length === 10 || d.length === 11) return "55" + d;
  if ((d.length === 12 || d.length === 13) && d.startsWith("55")) return d;
  return null;
}

/** Monta as parcelas (só regras do domínio) — usado na simulação da tela e na criação. */
/** Data-limite das parcelas do personalizado: 7 dias antes do último encontro (se informado). */
const limiteDe = (p: NovoPedido) => (p.ultimo_encontro ? PF.dataLimiteParcelas({ ultimoEncontro: p.ultimo_encontro }) : p.data_limite ?? null);
export function planoDosBlocos(p: NovoPedido, blocos: C.Bloco[], hoje = todaySP()): C.ParcelaPlano[] {
  const pl = C.planoPersonalizado({ blocos, totalCent: Math.round(p.total_centavos), hoje, limite: limiteDe(p) });
  if ("erro" in pl) throw new AppError(422, pl.erro);
  return pl;
}
export function planoDe(p: NovoPedido, hoje = todaySP()): (PP.Parcela & { meio_fixo?: "pix" | "cartao" | null; descricao?: string | null })[] {
  const total = Math.round(p.total_centavos);
  if (p.forma === "personalizado") {
    if (p.opcoes?.length) return planoDosBlocos(p, (p.opcoes.find((o) => o.recomendada) ?? p.opcoes[0]).blocos, hoje);
    return planoDosBlocos(p, p.blocos ?? [], hoje);
  }
  if (p.forma === "avista") return [{ n: 1, vencimento: hoje, centavos: total, tipo: "unica", forma: "pix" }];
  if (p.forma === "hibrido") {
    const h = PP.planoHibrido({ totalCent: total, pixCent: Math.round(p.pix_centavos ?? 0), hoje });
    if (!h) throw new AppError(422, "No Pix + cartão, a parte do Pix precisa ser maior que zero e menor que o total.");
    return h;
  }
  if (p.forma === "playparcela") {
    if (!p.data_limite || p.data_limite <= hoje) throw new AppError(422, "Informe a data-limite (depois de hoje) para o PlayParcela.");
    return PP.planoPlayParcela({ totalCent: total, hoje, dataLimite: p.data_limite });
  }
  if (p.forma === "semanal") {
    const limite = p.ultimo_encontro ? PF.dataLimiteParcelas({ ultimoEncontro: p.ultimo_encontro }) : p.data_limite;
    if (!limite) throw new AppError(422, "Informe a data do último encontro (ou a data-limite das parcelas).");
    const pl = PP.planoSemanal({ totalCent: total, entradaCent: Math.round(p.entrada_centavos ?? 0), hoje, dataLimite: limite });
    if ("erro" in pl) throw new AppError(422, pl.erro);
    return pl;
  }
  const meses = Math.floor(p.meses ?? 0);
  if (meses < 2) throw new AppError(422, "No mensal, informe de 2 a 36 meses.");
  const pl = PP.planoRecorrente({ totalCent: total, meses, primeiro: p.primeiro && p.primeiro >= hoje ? p.primeiro : hoje });
  if (!pl.length) throw new AppError(422, "Valor mensal inválido.");
  return pl;
}

export async function criarPedido(p: NovoPedido & { crm_deal_id?: string | null; origem?: "portal" }, quem: { userId: string | null; especialistaId: string | null }) {
  const cfg = await configPP();
  const confirmacao = p.confirmacao === "mercadopago" && pixMPPronto(cfg) ? "mercadopago" : "manual";
  if (confirmacao === "manual" && !cfg.pix) throw new AppError(409, "Cadastre a chave Pix CNPJ da Place2u em Configurações › PlacePay (ou ligue o Pix do Mercado Pago).");
  if (p.forma === "hibrido" && !cartaoPronto(cfg)) throw new AppError(409, "Pix + cartão precisa do Mercado Pago configurado (cartão).");
  // modalidades: cada uma vira um plano; todas precisam bater com o total (o cliente escolhe uma no checkout)
  const opcoes = p.forma === "personalizado" && p.opcoes && p.opcoes.length > 1
    ? p.opcoes.slice(0, 3).map((o, i) => { try { return { id: o.id || `m${i + 1}`, rotulo: o.rotulo?.trim() || `Modalidade ${i + 1}`, recomendada: !!o.recomendada, blocos: o.blocos, parcelas: planoDosBlocos(p, o.blocos) }; } catch (e) { throw new AppError(422, `${o.rotulo || `Modalidade ${i + 1}`}: ${(e as Error).message}`); } })
    : null;
  const usaCartao = (pl: { meio_fixo?: string | null }[]) => pl.some((x) => x.meio_fixo === "cartao");
  if ((opcoes ? opcoes.some((o) => usaCartao(o.parcelas)) : p.forma === "personalizado" && usaCartao(planoDe(p))) && !cartaoPronto(cfg)) throw new AppError(409, "Este plano tem parte no cartão: configure o Mercado Pago (cartão) primeiro.");
  const aceitaCartao = p.forma === "hibrido" ? true : !!p.aceita_cartao && cartaoPronto(cfg);
  const semJuros = PP.regrasCartaoDoPedido(cfg.cartao, p.cartao_sem_juros_ate).semJurosAte;
  const parcelas = opcoes ? [] : planoDe(p);
  const hoje = todaySP();
  // aprovação do gestor: a menor entrada entre as modalidades oferecidas contra o mínimo do produto
  const prod = cfg.produtos.find((x) => x.nome.trim().toLowerCase() === p.produto.trim().toLowerCase()) ?? null;
  const entrada = Math.min(...(opcoes ? opcoes.map((o) => C.entradaDoPlano(o.parcelas)) : [C.entradaDoPlano(parcelas)]));
  const an = C.analisarAprovacao({ produto: prod, totalCent: Math.round(p.total_centavos), entradaCent: entrada, semMinimoPede: cfg.aprovacao.sem_minimo_pede });
  const aprovacao = cfg.aprovacao.ativa && an.precisa && !p.origem
    ? { status: "aguardando", motivos: an.motivos, entrada_centavos: entrada, minimo_centavos: prod?.entrada_minima_centavos ?? null, codigo: String(1000 + Math.floor(Math.random() * 9000)), enviados: [], pedido_em: new Date().toISOString() }
    : { status: "nao_precisa", entrada_centavos: entrada };
  const token = randomBytes(18).toString("base64url");
  const codigo = PP.codigoCobranca();
  const canais = [...new Set((p.canais ?? []).map((c) => c.toUpperCase()).filter((c) => ["ML", "AMZ", "SHO", "TTK"].includes(c)))];
  // negócio do CRM: o evento de fechamento já guarda (ev.crm.deal_id), o contrato e o financeiro saem ligados a ele
  const [ev] = p.evento_id ? await sql<{ crm: Row | null }[]>`SELECT crm FROM eventos WHERE id = ${p.evento_id}` : [];
  const dealId = p.crm_deal_id ? String(p.crm_deal_id) : ev?.crm?.deal_id ? String(ev.crm.deal_id) : null;
  const pedido = await sql.begin(async (tx) => {
    const [ped] = await tx<Row[]>`INSERT INTO pp_pedidos (codigo, token, cliente_id, evento_id, vendedor_id, criado_por, produto, descricao, total_centavos, forma, confirmacao,
        aceita_cartao, cartao_sem_juros_ate, data_limite, nome, telefone, email, documento, canais, categoria,
        entrada_centavos, ultimo_encontro, exigir_dados, crm_deal_id, opcoes, aprovacao, encontros, consultor_pct, origem)
      VALUES (${codigo}, ${token}, ${p.cliente_id ?? null}, ${p.evento_id ?? null}, ${quem.especialistaId}, ${quem.userId}, ${p.produto}, ${p.descricao ?? null}, ${Math.round(p.total_centavos)},
        ${p.forma}, ${confirmacao}, ${aceitaCartao}, ${semJuros}, ${p.forma === "playparcela" ? p.data_limite ?? null : (p.forma === "semanal" || p.forma === "personalizado") && parcelas.length ? parcelas[parcelas.length - 1].vencimento : null}, ${p.nome}, ${telefoneE164(p.telefone)}, ${p.email || null},
        ${(p.documento ?? "").replace(/\D/g, "") || null}, ${canais}, ${p.categoria || "geral"},
        ${p.forma === "semanal" ? Math.round(p.entrada_centavos ?? 0) : null}, ${p.forma === "semanal" || p.forma === "personalizado" ? p.ultimo_encontro ?? null : null}, ${!!p.exigir_dados}, ${dealId},
        ${opcoes ? sql.json(opcoes as never) : null}, ${sql.json(aprovacao as never)}, ${p.encontros ?? prod?.encontros ?? null}, ${p.consultor_pct ?? prod?.consultor_pct ?? cfg.tarifas.consultor_pct}, ${p.origem ?? null})
      RETURNING *`;
    await gravarCobrancas(tx, ped, parcelas.map((x) => ({ ...x, meio_fixo: p.forma === "hibrido" ? x.forma : x.meio_fixo ?? null })), cfg);
    return ped;
  });
  return pedido;
}

/** Cria as cobranças do pedido e a régua de cada uma (na criação, ou quando o cliente escolhe a modalidade). */
export async function gravarCobrancas(tx: Tx, ped: Row, parcelas: { n: number; tipo: string; centavos: number; vencimento: string; meio_fixo?: string | null; descricao?: string | null }[], cfg: ConfigPP) {
  const hoje = todaySP();
  for (const x of parcelas) {
    const [cob] = await tx<Row[]>`INSERT INTO pp_cobrancas (pedido_id, n, codigo, tipo, meio_fixo, centavos, vencimento, descricao)
      VALUES (${ped.id}, ${x.n}, ${`${ped.codigo}${x.n}`}, ${x.tipo}, ${x.meio_fixo ?? null}, ${x.centavos}, ${x.vencimento}, ${x.descricao ?? null}) RETURNING id`;
    if (ped.origem !== "portal") for (const r of PP.reguaDaCobranca({ vencimento: x.vencimento, hoje, regua: cfg.regua }))
      await tx`INSERT INTO pp_regua (cobranca_id, chave, toque, dia) VALUES (${cob.id}, ${r.chave}, ${r.toque}, ${r.dia}) ON CONFLICT DO NOTHING`;
  }
}

/** Botão "falar com o CS": wa.me com a mensagem pronta (nome, produto, pedido). */
export function linkCS(cfg: ConfigPP, ped: Row): string | null {
  const num = telefoneE164(cfg.cs.whatsapp) ?? (cfg.cs.whatsapp?.replace(/\D/g, "") || null) ?? statusWhatsApp().numero;
  if (!num) return null;
  const texto = `Olá! Sou ${ped.nome} e acabei de fechar ${ped.produto} com a Place2u (pedido ${ped.codigo}). Quero começar! 🚀`;
  return `https://wa.me/${num}?text=${encodeURIComponent(texto)}`;
}

export const linkPedido = (token: string) => `${urlBase()}/pp/${token}`;
const primeiroNome = (n: string) => (n || "").trim().split(/\s+/)[0] || "tudo bem";
const dataBR = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

/* ═══════════════ Mensagens (WhatsApp) ═══════════════ */

function resumoPlano(ped: Row, cobs: Row[]): string {
  if (!cobs.length && ped.opcoes?.length) return `${ped.opcoes.length} condições para você escolher`;
  if (cobs.length === 1) return `${PP.reais(cobs[0].centavos)} à vista no Pix${ped.aceita_cartao ? " ou no cartão" : ""}`;
  if (ped.forma === "hibrido") return `${PP.reais(cobs[0].centavos)} no Pix + ${PP.reais(cobs[1].centavos)} no cartão`;
  const resto = cobs.slice(1);
  return `entrada de ${PP.reais(cobs[0].centavos)} hoje + ${resto.length}× (até ${dataBR(resto[resto.length - 1].vencimento)})`;
}
export function textoDoToque(toque: PP.Toque | "criada", ped: Row, cob: Row | null, cobs: Row[], cs?: string | null): string {
  const nome = primeiroNome(ped.nome), link = linkPedido(ped.token), de = cobs.length;
  const parte = cob && de > 1 ? `a parcela ${cob.n}/${de}` : "o pagamento";
  switch (toque) {
    case "criada": return `Olá, ${nome}! Aqui é a Place2u 💜\n\nSeu pagamento de *${ped.produto}* está pronto: *${PP.reais(ped.total_centavos)}* — ${resumoPlano(ped, cobs)}.\n\nÉ só tocar no link e escolher como pagar:\n${link}`;
    case "lembrete": return `Oi, ${nome}! Passando para lembrar: ${parte} de *${ped.produto}* (${PP.reais(cob!.centavos)}) vence em ${dataBR(cob!.vencimento)}.\n\nPix ou cartão, por aqui:\n${link}${cob!.nf_url ? `\n\nNota fiscal: ${cob!.nf_url}` : ""}`;
    case "vence_hoje": return `Bom dia, ${nome}! ${cap(parte)} de *${ped.produto}* (${PP.reais(cob!.centavos)}) vence *hoje*.\n\nLeva menos de 1 minuto:\n${link}${cob!.nf_url ? `\n\nNota fiscal: ${cob!.nf_url}` : ""}`;
    case "vencida": return `Oi, ${nome}, tudo bem? ${cap(parte)} de *${ped.produto}* (${PP.reais(cob!.centavos)}) ficou em aberto desde ${dataBR(cob!.vencimento)}. Se já pagou, pode desconsiderar 🙏\n\nPara pagar agora:\n${link}`;
    case "quitada": return `Pagamento confirmado ✓\n\nObrigado, ${nome}! Recebemos ${cob ? PP.reais(cob.pago_centavos ?? cob.centavos) : ""} de *${ped.produto}*.${ped.status === "pago" ? " Está tudo quitado. Bem-vindo(a) à Place2u 🚀" : `\n\nSuas próximas parcelas: ${link}`}${cs ? `\n\nFale com o nosso time de Sucesso do Cliente para começar:\n${cs}` : ""}`;
  }
}
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Manda o link do pedido pelo WhatsApp do cliente (não derruba a criação se o WhatsApp estiver desligado). */
export async function enviarLinkWhats(pedidoId: string): Promise<{ ok: boolean; erro: string | null }> {
  const [ped] = await sql<Row[]>`SELECT * FROM pp_pedidos WHERE id = ${pedidoId}`;
  if (!ped) throw notFound();
  if (ped.aprovacao?.status === "aguardando") return { ok: false, erro: "Aguardando a aprovação do gestor: o link vai sozinho quando aprovar." };
  if (!ped.telefone) { await sql`UPDATE pp_pedidos SET whatsapp_erro = 'sem telefone' WHERE id = ${ped.id}`; return { ok: false, erro: "Pedido sem WhatsApp do cliente." }; }
  const cobs = await sql<Row[]>`SELECT * FROM pp_cobrancas WHERE pedido_id = ${ped.id} ORDER BY n`;
  try {
    await enviarWhatsApp(ped.telefone, textoDoToque("criada", ped, null, cobs));
    await sql`UPDATE pp_pedidos SET whatsapp_em = now(), whatsapp_erro = NULL WHERE id = ${ped.id}`;
    return { ok: true, erro: null };
  } catch (e) {
    const erro = (e as Error).message.slice(0, 300);
    await sql`UPDATE pp_pedidos SET whatsapp_erro = ${erro} WHERE id = ${ped.id}`;
    return { ok: false, erro };
  }
}

/* ═══════════════ Sala (reunião ao vivo) ═══════════════ */

async function salaDoPedido(ped: Row): Promise<string | null> {
  if (!ped.evento_id) return null;
  const [ev] = await sql<{ sala: string | null }[]>`SELECT sala FROM eventos WHERE id = ${ped.evento_id}`;
  return ev?.sala ?? null;
}
export async function mostrarNaSala(pedidoId: string, abrir: boolean) {
  const [ped] = await sql<Row[]>`SELECT * FROM pp_pedidos WHERE id = ${pedidoId}`;
  if (!ped) throw notFound();
  const sala = await salaDoPedido(ped);
  if (!sala) throw new AppError(409, "Este pedido não está ligado a uma reunião com sala.");
  return { convidados: mostrarCheckoutNaSala(sala, abrir ? ped.token : null) };
}
async function avisarSala(ped: Row, status: string, msg: string) {
  const sala = await salaDoPedido(ped).catch(() => null);
  if (sala) avisarSalaPlacePay(sala, { token: ped.token, status, msg });
}

/* ═══════════════ Visão pública (checkout) ═══════════════ */

async function qrSvg(texto: string) { return QRCode.toString(texto, { type: "svg", margin: 1, errorCorrectionLevel: "M", color: { dark: "#0B0B14", light: "#FFFFFF" } }); }

export async function pedidoPorToken(token: string) {
  const [ped] = await sql<Row[]>`SELECT * FROM pp_pedidos WHERE token = ${token}`;
  if (!ped || ped.status === "cancelado") throw notFound("Link de pagamento não encontrado ou cancelado.");
  return ped;
}

/** Valor a pagar hoje: com multa/juros se a cobrança venceu e o gestor ligou os encargos (Configurações › Tarifas). */
export const valorDevido = (cfg: ConfigPP, cob: Row) => C.encargosAtraso(cob.centavos, String(cob.vencimento), todaySP(), cfg.tarifas);
/** Regras do cartão nesta cobrança: a tarifa e os juros vão para o cliente (Configurações › Tarifas), menos no portal de cursos, que tem preço fechado. */
const regrasDe = (cfg: ConfigPP, ped: Row, cob: Row | null) => PP.regrasCartaoDoPedido(cfg.cartao, ped.cartao_sem_juros_ate, { repasse: ped.origem === "portal" ? null : cfg.tarifas, soPix: cob?.meio_fixo === "pix" });
/** O pedido ainda não pode ser pago: o gestor não aprovou a entrada, ou o cliente não escolheu a modalidade. */
export function travaPagamento(ped: Row) {
  if (ped.aprovacao?.status === "aguardando") throw new AppError(409, "Seu consultor está finalizando a proposta. Já já libera o pagamento.");
  if (ped.opcoes?.length && !ped.opcao_escolhida) throw new AppError(409, "Escolha primeiro a condição de pagamento.");
}

/** A próxima cobrança em aberto (a que o cliente paga agora). */
const proxima = (cobs: Row[]) => cobs.find((c) => c.status === "pendente" || c.status === "em_analise") ?? null;

const boletoVisto = new Map<string, number>();
export async function visaoPublica(token: string) {
  const cfg = await configPP();
  const ped = await pedidoPorToken(token);
  let cobs = await sql<Row[]>`SELECT * FROM pp_cobrancas WHERE pedido_id = ${ped.id} AND status <> 'cancelado' ORDER BY n`;
  // Pix do Mercado Pago em aberto: confere o status de vez em quando (funciona mesmo sem webhook)
  const aberta = proxima(cobs);
  if (aberta?.mp_id && aberta.status === "pendente") { await consultarMP(cfg, aberta).catch(() => null); cobs = await sql<Row[]>`SELECT * FROM pp_cobrancas WHERE pedido_id = ${ped.id} AND status <> 'cancelado' ORDER BY n`; }
  // boleto: o aviso do Mercado Pago dá a baixa; aqui é só garantia, no máximo uma consulta a cada 10 min
  const bol = aberta?.status === "pendente" ? aberta.mp?.boleto?.id as string | undefined : undefined;
  if (bol && Date.now() - (boletoVisto.get(bol) ?? 0) > 600_000) {
    boletoVisto.set(bol, Date.now());
    await consultarMP(cfg, { ...aberta, mp_id: bol }).catch(() => null); cobs = await sql<Row[]>`SELECT * FROM pp_cobrancas WHERE pedido_id = ${ped.id} AND status <> 'cancelado' ORDER BY n`;
  }
  const [pedAtual] = await sql<Row[]>`SELECT * FROM pp_pedidos WHERE id = ${ped.id}`;
  const atual = proxima(cobs);
  const hoje = todaySP();
  const imagens = await sql<{ arquivo: string; titulo: string | null }[]>`
    SELECT arquivo, titulo FROM pp_imagens WHERE categoria = ${ped.categoria} ORDER BY random() LIMIT 14`;
  const extra = imagens.length < 6 ? await sql<{ arquivo: string; titulo: string | null }[]>`SELECT arquivo, titulo FROM pp_imagens WHERE categoria = 'geral' ORDER BY random() LIMIT ${14 - imagens.length}` : [];
  const regras = regrasDe(cfg, ped, atual);
  const fechamento = visaoFechamento(pedAtual, cobs.some((c) => c.status === "pago"));
  const aguardandoGestor = pedAtual.aprovacao?.status === "aguardando";
  const escolher = pedAtual.opcoes?.length && !pedAtual.opcao_escolhida
    ? (pedAtual.opcoes as Row[]).map((o) => ({ id: o.id, rotulo: o.rotulo, recomendada: !!o.recomendada, entrada_centavos: C.entradaDoPlano(o.parcelas),
        parcelas: (o.parcelas as Row[]).map((x) => ({ vencimento: x.vencimento, centavos: x.centavos, tipo: x.tipo, meio_fixo: x.meio_fixo, descricao: x.descricao })) }))
    : null;
  // não gera Pix nem cartão antes da aprovação do gestor, da escolha da condição e dos dados do contrato
  const semDados = fechamento.etapa === "aguardando_dados" || aguardandoGestor || !!escolher;
  const devido = atual ? valorDevido(cfg, atual) : null;
  const cartaoOk = cartaoPronto(cfg) && (ped.aceita_cartao || atual?.meio_fixo === "cartao");
  return {
    codigo: ped.codigo, produto: ped.produto, descricao: ped.descricao, nome: ped.nome, total_centavos: ped.total_centavos, forma: ped.forma, forma_rotulo: PP.FORMA_ROTULO[ped.forma as PP.Forma],
    status: pedAtual.status, tema: PP.temaDosCanais(ped.canais), categoria: ped.categoria, imagens: [...imagens, ...extra].map((i) => ({ url: i.arquivo, titulo: i.titulo })),
    confirmacao: ped.confirmacao, fechamento, aguardando_gestor: aguardandoGestor, escolher, cs: ped.origem !== "portal" && cobs.some((c) => c.status === "pago") ? { link: linkCS(cfg, ped), nome: cfg.cs.nome } : null,
    painel: await painelDoNovoCliente(pedAtual),
    cobrancas: cobs.map((c) => ({ codigo: c.codigo, n: c.n, tipo: c.tipo, centavos: c.centavos, vencimento: c.vencimento, status: c.status, vencida: c.status === "pendente" && c.vencimento < hoje, meio: c.meio, pago_centavos: c.pago_centavos, meio_fixo: c.meio_fixo, descricao: c.descricao })),
    atual: atual ? {
      codigo: atual.codigo, n: atual.n, de: cobs.length, centavos: devido!.total, original_centavos: atual.centavos, encargos: devido!.total > atual.centavos ? devido : null,
      vencimento: atual.vencimento, status: atual.status, meio_fixo: atual.meio_fixo, descricao: atual.descricao,
      pix: semDados || atual.meio_fixo === "cartao" ? null : await pixDaCobranca(cfg, ped, atual).catch((e) => ({ erro: (e as Error).message })),
      boleto: semDados || ped.origem === "portal" ? null : boletoNaTela(cfg, ped, atual, devido!.total),
      cartao: !semDados && cartaoOk && (atual.meio_fixo !== "pix" || cfg.tarifas.repassar_cartao) ? { public_key: cfg.mp!.public_key, sem_juros_ate: regras.semJurosAte, opcoes: PP.tabelaCartao(devido!.total, regras) } : null,
    } : null,
  };
}

/** pagou a primeira parcela: o link do painel, para já começar o onboarding. Só enquanto ele está entrando: quem já é cliente usa o link dele. */
async function painelDoNovoCliente(ped: Row): Promise<string | null> {
  if (!ped.cliente_id || ped.origem === "portal" || !["parcial", "pago"].includes(ped.status)) return null;
  const [cl] = await sql<Row[]>`SELECT token_publico FROM clientes cl WHERE id = ${ped.cliente_id} AND NOT EXISTS (SELECT 1 FROM eventos ev LEFT JOIN contratos k ON k.id = ev.contrato_id WHERE cl.id IN (ev.cliente_id, k.cliente_id) AND ev.status = 'realizado')
    AND NOT EXISTS (SELECT 1 FROM onboarding_clientes o WHERE o.cliente_id = cl.id AND (o.veterano OR o.concluido_em IS NOT NULL))`;
  return cl ? `${urlBase()}/c/${cl.token_publico}` : null;
}
const pixRecusado = new Map<string, number>();
/** Pix da cobrança: Mercado Pago (automático) se o pedido pediu e está ligado; senão BR Code na chave da Place2u. */
async function pixDaCobranca(cfg: ConfigPP, ped: Row, cobOriginal: Row): Promise<{ automatico: boolean; copia_e_cola: string; qr_svg: string; expira_em?: string | null }> {
  const cob: Row = { ...cobOriginal, centavos: valorDevido(cfg, cobOriginal).total }; // com encargos, se venceu
  if (ped.confirmacao === "mercadopago" && pixMPPronto(cfg) && (pixRecusado.get(cob.id) ?? 0) < Date.now()) try {
    const salvo = cob.mp?.pix;
    if (salvo?.qr && cob.mp_id && salvo.centavos === cob.centavos && Date.parse(salvo.expira_em) - Date.now() > 5 * 60_000)
      return { automatico: true, copia_e_cola: salvo.qr, qr_svg: await qrSvg(salvo.qr), expira_em: salvo.expira_em };
    const expira = new Date(Date.now() + 24 * 3600_000);
    const email = ped.email || cfg.mp!.email_padrao;
    if (!email) throw new AppError(409, "Para o Pix automático, informe o e-mail do cliente (ou um e-mail padrão em Configurações › PlacePay).");
    const nomes = (ped.nome as string).trim().split(/\s+/);
    const pag = await mp(cfg, "POST", "/v1/payments", {
      transaction_amount: cob.centavos / 100, payment_method_id: "pix", description: `Place2u · ${ped.produto}`.slice(0, 60), external_reference: cob.id,
      date_of_expiration: expira.toISOString().replace("Z", "-00:00"),
      payer: { email, first_name: nomes[0], last_name: nomes.slice(1).join(" ") || undefined, ...(ped.documento ? { identification: { type: ped.documento.length > 11 ? "CNPJ" : "CPF", number: ped.documento } } : {}) },
      ...(urlBase().startsWith("https") ? { notification_url: `${urlBase()}/api/public/placepay/webhook/mercadopago` } : {}),
    }, `pp-pix-${cob.id}-${cob.centavos}-${Math.floor(Date.now() / 3600_000)}`);
    const qr = pag?.point_of_interaction?.transaction_data?.qr_code as string | undefined;
    if (!qr) throw new AppError(503, "O Mercado Pago não devolveu o Pix.");
    await sql`UPDATE pp_cobrancas SET mp_id = ${String(pag.id)}, mp = mp || ${sql.json({ pix: { qr, expira_em: expira.toISOString(), centavos: cob.centavos } })} WHERE id = ${cob.id}`;
    return { automatico: true, copia_e_cola: qr, qr_svg: await qrSvg(qr), expira_em: expira.toISOString() };
  } catch (e) {
    // o Mercado Pago recusou o Pix: o cliente não fica sem pagar, cai na chave da Place2u com "Já paguei"
    if (!cfg.pix || ped.origem === "portal") throw e;
    pixRecusado.set(cob.id, Date.now() + 600_000); // a tela atualiza a cada 4 s: só tenta o Mercado Pago de novo em 10 min
    console.error("[placepay] Pix automático falhou, usando a chave:", (e as Error).message);
  }
  if (!cfg.pix) throw new AppError(409, "Chave Pix da Place2u não configurada.");
  const cc = PP.pixCopiaECola({ chave: cfg.pix.chave, tipo: cfg.pix.tipo, nome: cfg.pix.nome, cidade: cfg.pix.cidade, centavos: cob.centavos, txid: cob.codigo });
  return { automatico: false, copia_e_cola: cc, qr_svg: await qrSvg(cc) };
}

/* ═══════════════ Boleto (Mercado Pago) ═══════════════ */

const BOLETO_MIN = 400, BOLETO_MAX = 10_000_000; // limites do Mercado Pago, em centavos
interface Pagador { nome: string; documento: string; email: string; endereco: { cep: string; logradouro: string; numero: string; bairro: string; cidade: string; uf: string } }
/** pagador montado com os dados do contrato; null = falta algo e o cliente preenche */
function pagadorDoPedido(ped: Row): Pagador | null {
  const d = ped.contrato_dados as Row | null, e = d?.endereco as Row | undefined;
  const p = { nome: (d?.tem_cnpj ? d?.razao_social : d?.nome) || "", documento: so((d?.tem_cnpj ? d?.cnpj : d?.cpf) || ""), email: d?.email || ped.email || "",
    endereco: { cep: so(e?.cep ?? ""), logradouro: e?.logradouro || "", numero: String(e?.numero ?? ""), bairro: e?.bairro || "", cidade: e?.cidade || "", uf: e?.uf || "" } };
  return p.nome && p.email && [11, 14].includes(p.documento.length) && p.endereco.cep.length === 8 && Object.values(p.endereco).every(Boolean) ? p : null;
}
const so = (v: unknown) => String(v ?? "").replace(/\D/g, "");
const boletoVale = (b: Row | undefined, total: number) => !!b?.link && b.centavos === total && b.vence >= todaySP();
function boletoNaTela(cfg: ConfigPP, ped: Row, cob: Row, total: number) {
  if (!cartaoPronto(cfg) || total < BOLETO_MIN || total > BOLETO_MAX) return null;
  const b = cob.mp?.boleto as Row | undefined;
  return { precisa_dados: !pagadorDoPedido(ped), gerado: boletoVale(b, total) ? { link: b!.link as string, linha: (b!.linha ?? null) as string | null, vence: b!.vence as string } : null };
}
/** Emite (ou devolve o que ainda vale) o boleto da parcela em aberto, com multa e juros se venceu. A baixa chega pelo aviso do Mercado Pago. */
export async function gerarBoleto(token: string, b: { codigo: string; pagador?: Pagador | null }) {
  const cfg = await configPP();
  const ped = await pedidoPorToken(token);
  travaPagamento(ped); exigirDadosAntesDePagar(ped);
  const [cob] = await sql<Row[]>`SELECT * FROM pp_cobrancas WHERE pedido_id = ${ped.id} AND codigo = ${b.codigo}`;
  if (!cob || cob.status !== "pendente") throw new AppError(409, "Esta cobrança já foi paga ou não existe.");
  const total = valorDevido(cfg, cob).total;
  const tela = ped.origem === "portal" ? null : boletoNaTela(cfg, ped, cob, total);
  if (!tela) throw new AppError(409, "Boleto indisponível para esta cobrança. Use o Pix ou o cartão.");
  if (tela.gerado) return tela.gerado;
  const p = b.pagador ? { ...b.pagador, documento: so(b.pagador.documento), endereco: { ...b.pagador.endereco, cep: so(b.pagador.endereco.cep) } } : pagadorDoPedido(ped);
  if (!p) throw new AppError(422, "Preencha os dados do pagador para gerar o boleto.");
  if (!PF.cpfValido(p.documento) && !PF.cnpjValido(p.documento)) throw new AppError(422, "Confira o CPF ou CNPJ.");
  if (p.endereco.cep.length !== 8) throw new AppError(422, "Confira o CEP.");
  const tent = Number(cob.mp?.boletos ?? 0);
  if (tent >= 6) throw new AppError(429, "Muitos boletos gerados para esta parcela. Use o Pix ou fale com o financeiro.");
  // vence no dia da parcela; vencida ou em cima da hora, 3 dias para pagar. O Mercado Pago aceita no máximo 30 dias
  const dia = (n: number) => new Date(Date.parse(`${todaySP()}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
  const vence = [[String(cob.vencimento), dia(3)].sort()[1], dia(28)].sort()[0];
  const nomes = p.nome.trim().split(/\s+/), pj = p.documento.length > 11;
  const pag = await mp(cfg, "POST", "/v1/payments", {
    transaction_amount: total / 100, payment_method_id: "bolbradesco", description: `Place2u · ${ped.produto}`.slice(0, 60), external_reference: cob.id, date_of_expiration: `${vence}T23:59:59.000-03:00`,
    payer: { email: p.email, first_name: pj ? p.nome.slice(0, 60) : nomes[0], last_name: pj ? "" : nomes.slice(1).join(" ") || nomes[0], identification: { type: pj ? "CNPJ" : "CPF", number: p.documento },
      address: { zip_code: p.endereco.cep, street_name: p.endereco.logradouro, street_number: p.endereco.numero, neighborhood: p.endereco.bairro, city: p.endereco.cidade, federal_unit: p.endereco.uf.toUpperCase() } },
    ...(urlBase().startsWith("https") ? { notification_url: `${urlBase()}/api/public/placepay/webhook/mercadopago` } : {}),
  }, `pp-bol-${cob.id}-${total}-${vence}-${tent + 1}`);
  const link = pag?.transaction_details?.external_resource_url as string | undefined;
  if (!link) throw new AppError(503, "O Mercado Pago não devolveu o boleto. Tente de novo em instantes ou use o Pix.");
  const boleto = { id: String(pag.id), link, linha: (pag.transaction_details?.digitable_line ?? pag.barcode?.content ?? null) as string | null, vence, centavos: total };
  await sql`UPDATE pp_cobrancas SET mp = mp || ${sql.json({ boleto, boletos: tent + 1 })} WHERE id = ${cob.id}`;
  return { link, linha: boleto.linha, vence };
}

/* ═══════════════ Pagamentos ═══════════════ */

/** Marca a cobrança como paga (idempotente), para a régua dela, atualiza o pedido e avisa sala + WhatsApp. */
export async function marcarPago(cobId: string, o: { meio: "pix_chave" | "pix_mp" | "cartao_mp" | "boleto_mp"; centavos?: number; parcelas?: number; por?: string | null; mpId?: string | null }) {
  const r = await sql.begin(async (tx) => {
    const [cob] = await tx<Row[]>`SELECT * FROM pp_cobrancas WHERE id = ${cobId} FOR UPDATE`;
    if (!cob) throw notFound();
    if (cob.status === "pago") return { ja: true, cob };
    if (cob.status === "cancelado") throw new AppError(409, "Cobrança cancelada.");
    const [atual] = await tx<Row[]>`UPDATE pp_cobrancas SET status = 'pago', pago_em = now(), pago_centavos = ${o.centavos ?? cob.centavos}, meio = ${o.meio},
        parcelas_cartao = ${o.parcelas ?? null}, baixa_por = ${o.por ?? null}, mp_id = COALESCE(${o.mpId ?? null}, mp_id) WHERE id = ${cobId} RETURNING *`;
    await tx`UPDATE pp_regua SET status = 'cancelado' WHERE cobranca_id = ${cobId} AND status = 'agendado'`;
    const [{ abertas, pagas }] = await tx<{ abertas: number; pagas: number }[]>`SELECT count(*) FILTER (WHERE status IN ('pendente','em_analise'))::int AS abertas, count(*) FILTER (WHERE status = 'pago')::int AS pagas FROM pp_cobrancas WHERE pedido_id = ${cob.pedido_id}`;
    await tx`UPDATE pp_pedidos SET status = ${abertas === 0 ? "pago" : pagas > 0 ? "parcial" : "aberto"}, atualizado_em = now() WHERE id = ${cob.pedido_id}`;
    return { ja: false, cob: atual };
  });
  if (!r.ja) void depoisDePago(r.cob).catch((e) => console.error("[placepay] pós-pagamento:", (e as Error).message));
  return r;
}
async function depoisDePago(cob: Row) {
  // pagou de outro jeito com um boleto ainda em aberto: cancela o boleto, para ninguém pagar duas vezes
  if (cob.mp?.boleto?.id && cob.meio !== "boleto_mp") await mp(await configPP(), "PUT", `/v1/payments/${cob.mp.boleto.id}`, { status: "cancelled" }).catch((e) => console.error("[placepay] cancelar boleto:", (e as Error).message));
  // compra no portal de cursos: sem contrato, sem mensagem de boas-vindas; a tela do aluno libera sozinha
  const [portal] = await sql<Row[]>`SELECT id FROM pp_pedidos WHERE id = ${cob.pedido_id} AND origem = 'portal'`;
  if (portal) return (await import("./portal-cursos.service.ts")).aoPagarPortal(portal.id);
  // fechamento: a 1ª baixa abre o contrato (CRM → Autentique) e a conta a receber (Conta Azul); cada baixa vira baixa lá
  await aoPagarCobranca(cob).catch((e) => console.error("[placepay] fechamento:", (e as Error).message));
  const [ped] = await sql<Row[]>`SELECT * FROM pp_pedidos WHERE id = ${cob.pedido_id}`;
  const cobs = await sql<Row[]>`SELECT * FROM pp_cobrancas WHERE pedido_id = ${ped.id} ORDER BY n`;
  await avisarSala(ped, ped.status === "pago" ? "pago" : "parcial", `Pagamento aprovado ✓ ${PP.reais(cob.pago_centavos ?? cob.centavos)}${ped.status === "pago" ? " — pedido quitado" : ""}`);
  if (ped.telefone) await enviarAutomatico(ped.telefone, textoDoToque("quitada", ped, cob, cobs, cob.n === 1 || ped.status === "pago" ? linkCS(await configPP(), ped) : null)).catch(() => null);
}

/** Cliente clicou "Já paguei" (Pix na chave): vira "em análise" e avisa o vendedor na sala. */
export async function informarPago(token: string, codigo: string) {
  const ped = await pedidoPorToken(token);
  travaPagamento(ped);
  exigirDadosAntesDePagar(ped);
  const [cob] = await sql<Row[]>`UPDATE pp_cobrancas SET status = 'em_analise', informado_em = now() WHERE pedido_id = ${ped.id} AND codigo = ${codigo} AND status = 'pendente' RETURNING *`;
  if (cob) await avisarSala(ped, "em_analise", `${primeiroNome(ped.nome)} avisou que pagou ${PP.reais(cob.centavos)} no Pix — confira no banco e clique em "Recebi".`);
  return { ok: true };
}

/** Cartão: o navegador tokenizou no Brick; aqui cobramos o valor que o SERVIDOR calculou para n×. */
export async function pagarNoCartao(token: string, b: { codigo: string; n: number; card_token: string; payment_method_id: string; issuer_id?: string | number | null; email: string; doc_tipo?: string | null; doc_numero?: string | null }) {
  const cfg = await configPP();
  if (!cartaoPronto(cfg)) throw new AppError(409, "Cartão indisponível no momento.");
  const ped = await pedidoPorToken(token);
  travaPagamento(ped);
  exigirDadosAntesDePagar(ped);
  const [cob] = await sql<Row[]>`SELECT * FROM pp_cobrancas WHERE pedido_id = ${ped.id} AND codigo = ${b.codigo}`;
  if (!cob || cob.status === "pago" || cob.status === "cancelado") throw new AppError(409, "Esta cobrança já foi paga ou não existe.");
  if (!ped.aceita_cartao && cob.meio_fixo !== "cartao") throw new AppError(409, "Este pedido é só no Pix.");
  if (cob.meio_fixo === "pix" && !cfg.tarifas.repassar_cartao) throw new AppError(409, "Esta parte é no Pix.");
  const tent = Number(cob.mp?.tentativas ?? 0);
  if (tent >= 6) throw new AppError(429, "Muitas tentativas no cartão. Fale com o seu consultor.");
  const c = PP.cartaoEmN(valorDevido(cfg, cob).total, b.n, regrasDe(cfg, ped, cob));
  await sql`UPDATE pp_cobrancas SET mp = mp || ${sql.json({ tentativas: tent + 1, cartao: { n: c.n, total: c.totalCent } })} WHERE id = ${cob.id}`;
  const pag = await mp(cfg, "POST", "/v1/payments", {
    transaction_amount: c.totalCent / 100, token: b.card_token, installments: c.n, payment_method_id: b.payment_method_id, ...(b.issuer_id ? { issuer_id: Number(b.issuer_id) } : {}),
    description: `Place2u · ${ped.produto}`.slice(0, 60), external_reference: cob.id, statement_descriptor: "PLACE2U",
    payer: { email: b.email, ...(b.doc_numero ? { identification: { type: b.doc_tipo || "CPF", number: String(b.doc_numero).replace(/\D/g, "") } } : {}) },
    ...(urlBase().startsWith("https") ? { notification_url: `${urlBase()}/api/public/placepay/webhook/mercadopago` } : {}),
  }, `pp-card-${cob.id}-${tent + 1}`);
  await sql`UPDATE pp_cobrancas SET mp_id = ${String(pag.id)} WHERE id = ${cob.id}`;
  if (pag.status === "approved") { await marcarPago(cob.id, { meio: "cartao_mp", centavos: c.totalCent, parcelas: c.n, mpId: String(pag.id) }); return { status: "aprovado" as const }; }
  if (pag.status === "in_process" || pag.status === "pending") return { status: "em_analise" as const, msg: "O banco está analisando o pagamento. Avisamos assim que aprovar." };
  return { status: "recusado" as const, msg: MOTIVO[pag.status_detail as string] ?? "O cartão foi recusado. Tente outro cartão ou pague no Pix." };
}
const MOTIVO: Record<string, string> = {
  cc_rejected_insufficient_amount: "Saldo/limite insuficiente. Tente outro cartão ou o Pix.",
  cc_rejected_bad_filled_security_code: "Código de segurança incorreto.",
  cc_rejected_bad_filled_date: "Data de validade incorreta.",
  cc_rejected_bad_filled_other: "Confira os dados do cartão.",
  cc_rejected_call_for_authorize: "O banco pediu autorização: ligue para o seu banco e tente de novo.",
  cc_rejected_high_risk: "Pagamento recusado pela análise de segurança. Tente o Pix.",
};

/** Consulta o pagamento no Mercado Pago e dá baixa se aprovado (confere referência e valor). */
export async function consultarMP(cfg: ConfigPP, cob: Row) {
  if (!cob.mp_id || !mpPronto(cfg)) return null;
  const pag = await mp(cfg, "GET", `/v1/payments/${cob.mp_id}`);
  return aplicarPagamentoMP(pag);
}
async function aplicarPagamentoMP(pag: Row) {
  if (pag?.status !== "approved") return { status: pag?.status ?? "?" };
  const [cob] = await sql<Row[]>`SELECT * FROM pp_cobrancas WHERE id::text = ${String(pag.external_reference ?? "")}`;
  if (!cob) return { status: "sem_cobranca" };
  const meio = pag.payment_method_id === "pix" ? "pix_mp" as const : pag.payment_type_id === "ticket" ? "boleto_mp" as const : "cartao_mp" as const;
  const esperado = meio !== "cartao_mp" ? cob.centavos : Number(cob.mp?.cartao?.total ?? cob.centavos);
  const pago = Math.round(Number(pag.transaction_amount) * 100);
  if (pago < esperado) { console.error(`[placepay] valor menor que o esperado na cobrança ${cob.codigo}: ${pago} < ${esperado}`); return { status: "valor_menor" }; }
  await marcarPago(cob.id, { meio, centavos: pago, parcelas: pag.installments ?? null, mpId: String(pag.id) });
  return { status: "approved" };
}

/** Webhook do Mercado Pago: valida a assinatura (se o segredo estiver configurado) e SEMPRE reconsulta o pagamento na API. */
export async function webhookMP(o: { dataId: string | null; xSignature: string | null; xRequestId: string | null }) {
  const cfg = await configPP();
  if (!mpPronto(cfg) || !o.dataId || !/^\d+$/.test(o.dataId)) return { ok: true, ignorado: true };
  if (cfg.mp!.webhook_secret) {
    const partes = Object.fromEntries((o.xSignature ?? "").split(",").map((p) => p.split("=").map((s) => s.trim())));
    const manifesto = `id:${o.dataId.toLowerCase()};request-id:${o.xRequestId ?? ""};ts:${partes.ts ?? ""};`;
    const esperado = createHmac("sha256", cfg.mp!.webhook_secret).update(manifesto).digest("hex");
    const ok = typeof partes.v1 === "string" && partes.v1.length === esperado.length && timingSafeEqual(Buffer.from(partes.v1), Buffer.from(esperado));
    if (!ok) throw new AppError(401, "assinatura inválida");
  }
  const pag = await mp(cfg, "GET", `/v1/payments/${o.dataId}`);
  return { ok: true, ...(await aplicarPagamentoMP(pag)) };
}

/* ═══════════════ Régua (job) ═══════════════ */

/** A cada 10 min: toques de hoje (a partir das 9h de São Paulo) das cobranças ainda em aberto. */
export async function rodadaPlacePay() {
  const horaSP = Number(new Intl.DateTimeFormat("en-US", { timeZone: "America/Sao_Paulo", hour: "numeric", hour12: false }).format(new Date()));
  if (horaSP < 9 || horaSP >= 20) return;
  const fila = await sql<Row[]>`SELECT r.id, r.toque, c.id AS cob_id, c.pedido_id FROM pp_regua r JOIN pp_cobrancas c ON c.id = r.cobranca_id JOIN pp_pedidos p ON p.id = c.pedido_id
    WHERE r.status = 'agendado' AND r.dia <= ${todaySP()} AND c.status IN ('pendente','em_analise') AND p.status <> 'cancelado'
      AND coalesce(p.aprovacao->>'status', '') <> 'aguardando' ORDER BY r.dia LIMIT 30`;
  for (const f of fila) {
    const [ped] = await sql<Row[]>`SELECT * FROM pp_pedidos WHERE id = ${f.pedido_id}`;
    const cobs = await sql<Row[]>`SELECT * FROM pp_cobrancas WHERE pedido_id = ${ped.id} ORDER BY n`;
    const cob = cobs.find((c) => c.id === f.cob_id)!;
    if (!ped.telefone) { await sql`UPDATE pp_regua SET status = 'erro', erro = 'sem telefone' WHERE id = ${f.id}`; continue; }
    try {
      await enviarAutomatico(ped.telefone, textoDoToque(f.toque, ped, cob, cobs));
      await sql`UPDATE pp_regua SET status = 'enviado', enviado_em = now() WHERE id = ${f.id}`;
    } catch (e) {
      const erro = (e as Error).message;
      if (/desligado|sem sessão/.test(erro)) return; // WhatsApp fora: tenta na próxima rodada
      await sql`UPDATE pp_regua SET status = 'erro', erro = ${erro.slice(0, 300)} WHERE id = ${f.id}`;
    }
  }
}

