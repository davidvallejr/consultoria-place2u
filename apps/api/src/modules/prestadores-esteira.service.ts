/**
 * Prestadores PJ — esteira do contrato (serviço). Um gatilho puxa o próximo:
 *   prestador vira ativo → contrato gerado e link enviado → aceite no portal → boas-vindas com o cadastro no painel
 *   encerramento iniciado → distrato gerado → aceite + lista conferida + data alcançada → inativo
 * Tudo que sai sozinho depende de `esteira.ligada` (Configurações › Prestadores PJ); gerar à mão funciona sempre.
 * As regras (o que fazer hoje) são puras: packages/domain/src/prestadores-esteira.ts.
 */
import { createHash } from "node:crypto";
import { prestadores as PJ, esteiraPJ as EP, todaySP } from "@place2u/domain";
import { sql } from "../db.ts";
import { env } from "../env.ts";
import { AppError, notFound } from "../lib/http.ts";
import { avisar, telefoneWhats } from "./avisos.service.ts";
import { enviarEmail } from "./email.service.ts";
import { mensagensLigadas } from "../lib/mensagens.ts";
import { enviarWhatsApp, whatsappConectado } from "./whatsapp.service.ts";
import { configPJ, evento } from "./prestadores-pj.service.ts";

type Row = Record<string, any>;
const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");
const linkPortal = (token: string) => `${env.PUBLIC_URL}/pj/${token}`;
const primeiro = (nome: string) => String(nome).trim().split(" ")[0];

/** WhatsApp da empresa, senão e-mail. Devolve o canal usado ou null (nunca lança: a esteira não para por causa de um aviso). */
async function falarComPrestador(p: Row, assunto: string, texto: string): Promise<string | null> {
  try {
    if (whatsappConectado() && (await mensagensLigadas()) && telefoneWhats(p.telefone)) { await enviarWhatsApp(telefoneWhats(p.telefone)!, texto); return "whatsapp"; }
    if (p.email) { await enviarEmail(p.email, assunto, texto); return "email"; }
  } catch (e) { console.error("[pj] aviso ao prestador", p.id, (e as Error).message); }
  return null;
}
const avisarGestao = (chave: string, texto: string) => avisar(chave, texto, { discord: true });

const prestador = async (id: string) => {
  const [p] = await sql<Row[]>`SELECT * FROM pj_prestadores WHERE id = ${id}`;
  if (!p) throw notFound("Prestador não encontrado.");
  return p;
};
const iso = (d: unknown) => (d == null ? null : d instanceof Date ? d.toISOString().slice(0, 10) : String(d).slice(0, 10));

/* ───────── documentos ───────── */

export const documentosDe = (prestadorId: string) =>
  sql<Row[]>`SELECT d.id, d.tipo, d.titulo, d.status, d.hash, d.criado_em, d.criado_por, d.aceito_em, d.aceite->>'nome' AS aceito_por, d.aceite->>'via' AS via,
      a.status AS assinatura, a.sandbox, a.signatarios, a.pdf_assinado, a.id AS assinatura_id
    FROM pj_documentos d LEFT JOIN LATERAL (SELECT * FROM assinaturas x WHERE x.pj_documento_id = d.id ORDER BY x.criado_em DESC LIMIT 1) a ON true
    WHERE d.prestador_id = ${prestadorId} ORDER BY d.criado_em DESC LIMIT 30`;

/** o texto preenchido, sem gravar nada: a tela mostra antes de gerar e diz o que falta no cadastro */
export async function previaDocumento(prestadorId: string, tipo: EP.TipoDocumento) {
  const p = await prestador(prestadorId), cfg = await configPJ(), hoje = todaySP();
  // contrato novo sem datas: começa hoje e vai pela vigência padrão
  const inicio = iso(p.inicio_em) ?? (tipo === "contrato" ? hoje : null);
  const fim = iso(p.fim_em) ?? (tipo === "contrato" && inicio ? EP.fimDaVigencia(inicio, cfg.esteira.vigencia_meses) : null);
  const campos = EP.camposDoDocumento({ empresa: cfg.tomador, prestador: { ...p, inicio_em: inicio, fim_em: fim } as never, dia_nota: cfg.dia_limite, dia_pagamento: cfg.dia_pagamento, hoje });
  const r = EP.preencherModelo(cfg.esteira.modelos[tipo], campos);
  return { p, inicio, fim, titulo: EP.TIPOS_DOCUMENTO[tipo], ...r };
}

