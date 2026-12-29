/**
 * Gerenciador de cobranças do PlacePay (regras em packages/domain/src/cobranca.ts):
 *  - aprovação da entrada pelo gestor no WhatsApp (1º aprovador; sem resposta em N min, o próximo; vale a 1ª resposta);
 *  - escolha da modalidade pelo cliente no checkout (as cobranças nascem nessa hora);
 *  - extrato: todas as cobranças com situação, encargos, taxa do meio, líquido, régua e recebível do consultor;
 *  - ações: reenviar, mudar vencimento/valor, cancelar uma cobrança;
 *  - liberação progressiva dos encontros pelo valor pago.
 */
import { cobranca as C, placepay as PP, todaySP } from "@place2u/domain";
import { sql } from "../db.ts";
import { urlBase } from "../plataforma/consultorias.service.ts";
import { AppError, notFound } from "../lib/http.ts";
import { enviarWhatsApp } from "./whatsapp.service.ts";
import { telefoneWhats } from "./avisos.service.ts";
import { avisarSalaPlacePay } from "./sala-sinal.ts";
import { configPP, enviarLinkWhats, gravarCobrancas, linkPedido, mostrarNaSala, textoDoToque, type ConfigPP } from "./placepay.service.ts";

type Row = Record<string, any>;
const dataBR = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

/* ═══════════════ Aprovação da entrada (gestor) ═══════════════ */

function textoAprovacao(ped: Row, cfg: ConfigPP, vendedor: string | null): string {
  const a = ped.aprovacao;
  const planos = ped.opcoes?.length
    ? (ped.opcoes as Row[]).map((o) => `• ${o.rotulo}: entrada ${PP.reais(C.entradaDoPlano(o.parcelas))} + ${o.parcelas.length - o.parcelas.filter((x: Row) => x.tipo === "entrada").length} pagamentos até ${dataBR(o.parcelas.at(-1).vencimento)}`).join("\n")
    : `• Entrada ${PP.reais(a.entrada_centavos)}`;
  return `🔔 *Aprovação de entrada — PlacePay*\n\nCliente: *${ped.nome}*\nProduto: ${ped.produto} · total *${PP.reais(ped.total_centavos)}*\n${planos}\n${(a.motivos ?? []).map((m: string) => `⚠️ ${m}`).join("\n")}${vendedor ? `\nCloser: ${vendedor}` : ""}\n\nResponda *SIM ${a.codigo}* para liberar o link ou *NÃO ${a.codigo}* para o closer renegociar.${cfg.aprovacao.aprovadores.length > 1 ? `\n(Sem resposta em ${cfg.aprovacao.espera_min} min, vai para o próximo aprovador.)` : ""}`;
}

/** Manda para o próximo aprovador que ainda não recebeu. Devolve se mandou. */
async function enviarAoProximo(ped: Row, cfg: ConfigPP): Promise<boolean> {
  const enviados: Row[] = ped.aprovacao.enviados ?? [];
  const prox = cfg.aprovacao.aprovadores.find((a) => !enviados.some((e) => e.whatsapp === telefoneWhats(a.whatsapp)));
  if (!prox) return false;
  const [v] = ped.vendedor_id ? await sql<{ nome: string }[]>`SELECT nome FROM especialistas WHERE id = ${ped.vendedor_id}` : [];
  const fone = telefoneWhats(prox.whatsapp)!;
  let erro: string | null = null;
  await enviarWhatsApp(fone, textoAprovacao(ped, cfg, v?.nome ?? null)).catch((e) => { erro = (e as Error).message.slice(0, 200); });
  const novo = [...enviados, { nome: prox.nome, whatsapp: fone, em: new Date().toISOString(), erro }];
  await sql`UPDATE pp_pedidos SET aprovacao = aprovacao || ${sql.json({ enviados: novo })} WHERE id = ${ped.id}`;
  ped.aprovacao.enviados = novo;
  return true;
}

