/**
 * Prestadores PJ — serviço.
 *  config (tomador = a empresa que contrata, gateway de NFS-e, prazos), linha do tempo, importação (Notion / planilha),
 *  nota recebida por XML (lê, confere, guarda), emissão pelo gateway (Focus NFe, NFS-e Nacional) e a rodada que acompanha
 *  as emissões em processamento.
 *  O certificado A1 do prestador vai direto para o gateway (cadastro da empresa lá); aqui só guardamos validade e status.
 */
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { prestadores as PJ, esteiraPJ as EP, rh as RH, provasPJ as PV, todaySP } from "@place2u/domain";
import { sql } from "../db.ts";
import { AppError } from "../lib/http.ts";
import type { Viewer } from "../lib/auth.ts";
import { permissoes as PM } from "@place2u/domain";
import { env } from "../env.ts";
import { avisar, telefoneWhats } from "./avisos.service.ts";
import { enviarEmail } from "./email.service.ts";
import { mensagensLigadas } from "../lib/mensagens.ts";
import { enviarWhatsApp, whatsappConectado } from "./whatsapp.service.ts";
import { pastaUploads } from "../plataforma/consultorias.service.ts";

type Row = Record<string, any>;

/* ───────── config ───────── */

export interface Tomador { cnpj: string; razao_social: string; email: string | null; codigo_municipio: string; cep: string; logradouro: string; numero: string; complemento: string | null; bairro: string; cidade: string; uf: string }
export interface ConfigPJ {
  tomador: Tomador;
  /** dia do mês até quando a nota precisa chegar */
  dia_limite: number;
  /** código de tributação nacional padrão das notas (cTribNac, 6 dígitos) */
  codigo_tributacao_padrao: string;
  /** autocadastro por link: código do link e se o cadastro entra pendente (aprovação da gestão) */
  autocadastro: { codigo: string | null; exige_aprovacao: boolean };
  /** gateway de emissão: sem token = emissão automática desligada (o prestador anexa o XML) */
  gateway: { provedor: "focus"; token: string; ambiente: "homologacao" | "producao" } | null;
  /** nota que bate com o esperado (sem divergência) já entra aprovada */
  aprovacao_automatica: boolean;
  /** só aceita nota de quem tem sugestão em aberto no mês */
  exige_sugestao: boolean;
  /** régua de lembretes (prestador por WhatsApp/e-mail; gestão pelo Discord) */
  lembretes: PJ.ConfigLembretes & { ligado: boolean };
  /** usuários (fora diretor e head) que operam o módulo — ex.: o financeiro */
  acesso: string[];
  /** esteira do contrato: modelos, vigência padrão, lista de encerramento e o liga/desliga */
  esteira: EP.ConfigEsteira;
  /** dia do mês em que as notas aprovadas são pagas (vai no contrato) */
  dia_pagamento: number;
  /** calendário de obrigações avisado à gestão (folha, ponto, vales); roda junto com a esteira */
  rotinas: EP.Rotina[];
  /** RH: dias dos vales, antecedência do lote, marcos de férias e de estágio, regras dos benefícios */
  rh: RH.ConfigRH;
  /** entrega do mês com evidência: se a nota depende dela, quantas evidências, lembretes */
  provas: PV.ConfigProvas;
}

/** Place2u (dados do cadastro na Receita, os mesmos do Contrata PJ). Praia Grande = IBGE 3541000. */
const TOMADOR_PADRAO: Tomador = { cnpj: "34243829000137", razao_social: "PLACE2U GERENCIAMENTO DE VENDAS LTDA", email: "financeiro@place2u.com.br", codigo_municipio: "3541000", cep: "11700030", logradouro: "Rua Guanabara", numero: "97", complemento: null, bairro: "Boqueirão", cidade: "Praia Grande", uf: "SP" };

export async function configPJ(): Promise<ConfigPJ> {
  const [r] = await sql<{ valor: Row }[]>`SELECT valor FROM config WHERE chave = 'prestadores_pj'`;
  const v = r?.valor ?? {};
  return {
    tomador: { ...TOMADOR_PADRAO, ...(v.tomador ?? {}) },
    dia_limite: Number.isInteger(v.dia_limite) ? v.dia_limite : 5,
    codigo_tributacao_padrao: v.codigo_tributacao_padrao ?? "170101",
    autocadastro: { codigo: v.autocadastro?.codigo ?? null, exige_aprovacao: v.autocadastro?.exige_aprovacao ?? true },
    gateway: (await gatewayDaIntegracao()) ?? (v.gateway?.token ? v.gateway : null),
    aprovacao_automatica: !!v.aprovacao_automatica,
    exige_sugestao: !!v.exige_sugestao,
    lembretes: { ...PJ.LEMBRETES_PADRAO, ligado: false, ...(v.lembretes ?? {}) },
    acesso: Array.isArray(v.acesso) ? v.acesso.filter((x: unknown) => typeof x === "string") : [],
    esteira: { ...EP.ESTEIRA_PADRAO, ...(v.esteira ?? {}), modelos: { ...EP.ESTEIRA_PADRAO.modelos, ...(v.esteira?.modelos ?? {}) } },
    dia_pagamento: Number.isInteger(v.dia_pagamento) ? v.dia_pagamento : 20,
    rotinas: Array.isArray(v.rotinas) ? v.rotinas : EP.ROTINAS_PADRAO,
    provas: { ...PV.PROVAS_PADRAO, ...(v.provas ?? {}) },
    rh: { ...RH.RH_PADRAO, ...(v.rh ?? {}), regras: { ...RH.REGRAS_BENEFICIOS, ...(v.rh?.regras ?? {}) } },
  };
}
/** O token da Focus agora mora em Integrações › Nota fiscal (um lugar só para prestadores e empresas). */
export async function gatewayDaIntegracao(): Promise<ConfigPJ["gateway"]> {
  const { salvo } = await import("./integracoes.service.ts");
  const s = await salvo("focus_nfe").catch(() => null);
  const token = s?.campos.token?.trim();
  return token ? { provedor: "focus", token, ambiente: s!.campos.ambiente?.trim() === "producao" ? "producao" : "homologacao" } : null;
}
export async function salvarConfigPJ(parcial: Partial<ConfigPJ>) {
  const atual = await configPJ();
  const novo = { ...atual, ...parcial };
  await sql`INSERT INTO config (chave, valor) VALUES ('prestadores_pj', ${sql.json(novo as never)})
    ON CONFLICT (chave) DO UPDATE SET valor = EXCLUDED.valor, atualizado_em = now()`;
  return novo;
}
/** o que a tela de configuração mostra (o token do gateway só pelos 4 últimos) */
export const visaoConfig = (c: ConfigPJ) => ({ ...c, gateway: c.gateway ? { provedor: c.gateway.provedor, ambiente: c.gateway.ambiente, final: c.gateway.token.slice(-4) } : null });

