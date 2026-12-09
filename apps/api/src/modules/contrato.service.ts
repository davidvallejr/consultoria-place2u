/**
 * Contrato com assinatura eletrônica e documento verificável (regras do fork place2u-consultoria, enxutas):
 * versões em `documentos` (HTML + SHA-256 + token do link), trilha append-only encadeada por hash, identidade pelo
 * WhatsApp cadastrado (código de 6 dígitos na página ou "ACEITO"/"ASSINAR <código>" na conversa), código de verificação público.
 * ponytail: sem PDF selado/carimbo do tempo/certificado A1 do fork — a prova é o HTML + hash + evidências + trilha; PDF quando houver demanda.
 */
import { createHash, randomBytes, randomInt } from "node:crypto";
import { contrato as C } from "@place2u/domain";
import { sql } from "../db.ts";
import { env } from "../env.ts";
import { AppError, notFound } from "../lib/http.ts";
import { telefoneWhats } from "./avisos.service.ts";
import { enviarWhatsApp, whatsappConectado } from "./whatsapp.service.ts";
import { urlBase } from "../plataforma/consultorias.service.ts";
import { emitirRotina } from "./automacao.service.ts";
import { tenantAtual } from "../db.ts";

type Row = Record<string, any>;
const sha256 = (t: string) => createHash("sha256").update(t).digest("hex");
const f8 = (f: unknown) => String(f ?? "").replace(/\D/g, "").slice(-8);
export const linkAssinatura = (token: string) => `${urlBase()}/assinar/${token}`;
export const linkVerificacao = (codigo: string) => `${urlBase()}/verificar/${codigo}`;
export const ultimoOtpTeste = new Map<string, string>();

// ── configuração (tabela config, chave "contrato"): dados da empresa, cláusulas próprias, exigir assinatura
export interface ConfigContrato { empresa: { nome: string; documento: string | null; endereco: string | null; cidade: string | null }; clausulas: C.ClausulaPropria[]; forma_pagamento: string | null; exigir: boolean }
export async function configContrato(): Promise<ConfigContrato> {
  const [c] = await sql<{ valor: Row }[]>`SELECT valor FROM config WHERE chave = 'contrato'`;
  const v = c?.valor ?? {};
  return { empresa: { nome: v.empresa?.nome || tenantAtual().nome, documento: v.empresa?.documento ?? null, endereco: v.empresa?.endereco ?? null, cidade: v.empresa?.cidade ?? null }, clausulas: Array.isArray(v.clausulas) ? v.clausulas : [], forma_pagamento: v.forma_pagamento ?? null, exigir: !!v.exigir };
}
export async function salvarConfigContrato(v: ConfigContrato) {
  await sql`INSERT INTO config (chave, valor) VALUES ('contrato', ${sql.json(v as never)}) ON CONFLICT (chave) DO UPDATE SET valor = EXCLUDED.valor, atualizado_em = now()`;
}

async function dadosDoContrato(contratoId: string) {
  const [k] = await sql<Row[]>`SELECT k.*, cl.nome AS cliente_nome, cl.empresa AS cliente_empresa, cl.telefone AS cliente_telefone, cl.email AS cliente_email, cl.token_publico, e.nome AS consultor_nome, e.canais AS consultor_canais, e.telefone AS consultor_fone
    FROM contratos k JOIN clientes cl ON cl.id = k.cliente_id JOIN especialistas e ON e.id = k.especialista_id WHERE k.id = ${contratoId}`;
  if (!k) throw notFound("Contrato não encontrado.");
  const cfg = await configContrato();
  const dados: C.DadosConsultoria = {
    empresa: cfg.empresa,
    cliente: { nome: String(k.cliente_nome ?? "").trim() || "Cliente", empresa: k.cliente_empresa ?? null, telefone: k.cliente_telefone ?? null, email: k.cliente_email ?? null },
    consultor: { nome: k.consultor_nome, especialidade: (k.consultor_canais ?? []).join(", ") || null },
    contrato: { codigo: null, tipo: k.tipo === "assessoria" ? "assessoria" : "consultoria", inicio: String(k.inicio).slice(0, 10), fim: String(k.fim).slice(0, 10), reunioes_mes: Number(k.reunioes_por_mes ?? 2), duracao_min: Number(k.duracao_min ?? 60) },
    entregaveis: Array.isArray(k.entregaveis_padrao) ? k.entregaveis_padrao.map(String) : [],
    valores: { total: null, parcelas: [], forma: cfg.forma_pagamento },
    clausulas: cfg.clausulas, foro: cfg.empresa.cidade || "",
  };
  return { k, cfg, dados };
}

