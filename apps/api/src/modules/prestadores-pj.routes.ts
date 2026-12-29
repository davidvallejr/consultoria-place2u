/**
 * Prestadores PJ — rotas.
 *  Painel (/api/prestadores-pj, só gestão: diretor e head): lista por estrutura × avulsos, ficha, importação, convite (link do portal),
 *    mês (sugestões, notas, resumo), emitir pelo gateway, aprovar/reprovar, marcar pago, conciliação CSV, configuração.
 *  Público (/api/public/pj): portal do prestador pelo link (sem senha) e autocadastro pelo link da empresa.
 */
import { Hono } from "hono";
import { z } from "zod";
import { prestadores as PJ, esteiraPJ as EP, provasPJ as PV, todaySP } from "@place2u/domain";
import { sql } from "../db.ts";
import { env } from "../env.ts";
import { AppError, body, forbidden, notFound } from "../lib/http.ts";
import { requireAdmin, newToken, clientIp, type Viewer } from "../lib/auth.ts";
import { audit } from "../lib/audit.ts";
import { rateLimit } from "../lib/ratelimit.ts";
import {
  CAMPOS_CADASTRO, carteiras, configPJ, csvConciliacao, emitirDaSugestao, enviarCertificado, evento, importar, normalizarCadastro, pessoasDoPainel, podeGerir, podeVer,
  prestadorDoUsuario, receberXml, rodadaLembretes, salvarConfigPJ, valoresDoMes, vincularPessoas, visaoConfig, visaoDoMes, visaoPrestador,
} from "./prestadores-pj.service.ts";
import { rhRoutes } from "./rh.routes.ts";
import { atualizar as atualizarAssinatura, linkDe } from "./assinaturas.service.ts";
import { conferirEntrega, declararAutonomia, dossie, dossieHtml, enviarEntrega, entregasDe, sinaisDaBase, sinaisDe, travaDaNota } from "./prestadores-provas.service.ts";
import { aceitarDocumento, aoAlterarCondicoes, aoAtivar, cancelarDocumento, cancelarEncerramento, documentosDe, documentosDoPortal, gerarDocumento, iniciarEncerramento, integracaoDe, marcarEncerramento, previaDocumento, rodadaEsteira } from "./prestadores-esteira.service.ts";

type Row = Record<string, any>;
const PVP = PV.PERGUNTAS_AUTONOMIA;
const gestao = async (v: Viewer) => { if (!(await podeGerir(v))) throw forbidden("Alterar prestadores PJ é da diretoria, do administrativo e do financeiro."); return v; };
const linkPortal = (token: string) => `${env.PUBLIC_URL}/pj/${token}`;
const competenciaSchema = z.string().regex(/^\d{4}-\d{2}(-01)?$/).transform((s) => (s.length === 7 ? `${s}-01` : s));

const opt = <T extends z.ZodTypeAny>(s: T) => s.nullable().optional();
const cadastroSchema = z.object({
  nome: z.string().trim().min(2).max(120),
  cpf: opt(z.string().trim().max(20)), data_nascimento: opt(z.string().trim().max(12)), email: opt(z.string().trim().email().max(160)), telefone: opt(z.string().trim().max(30)),
  cargo: opt(z.string().trim().max(80)), atividade: opt(z.string().trim().max(80)), area: opt(z.string().trim().max(60)),
  cnpj: opt(z.string().trim().max(20)), razao_social: opt(z.string().trim().max(160)), regime: opt(z.enum(["mei", "me_epp", "nao_optante"])), inscricao_municipal: opt(z.string().trim().max(30)),
  cep: opt(z.string().trim().max(10)), logradouro: opt(z.string().trim().max(160)), numero: opt(z.string().trim().max(20)), complemento: opt(z.string().trim().max(120)), bairro: opt(z.string().trim().max(80)),
  cidade: opt(z.string().trim().max(80)), uf: opt(z.string().trim().length(2)), codigo_municipio: opt(z.string().regex(/^\d{7}$/, "Código IBGE tem 7 dígitos.")),
  pix_tipo: opt(z.enum(["cnpj", "cpf", "email", "telefone", "aleatoria"])), pix_chave: opt(z.string().trim().max(120)),
});
const gestaoSchema = cadastroSchema.extend({
  vinculo: z.enum(["rotina", "avulso"]).optional(), grupo: z.string().refine((g) => PJ.GRUPOS.some((x) => x.k === g), "Grupo inválido.").optional(),
  status: z.enum(["pendente", "ativo", "inativo"]).optional(), inicio_em: opt(z.string().regex(/^\d{4}-\d{2}-\d{2}$/)), fim_em: opt(z.string().regex(/^\d{4}-\d{2}-\d{2}$/)), motivo_saida: opt(z.string().trim().max(200)),
  valor_mensal_centavos: opt(z.number().int().min(0).max(100_000_00)), valor_por_cliente_centavos: opt(z.number().int().min(0).max(100_000_00)), descricao_servico: opt(z.string().trim().max(500)), codigo_tributacao: opt(z.string().regex(/^\d{6}$/, "cTribNac tem 6 dígitos.")),
  vt_diaria_centavos: opt(z.number().int().min(0).max(100_000)), dias_presenciais_semana: opt(z.number().int().min(0).max(5)),
  pix_no_cpf_autorizado: z.boolean().optional(), observacoes: opt(z.string().trim().max(2000)), especialista_id: opt(z.string().uuid()),
});

function validarDocs(b: Row) {
  if (b.cpf && !PJ.cpfValido(b.cpf)) throw new AppError(422, "CPF inválido (confira os dígitos).");
  if (b.cnpj && !PJ.cnpjValido(b.cnpj)) throw new AppError(422, "CNPJ inválido (confira os dígitos).");
}