/* ───────── acesso ───────── */

/** quem opera o módulo: diretor, head e os usuários liberados na configuração (o financeiro) */
export async function podeGerir(v: Viewer | null | undefined) {
  if (!v) return false;
  if (v.isAdmin || PM.gere(v.papel, "prestadores")) return true; // diretoria, administrativo e financeiro
  return (await configPJ()).acesso.includes(v.userId);
}
/** consulta (head: análise dos prestadores) */
export async function podeVer(v: Viewer | null | undefined) {
  return !!v && (PM.veTudo(v.papel, "prestadores") || (await podeGerir(v)));
}
/** o prestador que é esta pessoa logada (pela pessoa do painel ou pelo e-mail) */
export async function prestadorDoUsuario(v: Viewer): Promise<Row | null> {
  const [p] = await sql<Row[]>`SELECT * FROM pj_prestadores WHERE status <> 'inativo'
    AND ((${v.especialistaId ?? null}::uuid IS NOT NULL AND especialista_id = ${v.especialistaId ?? null}) OR email = ${v.email})
    ORDER BY (especialista_id = ${v.especialistaId ?? null}::uuid) DESC NULLS LAST LIMIT 1`;
  return p ?? null;
}
export async function acessoPJ(v: Viewer) {
  if (v.papel === "cliente") return { gerir: false, prestador: false };
  return { gerir: await podeGerir(v), ver: await podeVer(v), prestador: !!(await prestadorDoUsuario(v)) };
}

/* ───────── ligação com o painel: pessoas e carteira ───────── */

/** pessoas do painel (especialistas) com o e-mail de login, para ligar ao prestador */
export async function pessoasDoPainel() {
  return sql<{ id: string; nome: string; email: string | null; email_google: string | null; cargo: string | null; ativo: boolean; prestador_id: string | null }[]>`
    SELECT e.id, e.nome, u.email, e.email_google, e.cargo, e.ativo, p.id AS prestador_id
    FROM especialistas e LEFT JOIN usuarios u ON u.id = e.usuario_id LEFT JOIN pj_prestadores p ON p.especialista_id = e.id ORDER BY e.ativo DESC, e.nome`;
}

/** Liga sozinho quem ainda não tem pessoa: pelo e-mail (login ou Google) e depois pelo nome, sem ambiguidade. */
export async function vincularPessoas(por: string) {
  const pessoas = await pessoasDoPainel();
  const livres = pessoas.filter((x) => !x.prestador_id);
  const soltos = await sql<Row[]>`SELECT id, nome, email FROM pj_prestadores WHERE especialista_id IS NULL`;
  const ligados: { prestador: string; pessoa: string }[] = [];
  for (const p of soltos) {
    const cand = livres.flatMap((x) => [{ id: x.id, nome: x.nome, email: x.email }, { id: x.id, nome: x.nome, email: x.email_google }]).filter((x, i, a) => a.findIndex((y) => y.id === x.id && y.email === x.email) === i);
    const id = PJ.casarPessoa({ nome: p.nome, email: p.email }, cand);
    if (!id || ligados.some((l) => l.pessoa === id)) continue;
    const [ok] = await sql`UPDATE pj_prestadores SET especialista_id = ${id}, atualizado_em = now() WHERE id = ${p.id} AND especialista_id IS NULL
      AND NOT EXISTS (SELECT 1 FROM pj_prestadores x WHERE x.especialista_id = ${id}) RETURNING id`;
    if (!ok) continue;
    const pessoa = livres.find((x) => x.id === id)!;
    ligados.push({ prestador: p.nome, pessoa: pessoa.nome });
    await evento(p.id, "vinculo", `Ligado à pessoa do painel: ${pessoa.nome}`, por);
  }
  return { ligados, sem_par: soltos.length - ligados.length };
}