// ── trilha de auditoria (append-only, encadeada)
export async function registrarEvento(doc: Row, tipo: string, dados: Row = {}, em = new Date().toISOString()) {
  return sql.begin(async (tx) => {
    await tx`SELECT pg_advisory_xact_lock(hashtext(${"doc-ev:" + doc.id}))`;
    const [ult] = await tx<Row[]>`SELECT seq, tipo, em, dados, hash_anterior, hash FROM documento_eventos WHERE documento_id = ${doc.id} ORDER BY seq DESC LIMIT 1`;
    const ev = C.encadearEvento(ult ? (ult as C.EventoAuditoria) : null, { tipo, em, dados });
    await tx`INSERT INTO documento_eventos (documento_id, seq, tipo, em, dados, hash_anterior, hash) VALUES (${doc.id}, ${ev.seq}, ${ev.tipo}, ${ev.em}, ${tx.json(ev.dados as never)}, ${ev.hash_anterior}, ${ev.hash})`;
    return ev;
  });
}
export const eventos = async (docId: string) => (await sql<Row[]>`SELECT seq, tipo, em, dados, hash_anterior, hash FROM documento_eventos WHERE documento_id = ${docId} ORDER BY seq`) as unknown as C.EventoAuditoria[];
export const ROTULO_EVENTO: Record<string, string> = {
  criado: "Contrato gerado", visualizado: "Contrato aberto pelo cliente", otp_enviado: "Código enviado ao WhatsApp", otp_falhou: "Código não confirmado", otp_verificado: "WhatsApp confirmado",
  assinado: "Contrato assinado", aceite_whatsapp: "Aceite respondido no WhatsApp", nova_versao: "Nova versão", revogado: "Revogado", desatualizado: "Versão substituída",
};

// ── versões
export async function versaoAtual(contratoId: string) {
  const [d] = await sql<Row[]>`SELECT * FROM documentos WHERE contrato_id = ${contratoId} AND coalesce(dados->>'status','') <> 'revogado' ORDER BY (dados->>'versao')::int DESC LIMIT 1`;
  return d ?? null;
}
const codigoContrato = (contratoId: string, versao: number) => `CT-${C.codigoCurto(contratoId).slice(3)}-v${versao}`;

/** Cria (ou reaproveita) a versão do contrato para os dados atuais. `forcar` gera outra mesmo já assinada (pede assinatura de novo). */
export async function prepararContrato(contratoId: string, opts: { por?: string | null; forcar?: boolean } = {}) {
  const { k, dados } = await dadosDoContrato(contratoId);
  const chave = C.chaveContrato(dados);
  const ult = await versaoAtual(contratoId);
  if (ult && !opts.forcar && (ult.assinado_em || ult.dados?.chave === chave)) return { doc: ult, novo: false };
  const versao = Number(ult?.dados?.versao ?? 0) + 1;
  const codigo = codigoContrato(k.id, versao);
  dados.contrato.codigo = codigo;
  const contrato = C.montarContratoConsultoria(dados);
  const html = C.contratoDocumentoHtml(contrato, { codigo, versao });
  const agora = new Date().toISOString(), hashHtml = sha256(html);
  const [doc] = await sql<Row[]>`INSERT INTO documentos (contrato_id, titulo, conteudo, hash, dados) VALUES (${k.id}, ${`${contrato.titulo} ${codigo} — ${dados.cliente.nome}`}, ${html}, ${hashHtml},
    ${sql.json({ versao, codigo, status: "aguardando_assinatura", chave, versao_modelo: contrato.versao_modelo, hash_html: hashHtml, substitui: ult?.id ?? null, contrato, resumo: C.resumoContrato(dados),
      signatario: { nome: dados.cliente.nome, telefone: C.normalizarFoneBR(dados.cliente.telefone) ?? null, email: dados.cliente.email ?? null }, criado_em: agora } as never)}) RETURNING *`;
  await registrarEvento(doc, "criado", { versao, codigo, hash_html: hashHtml, por: opts.por ?? "sistema" }, agora);
  if (ult) {
    const st = ult.assinado_em ? "desatualizado" : "revogado";
    await sql`UPDATE documentos SET dados = dados || ${sql.json({ status: st, substituido_por: doc.id } as never)} WHERE id = ${ult.id}`;
    await registrarEvento(ult, st, { nova_versao: versao });
    await registrarEvento(doc, "nova_versao", { substitui: ult.dados?.codigo });
  }
  return { doc, novo: true };
}

