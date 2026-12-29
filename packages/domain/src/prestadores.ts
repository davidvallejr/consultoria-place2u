/**
 * Prestadores PJ — regras puras (sem banco, sem rede).
 *  - quem é quem: grupo da estrutura (rotina) × banco de avulsos (projeto pontual / resolver problema)
 *  - documentos: CPF/CNPJ (dígito verificador), CEP, telefone
 *  - nota fiscal: leitura do XML da NFS-e de padrão nacional, conferência contra a sugestão do mês, retenções
 *  - emissão: DPS no formato do gateway (Focus NFe, NFS-e Nacional)
 * Dinheiro sempre em centavos (int).
 */

/* ───────── estrutura ───────── */

export const GRUPOS_ROTINA = [
  { k: "lideranca", rotulo: "Liderança e heads" },
  { k: "consultor", rotulo: "Consultores" },
  { k: "analista", rotulo: "Analistas" },
  { k: "cs", rotulo: "Sucesso do cliente" },
  { k: "comercial", rotulo: "Comercial" },
  { k: "marketing", rotulo: "Marketing" },
  { k: "financeiro", rotulo: "Financeiro e administrativo" },
  { k: "tecnologia", rotulo: "Tecnologia e automação" },
] as const;

export const GRUPOS_AVULSO = [
  { k: "projeto", rotulo: "Projeto pontual" },
  { k: "suporte", rotulo: "Resolução de problema / suporte técnico" },
  { k: "criativo", rotulo: "Criativo (foto, vídeo, design)" },
  { k: "juridico_contabil", rotulo: "Jurídico e contábil" },
  { k: "operacao_imoveis", rotulo: "Operação de imóveis (faxina, manutenção)" },
  { k: "outro", rotulo: "Outro" },
] as const;

export type GrupoRotina = (typeof GRUPOS_ROTINA)[number]["k"];
export type GrupoAvulso = (typeof GRUPOS_AVULSO)[number]["k"];
export type Vinculo = "rotina" | "avulso";
export const GRUPOS = [...GRUPOS_ROTINA, ...GRUPOS_AVULSO];
export const rotuloGrupo = (k: string) => GRUPOS.find((g) => g.k === k)?.rotulo ?? k;
export const ehGrupoRotina = (k: string): k is GrupoRotina => GRUPOS_ROTINA.some((g) => g.k === k);