export const prestadoresPjRoutes = new Hono();
prestadoresPjRoutes.use("*", async (c, next) => {
  // consultar: diretoria, head, administrativo e financeiro; alterar: só quem gere (head analisa, não opera)
  if (["GET", "HEAD"].includes(c.req.method)) { if (!(await podeVer(c.get("viewer")))) throw forbidden("Prestadores PJ é da diretoria, do administrativo e do financeiro."); }
  else await gestao(c.get("viewer"));
  await next();
});

/* ───────── configuração ───────── */

prestadoresPjRoutes.get("/config", async (c) => {
  const usuarios = await sql<Row[]>`SELECT id, nome, email, papel FROM usuarios WHERE ativo AND papel NOT IN ('admin','head','cliente') ORDER BY nome`;
  return c.json({ ...visaoConfig(await configPJ()), usuarios, grupos: { rotina: PJ.GRUPOS_ROTINA, avulso: PJ.GRUPOS_AVULSO } });
});
prestadoresPjRoutes.put("/config", async (c) => {
  requireAdmin(c.get("viewer"));
  const b = await body(c, z.object({
    dia_limite: z.number().int().min(1).max(28).optional(),
    codigo_tributacao_padrao: z.string().regex(/^\d{6}$/).optional(),
    tomador: z.object({ cnpj: z.string(), razao_social: z.string().min(2).max(160), email: z.string().email().nullable(), codigo_municipio: z.string().regex(/^\d{7}$/), cep: z.string(), logradouro: z.string().min(2), numero: z.string().min(1), complemento: z.string().nullable(), bairro: z.string().min(2), cidade: z.string().min(2), uf: z.string().length(2) }).optional(),
    autocadastro: z.object({ ligado: z.boolean(), exige_aprovacao: z.boolean() }).optional(),
    gateway: z.object({ provedor: z.literal("focus"), token: z.string().trim().min(10).max(200), ambiente: z.enum(["homologacao", "producao"]) }).nullable().optional(),
    aprovacao_automatica: z.boolean().optional(),
    exige_sugestao: z.boolean().optional(),
    lembretes: z.object({ ligado: z.boolean(), antes_do_prazo: z.number().int().min(1).max(15).nullable(), atraso: z.array(z.number().int().min(1).max(30)).max(5), sem_nota: z.array(z.number().int().min(15).max(120)).max(5), das_mei: z.boolean(), vigencia: z.array(z.number().int().min(1).max(120)).max(5).default(PJ.LEMBRETES_PADRAO.vigencia) }).optional(),
    acesso: z.array(z.string().uuid()).max(30).optional(),
    dia_pagamento: z.number().int().min(1).max(28).optional(),
    esteira: z.object({
      ligada: z.boolean(), vigencia_meses: z.number().int().min(1).max(60), link_cadastro_equipe: z.string().trim().url().max(300).nullable(),
      modelos: z.object({ contrato: z.string().trim().min(50).max(60_000), aditivo: z.string().trim().min(50).max(60_000), distrato: z.string().trim().min(50).max(60_000) }),
      encerramento: z.array(z.string().trim().min(2).max(120)).max(20), cobrar_aceite: z.array(z.number().int().min(1).max(30)).max(4), renovacao_automatica: z.boolean().default(true),
    }).optional(),
    rotinas: z.array(z.object({ k: z.string().regex(/^[a-z0-9_]{2,30}$/), dia: z.number().int().min(1).max(31).optional(), dia_semana: z.number().int().min(0).max(6).optional(), titulo: z.string().trim().min(3).max(160), antecedencia: z.number().int().min(0).max(10) })
      .refine((x) => (x.dia == null) !== (x.dia_semana == null), "Cada rotina tem um dia do mês ou um dia da semana.")).max(40).optional(),
    provas: z.object({ exige_entrega: z.boolean(), minimo_evidencias: z.number().int().min(1).max(10), lembrar_antes: z.number().int().min(1).max(15), conferir_em: z.number().int().min(1).max(15) }).optional(),
    rh: z.object({ antecedencia_lote: z.number().int().min(0).max(15), dia_vt: z.number().int().min(1).max(31), dia_va: z.number().int().min(1).max(31), ferias_marcos: z.array(z.number().int().min(1).max(180)).max(5), estagio_marcos: z.array(z.number().int().min(1).max(120)).max(5),
      regras: z.object({ vt_desconto_pct: z.number().min(0).max(6), va_minimo_centavos: z.number().int().min(0).max(100_000) }) }).optional(),
  }));
  // modelo com {{campo}} que não existe nunca entra: o erro aparece na hora de salvar, não na hora de gerar
  for (const [tipo, texto] of Object.entries(b.esteira?.modelos ?? {})) {
    const errados = [...texto.matchAll(/\{\{\s*([a-z_]+)\s*\}\}/gi)].map((m) => m[1]!.toLowerCase()).filter((k) => !(EP.CAMPOS_MODELO as readonly string[]).includes(k));
    if (errados.length) throw new AppError(422, `Modelo de ${tipo}: campo que não existe: ${[...new Set(errados)].map((k) => `{{${k}}}`).join(", ")}.`);
  }
  if (b.tomador && !PJ.cnpjValido(b.tomador.cnpj)) throw new AppError(422, "CNPJ do tomador inválido.");
  const atual = await configPJ();
  const novo = await salvarConfigPJ({
    ...(b.dia_limite ? { dia_limite: b.dia_limite } : {}), ...(b.codigo_tributacao_padrao ? { codigo_tributacao_padrao: b.codigo_tributacao_padrao } : {}),
    ...(b.tomador ? { tomador: { ...b.tomador, cnpj: PJ.soDigitos(b.tomador.cnpj), cep: PJ.soDigitos(b.tomador.cep) } } : {}),
    ...(b.autocadastro ? { autocadastro: { codigo: b.autocadastro.ligado ? atual.autocadastro.codigo ?? newToken(9) : null, exige_aprovacao: b.autocadastro.exige_aprovacao } } : {}),
    ...(b.gateway !== undefined ? { gateway: b.gateway } : {}),
    ...(b.aprovacao_automatica !== undefined ? { aprovacao_automatica: b.aprovacao_automatica } : {}),
    ...(b.exige_sugestao !== undefined ? { exige_sugestao: b.exige_sugestao } : {}),
    ...(b.lembretes ? { lembretes: { ...b.lembretes, atraso: [...new Set(b.lembretes.atraso)].sort((x, y) => x - y), sem_nota: [...new Set(b.lembretes.sem_nota)].sort((x, y) => x - y), vigencia: [...new Set(b.lembretes.vigencia)].sort((x, y) => y - x) } } : {}),
    ...(b.acesso ? { acesso: b.acesso } : {}),
    ...(b.dia_pagamento ? { dia_pagamento: b.dia_pagamento } : {}),
    // "desde" marca o dia em que ligou: só quem entra a partir daí recebe contrato sozinho
    ...(b.esteira ? { esteira: { ...b.esteira, desde: b.esteira.ligada ? atual.esteira.desde ?? todaySP() : null, cobrar_aceite: [...new Set(b.esteira.cobrar_aceite)].sort((x, y) => x - y), encerramento: [...new Set(b.esteira.encerramento)] } } : {}),
    ...(b.rotinas ? { rotinas: b.rotinas as EP.Rotina[] } : {}),
    ...(b.rh ? { rh: b.rh } : {}),
    ...(b.provas ? { provas: b.provas } : {}),
  });
  await audit(sql, { userId: c.get("viewer").userId, entidade: "config", entidadeId: "prestadores_pj", acao: "editar", depois: { ...visaoConfig(novo) } });
  return c.json(visaoConfig(novo));
});