/** carteira ativa (contratos ativos e vigentes) por pessoa do painel */
export async function carteiras(especialistaIds: string[]) {
  if (!especialistaIds.length) return new Map<string, Row[]>();
  const rows = await sql<Row[]>`SELECT k.especialista_id, k.id AS contrato_id, k.tipo, k.fim::text AS fim, cl.id AS cliente_id, cl.nome, cl.empresa
    FROM contratos k JOIN clientes cl ON cl.id = k.cliente_id
    WHERE k.especialista_id = ANY(${especialistaIds}::uuid[]) AND k.status = 'ativo' AND k.fim >= ${todaySP()} ORDER BY cl.empresa NULLS LAST, cl.nome`;
  const m = new Map<string, Row[]>();
  for (const r of rows) m.set(r.especialista_id, [...(m.get(r.especialista_id) ?? []), r]);
  return m;
}

/* ───────── linha do tempo ───────── */

export async function evento(prestadorId: string, tipo: string, detalhe: string | null, por = "sistema", notaId: string | null = null) {
  await sql`INSERT INTO pj_eventos (prestador_id, nota_id, tipo, detalhe, por) VALUES (${prestadorId}, ${notaId}, ${tipo}, ${detalhe}, ${por})`;
}

/* ───────── cadastro ───────── */

export const CAMPOS_CADASTRO = ["nome", "cpf", "data_nascimento", "email", "telefone", "cargo", "atividade", "area", "cnpj", "razao_social", "regime", "inscricao_municipal",
  "cep", "logradouro", "numero", "complemento", "bairro", "cidade", "uf", "codigo_municipio", "pix_tipo", "pix_chave"] as const;

/** normaliza o que chega do painel, da importação ou do autocadastro (dígitos, datas) */
export function normalizarCadastro<T extends Row>(p: T): T {
  const out: Row = { ...p };
  if (out.cpf !== undefined) out.cpf = PJ.soDigitos(out.cpf) || null;
  if (out.cnpj !== undefined) out.cnpj = PJ.soDigitos(out.cnpj) || null;
  if (out.cep !== undefined) out.cep = PJ.soDigitos(out.cep) || null;
  if (out.telefone !== undefined) out.telefone = PJ.telefoneBR(out.telefone) ?? (out.telefone || null);
  if (out.data_nascimento !== undefined) out.data_nascimento = PJ.dataBR(out.data_nascimento);
  if (out.uf !== undefined && out.uf) out.uf = String(out.uf).toUpperCase().slice(0, 2);
  return out as T;
}

/** a linha como a tela vê: CPF mascarado para quem não é gestor, pendências do cadastro calculadas */
export function visaoPrestador(r: Row, { cpfCompleto }: { cpfCompleto: boolean }): Row {
  const { token: _t, ...resto } = r;
  return {
    ...resto,
    cpf: r.cpf ? (cpfCompleto ? r.cpf : `***.${r.cpf.slice(3, 6)}.***-${r.cpf.slice(-2)}`) : null,
    grupo_rotulo: PJ.rotuloGrupo(r.grupo),
    pendencias: PJ.pendenciasCadastro(r),
  };
}

export interface LinhaImportacao {
  notion_page_id?: string | null; nome: string; cargo?: string | null; area?: string | null; email?: string | null; telefone?: string | null; cnpj?: string | null; cpf?: string | null;
  data_nascimento?: string | null; inicio_em?: string | null; cep?: string | null; logradouro?: string | null; numero?: string | null; complemento?: string | null; bairro?: string | null; cidade?: string | null; uf?: string | null;
  vinculo?: "rotina" | "avulso"; grupo?: string | null; valor_mensal_centavos?: number | null;
}

/**
 * Importa (ou atualiza) prestadores do Notion / de planilha. Casa por notion_page_id, depois por CNPJ, depois por e-mail.
 * Só preenche o que está vazio no sistema (o que a gestão corrigiu aqui não é sobrescrito).
 */
export async function importar(linhas: LinhaImportacao[], por: string) {
  let criados = 0, atualizados = 0;
  const erros: { nome: string; erro: string }[] = [];
  for (const bruto of linhas) {
    try {
      const l = normalizarCadastro({ ...bruto });
      const grupo = l.grupo && PJ.GRUPOS.some((g) => g.k === l.grupo) ? l.grupo : PJ.grupoDoCargo(l.cargo, l.area);
      const [existente] = await sql<Row[]>`SELECT * FROM pj_prestadores
        WHERE (${l.notion_page_id ?? null}::text IS NOT NULL AND notion_page_id = ${l.notion_page_id ?? null})
           OR (${l.cnpj ?? null}::text IS NOT NULL AND regexp_replace(cnpj, '\\D', '', 'g') = ${l.cnpj ?? null})
           OR (${l.email ?? null}::text IS NOT NULL AND email = ${l.email ?? null})
        ORDER BY (notion_page_id = ${l.notion_page_id ?? ""}) DESC LIMIT 1`;
      const campos: Row = { nome: l.nome, cargo: l.cargo, atividade: l.cargo, area: l.area, email: l.email, telefone: l.telefone, cnpj: l.cnpj, cpf: l.cpf, data_nascimento: l.data_nascimento,
        inicio_em: PJ.dataBR(l.inicio_em) ?? l.inicio_em ?? null, cep: l.cep, logradouro: l.logradouro, numero: l.numero, complemento: l.complemento, bairro: l.bairro, cidade: l.cidade, uf: l.uf,
        valor_mensal_centavos: l.valor_mensal_centavos ?? null };
      if (existente) {
        const vazio = Object.fromEntries(Object.entries(campos).filter(([k, v]) => v != null && v !== "" && (existente[k] == null || existente[k] === "")));
        if (l.notion_page_id && !existente.notion_page_id) vazio.notion_page_id = l.notion_page_id;
        if (Object.keys(vazio).length) { await sql`UPDATE pj_prestadores SET ${sql(vazio)}, atualizado_em = now() WHERE id = ${existente.id}`; atualizados++; await evento(existente.id, "importacao", `Completado pela importação: ${Object.keys(vazio).join(", ")}`, por); }
      } else {
        const ins = Object.fromEntries(Object.entries({ ...campos, vinculo: l.vinculo ?? "rotina", grupo, origem: l.notion_page_id ? "notion" : "painel", notion_page_id: l.notion_page_id ?? null }).filter(([, v]) => v != null && v !== ""));
        const [n] = await sql<{ id: string }[]>`INSERT INTO pj_prestadores ${sql(ins)} RETURNING id`;
        criados++; await evento(n!.id, "cadastro", "Cadastrado pela importação", por);
      }
    } catch (e) { erros.push({ nome: bruto.nome, erro: (e as Error).message }); }
  }
  return { criados, atualizados, erros };
}

