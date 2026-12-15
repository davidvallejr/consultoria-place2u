/**
 * Central de Decisões: o que precisa de uma pessoa para ser decidido. O sistema audita a relação, confronta o motivo declarado com
 * os fatos e recomenda. Ele nunca executa: pausar, encerrar, renegociar ou trocar consultor continua sendo feito por gente, na tela de sempre.
 * Cancelamento não ganha obstáculo: quem já decidiu sair tem como recomendação o encerramento, no prazo mais curto.
 * Funções puras; quem lê e grava é apps/api/src/modules/decisoes.service.ts.
 */
export const TIPOS = { cancelamento: "Cancelamento", renegociacao: "Renegociação", suspensao: "Suspensão", escopo: "Mudança de escopo", responsavel: "Troca de responsável", outro: "Outra decisão" } as const;
export type Tipo = keyof typeof TIPOS;
export const STATUS = { aberta: "Esperando decisão", revisao: "Falta informação", aprovada: "Aprovada", modificada: "Aprovada com mudança", rejeitada: "Rejeitada" } as const;
export type Status = keyof typeof STATUS;
export const ACOES = { aprovar: "aprovada", modificar: "modificada", rejeitar: "rejeitada", revisar: "revisao" } as const satisfies Record<string, Status>;
export type Acao = keyof typeof ACOES;

/** de onde vem cada informação. Percepção do cliente não é fato, e o que falta aparece como falta. */
export const MARCAS = { fato: "Fato", declarado: "Dito pelo cliente", hipotese: "Hipótese", ausente: "Não sabemos" } as const;
export type Marca = keyof typeof MARCAS;
export interface Item { marca: Marca; texto: string }

export const MOTIVOS = { resultados: "Falta de resultados", financeira: "Dificuldade financeira", falha_nossa: "Falha na nossa entrega", baixa_execucao: "Baixa execução do cliente", expectativa: "Expectativa desalinhada", relacionamento: "Problema de relacionamento", definitiva: "Decisão definitiva de sair" } as const;
export type Motivo = keyof typeof MOTIVOS;

export const ALTERNATIVAS = {
  continuidade: { nome: "Continuar como está", quem: "Consultor", como: "O cliente confirma por escrito que segue." },
  recuperacao: { nome: "Plano de recuperação", quem: "Sucesso do cliente e consultor", como: "As pendências do plano fecham em 30 dias e o cliente confirma que melhorou." },
  realinhamento: { nome: "Realinhamento estratégico", quem: "Consultor", como: "Meta, prazo e quem faz o quê ficam registrados no contrato." },
  troca: { nome: "Troca de responsável", quem: "Gestão", como: "O novo consultor fez o primeiro encontro e o cliente aprovou." },
  escopo: { nome: "Adequação do escopo", quem: "Gestão", como: "O novo combinado está assinado." },
  renegociacao: { nome: "Renegociação comercial", quem: "Diretoria", como: "A nova condição está assinada e a primeira parcela foi paga." },
  suspensao: { nome: "Suspensão", quem: "Gestão", como: "A data de retorno está no contrato e o cliente voltou nela." },
  encerramento: { nome: "Encerramento", quem: "Administrativo", como: "Contrato encerrado, cobranças futuras paradas e acessos devolvidos." },
} as const;
export type Alternativa = keyof typeof ALTERNATIVAS;

const REGRA: Record<Motivo, { recomendada: Alternativa; outras: Alternativa[]; primeiro: string }> = {
  resultados: { recomendada: "realinhamento", outras: ["recuperacao", "troca", "encerramento"], primeiro: "Comparar as vendas do início com as de hoje junto com o cliente, antes de propor qualquer coisa." },
  financeira: { recomendada: "escopo", outras: ["renegociacao", "suspensao", "encerramento"], primeiro: "Entender quanto cabe no caixa dele e até quando." },
  falha_nossa: { recomendada: "recuperacao", outras: ["troca", "renegociacao", "encerramento"], primeiro: "Reconhecer a falha, dizer o que será corrigido e em que data." },
  baixa_execucao: { recomendada: "realinhamento", outras: ["escopo", "suspensao", "encerramento"], primeiro: "Descobrir o que impede a execução e reduzir para uma tarefa por semana." },
  expectativa: { recomendada: "realinhamento", outras: ["escopo", "encerramento"], primeiro: "Ouvir o que ele esperava e comparar com o que foi contratado." },
  relacionamento: { recomendada: "troca", outras: ["recuperacao", "encerramento"], primeiro: "Ouvir o cliente sem o consultor na conversa." },
  definitiva: { recomendada: "encerramento", outras: [], primeiro: "Confirmar a saída, agradecer e explicar os próximos passos. Não insistir." },
};