// RH e departamento pessoal (CLT, estágio, ausências, vales, processos): mesmas permissões deste módulo
prestadoresPjRoutes.route("/rh", rhRoutes);

/* ───────── cadastro ───────── */

prestadoresPjRoutes.get("/", async (c) => {
  const rows = await sql<Row[]>`SELECT p.*, e.nome AS pessoa_nome, (SELECT max(competencia) FROM pj_notas n WHERE n.prestador_id = p.id AND n.status_fiscal = 'autorizada') AS ultima_nota
    FROM pj_prestadores p LEFT JOIN especialistas e ON e.id = p.especialista_id ORDER BY p.vinculo, p.grupo, p.nome`;
  const cfg = await configPJ();
  const cart = await carteiras(rows.map((r) => r.especialista_id).filter(Boolean));
  return c.json({
    items: rows.map((r) => ({ ...visaoPrestador(r, { cpfCompleto: false }), link_portal: linkPortal(r.token), clientes_ativos: r.especialista_id ? cart.get(r.especialista_id)?.length ?? 0 : null })),
    autocadastro: cfg.autocadastro.codigo ? `${env.PUBLIC_URL}/pj/cadastro/${cfg.autocadastro.codigo}` : null,
  });
});

/** pessoas do painel, para ligar ao prestador */
prestadoresPjRoutes.get("/pessoas", async (c) => c.json(await pessoasDoPainel()));
/** liga sozinho quem tem par claro (e-mail ou primeiro + último nome) */
prestadoresPjRoutes.post("/vincular", async (c) => c.json(await vincularPessoas(c.get("viewer").nome)));
/** roda a régua de lembretes agora (a rodada automática roda a cada 5 min, das 9h às 20h) */
prestadoresPjRoutes.post("/lembretes/rodar", async (c) => c.json(await rodadaLembretes()));

prestadoresPjRoutes.get("/:id{[0-9a-f-]{36}}", async (c) => {
  const [p] = await sql<Row[]>`SELECT * FROM pj_prestadores WHERE id = ${c.req.param("id")}`;
  if (!p) throw notFound("Prestador não encontrado.");
  const notas = await sql<Row[]>`SELECT * FROM pj_notas WHERE prestador_id = ${p.id} ORDER BY competencia DESC, criado_em DESC LIMIT 36`;
  const sugestoes = await sql<Row[]>`SELECT * FROM pj_sugestoes WHERE prestador_id = ${p.id} ORDER BY competencia DESC LIMIT 36`;
  const eventos = await sql<Row[]>`SELECT * FROM pj_eventos WHERE prestador_id = ${p.id} ORDER BY em DESC LIMIT 60`;
  const [pessoa] = p.especialista_id ? await sql<Row[]>`SELECT e.id, e.nome, e.cargo, e.ativo, u.email FROM especialistas e LEFT JOIN usuarios u ON u.id = e.usuario_id WHERE e.id = ${p.especialista_id}` : [];
  const carteira = p.especialista_id ? (await carteiras([p.especialista_id])).get(p.especialista_id) ?? [] : [];
  const valor = (await valoresDoMes([p])).get(p.id)!;
  return c.json({ prestador: { ...visaoPrestador(p, { cpfCompleto: c.get("viewer").isAdmin }), link_portal: linkPortal(p.token) }, pessoa: pessoa ?? null, carteira, valor_mes: valor, notas, sugestoes, eventos,
    documentos: await documentosDe(p.id), integracao: await integracaoDe(p), lista_encerramento: (await configPJ()).esteira.encerramento,
    entregas: await entregasDe(p.id), ...(await sinaisDe(p)), exige_entrega: (await configPJ()).provas.exige_entrega });
});