/**
 * Gera o documento (cancela o que estava em aberto do mesmo tipo), grava as datas que o contrato assumiu e avisa o prestador.
 * Cadastro incompleto ou modelo com campo errado: não gera e diz por quê.
 */
export async function gerarDocumento(prestadorId: string, tipo: EP.TipoDocumento, por: string) {
  const v = await previaDocumento(prestadorId, tipo);
  if (v.desconhecidos.length) throw new AppError(422, `O modelo usa campo que não existe: ${v.desconhecidos.map((k) => `{{${k}}}`).join(", ")}. Corrija em Configurações.`);
  if (v.faltam.length) throw new AppError(422, `Falta no cadastro: ${v.faltam.join(", ")}.`);
  const html = EP.documentoHtml(v.titulo, v.texto), hash = sha256(html);
  const doc = await sql.begin(async (tx) => {
    await tx`UPDATE assinaturas SET status = 'cancelado', concluido_em = now() WHERE status = 'enviado' AND pj_documento_id IN (SELECT id FROM pj_documentos WHERE prestador_id = ${prestadorId} AND tipo = ${tipo} AND status = 'pendente')`;
    await tx`UPDATE pj_documentos SET status = 'cancelado' WHERE prestador_id = ${prestadorId} AND tipo = ${tipo} AND status = 'pendente'`;
    if (tipo === "contrato") await tx`UPDATE pj_prestadores SET inicio_em = coalesce(inicio_em, ${v.inicio}), fim_em = coalesce(fim_em, ${v.fim}), atualizado_em = now() WHERE id = ${prestadorId}`;
    const [d] = await tx<Row[]>`INSERT INTO pj_documentos (prestador_id, tipo, titulo, conteudo, hash, criado_por) VALUES (${prestadorId}, ${tipo}, ${v.titulo}, ${html}, ${hash}, ${por}) RETURNING id, tipo, titulo, status, hash, criado_em`;
    return d!;
  });
  await evento(prestadorId, "documento_gerado", `${v.titulo} gerado, aguardando o aceite`, por);
  // com a Autentique ligada, o documento vai para assinatura lá (a pessoa e a empresa); se o envio falhar, segue pelo aceite no portal
  const AS = await import("./assinaturas.service.ts");
  let assinatura: Row | null = null;
  if (await AS.configAssinatura()) {
    if (!v.p.email) await evento(prestadorId, "autentique_falhou", "Sem e-mail no cadastro: o documento ficou para aceite no portal", "sistema");
    else assinatura = await AS.enviar({ titulo: `${v.titulo} — ${v.p.razao_social ?? v.p.nome}`, arquivo: { nome: `${tipo}.html`, tipo: "text/html", conteudo: AS.paginaHtml(v.titulo, html) },
      signatarios: [{ nome: v.p.nome, email: v.p.email }], pj_documento_id: doc.id, prestador_id: prestadorId, por })
      .catch(async (e) => { await evento(prestadorId, "autentique_falhou", `A Autentique não recebeu o documento (${(e as Error).message}). Ficou para aceite no portal.`, "sistema"); return null; });
    if (assinatura) await evento(prestadorId, "autentique_enviado", `${v.titulo} enviado à Autentique para assinatura${assinatura.sandbox ? " (modo de teste)" : ""}`, por);
  }
  const link = AS.linkDe(assinatura, v.p.email);
  const canal = await falarComPrestador(v.p, v.titulo, assinatura
    ? `Oi, ${primeiro(v.p.nome)}! O seu documento "${v.titulo}" está pronto para assinar pela Autentique${link ? `: ${link}` : " (o convite chegou no seu e-mail)"}.`
    : `Oi, ${primeiro(v.p.nome)}! O seu documento "${v.titulo}" está pronto. Leia e aceite aqui: ${linkPortal(v.p.token)}`);
  if (!canal) await evento(prestadorId, "documento_sem_aviso", "Documento gerado, mas o prestador não foi avisado (sem WhatsApp conectado nem e-mail). Envie o link do portal.", "sistema");
  return { ...doc, avisado_por: canal, autentique: !!assinatura };
}