/** Pedido criado precisando de aprovação: guarda o que fazer depois (mostrar/WhatsApp) e chama o 1º aprovador. */
export async function iniciarAprovacao(pedidoId: string, depois: { mostrar: boolean; whatsapp: boolean }) {
  const cfg = await configPP();
  await sql`UPDATE pp_pedidos SET aprovacao = aprovacao || ${sql.json({ depois })} WHERE id = ${pedidoId}`;
  const [ped] = await sql<Row[]>`SELECT * FROM pp_pedidos WHERE id = ${pedidoId}`;
  if (!cfg.aprovacao.aprovadores.length) return { enviado: false, aviso: "Nenhum aprovador com WhatsApp em Configurações › PlacePay › Aprovação. Um gestor pode aprovar pelo painel." };
  await enviarAoProximo(ped, cfg);
  return { enviado: true, aviso: null };
}

/** Job (a cada 30 s): sem resposta no tempo, passa para o próximo aprovador. */
export async function rodadaAprovacoes() {
  const cfg = await configPP();
  const pend = await sql<Row[]>`SELECT * FROM pp_pedidos WHERE aprovacao->>'status' = 'aguardando' AND status <> 'cancelado' ORDER BY criado_em LIMIT 30`;
  for (const ped of pend) {
    const env: Row[] = ped.aprovacao.enviados ?? [];
    const ultimo = env.at(-1);
    if (!ultimo) { if (cfg.aprovacao.aprovadores.length) await enviarAoProximo(ped, cfg); continue; }
    if (Date.now() - Date.parse(ultimo.em) >= cfg.aprovacao.espera_min * 60_000 || ultimo.erro) await enviarAoProximo(ped, cfg);
  }
}

/** Decide (WhatsApp ou painel). Aprovado → segue o que o closer pediu (tela/WhatsApp do cliente). Recusado → cancela o pedido. */
export async function decidirAprovacao(pedidoId: string, decisao: "aprovado" | "recusado", por: string) {
  const [ped] = await sql<Row[]>`UPDATE pp_pedidos SET aprovacao = aprovacao || ${sql.json({ status: decisao, decidido_por: por, decidido_em: new Date().toISOString() })},
      status = CASE WHEN ${decisao} = 'recusado' THEN 'cancelado' ELSE status END, atualizado_em = now()
    WHERE id = ${pedidoId} AND aprovacao->>'status' = 'aguardando' RETURNING *`;
  if (!ped) return null; // já decidido por outro
  if (decisao === "recusado") await sql`UPDATE pp_cobrancas SET status = 'cancelado' WHERE pedido_id = ${ped.id} AND status = 'pendente'`;
  const sala = ped.evento_id ? (await sql<{ sala: string | null }[]>`SELECT sala FROM eventos WHERE id = ${ped.evento_id}`)[0]?.sala : null;
  if (sala) avisarSalaPlacePay(sala, { token: ped.token, status: decisao === "aprovado" ? "aprovado_gestor" : "recusado_gestor", msg: decisao === "aprovado" ? `${por} aprovou a entrada ✓ — link liberado` : `${por} recusou a entrada. Renegocie e gere uma nova oferta.` });
  if (decisao === "aprovado") {
    const d = ped.aprovacao.depois ?? {};
    if (d.mostrar && ped.evento_id) await mostrarNaSala(ped.id, true).catch(() => null);
    if (d.whatsapp) await enviarLinkWhats(ped.id).catch(() => null);
  }
  // quem recebeu e não respondeu fica sabendo
  for (const e of (ped.aprovacao.enviados ?? []) as Row[]) if (e.nome !== por) await enviarWhatsApp(e.whatsapp, `ℹ️ Entrada de *${ped.nome}* (${ped.produto}) já foi ${decisao} por ${por}.`).catch(() => null);
  return ped;
}