/* ───────── arquivos da nota ───────── */

async function guardar(prestadorId: string, nome: string, conteudo: Buffer | string) {
  const dir = join(pastaUploads(), "pj-notas", prestadorId);
  await mkdir(dir, { recursive: true });
  const arq = `${randomUUID()}-${nome.replace(/[^\w.-]/g, "_").slice(-60)}`;
  await writeFile(join(dir, arq), conteudo);
  return `/files/pj-notas/${prestadorId}/${arq}`;
}

/* ───────── nota recebida (XML) ───────── */

/**
 * O prestador (ou a gestão) anexa o XML da NFS-e. Lê, confere CNPJ do prestador e do tomador, valor e competência
 * contra a sugestão do mês, guarda o arquivo e cria a nota para aprovação.
 */
export async function receberXml(p: Row, xml: string, opts: { sugestaoId?: string | null; pdf?: { nome: string; dados: Buffer } | null; por: string }) {
  let lida: PJ.NotaLida;
  try { lida = PJ.lerXmlNFSe(xml); } catch (e) { throw new AppError(422, (e as Error).message); }
  if (!p.cnpj) throw new AppError(409, "Cadastre o CNPJ do prestador antes de enviar a nota.");
  if (PJ.soDigitos(lida.prestadorCnpj) !== PJ.soDigitos(p.cnpj)) throw new AppError(422, `Esta nota foi emitida pelo CNPJ ${PJ.formatarCNPJ(lida.prestadorCnpj)}, que não é o deste prestador (${PJ.formatarCNPJ(p.cnpj)}).`);
  if (lida.chave) { const [dup] = await sql`SELECT 1 FROM pj_notas WHERE chave = ${lida.chave}`; if (dup) throw new AppError(409, "Esta nota já foi enviada."); }
  const cfg = await configPJ();
  const competencia = lida.competencia ?? PJ.competenciaDe(todaySP());
  const [sug] = opts.sugestaoId
    ? await sql<Row[]>`SELECT * FROM pj_sugestoes WHERE id = ${opts.sugestaoId} AND prestador_id = ${p.id} AND status <> 'cancelada'`
    : await sql<Row[]>`SELECT * FROM pj_sugestoes WHERE prestador_id = ${p.id} AND competencia = ${competencia} AND status IN ('rascunho','enviada') ORDER BY criado_em LIMIT 1`;
  const div = PJ.conferirNota(lida, { prestadorCnpj: p.cnpj, tomadorCnpj: cfg.tomador.cnpj, valorCent: sug?.valor_centavos ?? null, competencia: sug?.competencia ?? null });
  // nota sem pedido em aberto (ou uma segunda no mês): a gestão precisa olhar antes de aprovar — ou é recusada, se a empresa exige sugestão
  if (!sug && cfg.exige_sugestao) throw new AppError(409, "A empresa só aceita nota de um pedido (sugestão) em aberto. Confira com o financeiro o que faturar.");
  if (!sug) div.push({ campo: "sugestao", esperado: "uma sugestão em aberto no mês", recebido: "nota sem sugestão" });
  // aprovar sozinho também passa pela trava da entrega: nota que bate, mas sem entrega conferida, espera
  const autoAprova = cfg.aprovacao_automatica && div.length === 0 && !(await (await import("./prestadores-provas.service.ts")).travaDaNota(p.id, competencia));
  const xmlUrl = await guardar(p.id, `nfse-${lida.numero ?? "sem-numero"}.xml`, xml);
  const pdfUrl = opts.pdf ? await guardar(p.id, opts.pdf.nome, opts.pdf.dados) : null;
  const [nota] = await sql<Row[]>`INSERT INTO pj_notas ${sql({
    prestador_id: p.id, sugestao_id: sug?.id ?? null, origem: "xml", competencia, numero: lida.numero, chave: lida.chave, emitida_em: lida.emitidaEm, descricao: lida.descricao,
    valor_bruto_centavos: lida.valorBrutoCent, retencoes: sql.json(lida.retencoes as never), valor_liquido_centavos: lida.valorLiquidoCent, xml_url: xmlUrl, pdf_url: pdfUrl,
    status_fiscal: "autorizada", divergencias: sql.json(div as never),
    ...(autoAprova ? { aprovacao: "aprovada", aprovado_em: new Date(), aprovacao_motivo: "aprovação automática: bate com a sugestão" } : {}),
  } as never)} RETURNING *`;
  if (sug) await sql`UPDATE pj_sugestoes SET status = 'faturada' WHERE id = ${sug.id}`;
  await evento(p.id, "nota_recebida", `Nota ${lida.numero ?? ""} de ${PJ.rotuloCompetencia(competencia)}${div.length ? ` — ${div.length} divergência(s)` : " — bate com o esperado"}`, opts.por, nota!.id);
  if (autoAprova) await evento(p.id, "nota_aprovada", `Nota ${lida.numero ?? ""} aprovada automaticamente (bate com a sugestão)`, "sistema", nota!.id);
  return nota!;
}