/** Equipe: gera a versão e manda o link pelo WhatsApp (automação `contrato.pendente`, respeita modo simulação). */
export async function pedirAssinatura(contratoId: string, por: string | null) {
  const { doc } = await prepararContrato(contratoId, { por });
  if (doc.assinado_em) throw new AppError(409, "Este contrato já está assinado. Use “Nova versão” para pedir outra assinatura.");
  const { k, dados } = await dadosDoContrato(contratoId);
  await emitirRotina("contrato.pendente", `${doc.id}:${Date.now()}`, { cliente: dados.cliente.nome.split(" ")[0], empresa: dados.cliente.empresa || dados.cliente.nome, consultor: dados.consultor.nome, codigo: doc.dados.codigo, link_contrato: linkAssinatura(doc.token) },
    { cliente: [{ fone: telefoneWhats(k.cliente_telefone ?? ""), nome: dados.cliente.nome }], consultor: [{ fone: telefoneWhats(k.consultor_fone ?? ""), nome: dados.consultor.nome }] });
  return { link: linkAssinatura(doc.token), codigo: doc.dados.codigo, versao: doc.dados.versao };
}

// ── sessão pública
async function porToken(token: string) {
  if (!/^[0-9a-z]{16,40}$/i.test(token)) throw notFound("Link inválido.");
  const [doc] = await sql<Row[]>`SELECT d.*, k.status AS contrato_status, k.inicio::text AS inicio, k.fim::text AS fim, cl.token_publico, e.nome AS consultor_nome FROM documentos d JOIN contratos k ON k.id = d.contrato_id JOIN clientes cl ON cl.id = k.cliente_id JOIN especialistas e ON e.id = k.especialista_id WHERE d.token = ${token}`;
  if (!doc) throw notFound("Link inválido.");
  return doc;
}
export async function sessaoPublica(token: string, meta: { ip: string | null; userAgent: string | null }) {
  const doc = await porToken(token);
  const st = doc.dados?.status as C.StatusContrato;
  let atual: Row | null = null;
  if (st === "desatualizado" || st === "revogado") atual = await versaoAtual(doc.contrato_id);
  if (st === "aguardando_assinatura") {
    const [ult] = await sql<Row[]>`SELECT em FROM documento_eventos WHERE documento_id = ${doc.id} AND tipo = 'visualizado' ORDER BY seq DESC LIMIT 1`;
    if (!ult || Date.now() - Date.parse(ult.em) > 30 * 60_000) await registrarEvento(doc, "visualizado", { ip: meta.ip, user_agent: meta.userAgent?.slice(0, 300) ?? null });
  }
  const sig = doc.dados?.signatario ?? {}, ass = doc.assinatura ?? null;
  return {
    status: st, codigo: doc.dados?.codigo, versao: doc.dados?.versao, titulo: doc.titulo, empresa: (await configContrato()).empresa.nome, consultor: doc.consultor_nome,
    periodo: { inicio: doc.inicio, fim: doc.fim }, contrato: doc.dados?.contrato ?? null, resumo: doc.dados?.resumo ?? [], hash_documento: doc.hash,
    signatario: { nome: sig.nome ?? "", whatsapp: C.mascararFone(sig.telefone), tem_whatsapp: !!sig.telefone },
    fontes: C.FONTES_ASSINATURA.map((f) => ({ id: f.id, familia: f.familia, rotulo: f.rotulo })),
    link_cliente: doc.token_publico ? `/c/${doc.token_publico}` : null,
    assinado: ass ? { em: doc.assinado_em, nome: ass.signatario?.nome, metodo: ass.metodo, verificacao: doc.dados?.verificacao, link_verificacao: `/verificar/${doc.dados?.verificacao}` } : null,
    versao_atual: atual && atual.id !== doc.id ? { token: atual.token, codigo: atual.dados?.codigo, status: atual.dados?.status } : null,
  };
}