/** Resposta no WhatsApp de um aprovador ("SIM 4821"). Devolve o texto de resposta, ou null se não for com a gente. */
export async function respostaDeAprovador(telefone: string, texto: string): Promise<string | null> {
  const r = C.lerRespostaAprovacao(texto);
  if (!r) return null;
  const cfg = await configPP();
  const fone = telefoneWhats(telefone) ?? telefone;
  const aprovador = cfg.aprovacao.aprovadores.find((a) => telefoneWhats(a.whatsapp) === fone);
  if (!aprovador) return null;
  const pend = await sql<Row[]>`SELECT * FROM pp_pedidos WHERE aprovacao->>'status' = 'aguardando' AND status <> 'cancelado'
    AND (${r.codigo}::text IS NULL OR aprovacao->>'codigo' = ${r.codigo}) ORDER BY criado_em DESC`;
  if (!pend.length) return r.codigo ? `Não achei aprovação pendente com o código ${r.codigo} (talvez já tenha sido decidida).` : null;
  if (pend.length > 1) return `Tem ${pend.length} aprovações pendentes. Responda com o código: ${pend.map((p) => `${p.nome} → *${p.aprovacao.codigo}*`).join(", ")}.`;
  const ped = await decidirAprovacao(pend[0].id, r.decisao, aprovador.nome);
  if (!ped) return "Essa já tinha sido decidida.";
  return r.decisao === "aprovado" ? `✅ Aprovado. O link de ${ped.nome} foi liberado para o closer.` : `❌ Recusado. O closer vai renegociar com ${ped.nome}.`;
}

/* ═══════════════ Modalidade escolhida pelo cliente ═══════════════ */

export async function escolherModalidade(token: string, opcaoId: string) {
  const cfg = await configPP();
  return sql.begin(async (tx) => {
    const [ped] = await tx<Row[]>`SELECT * FROM pp_pedidos WHERE token = ${token} FOR UPDATE`;
    if (!ped || ped.status === "cancelado") throw notFound("Link de pagamento não encontrado ou cancelado.");
    if (ped.aprovacao?.status === "aguardando") throw new AppError(409, "Seu consultor está finalizando a proposta. Já já libera.");
    if (ped.opcao_escolhida) return { ok: true, ja: true };
    const op = (ped.opcoes ?? []).find((o: Row) => o.id === opcaoId);
    if (!op) throw new AppError(422, "Modalidade inválida.");
    // recalcula a partir de hoje (o link pode ter sido aberto outro dia): mantém as datas montadas, que não podem ter passado
    const hoje = todaySP();
    const pl = C.planoPersonalizado({ blocos: op.blocos, totalCent: ped.total_centavos, hoje: op.parcelas[0].vencimento < hoje ? op.parcelas[0].vencimento : hoje });
    if ("erro" in pl) throw new AppError(409, `Essa condição expirou (${pl.erro}). Fale com o seu consultor.`);
    const parcelas = pl.map((x) => (x.vencimento < hoje ? { ...x, vencimento: hoje } : x));
    await gravarCobrancas(tx, ped, parcelas, cfg);
    await tx`UPDATE pp_pedidos SET opcao_escolhida = ${op.id}, data_limite = ${parcelas.at(-1)!.vencimento}, atualizado_em = now() WHERE id = ${ped.id}`;
    return { ok: true, ja: false };
  });
}

/* ═══════════════ Extrato ═══════════════ */

export interface FiltroExtrato { semPortal?: boolean; situacao?: string | null; de?: string | null; ate?: string | null; q?: string | null; pedido?: string | null; cliente?: string | null; campo?: "vencimento" | "pago_em"; criadoPor?: string | null }

