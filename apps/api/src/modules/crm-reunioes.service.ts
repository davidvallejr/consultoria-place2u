/**
 * Reuniões comerciais com o CRM Place2u (regras em domain/crm-reunioes.ts).
 * Entrada: webhook do CRM (reuniao.agendada/alterada/concluida/cancelada), assinado com x-crm-signature, vira reunião de venda
 * na agenda do vendedor (ou se liga à que já veio do Google dele). Tudo fica em crm_webhooks.
 * Saída: gravação, copiloto e proposta em PDF pela rota reunioes-api, na fila de integrações (tenta de novo sozinha, com espera
 * crescente). Só reunião de venda conduzida por vendedor. Sem a chave, a fila espera em "aguardando_config"; nada se perde.
 */
import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { basename, join } from "node:path";
import { crmReunioes as R, proposta as Pr } from "@place2u/domain";
import { sql } from "../db.ts";
import { env } from "../env.ts";
import { assinaturaValida } from "../lib/assinatura-crm.ts";
import { pdfDeTexto, type LinhaPdf } from "../lib/pdf-simples.ts";
import { pastaUploads } from "../plataforma/consultorias.service.ts";
import { registrarExecutor } from "./fechamento.service.ts";

type Row = Record<string, any>;
const ROTA = "/functions/v1/reunioes-api";
export const reunioesLigado = () => !!env.CRM_REUNIOES_API_KEY;

export async function chamarReunioes(action: string, corpo: Record<string, unknown>, idem?: string): Promise<Row> {
  if (!env.CRM_REUNIOES_API_KEY) throw new Error("falta a chave \"Reuniões comerciais\" do CRM em Integrações");
  const r = await fetch(`${env.CRM_URL}${ROTA}`, {
    method: "POST", signal: AbortSignal.timeout(60_000),
    headers: { "content-type": "application/json", "x-api-key": env.CRM_REUNIOES_API_KEY, ...(idem ? { "x-idempotency-key": idem } : {}) },
    body: JSON.stringify({ action, ...corpo }),
  });
  const j = (await r.json().catch(() => null)) as Row | null;
  if (!r.ok) throw new Error(`CRM ${action} ${r.status}: ${String(j?.error ?? j?.message ?? "sem detalhe").slice(0, 300)}`);
  return j ?? {};
}

// ── qual reunião vai ao CRM
async function daReuniao(eventoId: string): Promise<Row | null> {
  const [ev] = await sql<Row[]>`SELECT ev.*, e.cargo, u.papel, u.tipo_uso, cl.email AS cliente_email, cl.telefone AS cliente_telefone, cl.cnpj AS cliente_cnpj
    FROM eventos ev JOIN especialistas e ON e.id = ev.especialista_id LEFT JOIN usuarios u ON u.id = e.usuario_id LEFT JOIN clientes cl ON cl.id = ev.cliente_id WHERE ev.id = ${eventoId}`;
  return ev && R.ehReuniaoDeVenda(ev.tipo, ev) && ev.status !== "cancelado" ? ev : null;
}
/** põe na fila (mesma chave = não duplica). Reunião que não é de venda de vendedor: não vai. */
export async function mandarAoCRM(eventoId: string, acao: "gravacao" | "copiloto" | "proposta", versao: string) {
  if (!(await daReuniao(eventoId))) return false;
  await sql`INSERT INTO integracoes_fila (evento_id, alvo, acao, chave) VALUES (${eventoId}, 'crm', ${`reunioes_${acao}`}, ${`crm-reunioes:${acao}:${eventoId}:${versao}`}) ON CONFLICT (chave) DO NOTHING`;
  return true;
}
/** o negócio: o do link/webhook; senão busca por e-mail, telefone ou CNPJ e guarda para as próximas */
async function negocio(ev: Row): Promise<string> {
  const crm = (ev.crm ?? {}) as Row;
  if (crm.deal_id) return String(crm.deal_id);
  const c = (ev.contato ?? {}) as Row;
  for (const [k, v] of [["email", c.email ?? ev.cliente_email], ["telefone", c.telefone ?? ev.cliente_telefone], ["cnpj", c.cnpj ?? ev.cliente_cnpj]] as const) {
    if (!v) continue;
    const r = await chamarReunioes("buscar", { [k]: v });
    const lista = (Array.isArray(r) ? r : r.negocios ?? r.deals ?? r.items ?? r.data ?? []) as Row[];
    const id = lista[0]?.id ?? lista[0]?.deal_id;
    if (id) {
      await sql`UPDATE eventos SET crm = coalesce(crm, '{}'::jsonb) || ${sql.json({ deal_id: String(id), link: `https://crm.place2u.com.br/deal/${id}`, achado_por: k })} WHERE id = ${ev.id}`;
      return String(id);
    }
  }
  throw new Error("negócio não encontrado no CRM (sem link do negócio e a busca por e-mail, telefone e CNPJ não achou)");
}