/* ───────── emissão pelo gateway (Focus NFe) ───────── */

const baseFocus = (amb: "homologacao" | "producao") => (amb === "producao" ? "https://api.focusnfe.com.br" : "https://homologacao.focusnfe.com.br");
/** tokenEmpresa: o token próprio da empresa no gateway (emissão/consulta); sem ele vale o da conta */
async function focus(cfg: NonNullable<ConfigPJ["gateway"]>, metodo: string, caminho: string, corpo?: unknown, tokenEmpresa?: string | null): Promise<{ status: number; data: Row }> {
  const r = await fetch(`${baseFocus(cfg.ambiente)}${caminho}`, {
    method: metodo,
    headers: { authorization: `Basic ${Buffer.from(`${tokenEmpresa || cfg.token}:`).toString("base64")}`, ...(corpo ? { "content-type": "application/json" } : {}) },
    body: corpo ? JSON.stringify(corpo) : undefined,
    signal: AbortSignal.timeout(30_000),
  });
  const texto = await r.text();
  let data: Row = {};
  try { data = texto ? JSON.parse(texto) : {}; } catch { data = { mensagem: texto.slice(0, 300) }; }
  return { status: r.status, data };
}
async function tokenDoPrestador(p: Row): Promise<string | null> {
  if (!p.gateway_token) return null;
  const { decifrar } = await import("./integracoes.service.ts");
  return decifrar(p.gateway_token);
}
const erroFocus = (d: Row) => d.mensagem ?? d.erros?.map((e: Row) => e.mensagem).join("; ") ?? d.mensagem_sefaz ?? "Erro no gateway de NFS-e.";

/**
 * Cadastra a empresa do prestador no gateway com o certificado A1 (base64) e a senha. Nada disso é gravado aqui:
 * guardamos só a validade informada pelo gateway e o status.
 */
export async function enviarCertificado(p: Row, pfxBase64: string, senha: string, por: string) {
  const cfg = await configPJ();
  if (!cfg.gateway) throw new AppError(409, "A emissão automática ainda não está ligada pela empresa. Envie a nota pelo XML.");
  if (!PJ.cnpjValido(p.cnpj)) throw new AppError(409, "CNPJ do cadastro inválido.");
  for (const k of ["razao_social", "cep", "logradouro", "numero", "bairro", "uf", "email"] as const) if (!p[k]) throw new AppError(409, `Complete o cadastro (${k.replace("_", " ")}) antes de enviar o certificado.`);
  const empresa = {
    nome: p.razao_social, nome_fantasia: p.razao_social, cnpj: PJ.soDigitos(p.cnpj), email: p.email, telefone: p.telefone,
    logradouro: p.logradouro, numero: p.numero, complemento: p.complemento, bairro: p.bairro, cep: PJ.soDigitos(p.cep), municipio: p.cidade, uf: p.uf, codigo_municipio: p.codigo_municipio,
    regime_tributario: p.regime === "nao_optante" ? 3 : 1, arquivo_certificado_base64: pfxBase64, senha_certificado: senha,
    habilita_nfsen_producao: cfg.gateway.ambiente === "producao", habilita_nfsen_homologacao: cfg.gateway.ambiente !== "producao",
  };
  // a empresa já existe no gateway? atualiza; senão, cria
  const existe = await focus(cfg.gateway, "GET", `/v2/empresas?cnpj=${PJ.soDigitos(p.cnpj)}`);
  const id = Array.isArray(existe.data) ? existe.data[0]?.id : null;
  const r = id ? await focus(cfg.gateway, "PUT", `/v2/empresas/${id}`, empresa) : await focus(cfg.gateway, "POST", "/v2/empresas", empresa);
  if (r.status >= 300) {
    await sql`UPDATE pj_prestadores SET certificado_status = 'erro', certificado_erro = ${erroFocus(r.data)}, atualizado_em = now() WHERE id = ${p.id}`;
    await evento(p.id, "certificado_erro", erroFocus(r.data), por);
    throw new AppError(422, `O gateway recusou o certificado: ${erroFocus(r.data)}`);
  }
  const validade = (r.data.certificado_valido_ate as string | undefined)?.slice(0, 10) ?? null;
  const vencido = validade ? validade < todaySP() : false;
  // a Focus devolve um token por empresa: é com ele que as notas desse CNPJ saem
  const tokEmp = String((cfg.gateway.ambiente === "producao" ? r.data.token_producao : r.data.token_homologacao) ?? "").trim();
  if (tokEmp) { const { cifrar } = await import("./integracoes.service.ts"); await sql`UPDATE pj_prestadores SET gateway_token = ${await cifrar(tokEmp)} WHERE id = ${p.id}`; }
  await sql`UPDATE pj_prestadores SET certificado_status = ${vencido ? "vencido" : "valido"}, certificado_validade = ${validade}, certificado_erro = NULL, emissao_automatica = ${!vencido}, atualizado_em = now() WHERE id = ${p.id}`;
  await evento(p.id, "certificado", validade ? `Certificado A1 válido até ${validade.split("-").reverse().join("/")}` : "Certificado A1 enviado ao gateway", por);
}