export async function cancelarDocumento(docId: string, por: string) {
  const [d] = await sql<Row[]>`UPDATE pj_documentos SET status = 'cancelado' WHERE id = ${docId} AND status = 'pendente' RETURNING prestador_id, titulo`;
  if (!d) throw new AppError(409, "Só dá para cancelar documento que ainda não foi aceito.");
  const [naAutentique] = await (await import("./assinaturas.service.ts")).pararDeAcompanhar(docId).then(() => sql`SELECT 1 FROM assinaturas WHERE pj_documento_id = ${docId} LIMIT 1`);
  await evento(d.prestador_id, "documento_cancelado", `${d.titulo} cancelado${naAutentique ? ". Apague também o documento na Autentique, para ninguém assinar por engano" : ""}`, por);
  return { ok: true };
}

/** portal: os documentos do prestador (o texto só dos que ele ainda precisa ler; os aceitos ficam com o hash) */
export const documentosDoPortal = (prestadorId: string) =>
  sql<Row[]>`SELECT d.id, d.tipo, d.titulo, d.status, d.hash, d.criado_em, d.aceito_em, d.conteudo, a.status AS assinatura, a.signatarios, a.sandbox
    FROM pj_documentos d LEFT JOIN LATERAL (SELECT * FROM assinaturas x WHERE x.pj_documento_id = d.id AND x.status <> 'cancelado' ORDER BY x.criado_em DESC LIMIT 1) a ON true
    WHERE d.prestador_id = ${prestadorId} AND d.status <> 'cancelado' ORDER BY (d.status = 'pendente') DESC, d.criado_em DESC LIMIT 20`;

/**
 * Aceite pelo portal: quem tem o link digita o nome completo e o CPF, que precisa bater com o cadastro.
 * ponytail: a identidade é link pessoal + CPF + IP/navegador + hash do texto. Código por WhatsApp (como no contrato do cliente) se o jurídico pedir mais.
 */
export async function aceitarDocumento(p: Row, docId: string, b: { nome: string; cpf: string }, meta: { ip: string | null; userAgent: string | null }) {
  if (!PJ.cpfValido(p.cpf)) throw new AppError(409, "Complete o seu CPF no cadastro antes de aceitar.");
  if (!EP.cpfConfere(b.cpf, p.cpf)) throw new AppError(422, "O CPF não confere com o do cadastro.");
  const [fora] = await sql`SELECT 1 FROM assinaturas WHERE pj_documento_id = ${docId} AND status = 'enviado'`;
  if (fora) throw new AppError(409, "Este documento é assinado pela Autentique: use o link que chegou no seu e-mail.");
  const agora = new Date().toISOString();
  const [d] = await sql<Row[]>`UPDATE pj_documentos SET status = 'aceito', aceito_em = ${agora},
      aceite = ${sql.json({ nome: b.nome, cpf_conferido: true, ip: meta.ip, navegador: meta.userAgent?.slice(0, 300) ?? null, em: agora } as never)} || jsonb_build_object('hash', hash)
    WHERE id = ${docId} AND prestador_id = ${p.id} AND status = 'pendente' RETURNING id, tipo, titulo, hash`;
  if (!d) throw new AppError(409, "Este documento não está mais aguardando aceite.");
  await evento(p.id, "documento_aceito", `${d.titulo} aceito por ${b.nome} (hash ${String(d.hash).slice(0, 12)}…)`, "prestador");
  await aoAceitar(p, d);
  return { ok: true, tipo: d.tipo, hash: d.hash, aceito_em: agora };
}

/** todos assinaram na Autentique: vale como aceite do documento, com quem assinou e o PDF como prova, e a esteira segue */
export async function aceitarPelaAutentique(docId: string, a: Row) {
  const assinantes = ((a.signatarios ?? []) as Row[]).map((s) => ({ nome: s.nome, email: s.email, em: s.assinou_em }));
  const [d] = await sql<Row[]>`UPDATE pj_documentos SET status = 'aceito', aceito_em = now(),
      aceite = ${sql.json({ via: "autentique", nome: assinantes.map((s) => s.nome ?? s.email).join(" e "), documento: a.autentique_id, assinantes, pdf: a.pdf_assinado, teste: !!a.sandbox } as never)} || jsonb_build_object('hash', hash)
    WHERE id = ${docId} AND status = 'pendente' RETURNING id, tipo, titulo, hash, prestador_id`;
  if (!d) return;
  const [p] = await sql<Row[]>`SELECT * FROM pj_prestadores WHERE id = ${d.prestador_id}`;
  await evento(d.prestador_id, "documento_aceito", `${d.titulo} assinado na Autentique por ${assinantes.map((s) => s.nome ?? s.email).join(" e ")}${a.sandbox ? " (modo de teste, sem valor jurídico)" : ""}`, "sistema");
  await aoAceitar(p!, d);
}