prestadoresPjRoutes.post("/", async (c) => {
  const b = normalizarCadastro(await body(c, gestaoSchema));
  validarDocs(b);
  const grupo = b.grupo ?? PJ.grupoDoCargo(b.cargo, b.area);
  const [p] = await sql<Row[]>`INSERT INTO pj_prestadores ${sql(Object.fromEntries(Object.entries({ ...b, grupo }).filter(([, v]) => v !== undefined)) as never)} RETURNING *`;
  await evento(p!.id, "cadastro", "Cadastrado no painel", c.get("viewer").nome);
  return c.json({ ...visaoPrestador(p!, { cpfCompleto: true }), link_portal: linkPortal(p!.token) }, 201);
});

prestadoresPjRoutes.patch("/:id{[0-9a-f-]{36}}", async (c) => {
  const b = normalizarCadastro(await body(c, gestaoSchema.partial()));
  validarDocs(b);
  const campos = Object.fromEntries(Object.entries(b).filter(([, v]) => v !== undefined));
  if (!Object.keys(campos).length) throw new AppError(422, "Nada para alterar.");
  const [antes] = await sql<Row[]>`SELECT * FROM pj_prestadores WHERE id = ${c.req.param("id")}`;
  if (!antes) throw notFound("Prestador não encontrado.");
  const [p] = await sql<Row[]>`UPDATE pj_prestadores SET ${sql(campos as never)}, atualizado_em = now() WHERE id = ${antes.id} RETURNING *`;
  const mudou = Object.keys(campos).filter((k) => String(antes[k] ?? "") !== String(p![k] ?? ""));
  if (mudou.length) await evento(p!.id, b.status && b.status !== antes.status ? `status_${b.status}` : "edicao", `Alterado: ${mudou.join(", ")}`, c.get("viewer").nome);
  // gatilho da esteira: aprovado → o contrato sai sozinho (se a esteira estiver ligada)
  if (p!.status === "ativo" && antes.status !== "ativo") await aoAtivar(p!.id, c.get("viewer").nome);
  // mudou valor, função ou escopo: o aditivo sai sozinho
  else if (mudou.length) await aoAlterarCondicoes(p!.id, mudou, c.get("viewer").nome);
  return c.json({ ...visaoPrestador(p!, { cpfCompleto: c.get("viewer").isAdmin }), link_portal: linkPortal(p!.token) });
});

/* ───────── esteira: documentos e encerramento ───────── */

const tipoDoc = z.enum(["contrato", "aditivo", "distrato"]);
const idPrestador = "/:id{[0-9a-f-]{36}}";
/** o texto como vai sair e o que falta no cadastro, sem gravar nada */
prestadoresPjRoutes.get(`${idPrestador}/documentos/previa`, async (c) => {
  const tipo = tipoDoc.parse(c.req.query("tipo"));
  const { titulo, texto, faltam, desconhecidos } = await previaDocumento(c.req.param("id"), tipo);
  return c.json({ titulo, texto, faltam, desconhecidos });
});
prestadoresPjRoutes.post(`${idPrestador}/documentos`, async (c) => {
  const b = await body(c, z.object({ tipo: tipoDoc }));
  return c.json(await gerarDocumento(c.req.param("id"), b.tipo, c.get("viewer").nome), 201);
});
/** o texto de um documento (a gestão confere o que foi aceito) */
prestadoresPjRoutes.get("/documentos/:doc{[0-9a-f-]{36}}", async (c) => {
  const [d] = await sql<Row[]>`SELECT id, prestador_id, tipo, titulo, status, conteudo, hash, criado_em, criado_por, aceito_em, aceite FROM pj_documentos WHERE id = ${c.req.param("doc")}`;
  if (!d) throw notFound("Documento não encontrado.");
  return c.json(d);
});
prestadoresPjRoutes.post("/documentos/:doc{[0-9a-f-]{36}}/cancelar", async (c) => c.json(await cancelarDocumento(c.req.param("doc"), c.get("viewer").nome)));
prestadoresPjRoutes.post(`${idPrestador}/encerramento`, async (c) => {
  const b = await body(c, z.object({ fim_em: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), motivo_saida: opt(z.string().trim().max(200)) }));
  return c.json(await iniciarEncerramento(c.req.param("id"), b, c.get("viewer").nome), 201);
});
prestadoresPjRoutes.delete(`${idPrestador}/encerramento`, async (c) => c.json(await cancelarEncerramento(c.req.param("id"), c.get("viewer").nome)));
prestadoresPjRoutes.put(`${idPrestador}/encerramento/item`, async (c) => {
  const b = await body(c, z.object({ item: z.string().trim().min(2).max(120), feito: z.boolean() }));
  return c.json(await marcarEncerramento(c.req.param("id"), b.item, b.feito, c.get("viewer").nome));
});
/** pergunta agora à Autentique a situação de um envio (em vez de esperar a rodada) */
prestadoresPjRoutes.post("/assinaturas/:ass{[0-9a-f-]{36}}/atualizar", async (c) => c.json(await atualizarAssinatura(c.req.param("ass"))));
// ── provas: sinais de risco da base, conferência da entrega e dossiê
prestadoresPjRoutes.get("/sinais", async (c) => c.json({ items: await sinaisDaBase() }));
prestadoresPjRoutes.post("/entregas/:ent{[0-9a-f-]{36}}/conferir", async (c) => {
  const b = await body(c, z.object({ aceitar: z.boolean(), observacao: opt(z.string().trim().max(500)) }));
  return c.json(await conferirEntrega(c.req.param("ent"), b, c.get("viewer").nome));
});
/** página para imprimir ou salvar em PDF */
prestadoresPjRoutes.get(`${idPrestador}/dossie`, async (c) => c.html(dossieHtml(await dossie(c.req.param("id"), c.get("viewer").nome))));
/** roda a esteira agora (a automática roda a cada 5 min, das 9h às 20h) */
prestadoresPjRoutes.post("/esteira/rodar", async (c) => c.json(await rodadaEsteira(new Date(), { forcar: true })));