/** Emite a NFS-e da sugestão em nome do prestador (DPS assinada pelo gateway com o A1 dele). */
export async function emitirDaSugestao(sugestaoId: string, por: string) {
  const cfg = await configPJ();
  if (!cfg.gateway) throw new AppError(409, "Configure o gateway de NFS-e (Configurações › Prestadores PJ) para emitir pelo sistema.");
  const [s] = await sql<Row[]>`SELECT s.*, row_to_json(p) AS p FROM pj_sugestoes s JOIN pj_prestadores p ON p.id = s.prestador_id WHERE s.id = ${sugestaoId}`;
  if (!s) throw new AppError(404, "Sugestão não encontrada.");
  const p = s.p as Row;
  if (s.status === "faturada" || s.status === "cancelada") throw new AppError(409, "Esta sugestão já foi faturada ou cancelada.");
  if (!p.emissao_automatica || p.certificado_status !== "valido") throw new AppError(409, `${p.nome} ainda não enviou um certificado A1 válido. Peça pelo portal do prestador.`);
  if (!p.codigo_municipio) throw new AppError(409, "Falta o código IBGE do município do prestador no cadastro.");
  const ref = `pj-${s.id}`;
  let dps;
  try {
    dps = PJ.dpsFocus({
      ref, emitidaEm: new Date().toISOString(), competencia: s.competencia,
      prestador: { cnpj: p.cnpj, codigoMunicipio: p.codigo_municipio, simples: p.regime ?? "mei" },
      tomador: { cnpj: cfg.tomador.cnpj, razaoSocial: cfg.tomador.razao_social, email: cfg.tomador.email, codigoMunicipio: cfg.tomador.codigo_municipio, cep: cfg.tomador.cep, logradouro: cfg.tomador.logradouro, numero: cfg.tomador.numero, complemento: cfg.tomador.complemento, bairro: cfg.tomador.bairro },
      servico: { codigoTributacaoNacional: p.codigo_tributacao || cfg.codigo_tributacao_padrao, descricao: s.descricao, valorCent: s.valor_centavos, codigoMunicipioPrestacao: p.codigo_municipio },
    });
  } catch (e) { throw new AppError(422, (e as Error).message); }
  const r = await focus(cfg.gateway, "POST", `/v2/nfsen?ref=${encodeURIComponent(ref)}`, dps, await tokenDoPrestador(p));
  if (r.status >= 300 && r.status !== 422) throw new AppError(503, `Gateway: ${erroFocus(r.data)}`);
  const status = r.status === 422 ? "rejeitada" : PJ.statusFiscalFocus(r.data.status);
  const [nota] = await sql<Row[]>`INSERT INTO pj_notas ${sql({
    prestador_id: p.id, sugestao_id: s.id, origem: "emitida", competencia: s.competencia, descricao: s.descricao, valor_bruto_centavos: s.valor_centavos, valor_liquido_centavos: s.valor_centavos,
    gateway_ref: ref, status_fiscal: status, erro_fiscal: status === "rejeitada" ? erroFocus(r.data) : null,
  } as never)} ON CONFLICT (gateway_ref) DO UPDATE SET status_fiscal = EXCLUDED.status_fiscal, erro_fiscal = EXCLUDED.erro_fiscal RETURNING *`;
  if (status !== "rejeitada") await sql`UPDATE pj_sugestoes SET status = 'faturada' WHERE id = ${s.id}`;
  await evento(p.id, status === "rejeitada" ? "emissao_erro" : "emissao", status === "rejeitada" ? erroFocus(r.data) : `NFS-e enviada para emissão (${PJ.rotuloCompetencia(s.competencia)})`, por, nota!.id);
  if (status !== "processando") await atualizarEmissao(nota!.id);
  return nota!;
}

