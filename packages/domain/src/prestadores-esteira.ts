/**
 * Prestadores PJ — esteira do contrato (regras puras): um gatilho puxa o próximo, sem ninguém lembrar de nada.
 *   aprovado (ativo)  → gera o contrato pelo modelo e manda o link do portal
 *   contrato aceito   → boas-vindas com o link de cadastro no painel (a trilha de integração já vale para quem ganha login)
 *   fim marcado       → gera o distrato, pede o aceite e abre a lista de encerramento
 *   distrato aceito + lista completa → prestador inativo
 * Modelos são texto com {{campo}}; o que a empresa escreve vale como está (o texto jurídico é dela, não do sistema).
 * Linguagem de contrato entre empresas (docs/NOMENCLATURA.md).
 */
import { formatarCNPJ, formatarCEP, soDigitos } from "./prestadores.ts";

export type TipoDocumento = "contrato" | "aditivo" | "distrato";
export const TIPOS_DOCUMENTO: Record<TipoDocumento, string> = { contrato: "Contrato de prestação de serviços", aditivo: "Aditivo ao contrato", distrato: "Distrato" };

export interface ConfigEsteira {
  /** desligada, nada é gerado nem enviado sozinho (a gestão ainda pode gerar documento à mão) */
  ligada: boolean;
  /** dia em que foi ligada: só quem entrou a partir daí recebe contrato sozinho (a base antiga não é disparada em massa) */
  desde: string | null;
  /** vigência padrão do contrato novo, em meses (preenche fim_em quando está vazio) */
  vigencia_meses: number;
  /** link de cadastro no painel, enviado nas boas-vindas (vazio = não manda) */
  link_cadastro_equipe: string | null;
  /** modelos com {{campo}}: os campos válidos estão em CAMPOS_MODELO */
  modelos: Record<TipoDocumento, string>;
  /** o que conferir antes de inativar quem sai */
  encerramento: string[];
  /** contrato de prazo certo que se renova sozinho por períodos iguais: passada a data, o sistema estende a vigência e registra */
  renovacao_automatica: boolean;
  /** dias sem aceite para lembrar o prestador de novo (e avisar a gestão no último) */
  cobrar_aceite: number[];
}

// ponytail: modelos de partida, curtos. O texto que vale é o do jurídico da empresa: cole em Configurações › Prestadores PJ antes de ligar a esteira.
export const MODELO_CONTRATO = `CONTRATO DE PRESTAÇÃO DE SERVIÇOS

CONTRATANTE: {{empresa_razao_social}}, CNPJ {{empresa_cnpj}}, com sede em {{empresa_endereco}}.
CONTRATADA: {{prestador_razao_social}}, CNPJ {{prestador_cnpj}}, com sede em {{prestador_endereco}}, representada por {{prestador_nome}}, CPF {{prestador_cpf}}.

1. OBJETO. A CONTRATADA prestará à CONTRATANTE os serviços de {{funcao}}: {{descricao_servico}}.
2. AUTONOMIA. Os serviços são prestados com autonomia técnica e organizacional, sem subordinação, exclusividade ou controle de jornada. Este contrato não gera vínculo de emprego entre as partes nem entre a CONTRATANTE e sócios ou colaboradores da CONTRATADA.
3. VALOR. Pelos serviços, a CONTRATANTE pagará {{valor_mensal}} por mês{{valor_variavel}}.
4. NOTA E PAGAMENTO. O período de apuração vai do dia {{dia_nota}} de um mês ao dia {{dia_nota}} do seguinte. A CONTRATADA emite a nota fiscal até o dia {{dia_nota}} e a CONTRATANTE paga até o dia {{dia_pagamento}}, por Pix na chave {{pix}}. Sem nota fiscal não há pagamento.
5. VIGÊNCIA. Este contrato vigora de {{inicio}} a {{fim}} e se renova por períodos iguais se nenhuma das partes se manifestar em contrário.
6. ENCERRAMENTO. Qualquer das partes pode encerrar este contrato a qualquer tempo, por comunicação escrita, sem multa, sendo devidos os serviços prestados até a data do encerramento.
7. CONFIDENCIALIDADE. A CONTRATADA mantém em sigilo os dados, acessos e informações da CONTRATANTE e dos clientes dela, durante e depois da vigência, e os devolve ou apaga ao final.
8. FORO. Fica eleito o foro de {{empresa_cidade}}/{{empresa_uf}}.

{{empresa_cidade}}, {{hoje}}.`;

