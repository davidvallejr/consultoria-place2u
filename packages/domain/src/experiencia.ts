/**
 * Experiência do cliente no painel: o que o navegador registra, os sinais de dificuldade de cada cliente, o atrito de cada
 * parte do painel, a nota de esforço ("Foi fácil?") e o antes e depois de cada melhoria. Só regras: quem busca os dados é a API.
 */

/** o que o painel do cliente registra. Nada do que ele digita: só onde clicou, o que viu e as mensagens de erro que apareceram. */
export const TIPOS = ["tela", "clique", "raiva", "morto", "erro", "passo"] as const;
export type Tipo = (typeof TIPOS)[number];

/** as partes do painel do cliente (o id da seção) com o nome que a equipe entende */
export const AREAS: Record<string, string> = {
  inicio: "Abertura do painel", trilha: "Sua trilha", jornada: "Sua jornada", proximo: "Seu próximo passo", marcar: "Marcar reunião",
  reunioes: "Reuniões", tarefas: "Tarefas", pagamentos: "Pagamentos", aulas: "Aulas", onboarding: "Onboarding", tarefa: "Tela da tarefa",
  reuniao: "Tela da reunião", curso: "Tela da aula", guia: "Como usar", topo: "Topo do painel", outro: "Outras partes",
};
export const nomeArea = (a: string | null | undefined) => (a && AREAS[a]) || a || AREAS.outro!;

/** os momentos em que o cliente responde "Foi fácil?" (uma vez a cada 30 dias por momento) */
export const MOMENTOS = {
  onboarding: { nome: "Terminar o onboarding", pergunta: "Foi fácil fazer a sua entrada?" },
  marcar: { nome: "Marcar a reunião", pergunta: "Foi fácil marcar a reunião?" },
  tarefa: { nome: "Concluir uma tarefa", pergunta: "Foi fácil fazer esta tarefa pelo painel?" },
} as const;
export type Momento = keyof typeof MOMENTOS;
export const DIAS_ENTRE_PERGUNTAS = 30;
export const NOTAS = { 1: "Muito difícil", 2: "Difícil", 3: "Mais ou menos", 4: "Fácil", 5: "Muito fácil" } as const;

/** nota de esforço: média e quantos acharam fácil (4 ou 5). Com menos de 3 respostas não há média que valha. */
export function esforco(notas: number[]) {
  const n = notas.length, media = n ? Math.round((notas.reduce((s, x) => s + x, 0) / n) * 10) / 10 : null;
  return { n, media, facil_pct: n ? Math.round((notas.filter((x) => x >= 4).length / n) * 100) : null, confiavel: n >= 3 };
}

/* ───────────── sinais de dificuldade de um cliente ───────────── */
export interface MedidasCliente {
  ativo: boolean;
  dias_de_contrato: number;
  /** dias desde a última vez que abriu o painel (null = nunca abriu) */
  dias_sem_entrar: number | null;
  /** entrada do cliente: perfil = ainda no onboarding */
  etapa: "perfil" | "encontro" | "livre" | null;
  passo_atual: string | null;
  dias_no_passo: number | null;
  /** últimos 7 dias */
  raiva: number; mortos: number; erros: number;
  /** a parte do painel com mais cliques repetidos ou sem resposta */
  area_atrito: string | null;
  ultimo_erro: string | null;
  /** a pior nota de esforço dos últimos 30 dias */
  nota_baixa: { momento: Momento; nota: number; texto: string | null } | null;
  tarefas_atrasadas: number;
}
export const SINAIS = {
  sumiu: { nome: "Sumiu do painel", acao: "Ligar ou mandar mensagem perguntando como está e mostrar o próximo passo." },
  parado: { nome: "Parado no onboarding", acao: "Ensinar o passo em que ele parou, de preferência numa ligação curta com a tela aberta." },
  travou: { nome: "Travou numa tela", acao: "Ver a gravação da sessão e perguntar se conseguiu fazer o que queria." },
  erros: { nome: "Muitos erros", acao: "Conferir as mensagens de erro e resolver o que for nosso antes de cobrar." },
  dificil: { nome: "Achou difícil", acao: "Responder ao que ele escreveu e mostrar o caminho mais curto." },
  atrasado: { nome: "Tarefas atrasadas", acao: "Educar antes de cobrar: entender se é falta de tempo ou de saber fazer." },
} as const;
export type Sinal = keyof typeof SINAIS;
export const DIAS_SUMIDO = 10, DIAS_PARADO = 3;
export interface SinalLido { k: Sinal; texto: string; area: string | null }
export type Nivel = "bem" | "atencao" | "dificuldade";
export const NIVEIS: Record<Nivel, string> = { bem: "Sem sinal de dificuldade", atencao: "Atenção", dificuldade: "Com dificuldade" };