/** gera um link novo do portal (o anterior para de funcionar) */
prestadoresPjRoutes.post("/:id{[0-9a-f-]{36}}/novo-link", async (c) => {
  const [p] = await sql<Row[]>`UPDATE pj_prestadores SET token = novo_token(20), atualizado_em = now() WHERE id = ${c.req.param("id")} RETURNING id, token`;
  if (!p) throw notFound("Prestador não encontrado.");
  await evento(p.id, "convite", "Link do portal renovado (o anterior foi desativado)", c.get("viewer").nome);
  return c.json({ link_portal: linkPortal(p.token) });
});

prestadoresPjRoutes.post("/importar", async (c) => {
  const b = await body(c, z.object({ linhas: z.array(z.object({
    notion_page_id: opt(z.string().max(80)), nome: z.string().trim().min(2).max(120), cargo: opt(z.string().max(80)), area: opt(z.string().max(60)), email: opt(z.string().email().max(160).or(z.literal("").transform(() => null))),
    telefone: opt(z.string().max(40)), cnpj: opt(z.string().max(25)), cpf: opt(z.string().max(20)), data_nascimento: opt(z.string().max(12)), inicio_em: opt(z.string().max(12)),
    cep: opt(z.string().max(12)), logradouro: opt(z.string().max(160)), numero: opt(z.string().max(20)), complemento: opt(z.string().max(120)), bairro: opt(z.string().max(80)), cidade: opt(z.string().max(80)), uf: opt(z.string().max(2)),
    vinculo: z.enum(["rotina", "avulso"]).optional(), grupo: opt(z.string().max(30)), valor_mensal_centavos: opt(z.number().int().min(0)),
  })).min(1).max(500) }));
  const r = await importar(b.linhas, c.get("viewer").nome);
  await audit(sql, { userId: c.get("viewer").userId, entidade: "pj_prestadores", acao: "importar", depois: { criados: r.criados, atualizados: r.atualizados, erros: r.erros.length } });
  return c.json(r);
});

/* ───────── mês: sugestões, notas, pagamento ───────── */

prestadoresPjRoutes.get("/mes", async (c) => {
  const comp = competenciaSchema.parse(c.req.query("competencia") ?? PJ.competenciaDe(todaySP()));
  return c.json(await visaoDoMes(comp));
});

/** cria as sugestões do mês: uma por prestador ativo com valor mensal (ou a lista informada). Não duplica. */
prestadoresPjRoutes.post("/sugestoes/gerar", async (c) => {
  const b = await body(c, z.object({ competencia: competenciaSchema, prestadores: z.array(z.string().uuid()).max(500).optional() }));
  const cfg = await configPJ();
  const prazo = PJ.prazoDaCompetencia(b.competencia, cfg.dia_limite);
  const alvo = await sql<Row[]>`SELECT p.* FROM pj_prestadores p WHERE p.status = 'ativo' AND (p.valor_mensal_centavos > 0 OR p.valor_por_cliente_centavos > 0)
    AND (${b.prestadores ?? null}::uuid[] IS NULL OR p.id = ANY(${b.prestadores ?? null}::uuid[]))
    AND NOT EXISTS (SELECT 1 FROM pj_sugestoes s WHERE s.prestador_id = p.id AND s.competencia = ${b.competencia} AND s.tipo = 'mensal' AND s.status <> 'cancelada')`;
  const valores = await valoresDoMes(alvo);
  let criadas = 0;
  for (const p of alvo) {
    const { valor, clientes } = valores.get(p.id)!;
    if (valor <= 0) continue;
    const base = p.descricao_servico || `Prestação de serviços de ${(p.atividade || p.cargo || "consultoria").toLowerCase()} — ${PJ.rotuloCompetencia(b.competencia)}`;
    const descricao = p.valor_por_cliente_centavos > 0 ? `${base} (${clientes} cliente${clientes === 1 ? "" : "s"} ativo${clientes === 1 ? "" : "s"} na carteira)` : base;
    await sql`INSERT INTO pj_sugestoes ${sql({ prestador_id: p.id, competencia: b.competencia, tipo: "mensal", descricao, valor_centavos: valor, prazo, criado_por: c.get("viewer").userId } as never)}`;
    criadas++;
  }
  return c.json({ criadas, prazo });
});

prestadoresPjRoutes.post("/sugestoes", async (c) => {
  const b = await body(c, z.object({ prestador_id: z.string().uuid(), competencia: competenciaSchema, tipo: z.enum(["mensal", "bonificacao", "comissao", "projeto", "reembolso"]), descricao: z.string().trim().min(3).max(500),
    valor_centavos: z.number().int().positive().optional(), fixo_centavos: z.number().int().min(0).optional(), pct: z.number().min(0).max(100).optional(), base_centavos: z.number().int().min(0).optional(), prazo: opt(z.string().regex(/^\d{4}-\d{2}-\d{2}$/)) }));
  const valor = b.valor_centavos ?? PJ.valorDaSugestao(b.fixo_centavos ?? 0, b.pct, b.base_centavos);
  if (valor <= 0) throw new AppError(422, "Informe o valor (ou fixo + percentual sobre a base).");
  const cfg = await configPJ();
  const [s] = await sql<Row[]>`INSERT INTO pj_sugestoes ${sql({ prestador_id: b.prestador_id, competencia: b.competencia, tipo: b.tipo, descricao: b.descricao, valor_centavos: valor, prazo: b.prazo ?? PJ.prazoDaCompetencia(b.competencia, cfg.dia_limite), criado_por: c.get("viewer").userId } as never)} RETURNING *`;
  await evento(b.prestador_id, "sugestao", `${b.tipo} de ${(valor / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })} em ${PJ.rotuloCompetencia(b.competencia)}`, c.get("viewer").nome);
  return c.json(s, 201);
});