/** o gatilho seguinte de cada aceite */
async function aoAceitar(p: Row, d: Row) {
  const cfg = await configPJ();
  await avisarGestao(`pj-aceite:${d.id}`, `✍️ ${p.nome} aceitou: ${d.titulo}.`);
  if (!cfg.esteira.ligada || d.tipo !== "contrato") return;
  const link = cfg.esteira.link_cadastro_equipe;
  await falarComPrestador(p, "Bem-vindo à Place2u", `Contrato aceito, ${primeiro(p.nome)}. Seja bem-vindo!${link ? ` Próximo passo: crie o seu acesso ao painel em ${link} — as aulas de integração aparecem lá assim que o acesso for liberado.` : ""} As notas e os pagamentos ficam no seu portal: ${linkPortal(p.token)}. A nota do mês deve chegar até o dia ${cfg.dia_limite} e é paga até o dia ${cfg.dia_pagamento}; registre no portal o que foi entregue antes de enviar a nota.`);
  await evento(p.id, "boas_vindas", link ? "Boas-vindas enviadas com o link de cadastro no painel" : "Boas-vindas enviadas", "sistema");
}

/* ───────── gatilho: prestador aprovado ───────── */

/** chamado quando o status muda para ativo: com a esteira ligada, o contrato sai na hora (cadastro incompleto vira aviso, não erro) */
export async function aoAtivar(prestadorId: string, por: string) {
  const cfg = await configPJ();
  if (!cfg.esteira.ligada) return;
  const [tem] = await sql`SELECT 1 FROM pj_documentos WHERE prestador_id = ${prestadorId} AND tipo = 'contrato' AND status <> 'cancelado'`;
  if (tem) return;
  await tentarGerar(prestadorId, "contrato", por);
}

/** mudou valor, função ou escopo de quem já tem contrato aceito: o aditivo sai sozinho (com a esteira ligada) */
export async function aoAlterarCondicoes(prestadorId: string, camposAlterados: string[], por: string) {
  if (!EP.pedeAditivo(camposAlterados)) return;
  const cfg = await configPJ();
  if (!cfg.esteira.ligada) return;
  const [aceito] = await sql`SELECT 1 FROM pj_documentos WHERE prestador_id = ${prestadorId} AND tipo = 'contrato' AND status = 'aceito' LIMIT 1`;
  if (aceito) await tentarGerar(prestadorId, "aditivo", por);
}

/** gera sem lançar: o que travou vai para a linha do tempo e para a gestão, uma vez por dia */
async function tentarGerar(prestadorId: string, tipo: EP.TipoDocumento, por = "sistema") {
  try { await gerarDocumento(prestadorId, tipo, por); return true; }
  catch (e) {
    const msg = (e as Error).message, hoje = todaySP();
    const [novo] = await sql`INSERT INTO pj_eventos (prestador_id, tipo, chave, detalhe) VALUES (${prestadorId}, 'documento_travado', ${`travado:${tipo}:${hoje}`}, ${`${EP.TIPOS_DOCUMENTO[tipo]} não saiu: ${msg}`})
      ON CONFLICT (prestador_id, chave) WHERE chave IS NOT NULL DO NOTHING RETURNING id`;
    if (novo) { const [p] = await sql<Row[]>`SELECT nome FROM pj_prestadores WHERE id = ${prestadorId}`; await avisarGestao(`pj-travado:${prestadorId}:${tipo}:${hoje}`, `⚠️ ${p?.nome}: ${EP.TIPOS_DOCUMENTO[tipo].toLowerCase()} não saiu. ${msg}`); }
    return false;
  }
}

/* ───────── encerramento ───────── */