/** os fatos que o sistema tem do contrato. null = não há registro (diferente de zero) */
export interface Fatos {
  inicio: string; fim: string; consultor: string | null; meta: string | null; objetivo: string | null;
  encontros: { feitos: number; faltas: number; ultimo: string | null }; cliente: { feitas: number; atrasadas: number }; nossas: { feitas: number; atrasadas: number };
  faltam: { titulo: string; faltam: number }[]; vendas: { canal: string; antes: number; agora: number }[];
  mensagens: { atrasadas: number; irritadas: number }; nota: { media: number; quantas: number } | null; cobrancas: { vencidas: number; a_vencer: number } | null;
}
const n = (q: number, um: string, varios: string) => `${q} ${q === 1 ? um : varios}`;
const dia = (iso: string) => iso.slice(0, 10).split("-").reverse().join("/");
const dinheiro = (v: number) => `R$ ${Math.round(v).toLocaleString("pt-BR")}`;

/** o retrato da relação, com cada linha marcada pelo que ela é */
export function auditar(f: Fatos, relato: string): Item[] {
  const fato = (texto: string): Item => ({ marca: "fato", texto }), falta = (texto: string): Item => ({ marca: "ausente", texto });
  return [
    { marca: "declarado", texto: relato },
    fato(`Contrato de ${dia(f.inicio)} a ${dia(f.fim)}${f.consultor ? `, com ${f.consultor}` : ""}.`),
    f.objetivo ? { marca: "declarado", texto: `O que ele esperava na entrada: ${f.objetivo}` } : falta("O que ele esperava alcançar quando entrou."),
    f.meta ? fato(`Meta registrada: ${f.meta}`) : falta("A meta combinada. O contrato não tem meta registrada."),
    fato(`${n(f.encontros.feitos, "encontro feito", "encontros feitos")}${f.encontros.ultimo ? `, o último em ${dia(f.encontros.ultimo)}` : ""}. ${n(f.encontros.faltas, "falta do cliente", "faltas do cliente")}.`),
    fato(`Tarefas do cliente: ${n(f.cliente.feitas, "feita", "feitas")}, ${n(f.cliente.atrasadas, "atrasada", "atrasadas")}.`),
    fato(`Tarefas nossas: ${n(f.nossas.feitas, "feita", "feitas")}, ${n(f.nossas.atrasadas, "atrasada", "atrasadas")}.`),
    ...(f.faltam.length ? [fato(`Combinado e não entregue: ${f.faltam.map((x) => `${x.titulo} (${x.faltam})`).join(", ")}.`)] : []),
    ...(f.vendas.length ? f.vendas.map((v) => fato(`Vendas em ${v.canal}: ${dinheiro(v.antes)} no primeiro diagnóstico, ${dinheiro(v.agora)} no último.`)) : [falta("A evolução das vendas. É preciso ao menos dois diagnósticos do mesmo canal.")]),
    ...(f.mensagens.atrasadas ? [fato(`${n(f.mensagens.atrasadas, "mensagem dele esperando resposta fora do prazo", "mensagens dele esperando resposta fora do prazo")}.`)] : []),
    ...(f.mensagens.irritadas ? [fato(`${n(f.mensagens.irritadas, "mensagem marcada", "mensagens marcadas")} como reclamação nos últimos 90 dias.`)] : []),
    f.nota ? fato(`Nota média ${f.nota.media.toLocaleString("pt-BR")} de 5, em ${n(f.nota.quantas, "avaliação", "avaliações")}.`) : falta("A opinião dele sobre os encontros. Não há avaliação."),
    f.cobrancas ? fato(`${n(f.cobrancas.vencidas, "cobrança vencida", "cobranças vencidas")}, ${n(f.cobrancas.a_vencer, "a vencer", "a vencer")}.`) : falta("A situação financeira. Não há cobrança ligada a este cliente."),
  ];
}

/** o que os fatos sustentam, sem depender do que foi declarado */
export function indicios(f: Fatos): Partial<Record<Motivo, string>> {
  const r: Partial<Record<Motivo, string>> = {}, caiu = f.vendas.filter((v) => v.agora <= v.antes);
  if (f.nossas.atrasadas || f.faltam.length || f.mensagens.atrasadas) r.falha_nossa = "há entrega, tarefa ou resposta nossa em atraso";
  if (caiu.length) r.resultados = `as vendas não cresceram em ${caiu.map((v) => v.canal).join(", ")}`;
  if (f.cobrancas?.vencidas) r.financeira = "há cobrança vencida";
  if (f.encontros.faltas >= 2 || f.cliente.atrasadas > f.cliente.feitas) r.baixa_execucao = "o cliente faltou ou tem mais tarefa atrasada que feita";
  if (!f.meta) r.expectativa = "não há meta registrada para comparar";
  if (f.mensagens.irritadas || (f.nota && f.nota.media < 4)) r.relacionamento = "há reclamação ou nota baixa";
  return r;
}