const norm = (s: string | null | undefined) => (s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();

/**
 * Grupo da estrutura a partir do cargo e da área do cadastro (Notion / CRM).
 * O cargo manda; a área desempata quando o cargo não diz nada.
 */
export function grupoDoCargo(cargo: string | null | undefined, area?: string | null): GrupoRotina {
  const c = norm(cargo);
  const a = norm(area);
  if (/\b(ceo|coo|cfo|cro|head|diretor|especialista em supervisao|especialista em gestao|supervisor)\b/.test(c)) return /vendas|comercial/.test(c) ? "comercial" : "lideranca";
  if (/consultor/.test(c)) return "consultor";
  if (/analista de automacao|automacao|desenvolv|\bti\b/.test(c)) return "tecnologia";
  if (/analista|estagiari|atedimento|atendimento/.test(c)) return "analista";
  if (/sucesso do cliente|\bcs\b/.test(c)) return "cs";
  if (/sdr|closer|vendas|comercial|setter/.test(c)) return "comercial";
  if (/social|marketing|designer|midia/.test(c)) return "marketing";
  if (/administrativ|financeir/.test(c)) return "financeiro";
  if (/^ti$|tecnologia/.test(a)) return "tecnologia";
  if (/comercial|vendas/.test(a)) return "comercial";
  if (/marketing/.test(a)) return "marketing";
  if (/sucesso/.test(a)) return "cs";
  if (/financeiro|adm/.test(a)) return "financeiro";
  if (/geral/.test(a)) return "lideranca";
  return "analista";
}

/* ───────── documentos ───────── */

export const soDigitos = (s: string | null | undefined) => (s ?? "").replace(/\D/g, "");

export function cpfValido(cpf: string | null | undefined): boolean {
  const d = soDigitos(cpf);
  if (d.length !== 11 || /^(\d)\1{10}$/.test(d)) return false;
  const dv = (n: number) => { let s = 0; for (let i = 0; i < n; i++) s += Number(d[i]) * (n + 1 - i); const r = (s * 10) % 11; return r === 10 ? 0 : r; };
  return dv(9) === Number(d[9]) && dv(10) === Number(d[10]);
}

export function cnpjValido(cnpj: string | null | undefined): boolean {
  const d = soDigitos(cnpj);
  if (d.length !== 14 || /^(\d)\1{13}$/.test(d)) return false;
  const dv = (n: number) => { const pesos = n === 12 ? [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2] : [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]; const s = pesos.reduce((acc, p, i) => acc + Number(d[i]) * p, 0); const r = s % 11; return r < 2 ? 0 : 11 - r; };
  return dv(12) === Number(d[12]) && dv(13) === Number(d[13]);
}

export const formatarCNPJ = (cnpj: string | null | undefined) => { const d = soDigitos(cnpj); return d.length === 14 ? `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5, 8)}/${d.slice(8, 12)}-${d.slice(12)}` : (cnpj ?? ""); };
export const formatarCEP = (cep: string | null | undefined) => { const d = soDigitos(cep); return d.length === 8 ? `${d.slice(0, 5)}-${d.slice(5)}` : (cep ?? ""); };
/** telefone brasileiro só com dígitos, com DDD (10 ou 11 dígitos); tira o 55 da frente */
export function telefoneBR(t: string | null | undefined): string | null {
  let d = soDigitos(t);
  if (d.length > 11 && d.startsWith("55")) d = d.slice(2);
  return d.length === 10 || d.length === 11 ? d : null;
}
/** "dd/mm/aaaa" (ou com barras sobrando) → "aaaa-mm-dd"; null se não for data válida */
export function dataBR(s: string | null | undefined): string | null {
  const m = (s ?? "").replace(/\/+/g, "/").match(/^\s*(\d{1,2})\/(\d{1,2})\/(\d{4})\s*$/);
  if (!m) return /^\d{4}-\d{2}-\d{2}$/.test(s ?? "") ? s! : null;
  const [, dd, mm, aa] = m;
  const iso = `${aa}-${mm!.padStart(2, "0")}-${dd!.padStart(2, "0")}`;
  const d = new Date(`${iso}T12:00:00Z`);
  return Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== iso ? null : iso;
}

/** O que falta no cadastro para emitir/receber nota. Vazio = pronto. */
export function pendenciasCadastro(p: { nome?: string | null; cpf?: string | null; cnpj?: string | null; email?: string | null; telefone?: string | null; cep?: string | null; logradouro?: string | null; numero?: string | null; bairro?: string | null; cidade?: string | null; uf?: string | null; data_nascimento?: string | null; atividade?: string | null; pix_chave?: string | null }): string[] {
  const f: string[] = [];
  if (!p.nome?.trim()) f.push("nome");
  if (!cpfValido(p.cpf)) f.push("CPF");
  if (!cnpjValido(p.cnpj)) f.push("CNPJ");
  if (!p.email?.includes("@")) f.push("e-mail");
  if (!telefoneBR(p.telefone)) f.push("telefone");
  if (soDigitos(p.cep).length !== 8) f.push("CEP");
  for (const [k, rot] of [["logradouro", "logradouro"], ["numero", "número"], ["bairro", "bairro"], ["cidade", "cidade"], ["uf", "UF"]] as const) if (!p[k]?.trim()) f.push(rot);
  if (!p.data_nascimento) f.push("data de nascimento");
  if (!p.atividade?.trim()) f.push("atividade");
  if (!p.pix_chave?.trim()) f.push("chave Pix");
  return f;
}

/* ───────── competência ───────── */

/** primeiro dia do mês da data (competência da nota) */
export const competenciaDe = (dataIso: string) => `${dataIso.slice(0, 7)}-01`;
export const rotuloCompetencia = (comp: string) => { const [a, m] = comp.split("-"); const nomes = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"]; return `${nomes[Number(m) - 1]} de ${a}`; };
/** data-limite da nota na competência: o dia do mês (ou o último dia, se o mês for mais curto) */
export function prazoDaCompetencia(comp: string, dia: number): string {
  const [a, m] = comp.split("-").map(Number) as [number, number];
  const ultimo = new Date(Date.UTC(a, m, 0)).getUTCDate();
  return `${a}-${String(m).padStart(2, "0")}-${String(Math.min(Math.max(dia, 1), ultimo)).padStart(2, "0")}`;
}

/* ───────── leitura do XML da NFS-e (padrão nacional) ───────── */

export interface NotaLida {
  chave: string | null;
  numero: string | null;
  emitidaEm: string | null; // ISO
  competencia: string | null; // YYYY-MM-01
  prestadorCnpj: string | null;
  prestadorNome: string | null;
  tomadorDoc: string | null;
  descricao: string | null;
  valorBrutoCent: number;
  valorLiquidoCent: number;
  issRetido: boolean;
  retencoes: { issCent: number; irrfCent: number; csllCent: number; pisCent: number; cofinsCent: number; inssCent: number };
}

const bloco = (xml: string, tag: string) => { const m = xml.match(new RegExp(`<(?:\\w+:)?${tag}\\b[^>]*>([\\s\\S]*?)</(?:\\w+:)?${tag}>`)); return m ? m[1]! : null; };
const valor = (xml: string | null, tag: string) => { if (!xml) return null; const m = xml.match(new RegExp(`<(?:\\w+:)?${tag}\\b[^>]*>([^<]*)</(?:\\w+:)?${tag}>`)); return m ? m[1]!.trim() : null; };
const centavos = (s: string | null) => (s == null || s === "" ? 0 : Math.round(Number(s.replace(",", ".")) * 100));
const docDe = (x: string | null) => soDigitos(valor(x, "CNPJ") ?? valor(x, "CPF")) || null;

/**
 * Lê o XML de uma NFS-e de padrão nacional (o que o Emissor Nacional e os gateways devolvem).
 * Lança erro se o arquivo não é uma NFS-e (sem <infNFSe>).
 */
export function lerXmlNFSe(xml: string): NotaLida {
  const inf = bloco(xml, "infNFSe");
  if (!inf) throw new Error("O arquivo não parece uma NFS-e de padrão nacional (falta <infNFSe>).");
  const id = inf ? xml.match(/<(?:\w+:)?infNFSe\b[^>]*\bId="NFS(\d{50})"/)?.[1] ?? null : null;
  const emit = bloco(inf, "emit");
  const dps = bloco(xml, "infDPS");
  const toma = dps ? bloco(dps, "toma") : null;
  const valores = bloco(inf, "valores");
  const trib = dps ? bloco(dps, "trib") : null;
  const tribFed = trib ? bloco(trib, "tribFed") : null;
  const bruto = centavos(valor(dps, "vServ"));
  const issRetido = valor(trib, "tpRetISSQN") === "2";
  const issCent = centavos(valor(valores, "vISSQN"));
  const ret = {
    issCent: issRetido ? issCent : 0,
    irrfCent: centavos(valor(tribFed, "vRetIRRF")),
    csllCent: centavos(valor(tribFed, "vRetCSLL")),
    // PIS/COFINS só contam como retidos quando tpRetPisCofins = 1 (retido)
    pisCent: valor(bloco(tribFed ?? "", "piscofins"), "tpRetPisCofins") === "1" ? centavos(valor(tribFed, "vPis")) : 0,
    cofinsCent: valor(bloco(tribFed ?? "", "piscofins"), "tpRetPisCofins") === "1" ? centavos(valor(tribFed, "vCofins")) : 0,
    inssCent: centavos(valor(tribFed, "vRetCP")),
  };
  const liquidoXml = valor(valores, "vLiq");
  const comp = valor(dps, "dCompet");
  return {
    chave: id,
    numero: valor(inf, "nNFSe"),
    emitidaEm: valor(inf, "dhProc") ?? valor(dps, "dhEmi"),
    competencia: comp ? competenciaDe(comp) : null,
    prestadorCnpj: docDe(emit),
    prestadorNome: valor(emit, "xNome"),
    tomadorDoc: docDe(toma),
    descricao: valor(dps, "xDescServ"),
    valorBrutoCent: bruto,
    valorLiquidoCent: liquidoXml != null ? centavos(liquidoXml) : bruto - Object.values(ret).reduce((s, v) => s + v, 0),
    issRetido,
    retencoes: ret,
  };
}

/* ───────── conferência ───────── */

export interface Divergencia { campo: "prestador" | "tomador" | "valor" | "competencia" | "sugestao"; esperado: string; recebido: string }

/** Confere a nota recebida contra o que a empresa esperava (sugestão do mês e os CNPJs). Vazio = bate. */
export function conferirNota(nota: Pick<NotaLida, "prestadorCnpj" | "tomadorDoc" | "valorBrutoCent" | "competencia"> & { valorLiquidoCent?: number }, esperado: { prestadorCnpj: string; tomadorCnpj: string; valorCent?: number | null; competencia?: string | null }): Divergencia[] {
  const d: Divergencia[] = [];
  const reais = (c: number) => (c / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
  if (soDigitos(nota.prestadorCnpj) !== soDigitos(esperado.prestadorCnpj)) d.push({ campo: "prestador", esperado: formatarCNPJ(esperado.prestadorCnpj), recebido: formatarCNPJ(nota.prestadorCnpj) || "—" });
  if (soDigitos(nota.tomadorDoc) !== soDigitos(esperado.tomadorCnpj)) d.push({ campo: "tomador", esperado: formatarCNPJ(esperado.tomadorCnpj), recebido: formatarCNPJ(nota.tomadorDoc) || "sem tomador" });
  if (esperado.valorCent != null && nota.valorBrutoCent !== esperado.valorCent) d.push({ campo: "valor", esperado: reais(esperado.valorCent), recebido: reais(nota.valorBrutoCent) });
  if (nota.valorLiquidoCent != null && nota.valorLiquidoCent > nota.valorBrutoCent) d.push({ campo: "valor", esperado: `líquido até ${reais(nota.valorBrutoCent)}`, recebido: `líquido ${reais(nota.valorLiquidoCent)}` });
  if (esperado.competencia && nota.competencia && nota.competencia !== esperado.competencia) d.push({ campo: "competencia", esperado: rotuloCompetencia(esperado.competencia), recebido: rotuloCompetencia(nota.competencia) });
  return d;
}

/* ───────── valor variável da sugestão ───────── */

/** valor fixo + percentual sobre uma base (comissão), arredondado ao centavo */
export const valorDaSugestao = (fixoCent: number, pct?: number | null, baseCent?: number | null) => fixoCent + (pct && baseCent ? Math.round((baseCent * pct) / 100) : 0);

/* ───────── emissão (gateway Focus NFe — NFS-e Nacional) ───────── */

export interface DadosEmissao {
  ref: string;
  emitidaEm: string; // ISO com fuso
  competencia: string; // YYYY-MM-01
  prestador: { cnpj: string; codigoMunicipio: string; simples: "mei" | "me_epp" | "nao_optante" };
  tomador: { cnpj: string; razaoSocial: string; email?: string | null; codigoMunicipio: string; cep: string; logradouro: string; numero: string; complemento?: string | null; bairro: string };
  servico: { codigoTributacaoNacional: string; codigoNbs?: string | null; descricao: string; valorCent: number; codigoMunicipioPrestacao: string };
}

/** código do Simples Nacional na DPS: 1 = não optante, 2 = MEI, 3 = ME/EPP */
const OPCAO_SN = { nao_optante: 1, mei: 2, me_epp: 3 } as const;

/** DPS no formato do gateway (campos verbatim da documentação da Focus NFe para NFS-e Nacional). */
export function dpsFocus(d: DadosEmissao) {
  if (!cnpjValido(d.prestador.cnpj)) throw new Error("CNPJ do prestador inválido.");
  if (!cnpjValido(d.tomador.cnpj)) throw new Error("CNPJ do tomador inválido.");
  if (d.servico.valorCent <= 0) throw new Error("Valor do serviço precisa ser maior que zero.");
  if (!/^\d{6}$/.test(soDigitos(d.servico.codigoTributacaoNacional))) throw new Error("Código de tributação nacional tem 6 dígitos (ex.: 170101).");
  return {
    data_emissao: d.emitidaEm,
    data_competencia: d.competencia,
    codigo_municipio_emissora: d.prestador.codigoMunicipio,
    cnpj_prestador: soDigitos(d.prestador.cnpj),
    codigo_opcao_simples_nacional: OPCAO_SN[d.prestador.simples],
    regime_especial_tributacao: 0,
    cnpj_tomador: soDigitos(d.tomador.cnpj),
    razao_social_tomador: d.tomador.razaoSocial,
    email_tomador: d.tomador.email ?? undefined,
    codigo_municipio_tomador: d.tomador.codigoMunicipio,
    cep_tomador: soDigitos(d.tomador.cep),
    logradouro_tomador: d.tomador.logradouro,
    numero_tomador: d.tomador.numero,
    complemento_tomador: d.tomador.complemento ?? undefined,
    bairro_tomador: d.tomador.bairro,
    codigo_municipio_prestacao: d.servico.codigoMunicipioPrestacao,
    codigo_tributacao_nacional_iss: soDigitos(d.servico.codigoTributacaoNacional),
    codigo_nbs: d.servico.codigoNbs ?? undefined,
    descricao_servico: d.servico.descricao.slice(0, 2000),
    valor_servico: (d.servico.valorCent / 100).toFixed(2),
    tributacao_iss: 1,
    tipo_retencao_iss: 1,
  };
}

/** status do gateway → status fiscal da nota no sistema */
export function statusFiscalFocus(s: string | null | undefined): "processando" | "autorizada" | "rejeitada" | "cancelada" {
  switch (s) {
    case "autorizado": return "autorizada";
    case "cancelado": return "cancelada";
    case "erro_autorizacao": case "denegado": return "rejeitada";
    default: return "processando";
  }
}

/* ───────── visão do mês ───────── */

export interface LinhaMes { prestadorId: string; ativo: boolean; temNota: boolean }
export interface NotaMes { aprovacao: "pendente" | "aprovada" | "reprovada"; pagamento: "pendente" | "pago"; valorLiquidoCent: number }
/** contadores da tela de notas: quem já mandou (por prestador), o que falta aprovar e pagar (por nota) */
export function resumoDoMes(linhas: LinhaMes[], notas: NotaMes[]) {
  const ativos = linhas.filter((l) => l.ativo);
  const aprovadas = notas.filter((n) => n.aprovacao === "aprovada");
  return {
    ativos: ativos.length,
    comNota: ativos.filter((l) => l.temNota).length,
    semNota: ativos.filter((l) => !l.temNota).length,
    paraAprovar: notas.filter((n) => n.aprovacao === "pendente").length,
    paraPagar: aprovadas.filter((n) => n.pagamento === "pendente").length,
    totalAprovadoCent: aprovadas.reduce((s, n) => s + n.valorLiquidoCent, 0),
    totalPagoCent: aprovadas.filter((n) => n.pagamento === "pago").reduce((s, n) => s + n.valorLiquidoCent, 0),
  };
}

/* ───────── ligação com o painel ───────── */

const semAcento = (s: string | null | undefined) => norm(s).replace(/[^a-z ]/g, " ").replace(/\s+/g, " ").trim();
const PARTICULAS = new Set(["da", "de", "do", "das", "dos", "e"]);
const nomesDe = (s: string | null | undefined) => semAcento(s).split(" ").filter((p) => p && !PARTICULAS.has(p));

/**
 * Acha a pessoa do painel (especialista) que é este prestador: primeiro pelo e-mail (pessoal ou o Google do painel),
 * depois pelo nome — mesmo primeiro e último nome, sem ambiguidade. null = não ligar sozinho (a gestão escolhe).
 */
export function casarPessoa(p: { nome: string; email?: string | null }, pessoas: { id: string; nome: string; email: string | null }[]): string | null {
  const email = norm(p.email);
  if (email) { const porEmail = pessoas.filter((x) => norm(x.email) === email); if (porEmail.length === 1) return porEmail[0]!.id; }
  const n = nomesDe(p.nome);
  if (n.length < 2) return null;
  const candidatos = pessoas.filter((x) => { const m = nomesDe(x.nome); return m.length >= 2 && m[0] === n[0] && (m[m.length - 1] === n[n.length - 1] || n.includes(m[m.length - 1]!)); });
  return candidatos.length === 1 ? candidatos[0]!.id : null;
}

/** valor da sugestão mensal: fixo + valor por cliente ativo da carteira */
export const valorMensalComCarteira = (fixoCent: number | null | undefined, porClienteCent: number | null | undefined, clientesAtivos: number) => (fixoCent ?? 0) + (porClienteCent ?? 0) * Math.max(0, clientesAtivos);

/* ───────── régua de lembretes ───────── */

export interface ConfigLembretes {
  /** dias antes do prazo da sugestão para lembrar o prestador (null = não lembra) */
  antes_do_prazo: number | null;
  /** dias depois do prazo, ainda sem nota: lembra o prestador e avisa a gestão */
  atraso: number[];
  /** dias sem nenhuma nota (desde a última, ou desde o início): avisa a gestão */
  sem_nota: number[];
  /** dia 1: lembra os MEI de pagar a guia DAS (vence dia 20) */
  das_mei: boolean;
  /** dias antes do fim do contrato (fim_em): avisa a gestão para renovar, ajustar ou encerrar. Vazio = não avisa */
  vigencia: number[];
}
export const LEMBRETES_PADRAO: ConfigLembretes = { antes_do_prazo: 2, atraso: [1, 3, 5], sem_nota: [30, 45, 60], das_mei: true, vigencia: [30, 7] };

export interface Lembrete { prestadorId: string; chave: string; para: "prestador" | "gestao"; texto: string }

const diasEntre = (a: string, b: string) => Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 86_400_000);
const br = (iso: string) => iso.split("-").reverse().join("/");

/**
 * O que lembrar hoje. Cada lembrete tem uma chave única (o serviço não manda a mesma chave duas vezes).
 * - sugestão liberada e sem nota: N dias antes do prazo e 1/3/5 dias depois (o atraso também avisa a gestão)
 * - prestador ativo sem nota há 30/45/60 dias (da última nota, ou do início/entrada no sistema): avisa a gestão
 * - dia 1: DAS para quem é MEI
 * - contrato com fim marcado: o menor marco de vigência já alcançado (30, depois 7 dias) e, passado o fim com o prestador ainda ativo, "venceu"
 */
export function planejarLembretes(hoje: string, cfg: ConfigLembretes, dados: {
  prestadores: { id: string; nome: string; status: string; regime: string | null; inicio_em: string | null; ultima_nota_em: string | null; cadastrado_em?: string | null; fim_em?: string | null }[];
  sugestoes: { id: string; prestador_id: string; competencia: string; prazo: string; status: string; valor_centavos: number }[];
  linkPortal: (prestadorId: string) => string;
}): Lembrete[] {
  const out: Lembrete[] = [];
  const ativos = new Map(dados.prestadores.filter((p) => p.status === "ativo").map((p) => [p.id, p]));
  const primeiro = (nome: string) => nome.split(" ")[0];
  for (const s of dados.sugestoes) {
    const p = ativos.get(s.prestador_id);
    if (!p || s.status !== "enviada") continue;
    const d = diasEntre(s.prazo, hoje); // negativo = antes do prazo
    const valor = (s.valor_centavos / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
    if (cfg.antes_do_prazo != null && d === -cfg.antes_do_prazo)
      out.push({ prestadorId: p.id, chave: `prazo:${s.id}`, para: "prestador", texto: `Oi, ${primeiro(p.nome)}! A nota de ${rotuloCompetencia(s.competencia)} (${valor}) vence em ${br(s.prazo)}. Emita no Emissor Nacional e envie o XML aqui: ${dados.linkPortal(p.id)}` });
    if (cfg.atraso.includes(d)) {
      out.push({ prestadorId: p.id, chave: `atraso${d}:${s.id}`, para: "prestador", texto: `${primeiro(p.nome)}, a nota de ${rotuloCompetencia(s.competencia)} (${valor}) venceu em ${br(s.prazo)} e ainda não chegou. Sem ela o pagamento não sai. Envie aqui: ${dados.linkPortal(p.id)}` });
      out.push({ prestadorId: p.id, chave: `atraso${d}-gestao:${s.id}`, para: "gestao", texto: `${p.nome}: nota de ${rotuloCompetencia(s.competencia)} atrasada ${d} dia(s) (prazo ${br(s.prazo)}).` });
    }
  }
  for (const p of ativos.values()) {
    // conta da última nota; sem nota, do mais recente entre o início e a entrada no sistema (histórico de antes do sistema não vira alerta)
    const ref = p.ultima_nota_em ?? [p.inicio_em, p.cadastrado_em].filter((x): x is string => !!x).map((x) => x.slice(0, 10)).sort().at(-1) ?? null;
    if (ref) { const d = diasEntre(ref.slice(0, 10), hoje); const marco = [...cfg.sem_nota].sort((a, b) => b - a).find((m) => d >= m);
      if (marco) out.push({ prestadorId: p.id, chave: `sem_nota${marco}:${ref.slice(0, 10)}`, para: "gestao", texto: `${p.nome} está há ${d} dias sem enviar nota${p.ultima_nota_em ? ` (última em ${br(p.ultima_nota_em.slice(0, 10))})` : ""}.` }); }
    if (p.fim_em && cfg.vigencia.length) {
      const faltam = diasEntre(hoje, p.fim_em.slice(0, 10)); // negativo = já passou
      const marco = [...cfg.vigencia].sort((a, b) => a - b).find((m) => faltam <= m);
      if (faltam < 0) out.push({ prestadorId: p.id, chave: `vigencia-vencida:${p.fim_em.slice(0, 10)}`, para: "gestao", texto: `${p.nome}: o contrato terminou em ${br(p.fim_em.slice(0, 10))} e o prestador segue ativo. Renove (nova data de fim) ou encerre.` });
      else if (marco != null) out.push({ prestadorId: p.id, chave: `vigencia${marco}:${p.fim_em.slice(0, 10)}`, para: "gestao", texto: `${p.nome}: o contrato termina em ${br(p.fim_em.slice(0, 10))} (${faltam} dia(s)). Renovar, ajustar ou encerrar.` });
    }
    if (cfg.das_mei && p.regime === "mei" && hoje.endsWith("-01"))
      out.push({ prestadorId: p.id, chave: `das:${hoje.slice(0, 7)}`, para: "prestador", texto: `Lembrete, ${primeiro(p.nome)}: a guia DAS do MEI deste mês vence dia 20. Com ela em dia o seu CNPJ continua apto para emitir nota.` });
  }
  return out;
}