// ── identidade: código de 6 dígitos no WhatsApp cadastrado
const hashOtp = (docId: string, codigo: string) => C.sha256Hex(`${docId}:${codigo}`);
export async function enviarCodigo(token: string, meta: { ip: string | null }) {
  const doc = await porToken(token);
  if (doc.dados?.status !== "aguardando_assinatura") throw new AppError(409, "Este contrato não está aguardando assinatura.");
  const numero = telefoneWhats(doc.dados?.signatario?.telefone ?? "");
  if (!numero) throw new AppError(422, "Não há WhatsApp cadastrado neste contrato. Fale com a Place2u.");
  const agora = new Date(), envios: string[] = doc.dados?.otp_envios ?? [];
  const pode = C.podeEnviarOtp(envios, agora);
  if (!pode.ok) throw new AppError(429, `Já mandamos um código há pouco. Aguarde ${pode.esperarSeg} segundos.`);
  const codigo = String(randomInt(0, 1_000_000)).padStart(C.OTP.digitos, "0");
  if (process.env.VITEST === "true") ultimoOtpTeste.set(doc.id, codigo);
  else {
    if (!whatsappConectado()) throw new AppError(503, `O WhatsApp da ${tenantAtual().nome} está desconectado. Fale com a equipe ou responda ACEITO na conversa quando ele voltar.`);
    await enviarWhatsApp(numero, C.textoOtp(codigo, (await configContrato()).empresa.nome));
  }
  const estado = { codigo_hash: hashOtp(doc.id, codigo), enviado_em: agora.toISOString(), expira_em: C.expiraOtp(agora), tentativas: 0, verificado_em: null, destino: numero };
  await sql`UPDATE documentos SET dados = dados || ${sql.json({ otp: estado, otp_envios: [...envios.slice(-9), agora.toISOString()] } as never)} WHERE id = ${doc.id}`;
  await registrarEvento(doc, "otp_enviado", { canal: "whatsapp", destino: C.mascararFone(numero), ip: meta.ip });
  return { ok: true, destino: C.mascararFone(numero) };
}
export async function verificarOtp(token: string, codigo: string, meta: { ip: string | null; userAgent: string | null }) {
  const doc = await porToken(token);
  if (doc.dados?.status !== "aguardando_assinatura") throw new AppError(409, "Este contrato não está aguardando assinatura.");
  const est = doc.dados?.otp as (C.EstadoOtp & { destino?: string }) | undefined;
  const res = C.avaliarOtp(est, hashOtp(doc.id, String(codigo ?? "").replace(/\D/g, "").slice(0, 6)), new Date());
  if (!res.ok) {
    if (res.motivo === "invalido") await sql`UPDATE documentos SET dados = jsonb_set(dados, '{otp,tentativas}', to_jsonb(coalesce((dados->'otp'->>'tentativas')::int, 0) + 1)) WHERE id = ${doc.id}`;
    await registrarEvento(doc, "otp_falhou", { motivo: res.motivo, ip: meta.ip });
    throw new AppError(422, `${C.MENSAGEM_OTP[res.motivo]}${res.motivo === "invalido" && res.restantes != null ? ` Restam ${res.restantes} tentativa(s).` : ""}`);
  }
  const sessao = randomBytes(24).toString("hex"), agora = new Date().toISOString();
  await sql`UPDATE documentos SET dados = dados || ${sql.json({ otp: { ...est, verificado_em: agora }, whatsapp_verificacao: { via: "codigo", telefone: est?.destino ?? null, em: agora }, sessao: { hash: sha256(sessao), expira_em: new Date(Date.now() + 30 * 60_000).toISOString(), ip: meta.ip } } as never)} WHERE id = ${doc.id}`;
  await registrarEvento(doc, "otp_verificado", { canal: "whatsapp", via: "codigo", destino: C.mascararFone(est?.destino), ip: meta.ip });
  return { sessao, via: "codigo" };
}

