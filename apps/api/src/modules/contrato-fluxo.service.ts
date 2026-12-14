/**
 * Do pagamento à assinatura (o contrato nasce no CRM, que manda o PDF à Autentique):
 *   preparando → contrato gerado (o CRM/n8n avisa aqui pela API, ou o time cola o link no painel)
 *   → análise jurídica: o jurídico recebe no WhatsApp o resumo (titular, condição de pagamento, pontos de atenção) e o PDF;
 *     responde "OK 1234" (libera) ou "AJUSTE 1234 o que mudar" (volta para o time corrigir)
 *   → liberado: o botão "Assinar contrato" aparece no checkout e o link vai no WhatsApp do cliente → assinado.
 * Sem jurídico configurado, o contrato gerado já vai direto para o cliente.
 */
import { cobranca as C, fechamento as F, placepay as PP } from "@place2u/domain";
import { sql } from "../db.ts";
import { AppError, notFound } from "../lib/http.ts";
import { enviarWhatsApp } from "./whatsapp.service.ts";
import { telefoneWhats } from "./avisos.service.ts";
import { avisarSalaPlacePay } from "./sala-sinal.ts";
import { configPP, linkPedido } from "./placepay.service.ts";

type Row = Record<string, any>;
const dataBR = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
const agora = () => new Date().toISOString();

async function pedido(id: string) {
  const [p] = await sql<Row[]>`SELECT * FROM pp_pedidos WHERE id = ${id}`;
  if (!p) throw notFound("Pedido não encontrado.");
  return p;
}
async function mudarContrato(id: string, patch: Row) {
  await sql`UPDATE pp_pedidos SET contrato = contrato || ${sql.json({ ...patch, atualizado_em: agora() })}, atualizado_em = now() WHERE id = ${id}`;
}
async function avisarSala(ped: Row, msg: string) {
  if (!ped.evento_id) return;
  const [ev] = await sql<{ sala: string | null }[]>`SELECT sala FROM eventos WHERE id = ${ped.evento_id}`;
  if (ev?.sala) avisarSalaPlacePay(ev.sala, { token: ped.token, status: "contrato", msg });
}

/** O que o jurídico precisa para validar: titular, condição de pagamento e o que foge do padrão. */
async function textoJuridico(ped: Row, codigo: string): Promise<string> {
  const d = ped.contrato_dados as F.DadosContrato | null;
  const cobs = await sql<Row[]>`SELECT n, tipo, centavos, vencimento::text, status, meio_fixo FROM pp_cobrancas WHERE pedido_id = ${ped.id} AND status <> 'cancelado' ORDER BY n`;
  const pagas = cobs.filter((c) => c.status === "pago").reduce((t, c) => t + c.centavos, 0);
  const entrada = C.entradaDoPlano(cobs as unknown as { vencimento: string; centavos: number }[]);
  const resto = cobs.filter((c) => c.tipo !== "entrada");
  const opcao = ped.opcoes?.find((o: Row) => o.id === ped.opcao_escolhida);
  const atencao: string[] = [];
  if (ped.aprovacao?.status === "aprovado") atencao.push(`Condição excepcional: entrada ${PP.reais(ped.aprovacao.entrada_centavos)} aprovada por ${ped.aprovacao.decidido_por} (${(ped.aprovacao.motivos ?? []).join("; ")})`);
  if (ped.forma === "semanal" || ped.forma === "personalizado") atencao.push("Pagamentos semanais: incluir a cláusula de quitação 7 dias antes do último encontro, sem prorrogação automática por atraso");
  if (ped.encontros) atencao.push(`Liberação progressiva: ${ped.encontros} encontros, cada um liberado pelo valor pago acumulado; atraso suspende os próximos`);
  if (cobs.some((c) => c.meio_fixo === "cartao")) atencao.push("Parte no cartão de crédito");
  if (d && d.tem_cnpj === false) atencao.push("Contrato no CPF (sem empresa)");
  const titular = d ? (d.tem_cnpj ? `${d.razao_social} · CNPJ ${F.formatarCnpj(d.cnpj ?? "")}\nResponsável: ${d.nome} · CPF ${F.formatarCpf(d.cpf)}` : `${d.nome} · CPF ${F.formatarCpf(d.cpf)}`) : ped.nome;
  return [
    `⚖️ *Contrato para validar — ${ped.produto}*`,
    "",
    `*Titular*\n${titular}${d ? `\n${F.ESTADOS_CIVIS.find((e) => e.id === d.estado_civil)?.rotulo ?? ""} · nasc. ${dataBR(d.nascimento)} · ${d.email}\n${F.enderecoEmLinha(d.endereco)}` : ""}`,
    "",
    `*Pagamento* — total ${PP.reais(ped.total_centavos)}${opcao ? ` (${opcao.rotulo})` : ""}\nEntrada ${PP.reais(entrada)}${resto.length ? ` + ${resto.length} pagamentos (${dataBR(resto[0].vencimento)} a ${dataBR(resto[resto.length - 1].vencimento)})` : ""}\nJá pago: ${PP.reais(pagas)}`,
    atencao.length ? `\n*Pontos de atenção*\n${atencao.map((a) => `• ${a}`).join("\n")}` : "",
    ped.contrato?.pdf_url ? `\n*PDF*: ${ped.contrato.pdf_url}` : "",
    "",
    `Responda *OK ${codigo}* para liberar a assinatura ao cliente, ou *AJUSTE ${codigo}* + o que mudar.`,
  ].filter((x) => x !== "").join("\n");
}