/** Busca o resultado no gateway: autorizada → guarda número, chave, XML e PDF; rejeitada → guarda o erro. */
export async function atualizarEmissao(notaId: string) {
  const cfg = await configPJ();
  const [n] = await sql<Row[]>`SELECT n.*, p.cnpj, p.nome, p.gateway_token FROM pj_notas n JOIN pj_prestadores p ON p.id = n.prestador_id WHERE n.id = ${notaId}`;
  if (!n?.gateway_ref || !cfg.gateway) return;
  const r = await focus(cfg.gateway, "GET", `/v2/nfsen/${encodeURIComponent(n.gateway_ref)}`, undefined, await tokenDoPrestador(n));
  if (r.status >= 300) return;
  const status = PJ.statusFiscalFocus(r.data.status);
  if (status === "processando") return;
  let xmlUrl = n.xml_url as string | null, extra: Partial<PJ.NotaLida> = {};
  if (status === "autorizada" && r.data.caminho_xml_nota_fiscal && !xmlUrl) {
    const x = await fetch(`${baseFocus(cfg.gateway.ambiente)}${r.data.caminho_xml_nota_fiscal}`, { signal: AbortSignal.timeout(30_000) }).then((y) => (y.ok ? y.text() : null)).catch(() => null);
    if (x) { xmlUrl = await guardar(n.prestador_id, `nfse-${r.data.numero ?? n.id}.xml`, x); try { extra = PJ.lerXmlNFSe(x); } catch { /* XML fora do padrão: fica só o link */ } }
  }
  await sql`UPDATE pj_notas SET status_fiscal = ${status}, erro_fiscal = ${status === "rejeitada" ? erroFocus(r.data) : null},
    numero = COALESCE(${r.data.numero ?? extra.numero ?? null}, numero), chave = COALESCE(${extra.chave ?? r.data.codigo_verificacao ?? null}, chave),
    emitida_em = COALESCE(${extra.emitidaEm ?? r.data.data_emissao ?? null}, emitida_em), xml_url = ${xmlUrl}, pdf_url = COALESCE(${r.data.url_danfse ?? r.data.url ?? null}, pdf_url),
    retencoes = COALESCE(${extra.retencoes ? sql.json(extra.retencoes as never) : null}, retencoes),
    valor_liquido_centavos = COALESCE(${extra.valorLiquidoCent ?? null}, valor_liquido_centavos)
    WHERE id = ${n.id}`;
  if (status === "rejeitada" && n.sugestao_id) await sql`UPDATE pj_sugestoes SET status = 'enviada' WHERE id = ${n.sugestao_id}`;
  await evento(n.prestador_id, status === "autorizada" ? "emissao_ok" : "emissao_erro", status === "autorizada" ? `NFS-e ${r.data.numero ?? ""} autorizada` : erroFocus(r.data), "sistema", n.id);
}

/** job: acompanha as emissões em processamento e marca certificados vencidos */
export async function rodadaPrestadoresPJ() {
  const pend = await sql<{ id: string }[]>`SELECT id FROM pj_notas WHERE status_fiscal = 'processando' AND gateway_ref IS NOT NULL AND criado_em > now() - interval '7 days' LIMIT 50`;
  for (const n of pend) await atualizarEmissao(n.id).catch((e) => console.error("[pj] emissão", n.id, (e as Error).message));
  const vencidos = await sql<{ id: string }[]>`UPDATE pj_prestadores SET certificado_status = 'vencido', emissao_automatica = false
    WHERE certificado_status = 'valido' AND certificado_validade < ${todaySP()} RETURNING id`;
  for (const v of vencidos) await evento(v.id, "certificado_vencido", "Certificado A1 venceu: emissão automática desligada até enviar um novo");
  // assinaturas na Autentique: cada documento em aberto é conferido a cada 30 minutos (o aviso deles chega antes, quando configurado)
  await (await import("./assinaturas.service.ts")).rodadaAssinaturas().catch((e) => console.error("[autentique] rodada", (e as Error).message));
  // a esteira roda antes da régua: contrato que se renova sozinho não chega a virar aviso de "terminou e segue ativo"
  await (await import("./prestadores-esteira.service.ts")).rodadaEsteira().catch((e) => console.error("[pj] esteira", (e as Error).message));
  await rodadaLembretes();
  const cfg0 = await configPJ();
  if (cfg0.esteira.ligada) await (await import("./prestadores-provas.service.ts")).rodadaProvas().catch((e) => console.error("[pj] provas", (e as Error).message));
  await (await import("./rh.service.ts")).rodadaRH().catch((e) => console.error("[rh] rodada", (e as Error).message));
}