// ── assinar
export interface PedidoAssinatura { sessao: string; metodo: "desenho" | "digitada"; nome: string; fonte?: string | null; imagem?: string | null; aceite: boolean; geo?: { lat: number; lng: number; precisao?: number | null } | null; fuso?: string | null; tela?: string | null }
export async function assinar(token: string, p: PedidoAssinatura, meta: { ip: string | null; userAgent: string | null }) {
  const doc = await porToken(token);
  if (doc.dados?.status !== "aguardando_assinatura") throw new AppError(409, doc.dados?.status === "assinado" ? "Este contrato já foi assinado." : "Este contrato não está mais disponível para assinatura.");
  if (!p.aceite) throw new AppError(422, "Marque “Li e concordo” para assinar.");
  const s = doc.dados?.sessao;
  if (!s?.hash || s.hash !== sha256(String(p.sessao ?? "")) || Date.parse(s.expira_em) < Date.now()) throw new AppError(401, "Confirme pelo WhatsApp de novo para assinar.");
  const nome = C.nomeParaAssinatura(p.nome);
  if (nome.length < 3) throw new AppError(422, "Informe seu nome completo.");
  if (p.metodo === "desenho" && !/^data:image\/png;base64,[A-Za-z0-9+/=]{100,}$/.test(String(p.imagem ?? ""))) throw new AppError(422, "Desenhe a assinatura.");
  const fonte = C.fonteAssinatura(p.fonte);
  const imagem = p.metodo === "desenho" ? String(p.imagem) : `data:image/svg+xml;utf8,${encodeURIComponent(C.svgAssinaturaDigitada(nome, fonte.id))}`;
  const assinadoEm = new Date().toISOString(), verificacao = C.codigoVerificacao(randomBytes(12)), sig = doc.dados?.signatario ?? {};
  const evid = {
    documento: { codigo: doc.dados?.codigo, versao: doc.dados?.versao, hash_html: doc.hash },
    signatario: { nome, nome_cadastro: sig.nome ?? null, telefone_verificado: C.mascararFone(doc.dados?.whatsapp_verificacao?.telefone ?? sig.telefone), email: sig.email ?? null },
    whatsapp: doc.dados?.whatsapp_verificacao ?? null, metodo: p.metodo, fonte: p.metodo === "digitada" ? fonte.familia : null, hash_imagem: sha256(imagem), rubrica: C.rubrica(nome),
    ip: meta.ip, user_agent: meta.userAgent?.slice(0, 300) ?? null, geolocalizacao: p.geo && Number.isFinite(p.geo.lat) ? { lat: Number(p.geo.lat.toFixed(5)), lng: Number(p.geo.lng.toFixed(5)), precisao_m: p.geo.precisao ?? null } : null,
    fuso: p.fuso?.slice(0, 60) ?? null, tela: p.tela?.slice(0, 40) ?? null, assinado_em: assinadoEm, verificacao, aceite: true, versao_sistema: C.CONTRATO_CONSULTORIA_VERSAO,
  };
  const hashEvid = sha256(C.jsonCanonico(evid));
  const [ok] = await sql<Row[]>`UPDATE documentos SET assinado_em = ${assinadoEm}, assinatura = ${sql.json({ ...evid, hash_evidencias: hashEvid, imagem } as never)},
    dados = (dados - 'sessao') || ${sql.json({ status: "assinado", verificacao, hash_evidencias: hashEvid } as never)} WHERE id = ${doc.id} AND assinado_em IS NULL RETURNING id`;
  if (!ok) throw new AppError(409, "Este contrato já foi assinado.");
  await registrarEvento(doc, "assinado", { nome, metodo: p.metodo, fonte: evid.fonte, ip: meta.ip, hash_html: doc.hash, hash_imagem: evid.hash_imagem, hash_evidencias: hashEvid, verificacao }, assinadoEm);
  // contrato pendente vira ativo; avisa cliente e consultor pelo motor de automações
  await sql`UPDATE contratos SET status = 'ativo' WHERE id = ${doc.contrato_id} AND status = 'pendente'`;
  const { k, dados } = await dadosDoContrato(doc.contrato_id);
  await emitirRotina("contrato.assinado", doc.id, { cliente: nome.split(" ")[0], empresa: dados.cliente.empresa || dados.cliente.nome, consultor: dados.consultor.nome, codigo: doc.dados?.codigo, link_verificacao: linkVerificacao(verificacao), link_cliente: `${urlBase()}/c/${k.token_publico}` },
    { cliente: [{ fone: telefoneWhats(k.cliente_telefone ?? ""), nome: dados.cliente.nome }], consultor: [{ fone: telefoneWhats(k.consultor_fone ?? ""), nome: dados.consultor.nome }] });
  return { ok: true, verificacao, link_verificacao: `/verificar/${verificacao}`, hash_documento: doc.hash, hash_evidencias: hashEvid };
}