const pl = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;
export function sinais(m: MedidasCliente): SinalLido[] {
  const s: SinalLido[] = [];
  if (!m.ativo) return s;
  if (m.etapa === "perfil" && (m.dias_no_passo ?? 0) >= DIAS_PARADO) s.push({ k: "parado", area: "onboarding", texto: `Parado ${m.passo_atual ? `no passo "${m.passo_atual}"` : "no onboarding"} há ${pl(m.dias_no_passo!, "dia", "dias")}.` });
  if (m.dias_sem_entrar === null ? m.dias_de_contrato >= DIAS_SUMIDO : m.dias_sem_entrar >= DIAS_SUMIDO)
    s.push({ k: "sumiu", area: null, texto: m.dias_sem_entrar === null ? "Nunca abriu o painel." : `Não abre o painel há ${pl(m.dias_sem_entrar, "dia", "dias")}.` });
  if (m.raiva >= 2 || m.mortos >= 5) s.push({ k: "travou", area: m.area_atrito, texto: `${m.raiva >= 2 ? `Clicou várias vezes seguidas no mesmo lugar (${pl(m.raiva, "vez", "vezes")})` : `Clicou ${m.mortos} vezes em algo que não respondeu`}${m.area_atrito ? ` em ${nomeArea(m.area_atrito)}` : ""}, nos últimos 7 dias.` });
  if (m.erros >= 3) s.push({ k: "erros", area: null, texto: `Viu ${m.erros} mensagens de erro em 7 dias${m.ultimo_erro ? `. A última: "${m.ultimo_erro}"` : ""}.` });
  if (m.nota_baixa) s.push({ k: "dificil", area: null, texto: `Deu nota ${m.nota_baixa.nota} de 5 para "${MOMENTOS[m.nota_baixa.momento].nome.toLowerCase()}"${m.nota_baixa.texto ? `: "${m.nota_baixa.texto}"` : "."}` });
  if (m.tarefas_atrasadas >= 2) s.push({ k: "atrasado", area: "tarefas", texto: `${pl(m.tarefas_atrasadas, "tarefa atrasada", "tarefas atrasadas")}.` });
  return s;
}
/** com dificuldade: travou, achou difícil, parou ou dois sinais juntos. Um sinal só (sumiu, atrasou, erros) pede atenção. */
export function nivel(s: SinalLido[]): Nivel {
  if (!s.length) return "bem";
  return s.length >= 2 || s.some((x) => x.k === "travou" || x.k === "dificil" || x.k === "parado") ? "dificuldade" : "atencao";
}
/** sinais que viram aviso para o CS e o consultor. "parado" já é avisado pela rodada do onboarding. */
export const AVISA: Sinal[] = ["sumiu", "travou", "erros", "dificil"];
export const DIAS_ENTRE_AVISOS = 14;

/* ───────────── atrito por parte do painel ───────────── */
export interface ContaArea { area: string; clientes: number; cliques: number; raiva: number; mortos: number; erros: number }
/** atrito = problemas a cada 100 cliques (raiva e erro pesam 2). Com poucos cliques a taxa não vale: fica no fim. */
export const MIN_CLIQUES = 20;
export function atrito(linhas: ContaArea[]) {
  return linhas.map((l) => {
    const problemas = l.raiva * 2 + l.mortos + l.erros * 2;
    return { ...l, nome: nomeArea(l.area), problemas, taxa: l.cliques >= MIN_CLIQUES ? Math.round((problemas / l.cliques) * 1000) / 10 : null };
  }).sort((a, b) => (b.taxa ?? -1) - (a.taxa ?? -1) || b.problemas - a.problemas);
}