/** régua do dia (a partir das 9h): cada chave sai uma vez — prestador por WhatsApp (ou e-mail), gestão pelo Discord */
export async function rodadaLembretes(agora = new Date()) {
  const cfg = await configPJ();
  if (!cfg.lembretes.ligado) return { enviados: 0 };
  const hora = Number(new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", hour12: false }).format(agora));
  if (hora < 9 || hora >= 20) return { enviados: 0 };
  const hoje = todaySP(agora);
  const prestadores = await sql<Row[]>`SELECT p.id, p.nome, p.status, p.regime, p.inicio_em::text, p.fim_em::text, p.criado_em::text AS cadastrado_em, p.telefone, p.email, p.token,
    (SELECT max(coalesce(n.emitida_em, n.criado_em))::text FROM pj_notas n WHERE n.prestador_id = p.id AND n.status_fiscal = 'autorizada') AS ultima_nota_em
    FROM pj_prestadores p WHERE p.status = 'ativo'`;
  const sugestoes = await sql<Row[]>`SELECT id, prestador_id, competencia::text, prazo::text, status, valor_centavos FROM pj_sugestoes WHERE status = 'enviada' AND prazo >= ${hoje}::date - 30`;
  const porId = new Map(prestadores.map((p) => [p.id, p]));
  const plano = PJ.planejarLembretes(hoje, cfg.lembretes, { prestadores: prestadores as never, sugestoes: sugestoes as never, linkPortal: (id) => `${env.PUBLIC_URL}/pj/${porId.get(id)?.token}` });
  let enviados = 0;
  const paraGestao: string[] = [];
  for (const l of plano) {
    // reserva a chave antes de mandar: duas rodadas ao mesmo tempo nunca mandam em dobro
    const [nova] = await sql`INSERT INTO pj_eventos (prestador_id, tipo, chave, detalhe) VALUES (${l.prestadorId}, ${l.para === "gestao" ? "alerta_gestao" : "lembrete"}, ${l.chave}, ${l.texto})
      ON CONFLICT (prestador_id, chave) WHERE chave IS NOT NULL DO NOTHING RETURNING id`;
    if (!nova) continue;
    if (l.para === "gestao") { paraGestao.push(`• ${l.texto}`); continue; }
    const p = porId.get(l.prestadorId)!;
    try {
      if (whatsappConectado() && (await mensagensLigadas()) && telefoneWhats(p.telefone)) await enviarWhatsApp(telefoneWhats(p.telefone)!, l.texto);
      else if (p.email) await enviarEmail(p.email, "Nota fiscal — lembrete", l.texto);
      else throw new Error("sem WhatsApp conectado nem e-mail");
      enviados++;
    } catch (e) { await sql`UPDATE pj_eventos SET detalhe = ${`${l.texto} — não enviado: ${(e as Error).message.slice(0, 200)}`} WHERE id = ${nova.id}`; }
  }
  // gestão: um resumo por rodada, não uma mensagem por pessoa
  if (paraGestao.length) { await avisar(`pj-resumo:${hoje}:${Date.now()}`, `🧾 Prestadores PJ — ${paraGestao.length} ponto(s) de atenção\n${paraGestao.slice(0, 25).join("\n")}${paraGestao.length > 25 ? `\n… e mais ${paraGestao.length - 25} em ${env.PUBLIC_URL}/prestadores/notas` : ""}`, { discord: true }); enviados++; }
  return { enviados };
}

/* ───────── sugestão do mês com carteira ───────── */

/** valor da sugestão mensal de cada prestador: fixo + por cliente ativo da carteira */
export async function valoresDoMes(prestadores: Row[]) {
  const cart = await carteiras(prestadores.map((p) => p.especialista_id).filter(Boolean));
  return new Map(prestadores.map((p) => {
    const n = p.especialista_id ? cart.get(p.especialista_id)?.length ?? 0 : 0;
    return [p.id, { valor: PJ.valorMensalComCarteira(p.valor_mensal_centavos, p.valor_por_cliente_centavos, n), clientes: n }];
  }));
}

/* ───────── visão do mês ───────── */

export async function visaoDoMes(competencia: string) {
  const prestadores = await sql<Row[]>`SELECT id, nome, grupo, vinculo, status, cnpj, valor_mensal_centavos, emissao_automatica, certificado_status FROM pj_prestadores WHERE status <> 'inativo' ORDER BY nome`;
  const sugestoes = await sql<Row[]>`SELECT * FROM pj_sugestoes WHERE competencia = ${competencia} AND status <> 'cancelada' ORDER BY criado_em`;
  const notas = await sql<Row[]>`SELECT n.*, p.nome AS prestador_nome FROM pj_notas n JOIN pj_prestadores p ON p.id = n.prestador_id WHERE n.competencia = ${competencia} AND n.status_fiscal <> 'cancelada' ORDER BY n.criado_em DESC`;
  const linhas: PJ.LinhaMes[] = prestadores.map((p) => ({ prestadorId: p.id, ativo: p.status === "ativo", temNota: notas.some((n) => n.prestador_id === p.id && n.status_fiscal !== "rejeitada") }));
  const resumo = PJ.resumoDoMes(linhas, notas.filter((n) => n.status_fiscal === "autorizada").map((n) => ({ aprovacao: n.aprovacao, pagamento: n.pagamento, valorLiquidoCent: n.valor_liquido_centavos })));
  return { competencia, resumo, prestadores, sugestoes, notas };
}

/** planilha de conciliação do mês (CSV ; para o Excel em português) */
export async function csvConciliacao(competencia: string) {
  const ns = await sql<Row[]>`SELECT n.*, p.nome, p.cnpj FROM pj_notas n JOIN pj_prestadores p ON p.id = n.prestador_id WHERE n.competencia = ${competencia} AND n.status_fiscal = 'autorizada' ORDER BY p.nome`;
  const reais = (c: number | null | undefined) => ((c ?? 0) / 100).toFixed(2).replace(".", ",");
  const cab = ["Prestador", "CNPJ", "Número", "Chave", "Emissão", "Bruto", "ISS retido", "IRRF", "CSLL", "PIS", "COFINS", "INSS", "Líquido", "Aprovação", "Pagamento", "Pago em", "Divergências"];
  const esc = (v: unknown) => { const s = String(v ?? ""); return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const linhas = ns.map((n) => { const r = n.retencoes ?? {}; return [n.nome, PJ.formatarCNPJ(n.cnpj), n.numero, n.chave, n.emitida_em ? new Date(n.emitida_em).toISOString().slice(0, 10) : "", reais(n.valor_bruto_centavos), reais(r.issCent), reais(r.irrfCent), reais(r.csllCent), reais(r.pisCent), reais(r.cofinsCent), reais(r.inssCent), reais(n.valor_liquido_centavos), n.aprovacao, n.pagamento, n.pago_em ?? "", (n.divergencias ?? []).map((d: Row) => `${d.campo}: esperado ${d.esperado}, veio ${d.recebido}`).join(" | ")].map(esc).join(";"); });
  return "﻿" + [cab.join(";"), ...linhas].join("\n");
}