export const RISCOS = { alto: "Alto", medio: "Médio", baixo: "Baixo" } as const;
export type Risco = keyof typeof RISCOS;
/** as 10 respostas que toda decisão precisa dar. `precisa_aprovar` é sempre verdade aqui: o que não precisa de gente não entra na Central. */
export interface Analise {
  acontece: string; por_que: string; evidencias: Item[]; impacto: string; alternativas: Alternativa[]; recomendada: Alternativa | null; recomendacao: string;
  quem: string; prazo_dias: number; como_validar: string; precisa_aprovar: true; risco: Risco;
}
export function analisarCancelamento(motivo: Motivo, relato: string, f: Fatos | null): Analise {
  const regra = REGRA[motivo], ind = f ? indicios(f) : {}, outros = (Object.keys(ind) as Motivo[]).filter((m) => m !== motivo);
  // falha nossa comprovada muda a conversa: primeiro corrigimos a nossa parte. Quem já decidiu sair ou está sem caixa não entra nisso.
  const nossa = !!ind.falha_nossa && motivo !== "definitiva" && motivo !== "financeira";
  const recomendada: Alternativa = nossa ? "recuperacao" : regra.recomendada, alt = ALTERNATIVAS[recomendada];
  const melhorou = motivo === "resultados" && !!f?.vendas.length && !ind.resultados;
  const evidencias = [...(f ? auditar(f, relato) : [{ marca: "declarado" as const, texto: relato }, { marca: "ausente" as const, texto: "O histórico do cliente. Nenhum contrato foi ligado a esta análise." }]),
    ...outros.map((m) => ({ marca: "hipotese" as const, texto: `${MOTIVOS[m]} também pode pesar: ${ind[m]}.` }))];
  return {
    acontece: "O cliente pediu para cancelar.",
    por_que: `Motivo declarado: ${MOTIVOS[motivo].toLowerCase()}. ${motivo === "definitiva" ? "A decisão é dele e não depende de prova." : !f ? "Sem contrato ligado, não dá para conferir." : ind[motivo] ? `Os registros sustentam: ${ind[motivo]}.` : melhorou ? "Os registros mostram vendas maiores. Confira se a meta dele era outra." : "Os registros não confirmam nem descartam. Pergunte antes de concluir."}${nossa && motivo !== "falha_nossa" ? ` A nossa parte vem primeiro: ${ind.falha_nossa}.` : ""}`,
    evidencias,
    impacto: !f ? "Não dá para medir sem o contrato." : `Contrato vai até ${dia(f.fim)}${f.cobrancas ? `, com ${n(f.cobrancas.a_vencer, "cobrança", "cobranças")} a vencer` : ""}. Encerrar para as cobranças futuras e libera a vaga do consultor.`,
    alternativas: [...new Set<Alternativa>([recomendada, regra.recomendada, ...regra.outras])], recomendada,
    recomendacao: `${nossa && motivo !== "falha_nossa" ? REGRA.falha_nossa.primeiro : regra.primeiro}${recomendada === "encerramento" ? "" : " Se ele preferir sair, encerrar sem insistir."}`,
    quem: alt.quem, prazo_dias: motivo === "definitiva" || nossa || motivo === "relacionamento" ? 1 : 2, como_validar: alt.como, precisa_aprovar: true,
    risco: motivo === "definitiva" || nossa || motivo === "relacionamento" ? "alto" : "medio",
  };
}
/** as outras decisões: a pessoa traz a recomendação; o sistema junta os fatos */
export function analisarOutra(p: { titulo: string; relato: string; recomendacao: string; risco: Risco; prazo_dias: number }, f: Fatos | null): Analise {
  return { acontece: p.titulo, por_que: p.relato, evidencias: f ? auditar(f, p.relato).slice(1) : [], impacto: f ? `Contrato vai até ${dia(f.fim)}.` : "Descreva o impacto na situação, se houver.", alternativas: [], recomendada: null, recomendacao: p.recomendacao,
    quem: "Quem pediu, depois da aprovação", prazo_dias: p.prazo_dias, como_validar: "Registrar aqui o que aconteceu depois.", precisa_aprovar: true, risco: p.risco };
}