export async function extrato(f: FiltroExtrato) {
  const cfg = await configPP();
  const hoje = todaySP();
  const campo = f.campo === "pago_em" ? sql`(c.pago_em AT TIME ZONE 'America/Sao_Paulo')::date` : sql`c.vencimento`;
  const q = f.q?.trim() ? `%${f.q.trim()}%` : null;
  const qDig = f.q?.replace(/\D/g, "") || null;
  const linhas = await sql<Row[]>`
    SELECT c.id, c.pedido_id, c.n, c.codigo, c.tipo, c.meio_fixo, c.centavos, c.vencimento::text, c.status, c.pago_em, c.pago_centavos, c.meio, c.parcelas_cartao, c.descricao, c.informado_em, c.nf_url,
      p.codigo AS pedido_codigo, p.nome, p.produto, p.telefone, p.documento, p.cliente_id, p.forma, p.status AS pedido_status, p.consultor_pct, p.token, p.total_centavos,
      (SELECT count(*)::int FROM pp_cobrancas x WHERE x.pedido_id = p.id AND x.status <> 'cancelado') AS de,
      (SELECT json_build_object('toque', r.toque, 'em', r.enviado_em) FROM pp_regua r WHERE r.cobranca_id = c.id AND r.status = 'enviado' ORDER BY r.enviado_em DESC LIMIT 1) AS ultimo_toque,
      (SELECT json_build_object('toque', r.toque, 'dia', r.dia) FROM pp_regua r WHERE r.cobranca_id = c.id AND r.status = 'agendado' ORDER BY r.dia LIMIT 1) AS proximo_toque
    FROM pp_cobrancas c JOIN pp_pedidos p ON p.id = c.pedido_id
    WHERE (${f.de ?? null}::date IS NULL OR ${campo} >= ${f.de ?? null}::date) AND (${f.ate ?? null}::date IS NULL OR ${campo} <= ${f.ate ?? null}::date)
      AND (${f.pedido ?? null}::uuid IS NULL OR p.id = ${f.pedido ?? null}::uuid)
      AND (${f.criadoPor ?? null}::uuid IS NULL OR p.criado_por = ${f.criadoPor ?? null}::uuid)
      AND (${f.cliente ?? null}::text IS NULL OR coalesce(p.cliente_id::text, nullif(p.documento,''), p.telefone, p.nome) = ${f.cliente ?? null})
      AND (${q}::text IS NULL OR p.nome ILIKE ${q} OR p.produto ILIKE ${q} OR c.codigo ILIKE ${q} OR p.codigo ILIKE ${q} OR (${qDig}::text IS NOT NULL AND length(${qDig}) >= 4 AND (p.documento LIKE '%' || ${qDig} || '%' OR p.telefone LIKE '%' || ${qDig} || '%')))
      AND (p.origem IS NULL OR NOT ${!!f.semPortal})
    ORDER BY ${campo} DESC NULLS LAST, c.n LIMIT 1000`;
  const itens = linhas.map(({ token, ...c }) => {
    const situacao = C.situacaoCobranca(c.status, c.vencimento, hoje);
    const enc = situacao === "vencida" ? C.encargosAtraso(c.centavos, c.vencimento, hoje, cfg.tarifas) : null;
    const bruto = c.status === "pago" ? (c.pago_centavos ?? c.centavos) : c.centavos;
    const taxa = c.status === "pago" ? C.taxaDoMeio(bruto, c.meio, c.parcelas_cartao, cfg.tarifas) : 0;
    const rec = c.status === "pago" ? C.recebivelConsultor(bruto, Number(c.consultor_pct ?? cfg.tarifas.consultor_pct)) : null;
    return { ...c, link: linkPedido(token), situacao, encargos: enc, taxa_centavos: taxa, liquido_centavos: c.status === "pago" ? bruto - taxa : null, consultor_centavos: rec?.consultor ?? null,
      cliente_chave: c.cliente_id ?? (c.documento || c.telefone || c.nome) };
  });
  const filtrados = f.situacao ? itens.filter((x) => f.situacao!.split(",").includes(x.situacao)) : itens;
  const soma = (s: string[], k: (x: Row) => number = (x) => x.centavos) => itens.filter((x) => s.includes(x.situacao)).reduce((t, x) => t + k(x), 0);
  return {
    itens: filtrados,
    resumo: {
      recebido: soma(["paga"], (x) => x.pago_centavos ?? x.centavos), taxas: soma(["paga"], (x) => x.taxa_centavos), liquido: soma(["paga"], (x) => x.liquido_centavos ?? 0),
      consultor: soma(["paga"], (x) => x.consultor_centavos ?? 0), a_receber: soma(["a_vencer", "vence_hoje", "em_analise"]), vencido: soma(["vencida"]),
      vence_hoje: soma(["vence_hoje"]), em_analise: soma(["em_analise"]),
      qtd: Object.fromEntries(["paga", "a_vencer", "vence_hoje", "vencida", "em_analise", "cancelada"].map((s) => [s, itens.filter((x) => x.situacao === s).length])),
    },
  };
}