prestadoresPjRoutes.patch("/sugestoes/:id", async (c) => {
  const b = await body(c, z.object({ descricao: z.string().trim().min(3).max(500).optional(), valor_centavos: z.number().int().positive().optional(), prazo: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(), status: z.enum(["rascunho", "enviada", "cancelada"]).optional() }));
  const [s] = await sql<Row[]>`UPDATE pj_sugestoes SET ${sql(Object.fromEntries(Object.entries({ ...b, ...(b.status === "enviada" ? { enviada_em: new Date() } : {}) }).filter(([, v]) => v !== undefined)) as never)}
    WHERE id = ${c.req.param("id")} AND status <> 'faturada' RETURNING *`;
  if (!s) throw new AppError(409, "Sugestão não encontrada ou já faturada.");
  return c.json(s);
});

/** libera as sugestões do mês para os prestadores (aparecem no portal de cada um) */
prestadoresPjRoutes.post("/sugestoes/enviar", async (c) => {
  const b = await body(c, z.object({ competencia: competenciaSchema }));
  const rs = await sql<Row[]>`UPDATE pj_sugestoes SET status = 'enviada', enviada_em = now() WHERE competencia = ${b.competencia} AND status = 'rascunho' RETURNING prestador_id`;
  for (const r of rs) await evento(r.prestador_id, "sugestao_enviada", `Sugestão de ${PJ.rotuloCompetencia(b.competencia)} liberada no portal`, c.get("viewer").nome);
  return c.json({ enviadas: rs.length });
});

prestadoresPjRoutes.post("/sugestoes/:id/emitir", async (c) => c.json(await emitirDaSugestao(c.req.param("id"), c.get("viewer").nome)));

/** a gestão anexa o XML pelo prestador (quando ele mandou por WhatsApp, por exemplo) */
prestadoresPjRoutes.post("/:id{[0-9a-f-]{36}}/notas", async (c) => {
  const [p] = await sql<Row[]>`SELECT * FROM pj_prestadores WHERE id = ${c.req.param("id")}`;
  if (!p) throw notFound("Prestador não encontrado.");
  const { xml, pdf, sugestaoId } = await arquivosDaNota(c);
  return c.json(await receberXml(p, xml, { sugestaoId, pdf, por: c.get("viewer").nome }), 201);
});

/** com a exigência ligada, nota sem entrega conferida no mês não é aprovada nem paga (não há atalho manual) */
async function exigeEntrega(notaId: string) {
  const [n] = await sql<Row[]>`SELECT prestador_id, competencia FROM pj_notas WHERE id = ${notaId}`;
  const trava = n ? await travaDaNota(n.prestador_id, n.competencia) : null;
  if (trava) throw new AppError(409, trava);
}
prestadoresPjRoutes.post("/notas/:id/aprovar", async (c) => {
  const v = c.get("viewer");
  await exigeEntrega(c.req.param("id"));
  const [n] = await sql<Row[]>`UPDATE pj_notas SET aprovacao = 'aprovada', aprovacao_motivo = NULL, aprovado_por = ${v.userId}, aprovado_em = now() WHERE id = ${c.req.param("id")} AND status_fiscal = 'autorizada' AND pagamento = 'pendente' RETURNING *`;
  if (!n) throw new AppError(409, "Só nota autorizada e ainda não paga pode ser aprovada.");
  await evento(n.prestador_id, "nota_aprovada", `Nota ${n.numero ?? ""} aprovada`, v.nome, n.id);
  return c.json(n);
});
prestadoresPjRoutes.post("/notas/:id/reprovar", async (c) => {
  const v = c.get("viewer");
  const b = await body(c, z.object({ motivo: z.string().trim().min(3).max(300) }));
  const [n] = await sql<Row[]>`UPDATE pj_notas SET aprovacao = 'reprovada', aprovacao_motivo = ${b.motivo}, aprovado_por = ${v.userId}, aprovado_em = now() WHERE id = ${c.req.param("id")} AND pagamento = 'pendente' RETURNING *`;
  if (!n) throw new AppError(409, "Nota não encontrada ou já paga.");
  if (n.sugestao_id) await sql`UPDATE pj_sugestoes SET status = 'enviada' WHERE id = ${n.sugestao_id}`;
  await evento(n.prestador_id, "nota_reprovada", `Nota ${n.numero ?? ""} reprovada: ${b.motivo}`, v.nome, n.id);
  return c.json(n);
});
/** registra o pagamento feito por fora (Pix pelo banco). A remessa automática fica para a etapa do VallePay. */
prestadoresPjRoutes.post("/notas/:id/pagar", async (c) => {
  const v = c.get("viewer");
  const b = await body(c, z.object({ pago_em: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(), referencia: opt(z.string().trim().max(120)) }));
  await exigeEntrega(c.req.param("id"));
  const [n] = await sql<Row[]>`UPDATE pj_notas SET pagamento = 'pago', pago_em = ${b.pago_em ?? todaySP()}, pagamento_ref = ${b.referencia ?? null} WHERE id = ${c.req.param("id")} AND aprovacao = 'aprovada' AND pagamento = 'pendente' RETURNING *`;
  if (!n) throw new AppError(409, "Só nota aprovada e não paga pode ser marcada como paga.");
  await evento(n.prestador_id, "pagamento", `Nota ${n.numero ?? ""} paga (${(n.valor_liquido_centavos / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })})`, v.nome, n.id);
  return c.json(n);
});