export async function iniciarEncerramento(prestadorId: string, b: { fim_em: string; motivo_saida?: string | null }, por: string) {
  const p = await prestador(prestadorId);
  if (p.status !== "ativo") throw new AppError(409, "Só dá para encerrar o contrato de quem está ativo.");
  if (p.encerramento) throw new AppError(409, "O encerramento já está em andamento.");
  await sql`UPDATE pj_prestadores SET fim_em = ${b.fim_em}, motivo_saida = ${b.motivo_saida ?? null}, encerramento = ${sql.json({ iniciado_em: new Date().toISOString(), por, feitos: [] } as never)}, atualizado_em = now() WHERE id = ${prestadorId}`;
  await evento(prestadorId, "encerramento_iniciado", `Encerramento em ${b.fim_em.split("-").reverse().join("/")}${b.motivo_saida ? ` — ${b.motivo_saida}` : ""}`, por);
  // o distrato sai na hora, ligada ou não a esteira: quem clicou em encerrar quer o documento
  const gerou = await tentarGerar(prestadorId, "distrato", por);
  return { ok: true, distrato_gerado: gerou };
}

export async function cancelarEncerramento(prestadorId: string, por: string) {
  const p = await prestador(prestadorId);
  if (!p.encerramento) throw new AppError(409, "Não há encerramento em andamento.");
  await sql.begin(async (tx) => {
    await tx`UPDATE pj_prestadores SET encerramento = NULL, motivo_saida = NULL, atualizado_em = now() WHERE id = ${prestadorId}`;
    await tx`UPDATE pj_documentos SET status = 'cancelado' WHERE prestador_id = ${prestadorId} AND tipo = 'distrato' AND status = 'pendente'`;
  });
  await evento(prestadorId, "encerramento_cancelado", "Encerramento cancelado: confira a data de fim do contrato", por);
  return { ok: true };
}

export async function marcarEncerramento(prestadorId: string, item: string, feito: boolean, por: string) {
  const p = await prestador(prestadorId), cfg = await configPJ();
  if (!p.encerramento) throw new AppError(409, "Não há encerramento em andamento.");
  if (!cfg.esteira.encerramento.includes(item)) throw new AppError(422, "Item fora da lista de encerramento.");
  const feitos = new Set<string>(p.encerramento.feitos ?? []);
  if (feito) feitos.add(item); else feitos.delete(item);
  await sql`UPDATE pj_prestadores SET encerramento = ${sql.json({ ...p.encerramento, feitos: [...feitos] } as never)}, atualizado_em = now() WHERE id = ${prestadorId}`;
  await evento(prestadorId, "encerramento_item", `${feito ? "Conferido" : "Reaberto"}: ${item}`, por);
  return { feitos: [...feitos] };
}

/* ───────── integração (calculada) ───────── */

export async function integracaoDe(p: Row) {
  const [doc] = await sql<Row[]>`SELECT status FROM pj_documentos WHERE prestador_id = ${p.id} AND tipo = 'contrato' AND status <> 'cancelado' ORDER BY (status = 'aceito') DESC, criado_em DESC LIMIT 1`;
  const [login] = p.especialista_id ? await sql<Row[]>`SELECT u.id FROM especialistas e JOIN usuarios u ON u.id = e.usuario_id WHERE e.id = ${p.especialista_id} AND u.ativo` : [];
  const [nota] = await sql`SELECT 1 FROM pj_notas WHERE prestador_id = ${p.id} LIMIT 1`;
  // ponytail: a situação da trilha fica em Capacitação › Equipe (o cálculo mora em aprender.routes); aqui a etapa fecha com o acesso liberado
  const etapas = EP.etapasIntegracao({ cadastro_completo: PJ.pendenciasCadastro(p).length === 0, aprovado: p.status !== "pendente", contrato: doc ? (doc.status === "aceito" ? "aceito" : "pendente") : "sem", no_painel: !!login, trilha: "sem", primeira_nota: !!nota });
  return { etapas, proxima: EP.proximaEtapa(etapas) };
}

/* ───────── rodada (a cada 5 min, junto com a régua) ───────── */