/** Clientes com cobrança: saldo, atraso e liberação dos encontros (por pedido). */
const so = (x: unknown) => String(x ?? "").replace(/\D/g, "");
/**
 * Carteira por CLIENTE (não por pedido): o mesmo cadastro, CPF/CNPJ ou WhatsApp = um cliente só, com todos os pedidos dentro.
 * Pedido sem cobrança ainda (esperando o gestor aprovar ou o cliente escolher a modalidade) aparece, mas fora dos totais.
 */
export async function clientesComCobranca(criadoPor: string | null = null, semPortal = false) {
  const cfg = await configPP();
  const hoje = todaySP();
  const peds = await sql<Row[]>`SELECT p.id, p.codigo, p.token, p.nome, p.produto, p.total_centavos, p.status, p.encontros, p.consultor_pct, p.cliente_id, p.documento, p.telefone, p.criado_em, p.aprovacao->>'status' AS aprovacao, cl.id AS cliente_casado,
      p.opcoes IS NOT NULL AND p.opcao_escolhida IS NULL AS escolhendo, cl.nome AS cliente_nome, cl.empresa AS cliente_empresa, cl.token_publico,
      count(c.id) FILTER (WHERE c.status <> 'cancelado')::int AS n_cobrancas,
      coalesce(sum(c.pago_centavos) FILTER (WHERE c.status = 'pago'), 0)::int AS pago,
      coalesce(sum(c.centavos) FILTER (WHERE c.status IN ('pendente','em_analise')), 0)::int AS aberto,
      coalesce(sum(c.centavos) FILTER (WHERE c.status = 'pendente' AND c.vencimento < ${hoje}::date), 0)::int AS vencido,
      min(c.vencimento) FILTER (WHERE c.status IN ('pendente','em_analise'))::text AS proximo
    FROM pp_pedidos p LEFT JOIN pp_cobrancas c ON c.pedido_id = p.id
      -- pedido sem cadastro: casa com o cliente pelo WhatsApp (11 últimos dígitos)
      LEFT JOIN clientes cl ON cl.id = coalesce(p.cliente_id, (SELECT x.id FROM clientes x WHERE length(regexp_replace(coalesce(p.telefone,''), '\D', '', 'g')) >= 10
        AND right(regexp_replace(coalesce(x.telefone,''), '\D', '', 'g'), 11) = right(regexp_replace(p.telefone, '\D', '', 'g'), 11) LIMIT 1))
    WHERE p.status <> 'cancelado' AND (p.origem IS NULL OR NOT ${semPortal}) AND (${criadoPor}::uuid IS NULL OR p.criado_por = ${criadoPor}::uuid)
    GROUP BY p.id, cl.id ORDER BY p.criado_em DESC LIMIT 1000`;
  // 1ª passada: documento/WhatsApp de quem tem cadastro → o cadastro (assim o pedido avulso da mesma pessoa cai no mesmo cliente)
  const doCadastro = new Map<string, string>();
  for (const p of peds) p.cliente_id ??= p.cliente_casado;
  for (const p of peds) if (p.cliente_id) { if (so(p.documento).length >= 11) doCadastro.set(`d${so(p.documento)}`, p.cliente_id); if (so(p.telefone).length >= 10) doCadastro.set(`t${so(p.telefone).slice(-11)}`, p.cliente_id); }
  const chaveDe = (p: Row) => {
    const d = so(p.documento), t = so(p.telefone).slice(-11);
    // || e não ??: sem documento a conta dava "false", e todo mundo sem cadastro virava um cliente só
    return p.cliente_id || (d.length >= 11 && doCadastro.get(`d${d}`)) || (t.length >= 10 && doCadastro.get(`t${t}`)) || (d.length >= 11 ? `d${d}` : t.length >= 10 ? `t${t}` : `n${String(p.nome).trim().toLowerCase()}`);
  };
  const grupos = new Map<string, Row[]>();
  for (const p of peds) { const k = chaveDe(p); grupos.set(k, [...(grupos.get(k) ?? []), p]); }
  return [...grupos.entries()].map(([chave, ps]) => {
    const pedidos = ps.map((p) => {
      const pagoBruto = Math.min(p.pago, p.total_centavos); // juros do cartão não liberam encontro a mais
      const situacao = p.aprovacao === "aguardando" ? "aguardando_gestor" : p.escolhendo ? "escolhendo_modalidade" : !p.n_cobrancas ? "sem_cobranca" : p.status === "pago" ? "quitado" : p.vencido > 0 ? "em_atraso" : p.pago > 0 ? "em_dia" : "sem_pagamento";
      return { id: p.id, codigo: p.codigo, token: p.token, produto: p.produto, total_centavos: p.total_centavos, status: p.status, situacao, criado_em: p.criado_em, pago: p.pago, aberto: p.aberto, vencido: p.vencido, proximo: p.proximo,
        conta: p.n_cobrancas > 0, encontros: p.encontros,
        liberacao: p.encontros && p.n_cobrancas ? C.liberacaoEncontros({ totalCent: p.total_centavos, pagoCent: pagoBruto, encontros: p.encontros }) : null,
        recebivel: C.recebivelConsultor(pagoBruto, Number(p.consultor_pct ?? cfg.tarifas.consultor_pct)) };
    });
    const contam = pedidos.filter((x) => x.conta);
    const soma = (f: (x: (typeof pedidos)[number]) => number) => contam.reduce((t, x) => t + f(x), 0);
    const cad = ps.find((p) => p.cliente_id);
    const proximos = contam.map((x) => x.proximo).filter(Boolean).sort() as string[];
    return {
      chave, cliente_id: cad?.cliente_id ?? null, link_painel: cad?.token_publico ? `${urlBase()}/c/${cad.token_publico}` : null,
      nome: cad?.cliente_empresa || cad?.cliente_nome || ps[0].nome, contato: ps[0].nome, telefone: ps.find((p) => p.telefone)?.telefone ?? null,
      total_centavos: soma((x) => x.total_centavos), pago: soma((x) => x.pago), aberto: soma((x) => x.aberto), vencido: soma((x) => x.vencido), proximo: proximos[0] ?? null,
      inadimplente: contam.some((x) => x.vencido > 0), quitado: contam.length > 0 && contam.every((x) => x.status === "pago"),
      recebivel: { consultor: soma((x) => x.recebivel.consultor), place2u: soma((x) => x.recebivel.place2u) },
      // pedidos abertos sem nenhum pagamento quando o cliente tem outro pedido: provável duplicado/teste (o painel sugere cancelar)
      parados: pedidos.filter((x) => x.situacao === "sem_pagamento" || x.situacao === "sem_cobranca").length,
      pedidos,
    };
  }).sort((a, b) => Number(b.inadimplente) - Number(a.inadimplente) || (a.proximo ?? "9").localeCompare(b.proximo ?? "9"));
}