/** "ACEITO" ou "ASSINAR CT-XXXX" na conversa do WhatsApp, do número cadastrado: a mensagem é a verificação; assina com o nome do cadastro. */
export async function aceitePeloWhatsApp(telefone: string, texto: string, mensagemId: string | null): Promise<string | null> {
  const cod = C.lerAssinar(texto);
  if (!cod && !C.lerAceito(texto)) return null;
  const docs = await sql<Row[]>`SELECT d.*, cl.telefone AS cliente_telefone FROM documentos d JOIN contratos k ON k.id = d.contrato_id JOIN clientes cl ON cl.id = k.cliente_id
    WHERE d.dados->>'status' = 'aguardando_assinatura' AND k.status IN ('pendente','ativo') ORDER BY d.criado_em DESC`;
  const meu = f8(telefone);
  const doc = docs.find((d) => (!cod || C.codigoCurto(d.contrato_id) === cod) && [d.dados?.signatario?.telefone, d.cliente_telefone].map(f8).includes(meu));
  if (!doc) return cod ? `Não encontrei contrato aguardando assinatura com o código ${cod} para este número. Abra o link do contrato ou fale com a equipe.` : null;
  const nome = C.nomeParaAssinatura(String(doc.dados?.signatario?.nome ?? ""));
  if (nome.length < 3) return `Para assinar, abra o contrato e confirme seu nome completo: ${linkAssinatura(doc.token)}`;
  const em = new Date().toISOString(), sessao = randomBytes(18).toString("hex");
  await sql`UPDATE documentos SET dados = dados || ${sql.json({ whatsapp_verificacao: { via: "mensagem", telefone, em, mensagem_id: mensagemId }, sessao: { hash: sha256(sessao), expira_em: new Date(Date.now() + 10 * 60_000).toISOString() } } as never)} WHERE id = ${doc.id}`;
  await registrarEvento(doc, "otp_verificado", { canal: "whatsapp", via: "mensagem", destino: C.mascararFone(telefone), mensagem_id: mensagemId });
  const r = await assinar(doc.token, { sessao, metodo: "digitada", nome, aceite: true }, { ip: null, userAgent: `WhatsApp: "${texto.slice(0, 40)}" (mensagem ${mensagemId ?? "?"})` });
  await registrarEvento(doc, "aceite_whatsapp", { telefone: C.mascararFone(telefone), mensagem_id: mensagemId, texto: texto.slice(0, 80) });
  return `✅ Contrato ${doc.dados?.codigo} assinado, ${nome.split(" ")[0]}! Código de verificação: ${r.verificacao} — ${linkVerificacao(r.verificacao)}`;
}

