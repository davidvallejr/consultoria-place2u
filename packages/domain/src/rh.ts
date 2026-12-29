/**
 * RH e departamento pessoal — regras puras (sem banco, sem rede).
 * Para quem é CLT ou estagiário (poucas pessoas) e para o que vale a todos: ausências, auxílio-transporte, processos com lista.
 *  - dias úteis e ausências
 *  - lote do mês: auxílio-transporte (CLT, estagiário e PJ) e vale-alimentação/refeição (só CLT)
 *  - férias CLT (períodos, saldo, validação do pedido) e recesso de estágio
 *  - processos com lista e prazo: admissão, desligamento, vaga
 *  - o que o sistema faz e avisa a cada dia
 * Dinheiro sempre em centavos (int). Datas em ISO (aaaa-mm-dd).
 */

const DIA = 86_400_000;
const t = (iso: string) => Date.parse(`${iso.slice(0, 10)}T12:00:00Z`);
const isoDe = (ms: number) => new Date(ms).toISOString().slice(0, 10);
export const somarDias = (iso: string, n: number) => isoDe(t(iso) + n * DIA);
export const diasEntre = (a: string, b: string) => Math.round((t(b) - t(a)) / DIA);
const br = (iso: string) => iso.slice(0, 10).split("-").reverse().join("/");
const reais = (c: number) => (c / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
/** soma meses mantendo o dia (dia que não existe cai no último do mês) */
export function somarMeses(iso: string, meses: number): string {
  const [a, m, d] = iso.slice(0, 10).split("-").map(Number) as [number, number, number];
  const alvo = new Date(Date.UTC(a, m - 1 + meses, 1));
  const ultimo = new Date(Date.UTC(alvo.getUTCFullYear(), alvo.getUTCMonth() + 1, 0)).getUTCDate();
  alvo.setUTCDate(Math.min(d, ultimo));
  return alvo.toISOString().slice(0, 10);
}
export const primeiroDia = (competencia: string) => `${competencia.slice(0, 7)}-01`;
export const ultimoDia = (competencia: string) => somarDias(somarMeses(primeiroDia(competencia), 1), -1);
/** a competência (1º dia) do mês seguinte ao da data */
export const proximaCompetencia = (hoje: string) => somarMeses(primeiroDia(hoje), 1);

/* ───────── dias úteis e ausências ───────── */

/** segunda a sexta entre as duas datas (inclusive), fora os feriados */
export function diasUteis(inicio: string, fim: string, feriados: Iterable<string> = []): string[] {
  const fora = new Set(feriados), out: string[] = [];
  for (let d = t(inicio); d <= t(fim); d += DIA) { const dia = new Date(d).getUTCDay(), iso = isoDe(d); if (dia !== 0 && dia !== 6 && !fora.has(iso)) out.push(iso); }
  return out;
}

export type TipoAusencia = "ferias" | "recesso" | "atestado" | "afastamento" | "falta";
export const TIPOS_AUSENCIA: Record<TipoAusencia, string> = { ferias: "Férias", recesso: "Recesso", atestado: "Atestado", afastamento: "Afastamento", falta: "Falta" };
export interface Ausencia { id?: string; pessoa: string; tipo: TipoAusencia; inicio: string; fim: string; status: "pedido" | "aprovado" | "recusado" }
/** quem é PJ combina recesso; férias, atestado e falta são de CLT e estágio */
export const tiposDoVinculo = (v: Vinculo): TipoAusencia[] => (v === "pj" ? ["recesso"] : v === "estagio" ? ["recesso", "atestado", "afastamento", "falta"] : ["ferias", "atestado", "afastamento", "falta"]);

/* ───────── lote do mês: transporte e alimentação ───────── */

export type Vinculo = "clt" | "estagio" | "pj";
export const VINCULOS: Record<Vinculo, string> = { clt: "CLT", estagio: "Estágio", pj: "PJ" };
export interface PessoaBeneficio {
  /** chave única entre as duas origens: "rh:<id>" ou "pj:<id>" */
  pessoa: string; nome: string; vinculo: Vinculo; ativo: boolean; inicio_em: string | null; fim_em: string | null;
  vt_diaria_centavos: number | null; dias_presenciais_semana: number | null;
  va_diaria_centavos: number | null; /** valor fixo por mês que a pessoa quer em refeição; o resto vai para alimentação */ vr_centavos: number | null; salario_centavos: number | null;
}
export interface ItemLote { pessoa: string; nome: string; vinculo: Vinculo; dias: number; /** transporte: dias pagos e não usados no mês anterior, abatidos deste */ credito_dias?: number; diaria_centavos: number; valor_centavos: number; desconto_centavos: number; va_centavos?: number; vr_centavos?: number; obs: string | null }
export interface RegrasBeneficios {
  /** teto do desconto do transporte sobre o salário (só CLT), em % */
  vt_desconto_pct: number;
  /** mínimo por dia do vale-alimentação (convenção); abaixo disso o lote avisa */
  va_minimo_centavos: number;
}
export const REGRAS_BENEFICIOS: RegrasBeneficios = { vt_desconto_pct: 2.5, va_minimo_centavos: 3300 };

/** dias úteis do mês em que a pessoa está com contrato vigente e sem ausência aprovada */
export function diasDisponiveis(competencia: string, p: Pick<PessoaBeneficio, "pessoa" | "inicio_em" | "fim_em">, ausencias: Ausencia[], feriados: Iterable<string> = []): string[] {
  const de = [primeiroDia(competencia), p.inicio_em?.slice(0, 10) ?? ""].sort().at(-1)!;
  const ate = p.fim_em ? [ultimoDia(competencia), p.fim_em.slice(0, 10)].sort()[0]! : ultimoDia(competencia);
  if (de > ate) return [];
  const minhas = ausencias.filter((a) => a.pessoa === p.pessoa && a.status === "aprovado");
  return diasUteis(de, ate, feriados).filter((d) => !minhas.some((a) => d >= a.inicio.slice(0, 10) && d <= a.fim.slice(0, 10)));
}

/**
 * Dias previstos de ida ao escritório, como o administrativo conta: quem vai todo dia recebe os dias úteis disponíveis;
 * quem vai N vezes por semana recebe N × semanas do mês (dias úteis disponíveis ÷ 5, arredondado).
 */
export const diasPresenciais = (livres: number, porSemana: number | null) => { const n = Math.min(5, Math.max(0, porSemana ?? 5)); return n >= 5 ? livres : n * Math.round(livres / 5); };

/**
 * Auxílio-transporte: valor diário × (dias previstos de ida ao escritório − dias de crédito).
 * Crédito = dias pagos no mês anterior em que a pessoa não foi: ficam para o mês seguinte.
 * CLT: desconto em folha do menor entre o que foi pago e 2,5% do salário. Estagiário e PJ: sem desconto.
 */
export function calcularVT(competencia: string, pessoas: PessoaBeneficio[], ausencias: Ausencia[], feriados: Iterable<string> = [], regras = REGRAS_BENEFICIOS, creditos: Record<string, number> = {}): ItemLote[] {
  return pessoas.filter((p) => p.ativo && (p.vt_diaria_centavos ?? 0) > 0)
    .map((p) => itemVT(p, diasPresenciais(diasDisponiveis(competencia, p, ausencias, feriados).length, p.dias_presenciais_semana), regras, creditos[p.pessoa] ?? 0))
    .filter((i) => i.dias > 0);
}
export function itemVT(p: Pick<PessoaBeneficio, "pessoa" | "nome" | "vinculo" | "vt_diaria_centavos" | "salario_centavos">, dias: number, regras = REGRAS_BENEFICIOS, creditoDias = 0): ItemLote {
  const diaria = p.vt_diaria_centavos ?? 0, credito = Math.min(dias, Math.max(0, creditoDias)), valor = diaria * (dias - credito);
  const desconto = p.vinculo === "clt" && p.salario_centavos ? Math.min(valor, Math.round((p.salario_centavos * regras.vt_desconto_pct) / 100)) : 0;
  return { pessoa: p.pessoa, nome: p.nome, vinculo: p.vinculo, dias, credito_dias: credito, diaria_centavos: diaria, valor_centavos: valor, desconto_centavos: desconto,
    obs: p.vinculo === "clt" && !p.salario_centavos ? "sem salário no cadastro: desconto não calculado" : null };
}

/** Vale-alimentação e refeição: só CLT. Valor diário × dias trabalhados previstos; a pessoa escolhe um valor fixo para refeição e o resto vai para alimentação. */
export function calcularVA(competencia: string, pessoas: PessoaBeneficio[], ausencias: Ausencia[], feriados: Iterable<string> = [], regras = REGRAS_BENEFICIOS): ItemLote[] {
  return pessoas.filter((p) => p.ativo && p.vinculo === "clt" && (p.va_diaria_centavos ?? 0) > 0)
    .map((p) => itemVA(p, diasDisponiveis(competencia, p, ausencias, feriados).length, regras)).filter((i) => i.dias > 0);
}
export function itemVA(p: Pick<PessoaBeneficio, "pessoa" | "nome" | "vinculo" | "va_diaria_centavos" | "vr_centavos">, dias: number, regras = REGRAS_BENEFICIOS): ItemLote {
  const diaria = p.va_diaria_centavos ?? 0, valor = diaria * dias;
  const vr = Math.min(valor, Math.max(0, p.vr_centavos ?? 0)); // mês curto: a refeição nunca passa do total
  return { pessoa: p.pessoa, nome: p.nome, vinculo: p.vinculo, dias, diaria_centavos: diaria, valor_centavos: valor, desconto_centavos: 0, va_centavos: valor - vr, vr_centavos: vr,
    obs: diaria < regras.va_minimo_centavos ? `abaixo do mínimo de ${reais(regras.va_minimo_centavos)} por dia` : null };
}
export const totalDoLote = (itens: ItemLote[]) => itens.reduce((s, i) => s + i.valor_centavos, 0);

const csvCampo = (v: string | number) => { const s = String(v); return /[";\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
const dinheiroCsv = (c: number) => (c / 100).toFixed(2).replace(".", ",");
/** planilha do lote (separador ; e vírgula decimal, como o Excel em português abre) */
export function csvDoLote(tipo: "vt" | "va", itens: (ItemLote & { pix?: string | null; cpf?: string | null })[]): string {
  const cab = tipo === "vt" ? ["Nome", "Vínculo", "Dias", "Crédito de dias", "Valor diário", "Valor a pagar", "Desconto em folha", "Chave Pix"] : ["Nome", "CPF", "Dias", "Valor diário", "Total", "Alimentação", "Refeição"];
  const linhas = itens.map((i) => tipo === "vt"
    ? [i.nome, VINCULOS[i.vinculo], i.dias, i.credito_dias ?? 0, dinheiroCsv(i.diaria_centavos), dinheiroCsv(i.valor_centavos), dinheiroCsv(i.desconto_centavos), i.pix ?? ""]
    : [i.nome, i.cpf ?? "", i.dias, dinheiroCsv(i.diaria_centavos), dinheiroCsv(i.valor_centavos), dinheiroCsv(i.va_centavos ?? 0), dinheiroCsv(i.vr_centavos ?? 0)]);
  return [cab, ...linhas].map((l) => l.map(csvCampo).join(";")).join("\n");
}

/* ───────── férias (CLT) ───────── */

export interface PeriodoFerias { n: number; aquisitivo_inicio: string; aquisitivo_fim: string; /** último dia para as férias terminarem de ser concedidas */ concessivo_fim: string; saldo: number }
/**
 * Períodos já adquiridos (12 meses de trabalho cada), com o saldo de cada um: as férias aprovadas consomem do mais antigo.
 * ponytail: 30 dias por período, sem redução por faltas (art. 130) nem abono pecuniário; a contabilidade ajusta esses casos.
 */
export function periodosFerias(inicioEm: string, hoje: string, diasGozados: number): PeriodoFerias[] {
  const out: PeriodoFerias[] = []; let resto = Math.max(0, diasGozados);
  for (let n = 1; n <= 40; n++) {
    const ini = somarMeses(inicioEm, 12 * (n - 1)), fimAq = somarDias(somarMeses(inicioEm, 12 * n), -1);
    if (fimAq >= hoje) break; // ainda adquirindo
    const usado = Math.min(30, resto); resto -= usado;
    out.push({ n, aquisitivo_inicio: ini, aquisitivo_fim: fimAq, concessivo_fim: somarDias(somarMeses(inicioEm, 12 * (n + 1)), -1), saldo: 30 - usado });
  }
  return out;
}
export const diasDaAusencia = (a: Pick<Ausencia, "inicio" | "fim">) => diasEntre(a.inicio, a.fim) + 1;
export const saldoFerias = (ps: PeriodoFerias[]) => ps.reduce((s, p) => s + p.saldo, 0);

/**
 * O que a lei pede de um pedido de férias. `erros` impedem; `avisos` a gestão decide.
 * `mesmoPeriodo` = as outras férias já aprovadas que saem do mesmo período aquisitivo.
 */
export function validarFerias(pedido: { inicio: string; fim: string }, mesmoPeriodo: { inicio: string; fim: string }[], saldo: number, hoje: string): { erros: string[]; avisos: string[] } {
  const erros: string[] = [], avisos: string[] = [];
  if (pedido.fim < pedido.inicio) return { erros: ["A data final é anterior à inicial."], avisos };
  const dias = diasDaAusencia(pedido), todos = [...mesmoPeriodo.map(diasDaAusencia), dias];
  if (dias > saldo) erros.push(`O pedido tem ${dias} dias e o saldo é de ${saldo}.`);
  if (dias < 5) erros.push("Nenhum período de férias pode ter menos de 5 dias corridos.");
  if (todos.length > 3) erros.push("As férias podem ser divididas em até 3 períodos.");
  // a soma dos períodos é o saldo: se nenhum tem 14 dias e o que sobra não comporta um de 14, a regra já foi quebrada
  if (!todos.some((d) => d >= 14) && saldo - dias < 14) erros.push("Um dos períodos precisa ter pelo menos 14 dias corridos.");
  const semana = new Date(t(pedido.inicio)).getUTCDay();
  if (semana === 5 || semana === 6) avisos.push("Férias não podem começar nos 2 dias antes do descanso semanal (sexta ou sábado).");
  if (diasEntre(hoje, pedido.inicio) < 30) avisos.push("O aviso de férias precisa ser dado com 30 dias de antecedência.");
  return { erros, avisos };
}

/* ───────── recesso de estágio ───────── */

/** 30 dias a cada 12 meses de estágio, proporcional (2,5 dias por mês completo), menos o que já foi concedido */
export function recessoEstagio(inicioEm: string, ate: string, concedidos: number): { direito: number; saldo: number } {
  let meses = 0; while (somarMeses(inicioEm, meses + 1) <= somarDias(ate, 1) && meses < 24) meses++;
  const direito = Math.floor(meses * 2.5);
  return { direito, saldo: direito - concedidos };
}

/* ───────── processos com lista e prazo ───────── */

export type TipoProcesso = "admissao_clt" | "admissao_estagio" | "desligamento_clt" | "desligamento_estagio" | "vaga" | "folha";
export const TIPOS_PROCESSO: Record<TipoProcesso, string> = { admissao_clt: "Admissão CLT", admissao_estagio: "Contratação de estagiário", desligamento_clt: "Desligamento CLT", desligamento_estagio: "Encerramento de estágio", vaga: "Vaga", folha: "Fechamento da folha" };
/** `dias` conta da data-base do processo (início do trabalho, último dia ou abertura da vaga); negativo = antes */
export interface ItemModelo { k: string; rotulo: string; dias: number }
export interface ItemProcesso { k: string; rotulo: string; prazo: string; feito_em: string | null; por: string | null; /** onde está a prova de que foi feito */ evidencia?: string }

// As listas vêm das fichas de processo do administrativo. Editar aqui muda os processos novos; os abertos guardam a própria lista.
export const MODELOS_PROCESSO: Record<TipoProcesso, ItemModelo[]> = {
  admissao_clt: [
    { k: "docs", rotulo: "Pedir e conferir os documentos (residência, banco, carteira de trabalho, certidão, foto, RG e CPF)", dias: -7 },
    { k: "contabilidade", rotulo: "Enviar os documentos à contabilidade por e-mail (pelo menos 3 dias úteis antes do início)", dias: -5 },
    { k: "exame", rotulo: "Agendar o exame admissional na clínica e enviar a guia preenchida", dias: -4 },
    { k: "exame_ok", rotulo: "Exame admissional realizado (sem ele a pessoa não começa)", dias: -1 },
    { k: "contrato", rotulo: "Receber os documentos de contratação da contabilidade e enviar para assinatura", dias: -2 },
    { k: "arquivo", rotulo: "Arquivar os documentos assinados na pasta da pessoa", dias: 1 },
    { k: "ponto", rotulo: "Criar o perfil no ponto eletrônico e orientar sobre o registro", dias: 0 },
    { k: "beneficios", rotulo: "Incluir nos benefícios: transporte, alimentação e seguro de vida (valores no cadastro; enviar o certificado individual do seguro)", dias: 0 },
    { k: "lideranca", rotulo: "Confirmar a data de início com a liderança", dias: -3 },
  ],
  admissao_estagio: [
    { k: "docs", rotulo: "Pedir o documento de identidade e o comprovante de matrícula (conferir se a matrícula está regular)", dias: -22 },
    { k: "supervisor", rotulo: "Definir o supervisor do estágio (nome, CPF e cargo; precisa ter cursado o mesmo curso)", dias: -22 },
    { k: "ciee", rotulo: "Enviar o e-mail ao agente de integração com o texto padrão, os dados, os documentos e pelo menos 3 atividades da lista, com os gestores em cópia (início previsto para uns 20 dias à frente)", dias: -20 },
    { k: "termo_conferir", rotulo: "Receber o termo (até 2 dias úteis) e conferir nome, CPF, curso, instituição, horário, bolsa e período", dias: -17 },
    { k: "termo", rotulo: "Assinaturas do termo: empresa, estudante e coordenador do curso (pela plataforma do agente ou, se a instituição pedir, pela nossa, e o estudante leva à instituição)", dias: -3 },
    { k: "exame", rotulo: "Agendar o exame na clínica e encaminhar a guia", dias: -5 },
    { k: "docs_demais", rotulo: "Pedir os demais documentos (residência, banco, carteira de trabalho, certidão, foto)", dias: -8 },
    { k: "contabilidade", rotulo: "Encaminhar os documentos à contabilidade e enviar para assinatura o que ela devolver", dias: -4 },
    { k: "arquivo", rotulo: "Arquivar tudo na pasta da pessoa", dias: 1 },
    { k: "ponto", rotulo: "Criar o perfil no ponto eletrônico e orientar (até 6 horas por dia e 30 por semana, sem hora extra)", dias: 0 },
    { k: "beneficios", rotulo: "Incluir no auxílio-transporte e no seguro de vida (enviar o certificado individual)", dias: 0 },
  ],
  desligamento_clt: [
    { k: "contabilidade", rotulo: "Comunicar a contabilidade (data, tipo de desligamento, aviso prévio)", dias: -10 },
    { k: "exame", rotulo: "Agendar o exame demissional", dias: -3 },
    { k: "ponto", rotulo: "Fechar o ponto até o último dia e enviar o espelho à contabilidade", dias: 0 },
    { k: "beneficios", rotulo: "Tirar dos próximos lotes de transporte e alimentação; pedir ajuste do crédito já feito", dias: 0 },
    { k: "seguro", rotulo: "Excluir do seguro de vida no portal da seguradora", dias: 1 },
    { k: "acessos", rotulo: "Desligar acessos: painel, e-mail, contas de clientes, grupos", dias: 0 },
    { k: "equipamento", rotulo: "Recolher equipamentos (notebook, crachá, chaves)", dias: 0 },
    { k: "rescisao", rotulo: "Conferir e pagar a rescisão (prazo legal: 10 dias corridos)", dias: 10 },
    { k: "arquivo", rotulo: "Arquivar o termo de rescisão assinado", dias: 12 },
  ],
  desligamento_estagio: [
    { k: "ciee", rotulo: "Comunicar o agente de integração e pedir o termo de rescisão do estágio", dias: -5 },
    { k: "recesso", rotulo: "Conferir o recesso não concedido (programar ou pagar proporcional)", dias: -5 },
    { k: "avaliacao", rotulo: "Preencher e assinar a avaliação de desempenho, se pedida", dias: 0 },
    { k: "ponto", rotulo: "Fechar o ponto até o último dia", dias: 0 },
    { k: "beneficios", rotulo: "Tirar do auxílio-transporte e do seguro de vida", dias: 1 },
    { k: "acessos", rotulo: "Desligar acessos e recolher equipamentos", dias: 0 },
    { k: "arquivo", rotulo: "Arquivar o termo de rescisão assinado", dias: 7 },
  ],
  vaga: [
    { k: "perfil", rotulo: "Alinhar o perfil da vaga com a liderança (requisitos que eliminam e que aprovam)", dias: 1 },
    { k: "divulgar", rotulo: "Criar o anúncio e divulgar nos canais", dias: 2 },
    { k: "triagem", rotulo: "Triar os currículos recebidos", dias: 9 },
    { k: "video", rotulo: "Pedir o vídeo de 1 minuto a quem passou na triagem", dias: 10 },
    { k: "entrevistas", rotulo: "Agendar as entrevistas com a liderança", dias: 14 },
    { k: "retorno_avaliadores", rotulo: "Cobrar o retorno dos avaliadores", dias: 18 },
    { k: "teste", rotulo: "Aplicar o teste prático, quando a vaga pede", dias: 18 },
    { k: "retornos", rotulo: "Dar retorno a todos os candidatos", dias: 21 },
    { k: "curso", rotulo: "Enviar ao aprovado o curso de integração", dias: 22 },
    { k: "encaminhar", rotulo: "Encaminhar o aprovado para contratação", dias: 22 },
  ],
  // base = dia 1º do mês do pagamento: o ponto fecha no fim do mês anterior, a contabilidade recebe até o dia 3 e a folha é paga até o 5º dia útil
  folha: [
    { k: "ponto", rotulo: "Conferir o ponto do mês e resolver as pendências (marcações que faltam, correções aprovadas pela liderança)", dias: -2 },
    { k: "espelho", rotulo: "Fechar o espelho de ponto no sistema de ponto", dias: 0 },
    { k: "pacote", rotulo: "Conferir o pacote do mês montado pelo sistema (admissões, saídas, faltas, atestados, férias, descontos e benefícios)", dias: 1 },
    { k: "enviar", rotulo: "Enviar o espelho de ponto e o pacote à contabilidade", dias: 2 },
    { k: "conferir", rotulo: "Conferir a folha recebida: pessoas, salário-base, dias, faltas e atrasos, horas extras, desconto do transporte, encargos, férias e rescisões, líquido de cada um", dias: 3 },
    { k: "corrigir", rotulo: "Pedir à contabilidade a correção das divergências e conferir a folha corrigida", dias: 4 },
    { k: "liberar", rotulo: "Liberar a folha para o pagamento (aprovação interna)", dias: 4 },
    { k: "pagar", rotulo: "Folha paga pelo financeiro (até o 5º dia útil)", dias: 6 },
    { k: "holerites", rotulo: "Enviar o holerite a cada pessoa por e-mail", dias: 7 },
  ],
};
export const itensDoProcesso = (tipo: TipoProcesso, base: string): ItemProcesso[] =>
  MODELOS_PROCESSO[tipo].map((m) => ({ k: m.k, rotulo: m.rotulo, prazo: somarDias(base, m.dias), feito_em: null, por: null })).sort((a, b) => a.prazo.localeCompare(b.prazo));
export const processoConcluido = (itens: ItemProcesso[]) => itens.length > 0 && itens.every((i) => i.feito_em);
export const itensAtrasados = (itens: ItemProcesso[], hoje: string) => itens.filter((i) => !i.feito_em && i.prazo < hoje);
export const proximoItem = (itens: ItemProcesso[]) => itens.find((i) => !i.feito_em) ?? null;

/* ───────── candidatos da vaga ───────── */

export type EtapaCandidato = "triagem" | "video" | "entrevista" | "teste" | "aprovado" | "reprovado" | "desistiu";
export const ETAPAS_CANDIDATO: Record<EtapaCandidato, string> = { triagem: "Triagem", video: "Vídeo pedido", entrevista: "Entrevista", teste: "Teste prático", aprovado: "Aprovado", reprovado: "Não segue", desistiu: "Desistiu" };
/** texto pronto para enviar em cada etapa (vazio = não há mensagem padrão) */
export function mensagemCandidato(etapa: EtapaCandidato, nome: string, vaga: string): string {
  const n = nome.trim().split(" ")[0];
  switch (etapa) {
    case "video": return `Olá, ${n}! Recebemos o seu currículo para a vaga de ${vaga}. A próxima etapa é um vídeo de até 1 minuto contando quem é você, as suas principais habilidades e por que quer trabalhar com a gente. Pode enviar por aqui mesmo. O vídeo é obrigatório para seguir no processo.`;
    case "entrevista": return `Olá, ${n}! Gostamos do seu vídeo e queremos conversar com você sobre a vaga de ${vaga}. A entrevista é online. Qual destes horários funciona para você?`;
    case "teste": return `Olá, ${n}! Você passou para a etapa de teste prático da vaga de ${vaga}. Vou enviar as instruções e o prazo em seguida.`;
    case "aprovado": return `Olá, ${n}! Temos uma ótima notícia: você foi aprovado para a vaga de ${vaga}. Vou enviar os próximos passos da contratação.`;
    case "reprovado": return `Olá, ${n}! Agradecemos o seu interesse e o tempo dedicado ao processo da vaga de ${vaga}. Desta vez seguimos com outro perfil, mas o seu contato fica com a gente para as próximas oportunidades.`;
    default: return "";
  }
}

/* ───────── o que fazer e avisar hoje ───────── */

export interface ConfigRH {
  /** dias antes do vencimento para gerar o lote do mês seguinte (0 = no próprio dia) */
  antecedencia_lote: number;
  dia_vt: number; dia_va: number;
  /** dias antes do fim do período concessivo para avisar das férias a conceder */
  ferias_marcos: number[];
  /** dias antes do fim do termo de estágio para avisar (prorrogar exige 30 dias) */
  estagio_marcos: number[];
  regras: RegrasBeneficios;
}
export const RH_PADRAO: ConfigRH = { antecedencia_lote: 5, dia_vt: 30, dia_va: 29, ferias_marcos: [90, 60, 30], estagio_marcos: [45, 30, 7], regras: REGRAS_BENEFICIOS };

export interface PessoaRH { id: string; nome: string; vinculo: "clt" | "estagio"; ativo: boolean; inicio_em: string | null; fim_em: string | null }
export interface AvisoRH { chave: string; texto: string }
export type AcaoRH = { tipo: "gerar_lote"; lote: "vt" | "va"; competencia: string } | { tipo: "abrir_folha"; competencia: string };

/**
 * Limite de estagiários pelo número de empregados (Lei 11.788, art. 17): até 5 → 1; 6 a 10 → 2; 11 a 25 → 5; acima → 20%.
 * Não vale para estágio de nível superior nem de nível médio profissional, por isso é só um aviso para conferir.
 */
export const limiteEstagiarios = (empregados: number) => (empregados <= 0 ? 0 : empregados <= 5 ? 1 : empregados <= 10 ? 2 : empregados <= 25 ? 5 : Math.ceil(empregados * 0.2));

/* ───────── pacote da folha: o que aconteceu no mês, para a contabilidade ───────── */

export interface DadosFolha {
  /** mês trabalhado (a folha paga no mês seguinte) */
  competencia: string;
  pessoas: { id: string; nome: string; vinculo: "clt" | "estagio"; cargo: string | null; inicio_em: string | null; fim_em: string | null; ativo: boolean }[];
  ausencias: (Ausencia & { observacao?: string | null })[];
  /** desconto do transporte do lote do mês, por pessoa */
  descontos_vt: { pessoa: string; desconto_centavos: number }[];
}
/** texto pronto para colar no e-mail à contabilidade: só fatos do mês, uma seção por assunto */
export function pacoteDaFolha(d: DadosFolha): string {
  const ini = primeiroDia(d.competencia), fim = ultimoDia(d.competencia), noMes = (x: string | null) => !!x && x.slice(0, 10) >= ini && x.slice(0, 10) <= fim;
  const nome = new Map(d.pessoas.map((p) => [p.id, p.nome]));
  const L: string[] = [`Movimentações de ${ini.slice(5, 7)}/${ini.slice(0, 4)}`, ""];
  const secao = (titulo: string, linhas: string[]) => { L.push(`${titulo}:`); L.push(...(linhas.length ? linhas.map((x) => `- ${x}`) : ["- nada no mês"])); L.push(""); };
  const ativos = d.pessoas.filter((p) => p.inicio_em && p.inicio_em.slice(0, 10) <= fim && (!p.fim_em || p.fim_em.slice(0, 10) >= ini));
  secao("Pessoas no mês", ativos.map((p) => `${p.nome} (${VINCULOS[p.vinculo]}${p.cargo ? `, ${p.cargo}` : ""})`));
  secao("Admissões", d.pessoas.filter((p) => noMes(p.inicio_em)).map((p) => `${p.nome}: início em ${br(p.inicio_em!)}`));
  secao("Desligamentos", d.pessoas.filter((p) => noMes(p.fim_em) && (p.vinculo === "clt" || !p.ativo)).map((p) => `${p.nome}: último dia em ${br(p.fim_em!)}`));
  const doMes = d.ausencias.filter((a) => a.status === "aprovado" && nome.has(a.pessoa) && a.inicio.slice(0, 10) <= fim && a.fim.slice(0, 10) >= ini);
  for (const [tipo, titulo] of [["falta", "Faltas"], ["atestado", "Atestados"], ["afastamento", "Afastamentos"], ["ferias", "Férias"], ["recesso", "Recessos de estágio"]] as const)
    secao(titulo, doMes.filter((a) => a.tipo === tipo).map((a) => `${nome.get(a.pessoa)}: ${br(a.inicio)}${a.fim !== a.inicio ? ` a ${br(a.fim)}` : ""} (${diasDaAusencia(a)} dia${diasDaAusencia(a) > 1 ? "s" : ""})${a.observacao ? ` — ${a.observacao}` : ""}`));
  secao("Desconto de vale-transporte", d.descontos_vt.filter((x) => x.desconto_centavos > 0 && nome.has(x.pessoa)).map((x) => `${nome.get(x.pessoa)}: ${reais(x.desconto_centavos)}`));
  L.push("Segue em anexo o espelho de ponto fechado.");
  return L.join("\n");
}

const marcoAlcancado = (marcos: number[], faltam: number) => [...marcos].sort((a, b) => a - b).find((m) => faltam <= m);
const diaNoMes = (hoje: string, dia: number) => `${hoje.slice(0, 8)}${String(Math.min(dia, Number(ultimoDia(hoje).slice(8)))).padStart(2, "0")}`;

/**
 * As ações e os avisos do dia. Cada aviso tem chave única: o serviço não manda a mesma duas vezes.
 * `ausencias[].pessoa` usa o id da pessoa de RH; `lotes` = os que já existem (tipo + competência).
 */
export function planejarRH(hoje: string, cfg: ConfigRH, dados: {
  pessoas: PessoaRH[]; ausencias: Ausencia[]; lotes: { tipo: "vt" | "va"; competencia: string }[];
  processos: { id: string; titulo: string; itens: ItemProcesso[] }[];
  /** competências (mês do pagamento) que já têm fechamento de folha aberto ou feito */
  folhas?: string[];
}): { acoes: AcaoRH[]; avisos: AvisoRH[] } {
  const acoes: AcaoRH[] = [], avisos: AvisoRH[] = [];
  // lotes do mês seguinte: saem alguns dias antes do vencimento, como rascunho para conferir
  const comp = proximaCompetencia(hoje);
  for (const [lote, dia] of [["vt", cfg.dia_vt], ["va", cfg.dia_va]] as const) {
    if (hoje >= somarDias(diaNoMes(hoje, dia), -cfg.antecedencia_lote) && !dados.lotes.some((l) => l.tipo === lote && l.competencia.slice(0, 7) === comp.slice(0, 7))) acoes.push({ tipo: "gerar_lote", lote, competencia: comp });
  }
  // fechamento da folha: abre 2 dias antes de o mês virar, se há alguém em CLT ou estágio
  const ativos = dados.pessoas.filter((x) => x.ativo);
  if (ativos.length && hoje >= somarDias(ultimoDia(hoje), -2) && !(dados.folhas ?? []).some((f) => f.slice(0, 7) === comp.slice(0, 7))) acoes.push({ tipo: "abrir_folha", competencia: comp });
  const clt = ativos.filter((x) => x.vinculo === "clt").length, est = ativos.filter((x) => x.vinculo === "estagio").length;
  if (est > limiteEstagiarios(clt)) avisos.push({ chave: `estagio-limite:${hoje.slice(0, 7)}`, texto: `⚠️ ${est} estagiário(s) para ${clt} empregado(s) CLT: acima do limite geral da lei (${limiteEstagiarios(clt)}). O limite não vale para estágio de nível superior nem médio profissional: confira o nível de cada um.` });
  for (const p of dados.pessoas.filter((x) => x.ativo && x.inicio_em)) {
    const minhas = dados.ausencias.filter((a) => a.pessoa === p.id && a.status === "aprovado");
    if (p.vinculo === "clt") {
      const gozados = minhas.filter((a) => a.tipo === "ferias").reduce((s, a) => s + diasDaAusencia(a), 0);
      const aberto = periodosFerias(p.inicio_em!, hoje, gozados).find((x) => x.saldo > 0);
      if (aberto) {
        const faltam = diasEntre(hoje, aberto.concessivo_fim), m = marcoAlcancado(cfg.ferias_marcos, faltam);
        if (m != null) avisos.push({ chave: `ferias-vencendo${m}:${p.id}:${aberto.n}`, texto: `🏖️ ${p.nome}: ${aberto.saldo} dia(s) de férias a conceder até ${br(aberto.concessivo_fim)} (${faltam < 0 ? "prazo vencido" : `${faltam} dia(s)`}). Programe com a liderança.` });
      }
      for (const f of minhas.filter((a) => a.tipo === "ferias")) {
        const ate = diasEntre(hoje, f.inicio);
        if (ate <= 35 && ate >= 30) avisos.push({ chave: `ferias-aviso:${f.id ?? `${p.id}:${f.inicio}`}`, texto: `📝 ${p.nome}: férias a partir de ${br(f.inicio)}. Entregar o aviso de férias (30 dias antes) e avisar a contabilidade.` });
        if (ate <= 5 && ate >= 2) avisos.push({ chave: `ferias-pagamento:${f.id ?? `${p.id}:${f.inicio}`}`, texto: `💰 ${p.nome}: férias em ${br(f.inicio)}. O pagamento precisa sair até 2 dias antes.` });
      }
    } else if (p.fim_em) {
      const faltam = diasEntre(hoje, p.fim_em), m = marcoAlcancado(cfg.estagio_marcos, faltam);
      if (m != null && faltam >= 0) {
        const { saldo } = recessoEstagio(p.inicio_em!, p.fim_em, minhas.filter((a) => a.tipo === "recesso").reduce((s, a) => s + diasDaAusencia(a), 0));
        avisos.push({ chave: `estagio${m}:${p.id}:${p.fim_em.slice(0, 10)}`, texto: `🎓 ${p.nome}: o termo de estágio termina em ${br(p.fim_em)} (${faltam} dia(s)). Prorrogar pede 30 dias de antecedência.${saldo > 0 ? ` Recesso a conceder: ${saldo} dia(s).` : ""}` });
      }
      if (faltam >= 0 && diasEntre(p.inicio_em!, p.fim_em) > 730) avisos.push({ chave: `estagio-2anos:${p.id}:${p.fim_em.slice(0, 10)}`, texto: `⚠️ ${p.nome}: o termo passa de 2 anos de estágio na mesma empresa (limite legal).` });
    }
  }
  // item de processo atrasado: um aviso por item
  for (const pr of dados.processos) for (const i of itensAtrasados(pr.itens, hoje)) avisos.push({ chave: `processo:${pr.id}:${i.k}`, texto: `⏰ ${pr.titulo}: "${i.rotulo}" venceu em ${br(i.prazo)}.` });
  return { acoes, avisos };
}