/** Pagamentos de um cliente (painel do cliente e ficha do cliente na equipe). */
export async function pagamentosDoCliente(clienteId: string) {
  const hoje = todaySP();
  const peds = await sql<Row[]>`SELECT p.id, p.codigo, p.token, p.produto, p.total_centavos, p.status, p.encontros, p.aprovacao->>'status' AS aprovacao, p.opcoes IS NOT NULL AND p.opcao_escolhida IS NULL AS escolhendo, p.contrato->>'status' AS contrato_status, p.contrato->>'link_assinatura' AS link_assinatura
    FROM pp_pedidos p WHERE p.status <> 'cancelado' AND (p.cliente_id = ${clienteId} OR (p.cliente_id IS NULL AND length(regexp_replace(coalesce(p.telefone,''), '\D', '', 'g')) >= 10
      AND right(regexp_replace(p.telefone, '\D', '', 'g'), 11) = (SELECT right(regexp_replace(coalesce(telefone,''), '\D', '', 'g'), 11) FROM clientes WHERE id = ${clienteId})))
    ORDER BY p.criado_em DESC LIMIT 30`;
  if (!peds.length) return [];
  const { tarifas } = await configPP();
  const cobs = await sql<Row[]>`SELECT pedido_id, n, tipo, centavos, pago_centavos, vencimento::text, status, descricao FROM pp_cobrancas WHERE pedido_id = ANY(${peds.map((p) => p.id)}) AND status <> 'cancelado' ORDER BY vencimento, n`;
  return peds.map((p) => {
    const cs = cobs.filter((c) => c.pedido_id === p.id);
    const pago = cs.filter((c) => c.status === "pago").reduce((t, c) => t + (c.pago_centavos ?? c.centavos), 0);
    const abertas = cs.filter((c) => c.status === "pendente" || c.status === "em_analise");
    const venc = abertas.filter((c) => c.status === "pendente" && c.vencimento < hoje), enc = abertas[0] ? C.encargosAtraso(abertas[0].centavos, abertas[0].vencimento, hoje, tarifas) : null;
    return { id: p.id, codigo: p.codigo, produto: p.produto, total_centavos: p.total_centavos, status: p.status, link: linkPedido(p.token), token: p.token as string,
      atraso: venc.length ? C.encargosAtraso(0, venc[0].vencimento, hoje, tarifas).dias : 0,
      situacao: p.aprovacao === "aguardando" ? "preparando" : p.escolhendo ? "escolher" : p.status === "pago" ? "quitado" : abertas.some((c) => c.status === "pendente" && c.vencimento < hoje) ? "em_atraso" : "em_dia",
      pago, aberto: abertas.reduce((t, c) => t + c.centavos, 0), proxima: abertas[0] ? { vencimento: abertas[0].vencimento, centavos: abertas[0].centavos, descricao: abertas[0].descricao, multa: enc!.multa, juros: enc!.juros, hoje: enc!.total } : null,
      contrato: p.contrato_status === "aguardando_assinatura" ? { status: "assinar", link: p.link_assinatura } : p.contrato_status === "assinado" ? { status: "assinado", link: null } : null,
      liberacao: p.encontros && cs.length ? C.liberacaoEncontros({ totalCent: p.total_centavos, pagoCent: Math.min(pago, p.total_centavos), encontros: p.encontros }) : null,
      cobrancas: cs.map((c) => ({ n: c.n, vencimento: c.vencimento, centavos: c.centavos, status: c.status === "pendente" && c.vencimento < hoje ? "vencida" : c.status, descricao: c.descricao })) };
  });
}