export async function rodadaEsteira(agora = new Date(), { forcar = false } = {}) {
  const cfg = await configPJ();
  if (!cfg.esteira.ligada) return { acoes: 0 };
  const hora = Number(new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", hour12: false }).format(agora));
  // fora do horário só roda quando alguém clicou em "rodar agora"
  if (!forcar && (hora < 9 || hora >= 20)) return { acoes: 0 };
  const hoje = todaySP(agora);
  const ps = await sql<Row[]>`SELECT id, nome, status, criado_em, inicio_em::text, fim_em::text, encerramento, telefone, email, token FROM pj_prestadores WHERE status = 'ativo'`;
  const docs = await sql<Row[]>`SELECT id, prestador_id, tipo, status, criado_em, aceito_em, titulo FROM pj_documentos WHERE status <> 'cancelado' AND prestador_id = ANY(${ps.map((p) => p.id)}::uuid[])`;
  const porId = new Map(ps.map((p) => [p.id, p])), docPorId = new Map(docs.map((d) => [d.id, d]));
  const plano = EP.planejarEsteira(hoje, cfg.esteira,
    ps.map((p) => ({ id: p.id, nome: p.nome, status: p.status, entrou_em: new Date(p.criado_em).toISOString(), inicio_em: p.inicio_em, fim_em: p.fim_em, encerramento_feitos: p.encerramento?.feitos ?? [], encerrando: !!p.encerramento })),
    docs.map((d) => ({ id: d.id, prestador_id: d.prestador_id, tipo: d.tipo, status: d.status, criado_em: new Date(d.criado_em).toISOString(), aceito_em: d.aceito_em ? new Date(d.aceito_em).toISOString() : null })));
  let acoes = 0;
  for (const a of plano) {
    const p = porId.get(a.prestadorId)!;
    if (a.tipo === "gerar") { if (await tentarGerar(p.id, a.documento)) acoes++; continue; }
    if (a.tipo === "cobrar") {
      const d = docPorId.get(a.documentoId)!;
      // reserva a chave antes de mandar: a mesma cobrança nunca sai duas vezes
      const [nova] = await sql`INSERT INTO pj_eventos (prestador_id, tipo, chave, detalhe) VALUES (${p.id}, 'lembrete', ${`aceite${a.dias}:${d.id}`}, ${`Lembrete do aceite de ${d.titulo} (${a.dias} dias)`})
        ON CONFLICT (prestador_id, chave) WHERE chave IS NOT NULL DO NOTHING RETURNING id`;
      if (!nova) continue;
      const [env] = await sql<Row[]>`SELECT signatarios FROM assinaturas WHERE pj_documento_id = ${d.id} AND status = 'enviado' LIMIT 1`;
      const naAutentique = env ? (await import("./assinaturas.service.ts")).linkDe(env, p.email) : null;
      await falarComPrestador(p, d.titulo, `${primeiro(p.nome)}, o documento "${d.titulo}" ainda aguarda ${env ? "a sua assinatura" : "o seu aceite"}: ${naAutentique ?? linkPortal(p.token)}`);
      if (a.avisarGestao) await avisarGestao(`pj-sem-aceite:${d.id}`, `⏳ ${p.nome} ainda não aceitou: ${d.titulo} (${a.dias} dias).`);
      acoes++; continue;
    }
    if (a.tipo === "renovar") {
      // a condição some depois do UPDATE (o fim vai para a frente), então não repete
      const [ok] = await sql`UPDATE pj_prestadores SET fim_em = ${a.fim}, atualizado_em = now() WHERE id = ${p.id} AND fim_em = ${p.fim_em} AND encerramento IS NULL RETURNING id`;
      if (!ok) continue;
      await evento(p.id, "contrato_renovado", `Contrato renovado sozinho até ${a.fim.split("-").reverse().join("/")} (cláusula de renovação automática; fim anterior em ${String(p.fim_em).split("-").reverse().join("/")})`, "sistema");
      await avisarGestao(`pj-renovado:${p.id}:${a.fim}`, `🔁 ${p.nome}: contrato renovado até ${a.fim.split("-").reverse().join("/")}. Para encerrar ou mudar condições, use a ficha.`);
      acoes++; continue;
    }
    // inativar: a condição some depois do UPDATE, então não repete
    const [ok] = await sql`UPDATE pj_prestadores SET status = 'inativo', atualizado_em = now() WHERE id = ${p.id} AND status = 'ativo' RETURNING id`;
    if (!ok) continue;
    await evento(p.id, "status_inativo", "Encerramento concluído: distrato aceito e lista conferida", "sistema");
    await avisarGestao(`pj-encerrado:${p.id}:${hoje}`, `✅ ${p.nome}: contrato encerrado e prestador inativado.`);
    acoes++;
  }
  // calendário de obrigações: `avisar` já garante uma vez por chave
  for (const r of EP.rotinasDeHoje(hoje, cfg.rotinas)) await avisarGestao(r.chave, r.texto);
  return { acoes };
}