// ── verificação pública e painel
export async function verificacaoPublica(codigo: string) {
  const c = String(codigo ?? "").toUpperCase();
  if (!C.codigoVerificacaoValido(c)) throw notFound("Código de verificação inválido.");
  const [d] = await sql<Row[]>`SELECT d.*, e.nome AS consultor_nome, k.inicio::text AS inicio, k.fim::text AS fim FROM documentos d JOIN contratos k ON k.id = d.contrato_id JOIN especialistas e ON e.id = k.especialista_id WHERE d.dados->>'verificacao' = ${c}`;
  if (!d) throw notFound("Nenhum documento com este código.");
  const evs = await eventos(d.id), a = d.assinatura ?? {};
  const [nova] = await sql<Row[]>`SELECT dados->>'codigo' AS codigo, dados->>'status' AS status FROM documentos WHERE contrato_id = ${d.contrato_id} AND (dados->>'versao')::int > ${Number(d.dados?.versao ?? 0)} ORDER BY (dados->>'versao')::int DESC LIMIT 1`;
  return {
    codigo: c, contrato: d.dados?.codigo, versao: d.dados?.versao, titulo: d.dados?.contrato?.titulo ?? "Contrato de prestação de serviços", status: d.dados?.status, empresa: (await configContrato()).empresa.nome,
    consultor: d.consultor_nome, periodo: { inicio: d.inicio, fim: d.fim },
    signatario: { nome: C.mascararNome(a.signatario?.nome), whatsapp: a.signatario?.telefone_verificado ?? null, metodo: a.metodo === "desenho" ? "Assinatura desenhada" : `Assinatura digitada (${a.fonte ?? ""})`, autenticacao: a.whatsapp?.via === "mensagem" ? "Mensagem do WhatsApp cadastrado" : "Código por WhatsApp", em: d.assinado_em },
    hash_documento: d.hash, hash_evidencias: d.dados?.hash_evidencias ?? null, trilha_integra: C.conferirCorrente(evs).ok,
    eventos: evs.map((e) => ({ seq: e.seq, tipo: e.tipo, rotulo: ROTULO_EVENTO[e.tipo] ?? e.tipo, em: e.em })), versao_mais_nova: nova ? { codigo: nova.codigo, status: nova.status } : null,
  };
}
export async function assinaturasDoContrato(contratoId: string) {
  const docs = await sql<Row[]>`SELECT id, token, titulo, hash, assinado_em, assinatura, dados, criado_em FROM documentos WHERE contrato_id = ${contratoId} ORDER BY (dados->>'versao')::int DESC`;
  const out = [];
  for (const d of docs) {
    const evs = await eventos(d.id);
    out.push({ id: d.id, codigo: d.dados?.codigo, versao: d.dados?.versao, status: d.dados?.status, criado_em: d.criado_em, assinado_em: d.assinado_em,
      signatario: d.assinatura ? { nome: d.assinatura.signatario?.nome, whatsapp: d.assinatura.signatario?.telefone_verificado, metodo: d.assinatura.metodo } : { nome: d.dados?.signatario?.nome, whatsapp: C.mascararFone(d.dados?.signatario?.telefone) },
      hash_documento: d.hash, verificacao: d.dados?.verificacao ?? null, link_assinatura: linkAssinatura(d.token), link_verificacao: d.dados?.verificacao ? linkVerificacao(d.dados.verificacao) : null,
      trilha_integra: C.conferirCorrente(evs).ok, eventos: evs.map((e) => ({ seq: e.seq, tipo: e.tipo, rotulo: ROTULO_EVENTO[e.tipo] ?? e.tipo, em: e.em, hash: e.hash })) });
  }
  return out;
}

/** PR-08: pausa programada chegou na data de retorno → contrato volta a ativo e quem conduz é avisado. */
export async function retomarPausados(hoje = new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 10)) {
  const ks = await sql<{ id: string; empresa: string; nome: string; telefone: string | null; retorno_em: string }[]>`
    UPDATE contratos k SET status = 'ativo', retorno_em = NULL FROM clientes cl, especialistas e
    WHERE k.status = 'pausado' AND k.retorno_em <= ${hoje}::date AND cl.id = k.cliente_id AND e.id = k.especialista_id
    RETURNING k.id, coalesce(cl.empresa, cl.nome) AS empresa, e.nome, e.telefone, ${hoje}::text AS retorno_em`;
  for (const k of ks) await emitirRotina("contrato.retomado", `retomado:${k.id}:${hoje}`, { consultor: k.nome.split(" ")[0], empresa: k.empresa, data: hoje.split("-").reverse().join("/") }, { consultor: [{ fone: telefoneWhats(k.telefone), nome: k.nome }] });
  return ks.length;
}