/** só a situação, sem valores: é o que o consultor precisa para saber se segue ou pausa */
export function situacaoPagamento(itens: { situacao: string; atraso: number }[]): C.SituacaoCliente | null {
  const valem = itens.filter((p) => !["preparando", "escolher"].includes(p.situacao)); // proposta que ninguém aceitou não conta
  return valem.length ? C.situacaoCliente(Math.max(...valem.map((p) => p.atraso))) : null;
}

/* ═══════════════ Ações numa cobrança ═══════════════ */

async function cobrancaComPedido(id: string) {
  const [cob] = await sql<Row[]>`SELECT * FROM pp_cobrancas WHERE id = ${id}`;
  if (!cob) throw notFound();
  const [ped] = await sql<Row[]>`SELECT * FROM pp_pedidos WHERE id = ${cob.pedido_id}`;
  return { cob, ped };
}

/** Reenvia agora o lembrete (ou o aviso de atraso) dessa cobrança pelo WhatsApp do cliente. */
export async function lembrarAgora(id: string) {
  const { cob, ped } = await cobrancaComPedido(id);
  if (!["pendente", "em_analise"].includes(cob.status)) throw new AppError(409, "Só cobrança em aberto.");
  if (!ped.telefone) throw new AppError(409, "Pedido sem WhatsApp do cliente.");
  const cobs = await sql<Row[]>`SELECT * FROM pp_cobrancas WHERE pedido_id = ${ped.id} AND status <> 'cancelado' ORDER BY n`;
  const hoje = todaySP();
  await enviarWhatsApp(ped.telefone, textoDoToque(cob.vencimento < hoje ? "vencida" : cob.vencimento === hoje ? "vence_hoje" : "lembrete", ped, cob, cobs));
  await sql`INSERT INTO pp_regua (cobranca_id, chave, toque, dia, status, enviado_em) VALUES (${cob.id}, ${`manual:${Date.now()}`}, ${cob.vencimento < hoje ? "vencida" : "lembrete"}, ${hoje}, 'enviado', now())`;
  return { ok: true };
}