export const MODELO_ADITIVO = `ADITIVO AO CONTRATO DE PRESTAÇÃO DE SERVIÇOS

CONTRATANTE: {{empresa_razao_social}}, CNPJ {{empresa_cnpj}}.
CONTRATADA: {{prestador_razao_social}}, CNPJ {{prestador_cnpj}}, representada por {{prestador_nome}}.

1. As partes alteram o contrato de prestação de serviços iniciado em {{inicio}}, que passa a valer com estas condições: função contratada {{funcao}}; valor de {{valor_mensal}} por mês{{valor_variavel}}; vigência até {{fim}}.
2. Ficam mantidas as demais cláusulas.

{{empresa_cidade}}, {{hoje}}.`;

export const MODELO_DISTRATO = `DISTRATO DE CONTRATO DE PRESTAÇÃO DE SERVIÇOS

CONTRATANTE: {{empresa_razao_social}}, CNPJ {{empresa_cnpj}}.
CONTRATADA: {{prestador_razao_social}}, CNPJ {{prestador_cnpj}}, representada por {{prestador_nome}}, CPF {{prestador_cpf}}.

1. As partes encerram, de comum acordo, o contrato de prestação de serviços iniciado em {{inicio}}, com efeito a partir de {{fim}}.
2. Os serviços prestados até essa data serão pagos contra nota fiscal, nas condições do contrato. Pago esse valor, as partes dão quitação mútua, nada mais tendo a reclamar uma da outra.
3. A CONTRATADA devolve ou apaga os dados, acessos e materiais da CONTRATANTE e dos clientes dela. A confidencialidade continua valendo.

{{empresa_cidade}}, {{hoje}}.`;

export const ESTEIRA_PADRAO: ConfigEsteira = {
  ligada: false,
  desde: null,
  vigencia_meses: 12,
  link_cadastro_equipe: null,
  modelos: { contrato: MODELO_CONTRATO, aditivo: MODELO_ADITIVO, distrato: MODELO_DISTRATO },
  encerramento: ["Acessos às contas dos clientes removidos", "Login do painel e e-mail da empresa desligados", "Saiu dos grupos de WhatsApp e do Discord", "Carteira de clientes repassada", "Última nota recebida e paga"],
  cobrar_aceite: [2, 5],
  renovacao_automatica: true,
};

/** o que muda o contrato e por isso pede aditivo (valor, função, escopo); cadastro simples não entra */
export const CAMPOS_DE_ADITIVO = ["valor_mensal_centavos", "valor_por_cliente_centavos", "cargo", "descricao_servico"] as const;
export const pedeAditivo = (camposAlterados: string[]) => camposAlterados.some((k) => (CAMPOS_DE_ADITIVO as readonly string[]).includes(k));

/** os campos que um modelo pode usar */
export const CAMPOS_MODELO = [
  "empresa_razao_social", "empresa_cnpj", "empresa_endereco", "empresa_cidade", "empresa_uf",
  "prestador_nome", "prestador_cpf", "prestador_email", "prestador_razao_social", "prestador_cnpj", "prestador_endereco",
  "funcao", "descricao_servico", "valor_mensal", "valor_variavel", "pix", "inicio", "fim", "motivo_saida", "dia_nota", "dia_pagamento", "hoje",
] as const;
export type CampoModelo = (typeof CAMPOS_MODELO)[number];

export interface DadosDocumento {
  empresa: { razao_social: string; cnpj: string; logradouro: string; numero: string; bairro: string; cidade: string; uf: string; cep: string };
  prestador: { nome: string; cpf?: string | null; email?: string | null; razao_social?: string | null; cnpj?: string | null; logradouro?: string | null; numero?: string | null; complemento?: string | null; bairro?: string | null; cidade?: string | null; uf?: string | null; cep?: string | null;
    cargo?: string | null; atividade?: string | null; descricao_servico?: string | null; valor_mensal_centavos?: number | null; valor_por_cliente_centavos?: number | null; pix_chave?: string | null; inicio_em?: string | null; fim_em?: string | null; motivo_saida?: string | null };
  dia_nota: number; dia_pagamento: number; hoje: string;
}