prestadoresPjRoutes.get("/conciliacao.csv", async (c) => {
  const comp = competenciaSchema.parse(c.req.query("competencia") ?? PJ.competenciaDe(todaySP()));
  c.header("content-type", "text/csv; charset=utf-8");
  c.header("content-disposition", `attachment; filename="conciliacao-prestadores-${comp.slice(0, 7)}.csv"`);
  return c.body(await csvConciliacao(comp));
});

/* ───────── arquivos da nota (multipart) ───────── */

async function arquivosDaNota(c: any): Promise<{ xml: string; pdf: { nome: string; dados: Buffer } | null; sugestaoId: string | null }> {
  const form = await c.req.formData().catch(() => null);
  const x = form?.get("xml");
  if (!(x instanceof File) || !x.size) throw new AppError(422, "Anexe o XML da nota (arquivo .xml).");
  if (x.size > 2 * 1024 * 1024) throw new AppError(422, "XML acima de 2 MB.");
  const p = form.get("pdf");
  if (p instanceof File && p.size > 10 * 1024 * 1024) throw new AppError(422, "PDF acima de 10 MB.");
  const sug = String(form.get("sugestao_id") ?? "").trim();
  return {
    xml: await x.text(),
    pdf: p instanceof File && p.size ? { nome: p.name || "nota.pdf", dados: Buffer.from(await p.arrayBuffer()) } : null,
    sugestaoId: /^[0-9a-f-]{36}$/.test(sug) ? sug : null,
  };
}

/* ───────── portal do prestador (público, pelo link) ───────── */

export const prestadoresPjPublicRoutes = new Hono();
async function porToken(token: string) {
  if (!/^[\w-]{16,60}$/.test(token)) throw notFound("Link inválido.");
  const [p] = await sql<Row[]>`SELECT * FROM pj_prestadores WHERE token = ${token} AND status <> 'inativo'`;
  if (!p) throw notFound("Link inválido ou desativado. Peça um novo à empresa.");
  return p;
}

prestadoresPjPublicRoutes.get("/pj/:token", rateLimit("pj-ver", 120, 60_000), async (c) => {
  const p = await porToken(c.req.param("token"));
  const cfg = await configPJ();
  const sugestoes = await sql<Row[]>`SELECT id, competencia, tipo, descricao, valor_centavos, prazo, status FROM pj_sugestoes WHERE prestador_id = ${p.id} AND status IN ('enviada','faturada') ORDER BY competencia DESC LIMIT 12`;
  const notas = await sql<Row[]>`SELECT id, competencia, numero, valor_bruto_centavos, valor_liquido_centavos, status_fiscal, erro_fiscal, aprovacao, aprovacao_motivo, pagamento, pago_em, divergencias FROM pj_notas WHERE prestador_id = ${p.id} ORDER BY competencia DESC, criado_em DESC LIMIT 24`;
  const { cpf: _c, observacoes: _o, valor_mensal_centavos: _v, ...cad } = visaoPrestador(p, { cpfCompleto: false });
  return c.json({
    empresa: { razao_social: cfg.tomador.razao_social, cnpj: PJ.formatarCNPJ(cfg.tomador.cnpj), endereco: `${cfg.tomador.logradouro}, ${cfg.tomador.numero} — ${cfg.tomador.bairro}, ${cfg.tomador.cidade}/${cfg.tomador.uf}`, cep: PJ.formatarCEP(cfg.tomador.cep), codigo_tributacao: p.codigo_tributacao || cfg.codigo_tributacao_padrao },
    prestador: { ...cad, cpf_ok: PJ.cpfValido(p.cpf) },
    emissao_automatica_disponivel: !!cfg.gateway,
    sugestoes, notas,
    // o texto só vai enquanto o aceite está pendente; depois fica o hash
    entregas: (await entregasDe(p.id)).slice(0, 12), exige_entrega: cfg.provas.exige_entrega, minimo_evidencias: cfg.provas.minimo_evidencias,
    autonomia: p.autonomia ? { respondida_em: p.autonomia.em } : null, perguntas_autonomia: PVP,
    // quando o documento está na Autentique, o prestador recebe só o próprio link (os dos outros signatários não saem daqui)
    documentos: (await documentosDoPortal(p.id)).map(({ conteudo, signatarios, ...d }) => ({ ...d, conteudo: d.status === "pendente" ? conteudo : null,
      link_assinatura: d.assinatura === "enviado" ? linkDe({ signatarios }, p.email) : null })),
  });
});

/** o próprio prestador completa o cadastro (o que estiver vazio ou errado); nome e CNPJ já confirmados só a gestão muda */
prestadoresPjPublicRoutes.patch("/pj/:token", rateLimit("pj-editar", 30, 10 * 60_000), async (c) => {
  const p = await porToken(c.req.param("token"));
  const b = normalizarCadastro(await body(c, cadastroSchema.partial()));
  validarDocs(b);
  if (p.cnpj && b.cnpj && b.cnpj !== p.cnpj && p.status === "ativo") throw new AppError(409, "Para trocar o CNPJ, fale com a empresa.");
  const campos = Object.fromEntries(Object.entries(b).filter(([k, v]) => v !== undefined && (CAMPOS_CADASTRO as readonly string[]).includes(k)));
  if (!Object.keys(campos).length) throw new AppError(422, "Nada para alterar.");
  await sql`UPDATE pj_prestadores SET ${sql(campos as never)}, atualizado_em = now() WHERE id = ${p.id}`;
  await evento(p.id, "cadastro_prestador", `Prestador atualizou: ${Object.keys(campos).join(", ")}`, "prestador");
  return c.json({ ok: true });
});