/* ───────────── melhorias: antes e depois ───────────── */
export const STATUS_MELHORIA = { ideia: "Ideia", fazendo: "Fazendo", no_ar: "No ar, medindo", feita: "Concluída", descartada: "Descartada" } as const;
export type StatusMelhoria = keyof typeof STATUS_MELHORIA;
export interface Medida { dias: number; cliques: number; problemas: number; taxa: number | null; nota: number | null; respostas: number }
/** dias mínimos no ar antes de dizer se funcionou */
export const DIAS_PARA_MEDIR = 14;
export function comparar(antes: Medida | null, depois: Medida | null) {
  if (!antes || !depois) return { pronto: false, texto: "Ainda sem medida." };
  if (depois.dias < DIAS_PARA_MEDIR) return { pronto: false, texto: `No ar há ${pl(depois.dias, "dia", "dias")}. A comparação sai com ${DIAS_PARA_MEDIR} dias.` };
  const partes: string[] = []; let melhorou = 0, piorou = 0;
  if (antes.taxa !== null && depois.taxa !== null) {
    partes.push(`atrito de ${antes.taxa} para ${depois.taxa} a cada 100 cliques`);
    if (depois.taxa < antes.taxa * 0.8) melhorou++; else if (depois.taxa > antes.taxa * 1.2) piorou++;
  }
  if (antes.nota !== null && depois.nota !== null && antes.respostas >= 3 && depois.respostas >= 3) {
    partes.push(`nota de esforço de ${antes.nota} para ${depois.nota}`);
    if (depois.nota >= antes.nota + 0.3) melhorou++; else if (depois.nota <= antes.nota - 0.3) piorou++;
  }
  if (!partes.length) return { pronto: false, texto: "Pouco uso nesta parte para comparar. Vale olhar as gravações." };
  const veredito = melhorou && !piorou ? "Melhorou" : piorou && !melhorou ? "Piorou" : "Sem mudança clara";
  return { pronto: true, veredito, texto: `${veredito}: ${partes.join("; ")}.` };
}

/* ───────────── análise: o que fazer primeiro ───────────── */
export interface Painel {
  clientes_ativos: number; entraram_7d: number; nunca_entraram: number;
  funil: { passo: string; titulo: string; chegaram: number; fizeram: number }[];
  areas: ReturnType<typeof atrito>;
  momentos: { momento: Momento; n: number; media: number | null }[];
  com_dificuldade: number;
}
export interface Achado { titulo: string; evidencia: string; sugestao: string; area: string | null }
export function achados(p: Painel): Achado[] {
  const r: Achado[] = [];
  const pior = p.areas.find((a) => a.taxa !== null && a.taxa >= 5);
  if (pior) r.push({ area: pior.area, titulo: `${pior.nome}: a parte com mais atrito`, evidencia: `${pior.taxa} problemas a cada 100 cliques (${pl(pior.raiva, "clique repetido", "cliques repetidos")}, ${pl(pior.mortos, "clique sem resposta", "cliques sem resposta")}, ${pl(pior.erros, "erro", "erros")}), de ${pl(pior.clientes, "cliente", "clientes")}.`, sugestao: "Ver 5 gravações dessa parte e mudar uma coisa: o texto do botão, a ordem ou o que acontece no clique." });
  // o passo do onboarding onde mais gente para (só com 3 ou mais que chegaram)
  const quedas = p.funil.filter((f) => f.chegaram >= 3).map((f) => ({ ...f, perda: f.chegaram - f.fizeram })).sort((a, b) => b.perda / b.chegaram - a.perda / a.chegaram);
  const q = quedas[0];
  if (q && q.perda / q.chegaram >= 0.25) r.push({ area: "onboarding", titulo: `Onboarding: muitos param em "${q.titulo}"`, evidencia: `${q.fizeram} de ${q.chegaram} que chegaram nesse passo o concluíram.`, sugestao: "Simplificar o passo, explicar com um exemplo ou dividir em dois." });
  const dificil = p.momentos.filter((m) => m.n >= 3 && m.media !== null && m.media < 3.5).sort((a, b) => a.media! - b.media!)[0];
  if (dificil) r.push({ area: dificil.momento === "onboarding" ? "onboarding" : dificil.momento === "marcar" ? "marcar" : "tarefa", titulo: `${MOMENTOS[dificil.momento].nome}: os clientes acham difícil`, evidencia: `Nota média ${dificil.media} de 5, em ${pl(dificil.n, "resposta", "respostas")}.`, sugestao: "Ler o que eles escreveram em \"O que disseram\" e atacar o motivo mais citado." });
  if (p.clientes_ativos && p.nunca_entraram / p.clientes_ativos >= 0.2) r.push({ area: null, titulo: "Muitos clientes nunca abriram o painel", evidencia: `${p.nunca_entraram} de ${p.clientes_ativos} clientes ativos.`, sugestao: "Mandar o link na próxima reunião e abrir o painel junto com o cliente." });
  if (p.com_dificuldade) r.push({ area: null, titulo: `${pl(p.com_dificuldade, "cliente com dificuldade", "clientes com dificuldade")} agora`, evidencia: "Veja a lista em Clientes.", sugestao: "Tratar cada um e registrar o que foi feito." });
  return r;
}