const br = (iso: string | null | undefined) => (iso ? iso.slice(0, 10).split("-").reverse().join("/") : "");
const reais = (cent: number | null | undefined) => (cent == null ? "" : (cent / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" }));
const cpfFmt = (cpf: string | null | undefined) => { const d = soDigitos(cpf); return d.length === 11 ? `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}` : ""; };
const endereco = (e: { logradouro?: string | null; numero?: string | null; complemento?: string | null; bairro?: string | null; cidade?: string | null; uf?: string | null; cep?: string | null }) =>
  e.logradouro && e.cidade ? `${e.logradouro}, ${e.numero ?? "s/n"}${e.complemento ? `, ${e.complemento}` : ""} — ${e.bairro ?? ""}, ${e.cidade}/${e.uf ?? ""}, CEP ${formatarCEP(e.cep)}`.replace(" — ,", ",") : "";

/** valor de cada campo do modelo; vazio = falta no cadastro */
export function camposDoDocumento(d: DadosDocumento): Record<CampoModelo, string> {
  const p = d.prestador;
  return {
    empresa_razao_social: d.empresa.razao_social, empresa_cnpj: formatarCNPJ(d.empresa.cnpj), empresa_endereco: endereco(d.empresa), empresa_cidade: d.empresa.cidade, empresa_uf: d.empresa.uf,
    prestador_nome: p.nome, prestador_cpf: cpfFmt(p.cpf), prestador_email: p.email ?? "", prestador_razao_social: p.razao_social ?? "", prestador_cnpj: soDigitos(p.cnpj).length === 14 ? formatarCNPJ(p.cnpj) : "", prestador_endereco: endereco(p),
    funcao: p.cargo ?? p.atividade ?? "", descricao_servico: p.descricao_servico ?? p.atividade ?? p.cargo ?? "",
    valor_mensal: reais(p.valor_mensal_centavos),
    // opcional: sem parte variável, some do texto
    valor_variavel: p.valor_por_cliente_centavos ? `, mais ${reais(p.valor_por_cliente_centavos)} por cliente ativo da carteira atendida` : "",
    pix: p.pix_chave ?? "", inicio: br(p.inicio_em), fim: br(p.fim_em), motivo_saida: p.motivo_saida ?? "",
    dia_nota: String(d.dia_nota), dia_pagamento: String(d.dia_pagamento), hoje: br(d.hoje),
  };
}

/** campos que podem ficar vazios sem travar o documento */
const OPCIONAIS: readonly string[] = ["valor_variavel", "motivo_saida"];
const ROTULO_CAMPO: Partial<Record<CampoModelo, string>> = {
  prestador_cpf: "CPF", prestador_email: "e-mail", prestador_razao_social: "razão social", prestador_cnpj: "CNPJ", prestador_endereco: "endereço da empresa do prestador", funcao: "função contratada",
  descricao_servico: "descrição do serviço", valor_mensal: "valor mensal", pix: "chave Pix", inicio: "início do contrato", fim: "fim do contrato",
};

/**
 * Preenche o modelo. `faltam` = campos usados no modelo e vazios no cadastro (o documento não sai enquanto houver);
 * `desconhecidos` = {{campo}} que não existe (erro de digitação no modelo).
 */
export function preencherModelo(modelo: string, campos: Record<string, string>): { texto: string; faltam: string[]; desconhecidos: string[] } {
  const faltam = new Set<string>(), desconhecidos = new Set<string>();
  const texto = modelo.replace(/\{\{\s*([a-z_]+)\s*\}\}/gi, (_m, k: string) => {
    const chave = k.toLowerCase();
    if (!(chave in campos)) { desconhecidos.add(chave); return `{{${chave}}}`; }
    const v = (campos[chave] ?? "").trim();
    if (!v && !OPCIONAIS.includes(chave)) faltam.add(ROTULO_CAMPO[chave as CampoModelo] ?? chave);
    return v;
  });
  return { texto: texto.trim(), faltam: [...faltam], desconhecidos: [...desconhecidos] };
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
/** o texto que o prestador lê e aceita, em HTML simples (tudo escapado: o modelo é texto, nunca marcação) */
export const documentoHtml = (titulo: string, texto: string) =>
  `<article><h1>${esc(titulo)}</h1>${texto.split(/\n{2,}/).map((p) => `<p>${esc(p).replace(/\n/g, "<br>")}</p>`).join("")}</article>`;

/** soma meses a uma data ISO, menos um dia (12 meses a partir de 10/01 termina em 09/01); dia que não existe cai no último do mês */
export function fimDaVigencia(inicioIso: string, meses: number): string {
  const [a, m, d] = inicioIso.slice(0, 10).split("-").map(Number) as [number, number, number];
  const alvo = new Date(Date.UTC(a, m - 1 + meses, 1));
  const ultimo = new Date(Date.UTC(alvo.getUTCFullYear(), alvo.getUTCMonth() + 1, 0)).getUTCDate();
  alvo.setUTCDate(Math.min(d, ultimo));
  alvo.setUTCDate(alvo.getUTCDate() - 1);
  return alvo.toISOString().slice(0, 10);
}

/** quem aceita confirma o próprio CPF: os dígitos têm que bater com o cadastro */
export const cpfConfere = (informado: string | null | undefined, cadastro: string | null | undefined) => soDigitos(cadastro).length === 11 && soDigitos(informado) === soDigitos(cadastro);

/* ───────── integração do parceiro novo: calculada do que já existe (sem lista para alguém marcar) ───────── */

export interface EstadoIntegracao { cadastro_completo: boolean; aprovado: boolean; contrato: "sem" | "pendente" | "aceito"; no_painel: boolean; trilha: "sem" | "em_dia" | "atrasado" | "concluido"; primeira_nota: boolean }
export interface Etapa { k: string; rotulo: string; feito: boolean; de: "prestador" | "gestao" | "sistema" }
export function etapasIntegracao(e: EstadoIntegracao): Etapa[] {
  return [
    { k: "cadastro", rotulo: "Cadastro completo", feito: e.cadastro_completo, de: "prestador" },
    { k: "aprovacao", rotulo: "Aprovado pela gestão", feito: e.aprovado, de: "gestao" },
    { k: "contrato", rotulo: "Contrato aceito", feito: e.contrato === "aceito", de: "prestador" },
    { k: "painel", rotulo: "Acesso ao painel liberado", feito: e.no_painel, de: "gestao" },
    { k: "trilha", rotulo: "Trilha de integração concluída", feito: e.trilha === "concluido" || (e.no_painel && e.trilha === "sem"), de: "prestador" },
    { k: "nota", rotulo: "Primeira nota enviada", feito: e.primeira_nota, de: "prestador" },
  ];
}
/** a primeira etapa em aberto (null = integrado) */
export const proximaEtapa = (etapas: Etapa[]) => etapas.find((x) => !x.feito) ?? null;

/* ───────── o que a esteira faz hoje ───────── */

export interface PrestadorEsteira { id: string; nome: string; status: string; /** quando entrou no sistema (ISO) */ entrou_em: string; inicio_em: string | null; fim_em: string | null; encerramento_feitos: string[]; encerrando: boolean }
export interface DocumentoEsteira { id: string; prestador_id: string; tipo: TipoDocumento; status: "pendente" | "aceito" | "cancelado"; criado_em: string; aceito_em: string | null }
export type Acao =
  | { tipo: "gerar"; prestadorId: string; documento: TipoDocumento }
  | { tipo: "cobrar"; prestadorId: string; documentoId: string; dias: number; avisarGestao: boolean }
  | { tipo: "renovar"; prestadorId: string; fim: string }
  | { tipo: "inativar"; prestadorId: string };

const dias = (a: string, b: string) => Math.round((Date.parse(`${b.slice(0, 10)}T12:00:00Z`) - Date.parse(`${a.slice(0, 10)}T12:00:00Z`)) / 86_400_000);

/**
 * As ações do dia, sempre as mesmas para o mesmo estado (o serviço garante que cada uma sai uma vez).
 * - ativo, que entrou depois de a esteira ser ligada, sem contrato em aberto nem aceito → gera o contrato
 * - em encerramento (fim marcado para sair) sem distrato → gera o distrato
 * - documento pendente há N dias → cobra o prestador; no último marco, avisa a gestão
 * - contrato aceito, fim passado e ninguém pediu o encerramento → renova por mais um período (cláusula de renovação automática)
 * - em encerramento, distrato aceito, lista completa e fim alcançado → inativa
 */
export function planejarEsteira(hoje: string, cfg: Pick<ConfigEsteira, "ligada" | "desde" | "cobrar_aceite" | "encerramento"> & Partial<Pick<ConfigEsteira, "renovacao_automatica" | "vigencia_meses">>, prestadores: PrestadorEsteira[], docs: DocumentoEsteira[]): Acao[] {
  if (!cfg.ligada) return [];
  const out: Acao[] = [];
  const vivos = docs.filter((d) => d.status !== "cancelado");
  const marcos = [...cfg.cobrar_aceite].sort((a, b) => a - b);
  for (const p of prestadores) {
    if (p.status !== "ativo") continue;
    const meus = vivos.filter((d) => d.prestador_id === p.id);
    const tem = (t: TipoDocumento) => meus.some((d) => d.tipo === t);
    if (!tem("contrato") && !p.encerrando && cfg.desde && p.entrou_em.slice(0, 10) >= cfg.desde) out.push({ tipo: "gerar", prestadorId: p.id, documento: "contrato" });
    if (p.encerrando && !tem("distrato")) out.push({ tipo: "gerar", prestadorId: p.id, documento: "distrato" });
    for (const d of meus.filter((x) => x.status === "pendente")) {
      const n = dias(d.criado_em, hoje);
      if (marcos.includes(n)) out.push({ tipo: "cobrar", prestadorId: p.id, documentoId: d.id, dias: n, avisarGestao: n === marcos.at(-1) });
    }
    if (cfg.renovacao_automatica && !p.encerrando && p.fim_em && dias(p.fim_em, hoje) > 0 && meus.some((d) => d.tipo === "contrato" && d.status === "aceito")) {
      // o período novo começa no dia seguinte ao fim; se ficou muito tempo parado, avança até cobrir hoje
      let fim = p.fim_em.slice(0, 10); const dia = (iso: string) => new Date(Date.parse(`${iso}T12:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
      for (let i = 0; i < 20 && fim < hoje; i++) fim = fimDaVigencia(dia(fim), cfg.vigencia_meses ?? 12);
      out.push({ tipo: "renovar", prestadorId: p.id, fim });
    }
    const distrato = meus.find((d) => d.tipo === "distrato" && d.status === "aceito");
    const listaOk = cfg.encerramento.every((item) => p.encerramento_feitos.includes(item));
    if (p.encerrando && distrato && listaOk && p.fim_em && dias(p.fim_em, hoje) >= 0) out.push({ tipo: "inativar", prestadorId: p.id });
  }
  return out;
}

/* ───────── calendário de obrigações (o que não é de prestador: folha, ponto, vales) ───────── */

/** mensal (`dia` do mês) ou semanal (`dia_semana`: 0 = domingo … 6 = sábado) */
export interface Rotina { k: string; dia?: number; dia_semana?: number; titulo: string; /** quantos dias antes avisar (só mensal) */ antecedencia: number }
// ponytail: dia fixo do mês (o que passa do fim do mês cai no último dia); 5º dia útil e feriados ficam para quando alguém pedir
export const ROTINAS_PADRAO: Rotina[] = [
  { k: "ponto_espelho", dia: 3, titulo: "Enviar o espelho de ponto e as ocorrências da folha à contabilidade", antecedencia: 2 },
  { k: "folha_pagamento", dia: 5, titulo: "Pagar a folha (conferir o que a contabilidade devolveu)", antecedencia: 2 },
  { k: "pj_notas", dia: 10, titulo: "Prazo das notas dos prestadores PJ", antecedencia: 0 },
  { k: "pj_pagamento", dia: 20, titulo: "Pagar as notas aprovadas dos prestadores PJ", antecedencia: 1 },
  { k: "va_vr", dia: 29, titulo: "Pedir o crédito de vale-alimentação e refeição do mês seguinte", antecedencia: 2 },
  { k: "vt", dia: 30, titulo: "Pagar o vale-transporte do mês seguinte", antecedencia: 2 },
  { k: "ponto_semanal", dia_semana: 1, titulo: "Conferir as marcações de ponto da semana anterior e pedir as correções", antecedencia: 0 },
  { k: "seguro", dia: 28, titulo: "Conferir a lista de segurados do seguro de vida contra quem está ativo", antecedencia: 0 },
];

const ultimoDia = (ano: number, mes: number) => new Date(Date.UTC(ano, mes, 0)).getUTCDate();
/** as rotinas que avisam hoje: no dia de antecedência (chave `:antes`) e no próprio dia (chave `:dia`) */
export function rotinasDeHoje(hoje: string, rotinas: Rotina[]): { chave: string; texto: string }[] {
  const [a, m, d] = hoje.split("-").map(Number) as [number, number, number];
  const out: { chave: string; texto: string }[] = [];
  const semana = new Date(Date.UTC(a, m - 1, d)).getUTCDay();
  for (const r of rotinas) {
    if (r.dia_semana != null) { if (r.dia_semana === semana) out.push({ chave: `rotina:${r.k}:${hoje}`, texto: `📌 Hoje: ${r.titulo}.` }); continue; }
    if (r.dia == null) continue;
    const venc = Math.min(r.dia, ultimoDia(a, m));
    const mes = hoje.slice(0, 7);
    if (d === venc) out.push({ chave: `rotina:${r.k}:${mes}:dia`, texto: `📌 Hoje: ${r.titulo}.` });
    else if (r.antecedencia > 0 && d === venc - r.antecedencia) out.push({ chave: `rotina:${r.k}:${mes}:antes`, texto: `🗓️ Em ${r.antecedencia} dia(s) (dia ${venc}): ${r.titulo}.` });
  }
  return out;
}