prestadoresPjPublicRoutes.post("/pj/:token/notas", rateLimit("pj-nota", 20, 10 * 60_000), async (c) => {
  const p = await porToken(c.req.param("token"));
  const { xml, pdf, sugestaoId } = await arquivosDaNota(c);
  const n = await receberXml(p, xml, { sugestaoId, pdf, por: "prestador" });
  return c.json({ id: n.id, numero: n.numero, divergencias: n.divergencias }, 201);
});

/** o prestador registra o que entregou no mês, com as evidências (links e relato) */
prestadoresPjPublicRoutes.post("/pj/:token/entregas", rateLimit("pj-entrega", 20, 10 * 60_000), async (c) => {
  const p = await porToken(c.req.param("token"));
  const b = await body(c, z.object({ competencia: competenciaSchema, descricao: z.string().trim().min(5).max(4000),
    evidencias: z.array(z.object({ tipo: z.enum(["link", "texto"]), valor: z.string().trim().min(5).max(2000), rotulo: opt(z.string().trim().max(120)) })).max(20) }));
  return c.json(await enviarEntrega(p, b, { ip: clientIp(c) }), 201);
});
/** declaração de autonomia: quatro perguntas, respondidas pelo próprio prestador */
prestadoresPjPublicRoutes.post("/pj/:token/autonomia", rateLimit("pj-autonomia", 10, 10 * 60_000), async (c) => {
  const p = await porToken(c.req.param("token"));
  const b = await body(c, z.object({ outros_clientes: z.boolean(), define_horario: z.boolean(), meios_proprios: z.boolean(), pode_substituir: z.boolean(), nome: z.string().trim().min(5).max(120) }));
  return c.json(await declararAutonomia(p, b, { ip: clientIp(c) }));
});

/** aceite do documento: nome completo + CPF, que precisa bater com o cadastro */
prestadoresPjPublicRoutes.post("/pj/:token/documentos/:doc{[0-9a-f-]{36}}/aceitar", rateLimit("pj-aceite", 10, 10 * 60_000), async (c) => {
  const p = await porToken(c.req.param("token"));
  const b = await body(c, z.object({ nome: z.string().trim().min(5).max(120), cpf: z.string().trim().min(11).max(14), li: z.literal(true) }));
  return c.json(await aceitarDocumento(p, c.req.param("doc"), b, { ip: clientIp(c), userAgent: c.req.header("user-agent") ?? null }));
});

/** certificado A1 (.pfx) + senha: repassados ao gateway na hora, nada fica gravado aqui */
prestadoresPjPublicRoutes.post("/pj/:token/certificado", rateLimit("pj-cert", 6, 30 * 60_000), async (c) => {
  const p = await porToken(c.req.param("token"));
  const form = await c.req.formData().catch(() => null);
  const f = form?.get("certificado"); const senha = String(form?.get("senha") ?? "");
  if (!(f instanceof File) || !f.size || !/\.(pfx|p12)$/i.test(f.name)) throw new AppError(422, "Envie o certificado A1 (arquivo .pfx ou .p12).");
  if (f.size > 50 * 1024) throw new AppError(422, "Arquivo grande demais para um certificado A1.");
  if (!senha || senha.length > 100) throw new AppError(422, "Informe a senha do certificado.");
  await enviarCertificado(p, Buffer.from(await f.arrayBuffer()).toString("base64"), senha, "prestador");
  return c.json({ ok: true });
});

/** autocadastro pelo link da empresa: cria o prestador (pendente, se a gestão exige aprovação) e devolve o link do portal dele */
prestadoresPjPublicRoutes.post("/pj/cadastro/:codigo", rateLimit("pj-autocad", 10, 30 * 60_000), async (c) => {
  const cfg = await configPJ();
  if (!cfg.autocadastro.codigo || c.req.param("codigo") !== cfg.autocadastro.codigo) throw notFound("Link de cadastro inválido ou desligado.");
  const b = normalizarCadastro(await body(c, cadastroSchema));
  validarDocs(b);
  if (!b.cnpj || !b.email) throw new AppError(422, "CNPJ e e-mail são obrigatórios.");
  const [dup] = await sql`SELECT 1 FROM pj_prestadores WHERE regexp_replace(cnpj, '\\D', '', 'g') = ${b.cnpj} OR email = ${b.email}`;
  if (dup) throw new AppError(409, "Já existe um cadastro com este CNPJ ou e-mail. Peça à empresa o seu link de acesso.");
  const [p] = await sql<Row[]>`INSERT INTO pj_prestadores ${sql(Object.fromEntries(Object.entries({ ...b, grupo: PJ.grupoDoCargo(b.cargo ?? b.atividade, b.area), origem: "autocadastro", status: cfg.autocadastro.exige_aprovacao ? "pendente" : "ativo" }).filter(([, v]) => v !== undefined)) as never)} RETURNING id, token, status`;
  await evento(p!.id, "cadastro", "Autocadastro pelo link da empresa", "prestador");
  if (p!.status === "ativo") await aoAtivar(p!.id, "sistema");
  return c.json({ link_portal: linkPortal(p!.token), status: p!.status }, 201);
});

/* ───────── a área do próprio prestador dentro do painel (logado) ───────── */

export const minhaPjRoutes = new Hono();
/** o link do portal de quem está logado: o painel mostra o mesmo portal, sem precisar do link */
minhaPjRoutes.get("/", async (c) => {
  const p = await prestadorDoUsuario(c.get("viewer"));
  if (!p) throw notFound("Você ainda não está no cadastro de prestadores. Fale com o financeiro.");
  return c.json({ token: p.token, nome: p.nome });
});