/** Muda vencimento e/ou valor de uma cobrança em aberto: refaz a régua e o total do pedido acompanha. */
export async function editarCobranca(id: string, b: { vencimento?: string | null; centavos?: number | null }) {
  const cfg = await configPP();
  const hoje = todaySP();
  const { cob } = await cobrancaComPedido(id);
  if (cob.status !== "pendente") throw new AppError(409, "Só dá para mudar cobrança pendente (não paga nem em análise).");
  if (b.vencimento && b.vencimento < hoje) throw new AppError(422, "O novo vencimento não pode ser no passado.");
  if (b.centavos != null && b.centavos < 100) throw new AppError(422, "Valor mínimo R$ 1,00.");
  const venc = b.vencimento ?? cob.vencimento, valor = b.centavos ?? cob.centavos;
  await sql.begin(async (tx) => {
    await tx`UPDATE pp_cobrancas SET vencimento = ${venc}, centavos = ${valor}, mp = mp - 'pix' - 'boleto' WHERE id = ${id}`;
    await tx`DELETE FROM pp_regua WHERE cobranca_id = ${id} AND status = 'agendado'`;
    for (const r of PP.reguaDaCobranca({ vencimento: venc, hoje, regua: cfg.regua }))
      await tx`INSERT INTO pp_regua (cobranca_id, chave, toque, dia) VALUES (${id}, ${r.chave}, ${r.toque}, ${r.dia}) ON CONFLICT (cobranca_id, chave) DO UPDATE SET status = 'agendado', dia = EXCLUDED.dia, enviado_em = NULL`;
    await tx`UPDATE pp_pedidos SET total_centavos = (SELECT sum(centavos) FROM pp_cobrancas WHERE pedido_id = ${cob.pedido_id} AND status <> 'cancelado'), atualizado_em = now() WHERE id = ${cob.pedido_id}`;
  });
  return { ok: true };
}

/** Cancela uma cobrança em aberto (as outras seguem). O total do pedido acompanha; sem nada em aberto, o pedido fecha. */
export async function cancelarCobranca(id: string) {
  const { cob } = await cobrancaComPedido(id);
  if (!["pendente", "em_analise"].includes(cob.status)) throw new AppError(409, "Só cobrança em aberto.");
  await sql.begin(async (tx) => {
    await tx`UPDATE pp_cobrancas SET status = 'cancelado' WHERE id = ${id}`;
    await tx`UPDATE pp_regua SET status = 'cancelado' WHERE cobranca_id = ${id} AND status = 'agendado'`;
    const [{ abertas, pagas, total }] = await tx<Row[]>`SELECT count(*) FILTER (WHERE status IN ('pendente','em_analise'))::int AS abertas, count(*) FILTER (WHERE status = 'pago')::int AS pagas,
      coalesce(sum(centavos) FILTER (WHERE status <> 'cancelado'), 0)::int AS total FROM pp_cobrancas WHERE pedido_id = ${cob.pedido_id}`;
    await tx`UPDATE pp_pedidos SET total_centavos = GREATEST(${total}, 100), status = ${abertas === 0 ? (pagas > 0 ? "pago" : "cancelado") : pagas > 0 ? "parcial" : "aberto"}, atualizado_em = now() WHERE id = ${cob.pedido_id}`;
  });
  return { ok: true };
}