/** Contrato gerado (CRM/n8n pela API, ou o time cola o link no painel): vai ao jurídico ou direto ao cliente. */
export async function contratoGerado(pedidoId: string, c: { link_assinatura: string; pdf_url?: string | null; documento_id?: string | null; crm_contrato_id?: string | null }) {
  if (!/^https:\/\//.test(c.link_assinatura)) throw new AppError(422, "O link de assinatura precisa começar com https://");
  const ped = await pedido(pedidoId);
  if (ped.contrato?.status === "assinado") throw new AppError(409, "Este contrato já foi assinado.");
  const cfg = await configPP();
  await mudarContrato(pedidoId, { link_assinatura: c.link_assinatura, pdf_url: c.pdf_url ?? null, documento_id: c.documento_id ?? null, crm_contrato_id: c.crm_contrato_id ?? ped.contrato?.crm_contrato_id ?? null, erro: null });
  const j = cfg.juridico;
  if (!j.ativo || !telefoneWhats(j.whatsapp)) return liberarAssinatura(pedidoId, "sem jurídico configurado");
  const codigo = String(1000 + Math.floor(Math.random() * 9000));
  const atual = await pedido(pedidoId);
  let erro: string | null = null;
  await enviarWhatsApp(telefoneWhats(j.whatsapp)!, await textoJuridico(atual, codigo)).catch((e) => { erro = (e as Error).message.slice(0, 200); });
  await mudarContrato(pedidoId, { status: "analise_juridica", juridico: { codigo, enviado_em: agora(), para: j.nome, erro } });
  await avisarSala(atual, "Contrato gerado ✓ — em validação no jurídico");
  return { status: "analise_juridica" as const, whatsapp_erro: erro };
}

/** Libera para o cliente: o botão aparece no checkout e o link vai no WhatsApp dele. */
export async function liberarAssinatura(pedidoId: string, por: string) {
  const ped = await pedido(pedidoId);
  if (!ped.contrato?.link_assinatura) throw new AppError(409, "Ainda não há link de assinatura deste contrato.");
  await mudarContrato(pedidoId, { status: "aguardando_assinatura", liberado_por: por, liberado_em: agora() });
  if (ped.telefone) {
    const nome = (ped.nome as string).trim().split(/\s+/)[0];
    await enviarWhatsApp(ped.telefone, `Olá, ${nome}! Seu contrato de *${ped.produto}* está pronto para assinar ✍️\n\nLeva menos de 1 minuto, pela Autentique:\n${ped.contrato.link_assinatura}\n\nAcompanhe seus pagamentos aqui: ${linkPedido(ped.token)}`).catch(() => null);
  }
  await avisarSala(ped, "Contrato liberado para assinatura ✓");
  return { status: "aguardando_assinatura" as const };
}

/** O jurídico pediu ajuste: o contrato volta para o time (fica marcado no painel com o pedido do jurídico). */
export async function pedirAjuste(pedidoId: string, por: string, obs: string | null) {
  const ped = await pedido(pedidoId);
  await mudarContrato(pedidoId, { status: "ajuste_juridico", ajuste: { por, obs, em: agora() } });
  await avisarSala(ped, `O jurídico pediu ajuste no contrato${obs ? `: ${obs}` : ""}`);
  return { status: "ajuste_juridico" as const };
}

export async function contratoAssinado(pedidoId: string) {
  const ped = await pedido(pedidoId);
  await mudarContrato(pedidoId, { status: "assinado", assinado_em: agora() });
  await avisarSala(ped, "Contrato assinado ✓");
  await import("./onboarding.service.ts").then((o) => o.contratoDaVenda(pedidoId)).catch((e) => console.error("[onboarding] contrato da venda:", (e as Error).message));
  return { status: "assinado" as const };
}

/** Resposta do jurídico no WhatsApp ("OK 4821" / "AJUSTE 4821 …"). Null se não for com a gente. */
export async function respostaDoJuridico(telefone: string, texto: string): Promise<string | null> {
  const r = C.lerRespostaJuridico(texto);
  if (!r) return null;
  const cfg = await configPP();
  if (!cfg.juridico.ativo || telefoneWhats(cfg.juridico.whatsapp) !== (telefoneWhats(telefone) ?? telefone)) return null;
  const [ped] = await sql<Row[]>`SELECT id, nome FROM pp_pedidos WHERE contrato->>'status' = 'analise_juridica' AND contrato->'juridico'->>'codigo' = ${r.codigo}`;
  if (!ped) return `Não achei contrato em análise com o código ${r.codigo}.`;
  if (r.decisao === "ok") { await liberarAssinatura(ped.id, cfg.juridico.nome || "jurídico"); return `✅ Liberado. ${ped.nome} recebeu o link para assinar.`; }
  await pedirAjuste(ped.id, cfg.juridico.nome || "jurídico", r.obs);
  return `📝 Anotado. O contrato de ${ped.nome} voltou para ajuste${r.obs ? `: "${r.obs}"` : ""}. Quando o novo sair, chega aqui de novo.`;
}