// ── executores (a fila chama a cada minuto; erro = tenta de novo com espera 1, 2, 4… min)
const pronto = async () => reunioesLigado();
registrarExecutor("crm", "reunioes_gravacao", { pronto, executar: async (t) => {
  const ev = await daReuniao(t.evento_id); if (!ev) return { resposta: { ignorado: "não é reunião de venda" } };
  const [g] = await sql<Row[]>`SELECT arquivo_url FROM gravacoes WHERE evento_id = ${ev.id}`;
  if (!g?.arquivo_url) return { adiar: "gravação ainda sem arquivo" };
  const caminho = join(pastaUploads(), String(g.arquivo_url).replace(/^\/files\//, "")), tam = (await stat(caminho)).size;
  const deal = await negocio(ev), nome = `Reunião comercial ${new Date(ev.inicio).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" }).replace(/\//g, "-")}${caminho.slice(caminho.lastIndexOf("."))}`;
  const mime = /\.mp4$/i.test(caminho) ? "video/mp4" : /\.webm$/i.test(caminho) ? "video/webm" : /\.(m4a|mp3)$/i.test(caminho) ? "audio/mpeg" : "application/octet-stream";
  const ini = await chamarReunioes("gravacao_iniciar", { deal_id: deal, file_name: nome, mime_type: mime, size_bytes: tam, meeting_at: new Date(ev.inicio).toISOString(), external_id: `gravacao-${ev.id}` }, `gravacao-${ev.id}`);
  const url = String(ini.upload_url ?? ""), fileId = ini.file_id ?? ini.id;
  if (!url || !fileId) throw new Error("o CRM não devolveu upload_url/file_id");
  const put = await fetch(url, { method: "PUT", headers: { "content-type": mime, "content-length": String(tam) }, body: createReadStream(caminho) as never, duplex: "half", signal: AbortSignal.timeout(30 * 60_000) } as RequestInit);
  if (!put.ok) throw new Error(`envio da gravação ao Drive do CRM: ${put.status}`);
  const fim = await chamarReunioes("gravacao_concluir", { file_id: fileId }, `gravacao-fim-${ev.id}`);
  return { resposta: { arquivo: basename(caminho), file_id: fileId, crm: fim } };
} });

/** copiloto: ficha da reunião (campos do CRM), leitura ao vivo, plano e transcrição */
export async function corpoCopiloto(ev: Row) {
  const { lerPlano } = await import("./plano-vivo.service.ts");
  const [g] = await sql<Row[]>`SELECT transcricao FROM gravacoes WHERE evento_id = ${ev.id}`;
  const l = (ev.leitura_ao_vivo ?? {}) as Row, f = ((ev.crm ?? {}) as Row).fechamento as Row | undefined;
  const lista = (x: unknown) => (Array.isArray(x) ? x.map((i) => (typeof i === "string" ? i : (i as Row)?.texto ?? (i as Row)?.titulo ?? "")).filter(Boolean).join("; ") : typeof x === "string" ? x : "");
  const resumo = [typeof l.leitura === "string" ? l.leitura : "", l.percepcao ? `Percepção: ${lista(l.percepcao)}` : "", l.riscos ? `Riscos: ${lista(l.riscos)}` : "", l.objecoes ? `Objeções: ${lista(l.objecoes)}` : "",
    l.proximo_passo ? `Próximo passo: ${lista(l.proximo_passo)}` : "", ev.resultado ? `Resultado: ${ev.resultado}` : "", f?.motivo ? `Motivo: ${f.motivo}` : ""].filter(Boolean).join("\n");
  const plano = ev.plano_vivo ? (await lerPlano(ev.plano_vivo)).itens.map((i, n) => `${n + 1}. ${i.o_que}${i.quem ? ` (${i.quem}` : ""}${i.quando ? `${i.quem ? ", " : " ("}${i.quando})` : i.quem ? ")" : ""}`).join("\n") : "";
  const campos: Record<string, string | number> = R.camposDaFicha(ev.ficha);
  if (f?.retorno_em && ["proposta", "follow_up"].includes(String(ev.resultado ?? f.resultado))) campos.previsao_fechamento = String(f.retorno_em).slice(0, 10);
  const corpo = { resumo: resumo || undefined, plano: plano || undefined, campos: Object.keys(campos).length ? campos : undefined, transcricao_texto: g?.transcricao ? String(g.transcricao).slice(0, 300_000) : undefined,
    meeting_at: new Date(ev.inicio).toISOString() };
  return { corpo, vazio: !resumo && !plano && !Object.keys(campos).length && !g?.transcricao };
}
registrarExecutor("crm", "reunioes_copiloto", { pronto, executar: async (t) => {
  const ev = await daReuniao(t.evento_id); if (!ev) return { resposta: { ignorado: "não é reunião de venda" } };
  const [g] = await sql<Row[]>`SELECT status FROM gravacoes WHERE evento_id = ${ev.id}`;
  if (g?.status === "transcrevendo") return { adiar: "transcrição em andamento" };
  const { corpo, vazio } = await corpoCopiloto(ev);
  if (vazio) return { resposta: { ignorado: "sem ficha, leitura, plano ou transcrição" } };
  const external = `copiloto-${ev.id}-${R.hashCurto(corpo)}`;
  return { resposta: await chamarReunioes("copiloto", { deal_id: await negocio(ev), external_id: external, ...corpo }, external) };
} });

/** proposta em PDF (texto): número estável por reunião; mesmo conteúdo = mesmo external_id (não duplica) */
export function pdfDaProposta(d: Pr.DadosProposta, numero: string) {
  const v = d.valores, c = Pr.calcular(v), brl = (x: number) => (x / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
  const dt = (x: string) => (x ? x.split("-").reverse().join("/") : "");
  const L: LinhaPdf[] = [
    { texto: d.marca?.nome ?? "Place2u", tamanho: 11, negrito: true }, { texto: `Proposta comercial ${numero}`, tamanho: 20, negrito: true, espaco: 8 },
    { texto: `${d.cliente.empresa || d.cliente.nome}${d.cliente.empresa ? ` · ${d.cliente.nome}` : ""}`, tamanho: 12, espaco: 4 }, { texto: `Data: ${dt(d.data)} · Válida até ${dt(d.validade)} · Responsável: ${d.closer.nome}` },
    { texto: "Produto", tamanho: 13, negrito: true, espaco: 14 }, { texto: `${d.produto.nome || `${d.produto.tipo === "assessoria" ? "Assessoria" : "Consultoria"} ${d.produto.canal}`} · ${d.produto.meses} meses` },
  ];
  if (d.historia?.diagnostico?.texto) L.push({ texto: "Diagnóstico", tamanho: 13, negrito: true, espaco: 14 }, { texto: d.historia.diagnostico.texto });
  const inclui = (d.entregaveis ?? []).map((e) => `• ${e.titulo}${e.texto ? `: ${e.texto}` : ""}`);
  if (inclui.length) L.push({ texto: "O que está incluso", tamanho: 13, negrito: true, espaco: 14 }, ...inclui.map((texto) => ({ texto })));
  L.push({ texto: "Investimento", tamanho: 13, negrito: true, espaco: 14 },
    { texto: `Valor de tabela: ${brl(v.tabela_centavos)}` }, { texto: `Valor final: ${brl(v.final_centavos)}${c.economia_centavos > 0 ? ` (economia de ${brl(c.economia_centavos)})` : ""}`, negrito: true },
    { texto: `Entrada: ${brl(v.entrada_centavos)} (${v.entrada_meio})` },
    ...(v.parcelas > 0 ? [{ texto: `Restante: ${v.parcelas}× de ${brl(c.parcela_centavos)}${v.parcelas_meio ? ` ${v.parcelas_meio}` : ""}, a partir de ${dt(v.primeira_parcela)}` }] : []),
    { texto: `Condição válida até ${dt(d.validade)}; depois vale o valor de tabela.`, tamanho: 9, espaco: 10 });
  return pdfDeTexto(L);
}
registrarExecutor("crm", "reunioes_proposta", { pronto, executar: async (t) => {
  const ev = await daReuniao(t.evento_id); if (!ev) return { resposta: { ignorado: "não é reunião de venda" } };
  const d = ev.proposta as Pr.DadosProposta | null; if (!d?.valores) return { resposta: { ignorado: "sem proposta" } };
  const numero = `P2U-${String(d.data ?? "").slice(0, 4) || new Date().getFullYear()}-${String(ev.id).slice(0, 6).toUpperCase()}`, external = `proposta-${ev.id}-${R.hashCurto(d)}`;
  const forma = `Entrada ${d.valores.entrada_meio}${d.valores.parcelas > 0 ? ` + ${d.valores.parcelas}x${d.valores.parcelas_meio ? ` ${d.valores.parcelas_meio}` : ""}` : ""}`;
  return { resposta: await chamarReunioes("proposta", { deal_id: await negocio(ev), external_id: external, numero, titulo: `Proposta ${numero}`, valor: d.valores.final_centavos / 100, forma_pagamento: forma,
    validade: d.validade, produto: d.produto.nome ?? undefined, pdf_base64: pdfDaProposta(d, numero).toString("base64") }, external) };
} });

// ── entrada: webhook do CRM
async function vendedorDo(w: R.WebhookCRM): Promise<string | null> {
  if (w.responsavel.email) {
    const [e] = await sql<Row[]>`SELECT e.id FROM especialistas e LEFT JOIN usuarios u ON u.id = e.usuario_id WHERE e.ativo AND (lower(u.email) = ${w.responsavel.email} OR lower(e.email_google) = ${w.responsavel.email}) LIMIT 1`;
    if (e) return e.id;
  }
  if (w.responsavel.nome) { const r = await sql<Row[]>`SELECT id FROM especialistas WHERE ativo AND lower(nome) = lower(${w.responsavel.nome})`; if (r.length === 1) return r[0]!.id; }
  return null;
}
async function aplicar(w: R.WebhookCRM): Promise<{ status: "ok" | "ignorado" | "erro"; detalhe: string; evento_id?: string | null }> {
  if (!w.evento) return { status: "ignorado", detalhe: "evento desconhecido" };
  if (!w.reuniao_id) return { status: "erro", detalhe: "sem id da reunião" };
  const [ja] = await sql<Row[]>`SELECT id, status FROM eventos WHERE crm->>'reuniao_id' = ${w.reuniao_id} ORDER BY criado_em LIMIT 1`;
  if (w.evento === "reuniao.cancelada") {
    if (!ja) return { status: "ignorado", detalhe: "reunião não estava aqui" };
    await sql`UPDATE eventos SET status = 'cancelado', atualizado_em = now() WHERE id = ${ja.id} AND status = 'marcado'`;
    return { status: "ok", detalhe: "cancelada", evento_id: ja.id };
  }
  if (w.evento === "reuniao.concluida") {
    if (!ja) return { status: "ignorado", detalhe: "reunião não estava aqui" };
    await sql`UPDATE eventos SET status = 'realizado', atualizado_em = now() WHERE id = ${ja.id} AND status = 'marcado'`;
    await mandarAoCRM(ja.id, "copiloto", "concluida");
    return { status: "ok", detalhe: "concluída", evento_id: ja.id };
  }
  // agendada / alterada
  if (!w.inicio) return { status: "erro", detalhe: "sem data da reunião" };
  const esp = await vendedorDo(w);
  if (!esp) return { status: "erro", detalhe: `vendedor não encontrado aqui (${w.responsavel.email ?? w.responsavel.nome ?? "sem responsável"})` };
  const inicio = w.inicio, fim = new Date(Date.parse(inicio) + w.duracao_min * 60_000).toISOString();
  const crm = { deal_id: w.deal_id, link: w.link, reuniao_id: w.reuniao_id };
  const contato = { nome: w.contato.nome, email: w.contato.email, telefone: w.contato.telefone, empresa: w.empresa.nome, cnpj: w.empresa.cnpj };
  const titulo = `Reunião comercial — ${w.empresa.nome || w.contato.nome || w.titulo || "negócio do CRM"}`.slice(0, 200);
  if (ja) {
    await sql`UPDATE eventos SET especialista_id = ${esp}, inicio = ${inicio}, fim = ${fim}, contato = coalesce(contato, '{}'::jsonb) || ${sql.json(contato)}, crm = coalesce(crm, '{}'::jsonb) || ${sql.json(crm)},
      status = CASE WHEN status = 'cancelado' THEN 'marcado' ELSE status END, atualizado_em = now() WHERE id = ${ja.id}`;
    return { status: "ok", detalhe: "reunião atualizada", evento_id: ja.id };
  }
  // a mesma reunião pode já ter vindo da agenda do Google do vendedor: liga em vez de duplicar
  const [igual] = await sql<Row[]>`SELECT id FROM eventos WHERE especialista_id = ${esp} AND status = 'marcado' AND abs(extract(epoch FROM inicio - ${inicio}::timestamptz)) <= 1800
    AND (crm IS NULL OR NOT crm ? 'reuniao_id') ORDER BY abs(extract(epoch FROM inicio - ${inicio}::timestamptz)) LIMIT 1`;
  if (igual) {
    await sql`UPDATE eventos SET crm = coalesce(crm, '{}'::jsonb) || ${sql.json(crm)}, contato = coalesce(contato, '{}'::jsonb) || ${sql.json(contato)}, objetivo = coalesce(objetivo, 'venda'),
      tipo = CASE WHEN tipo IN ('pessoal', 'interno') THEN 'fechamento' ELSE tipo END, atualizado_em = now() WHERE id = ${igual.id}`;
    return { status: "ok", detalhe: "ligada à reunião que já estava na agenda", evento_id: igual.id };
  }
  const [ev] = await sql<Row[]>`INSERT INTO eventos ${sql({ especialista_id: esp, tipo: "fechamento", titulo, inicio, fim, origem: "crm", confirmacao: "confirmado", objetivo: "venda", crm: sql.json(crm) as never, contato: sql.json(contato) as never })} RETURNING id`;
  return { status: "ok", detalhe: "reunião criada", evento_id: ev!.id };
}
/** corpo cru + assinatura → registra e aplica. Devolve o status HTTP. */
export async function receberWebhook(cru: string, assinatura: string | null): Promise<{ http: number; status: string; detalhe: string }> {
  const hash = createHash("sha256").update(cru).digest("hex");
  let corpo: unknown = null; try { corpo = JSON.parse(cru); } catch { /* corpo inválido */ }
  const w = R.lerWebhook(corpo), base = { hash, evento: w.evento, deal_id: w.deal_id, reuniao_id: w.reuniao_id, corpo: corpo ? sql.json(corpo as never) : null };
  const registrar = (status: string, detalhe: string, evento_id: string | null = null) =>
    sql`INSERT INTO crm_webhooks ${sql({ ...base, status, detalhe: detalhe.slice(0, 500), evento_id } as never)} ON CONFLICT (hash) DO NOTHING RETURNING id`;
  if (!env.CRM_REUNIOES_SEGREDO) { await registrar("recusado", "segredo do webhook não configurado"); return { http: 503, status: "recusado", detalhe: "webhook ainda não configurado" }; }
  if (!assinaturaValida(cru, assinatura, env.CRM_REUNIOES_SEGREDO)) { await registrar("recusado", "assinatura inválida"); return { http: 401, status: "recusado", detalhe: "assinatura inválida" }; }
  if (!corpo) { await registrar("erro", "JSON inválido"); return { http: 400, status: "erro", detalhe: "JSON inválido" }; }
  const [ja] = await sql<Row[]>`SELECT status, detalhe FROM crm_webhooks WHERE hash = ${hash}`;
  if (ja && ja.status !== "recusado") return { http: 200, status: ja.status, detalhe: `repetido: ${ja.detalhe ?? ""}` };
  if (ja) await sql`DELETE FROM crm_webhooks WHERE hash = ${hash}`; // recusado antes (ex.: sem segredo): agora vale
  let r: Awaited<ReturnType<typeof aplicar>>;
  try { r = await aplicar(w); } catch (e) { r = { status: "erro", detalhe: (e as Error).message }; }
  await registrar(r.status, r.detalhe, r.evento_id ?? null);
  return { http: 200, status: r.status, detalhe: r.detalhe };
}

/** painel da integração: o que chegou e o que saiu */
export async function painelReunioesCRM() {
  const chegou = await sql<Row[]>`SELECT w.id, w.recebido_em, w.evento, w.deal_id, w.status, w.detalhe, w.evento_id, ev.titulo FROM crm_webhooks w LEFT JOIN eventos ev ON ev.id = w.evento_id ORDER BY w.recebido_em DESC LIMIT 100`;
  const saiu = await sql<Row[]>`SELECT f.id, f.acao, f.status, f.tentativas, f.ultimo_erro, f.criado_em, f.feito_em, f.proxima_em, f.evento_id, ev.titulo FROM integracoes_fila f LEFT JOIN eventos ev ON ev.id = f.evento_id
    WHERE f.acao LIKE 'reunioes_%' ORDER BY f.criado_em DESC LIMIT 100`;
  return { ligado: { saida: reunioesLigado(), entrada: !!env.CRM_REUNIOES_SEGREDO }, chegou, saiu };
}
/** de novo agora (erro ou esperando chave) */
export async function reprocessar(id: string) {
  const r = await sql`UPDATE integracoes_fila SET status = 'pendente', proxima_em = now() WHERE id = ${id} AND acao LIKE 'reunioes_%' AND status IN ('erro', 'aguardando_config', 'feito') RETURNING id`;
  return r.count > 0;
}
