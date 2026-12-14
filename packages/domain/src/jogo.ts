/**
 * A trilha do cliente em forma de jogo. Quem evolui é o seller, até virar empresário do e-commerce (evolucao.ts); o
 * personagem é só a imagem dele. Ele diz como é o negócio, a trilha sai daí, cada tarefa desenvolve uma competência e
 * fortalece um pilar do negócio, e uma etapa só abre quando a anterior está completa.
 * Nada aqui olha faturamento conquistado: a força vem do que foi feito no processo. Funções puras; a API só traz os dados.
 */
import { ETAPAS, ordemEtapa } from "./jornada.ts";
import { COMPORTAMENTOS, desenvolverAgora, lerComportamento, lerEstagio, lerTecnica, nomeEstagio, tecnicaDe, TECNICAS, type Medida, type Reconhecimento } from "./evolucao.ts";
import { treinoServe, type Fase, type FaixaFaturamento } from "./treinos.ts";

// ── quem é o personagem
export const MODELOS = { revenda: "Revendo marcas de terceiros", marca_propria: "Tenho marca própria", fabricante: "Fabrico o que vendo", importador: "Importo", sob_encomenda: "Faço sob encomenda" } as const;
export const ESTRUTURAS = { sozinho: "Faço tudo sozinho", pequena: "De 2 a 5 pessoas", equipe: "Mais de 5 pessoas" } as const;
/** de onde ele parte: é o cenário do jogo, que se arruma conforme ele avança. Não muda a trilha. */
export const BASES = { casa: "Em casa", loja: "Em uma loja física", distribuidora: "Em uma distribuidora ou depósito", fabrica: "Em uma fábrica ou oficina" } as const;
export type Base = keyof typeof BASES;
export const BASE_HOJE: Record<Base, string> = { casa: "Caixas pela sala e tudo na sua cabeça.", loja: "Balcão cheio, estoque apertado e pouco tempo para o online.", distribuidora: "Muito produto, pouca ordem e pedido difícil de achar.", fabrica: "Você sabe produzir, mas cada dia é de um jeito." };
export const BASE_DEPOIS: Record<Base, string> = { casa: "Uma operação com lugar, rotina e gente para ajudar.", loja: "Loja e online vendendo juntos, com estoque que bate.", distribuidora: "Estoque endereçado e pedido saindo no prazo.", fabrica: "Produção com processo, do pedido ao envio." };
/** quem entrou antes desta pergunta recebe o cenário pelo que já respondeu, sem voltar para a entrada */
export const baseDe = (p?: { base?: Base; modelo?: string; estrutura?: string } | null): Base => p?.base ?? (p?.modelo === "fabricante" || p?.modelo === "sob_encomenda" ? "fabrica" : p?.estrutura === "equipe" || p?.modelo === "importador" ? "distribuidora" : "casa");
export const MOMENTOS_JOGO = { zero: "Ainda não vendo", comecando: "Já vendi, mas não todo mês", vende: "Vendo todo mês" } as const;
export const ESTILOS = { direto: "Vou direto: pouca conversa, resultado logo", conversa: "Gosto de conversar e trocar ideia", passo: "Um passo de cada vez, com segurança", detalhe: "Quero entender os números e os detalhes" } as const;
/** como o consultor fala com cada estilo */
export const DICA_ESTILO: Record<Estilo, string> = {
  direto: "Comece pelo que muda na conta. Três pontos, um prazo, e deixe a decisão com ele.",
  conversa: "Abra perguntando como foi a semana. Conte casos e combine a próxima conversa antes de desligar.",
  passo: "Mostre o caminho inteiro e avance uma tarefa por vez. Avise antes de mudar o combinado.",
  detalhe: "Leve o número e de onde ele saiu. Mande por escrito e dê tempo para conferir.",
};
export const CANAIS_JOGO = ["ML", "SHO", "AMZ", "TTK"] as const;
export type Modelo = keyof typeof MODELOS; export type Estrutura = keyof typeof ESTRUTURAS; export type MomentoJogo = keyof typeof MOMENTOS_JOGO; export type Estilo = keyof typeof ESTILOS;
export interface Personagem { base?: Base; modelo: Modelo; estrutura: Estrutura; momento: MomentoJogo; estilo: Estilo; canais: string[]; uf: string | null; nicho: string | null }

/** Quem o cliente escolhe ser. É só aparência e nome: a trilha e a força não mudam com a escolha. */
/* sem nome de propósito: quem aparece na tela é sempre o cliente */
export const AVATARES = [
  { id: "aurora", lema: "Organizada. Cuida da conta de perto.", ela: true },
  { id: "dante", lema: "Experiente. Já passou por boas e más fases.", ela: false },
  { id: "valentina", lema: "Estratégica. Planeja antes de agir.", ela: true },
  { id: "malik", lema: "Ágil. Decide e faz.", ela: false },
  { id: "yara", lema: "Curiosa. Testa caminhos novos.", ela: true },
  { id: "kenji", lema: "Focado. Segue o plano até o fim.", ela: false },
  { id: "helena", lema: "Determinada. Termina o que começa.", ela: true },
  { id: "caio", lema: "Criativo. Acha saída onde não tem.", ela: false },
  { id: "naomi", lema: "Detalhista. Confere antes de enviar.", ela: true },
  { id: "heitor", lema: "Comunicativo. Vende em qualquer conversa.", ela: false },
  { id: "ivone", lema: "Vivida. Conhece o cliente pelo nome.", ela: true },
  { id: "raoni", lema: "Paciente. Constrói para durar.", ela: false },
] as const;
export type AvatarId = (typeof AVATARES)[number]["id"];
export const avatarDe = (id?: string | null) => AVATARES.find((a) => a.id === id) ?? null;

// ── os seis pilares do negócio, cada um com as suas frentes
export const PECAS = [
  { id: "armadura", nome: "Conta", poder: "Conta e gestão", frentes: ["Conta", "Gestão"], texto: "Conta, documentos e rotina organizados." },
  { id: "lanterna", nome: "Anúncios", poder: "Anúncios", frentes: ["Anúncios"], texto: "Anúncios que o comprador encontra e entende." },
  { id: "bussola", nome: "Preço", poder: "Preço e margem", frentes: ["Preço & Margem", "Promoções"], texto: "Preço, margem e promoção calculados." },
  { id: "botas", nome: "Envio", poder: "Estoque e envio", frentes: ["Logística"], texto: "Estoque e envio em dia." },
  { id: "escudo", nome: "Atendimento", poder: "Atendimento e reputação", frentes: ["Reputação & Atendimento"], texto: "Reputação e atendimento protegidos." },
  { id: "capa", nome: "Estratégia", poder: "Divulgação e estratégia", frentes: ["Marketing & Ads", "Estratégia"], texto: "Plano e divulgação para chegar mais longe." },
] as const;
export type PecaId = (typeof PECAS)[number]["id"];
export const NIVEL_PECA = ["Ainda não tem", "Primeiro nível", "Segundo nível", "Nível máximo"] as const;
/** o equipamento que cada pilar põe no negócio, do primeiro ao último nível */
export const EQUIPAMENTOS: Record<PecaId, readonly [string, string, string]> = {
  armadura: ["Mesa com computador", "Contas e documentos em ordem", "Escritório de gestão"], lanterna: ["Celular e fundo branco", "Estúdio de fotos", "Vitrine completa"],
  bussola: ["Calculadora de preço", "Tabela de margem", "Painel de lucro"], botas: ["Bancada de embalagem", "Estante etiquetada", "Expedição organizada"],
  escudo: ["Respostas prontas", "Central de atendimento", "Pós-venda que fideliza"], capa: ["Quadro de metas", "Plano do mês", "Sala de direção"],
};
/** 0 nada feito, 1 começou, 2 metade ou mais, 3 tudo */
export const nivelDaPeca = (feitas: number, total: number): 0 | 1 | 2 | 3 => (!feitas ? 0 : feitas >= total ? 3 : feitas / total >= 0.5 ? 2 : 1);

// ── força e nível
export const FORCA = { missao: 10, aula: 5, reuniao: 8, nota_reuniao: 3, semana: 5, etapa: 20, reconhecimento: 8 } as const;
/** força para chegar ao nível n: 0, 20, 60, 120, 200, 300… */
export const forcaDoNivel = (n: number) => 10 * n * (n - 1);
export const nivelDe = (forca: number) => { let n = 1; while (forcaDoNivel(n + 1) <= forca) n++; return n; };
/** o título é o estágio do seller, concordando com o personagem escolhido */
export const tituloDe = (estagio: number, avatar?: string | null) => nomeEstagio(estagio, avatarDe(avatar)?.ela);

// ── montar a trilha
export interface TreinoJogo { id: string; titulo: string; frente: string | null; fase: string | null; semana: number | null; canal: string | null; nivel: string | null; nichos: string[] | null; ufs: string[] | null; faixas: FaixaFaturamento[] | null }
export interface PassoTrilha { treino_id: string; fase: Fase; titulo: string; frente: string | null }
/** o que sustenta qualquer operação: entra antes do resto em cada etapa */
const ESSENCIAIS = ["preencher-formulario-onboarding", "definir-criterio-sucesso", "precificacao", "entrar-no-grupo-oficial", "liberar-usuario-secundario-ml", "liberar-acesso-shopee", "configurar-acesso-parceiro-amazon", "v-tiktok-validacao", "nf-e", "alinhar-metas", "enviar-fotos-produtos", "envios", "perguntas", "fotos-ml", "titulo-ml", "capa-shopee", "estoque", "promocoes-ml", "participar-reuniao-mensal", "manter-estoque-curva-a", "enviar-pedidos-no-prazo", "reclamacoes"];
/** resolvidos em outro lugar do painel: não viram tarefa */
const FORA = ["assinar-contrato", "confirmar-kickoff", "responder-acao-percepcao-30-dias", "confirmar-acesso-notion", "fornecer-dados-cross-sell", "enviar-documentos-regularizacao"];
/** só faz sentido para quem ainda não abriu a conta */
const SO_DO_ZERO = ["criar-conta-shopee", "validacao-facial-shopee", "regularizar-conta-cnpj", "enviar-documento-societario-shopee", "alinhar-prazo-primeiros-cadastros"];
const PESO_MODELO: Record<Modelo, string[]> = { revenda: ["Preço & Margem", "Reputação & Atendimento"], marca_propria: ["Anúncios", "Marketing & Ads"], fabricante: ["Gestão", "Logística"], importador: ["Logística", "Preço & Margem"], sob_encomenda: ["Anúncios", "Logística"] };
const PESO_ESTILO: Record<Estilo, string[]> = { direto: ["Anúncios", "Promoções"], conversa: ["Reputação & Atendimento", "Estratégia"], passo: ["Conta", "Gestão"], detalhe: ["Preço & Margem", "Gestão"] };
/** quem está sozinho recebe etapas mais curtas */
export const missoesPorEtapa = (e: Estrutura) => (e === "sozinho" ? 4 : e === "pequena" ? 5 : 6);

/** etapa em que o personagem começa: a do contrato hoje; quem ainda não vende não pula a implantação */
export const etapaInicial = (atual: string, p: Pick<Personagem, "momento">): Fase => {
  const i = Math.min(ordemEtapa(atual), ETAPAS.length - 1);
  return ETAPAS[p.momento === "zero" ? Math.min(i, 1) : i]!.id;
};

/** Escolhe as tarefas da biblioteca que servem para este personagem, etapa por etapa. Mesma entrada, mesma trilha. */
export function montarTrilha(p: Personagem, biblioteca: TreinoJogo[], inicio: Fase, opcoes: { faturamento_medio?: number | null; fora?: string[] } = {}): PassoTrilha[] {
  const faturamento = p.momento === "zero" ? 0 : opcoes.faturamento_medio ?? null, fora = new Set([...FORA, ...(opcoes.fora ?? []), ...(p.momento === "zero" ? [] : SO_DO_ZERO)]);
  const perfil = { nicho: p.nicho, uf: p.uf, faturamento_medio: faturamento, canais: p.canais };
  const serve = biblioteca.filter((t) => t.fase && ordemEtapa(t.fase) < ETAPAS.length && !fora.has(t.id) && (!t.canal || p.canais.includes(t.canal))
    && treinoServe({ canal: t.canal as never, nivel: undefined, nichos: t.nichos ?? undefined, ufs: t.ufs ?? undefined, faixas: t.faixas ?? undefined }, perfil));
  const pontos = (t: TreinoJogo) => {
    const e = ESSENCIAIS.indexOf(t.id);
    return (e >= 0 ? 60 - e : 0) + (t.nichos?.length ? 45 : 0) + (t.ufs?.length ? 35 : 0) + (t.faixas?.length ? 25 : 0) + (t.canal ? 12 : 0) + (p.momento === "zero" && SO_DO_ZERO.includes(t.id) ? 50 : 0)
      + (PESO_MODELO[p.modelo].includes(t.frente ?? "") ? 10 : 0) + (PESO_ESTILO[p.estilo].includes(t.frente ?? "") ? 6 : 0) - (p.momento === "zero" && t.nivel === "avancado" ? 40 : 0);
  };
  const melhor = (a: TreinoJogo, b: TreinoJogo) => pontos(b) - pontos(a) || a.titulo.localeCompare(b.titulo);
  const max = missoesPorEtapa(p.estrutura), usados = new Set<string>(), trilha: PassoTrilha[] = [];
  for (const et of ETAPAS.slice(ordemEtapa(inicio))) {
    const daqui = serve.filter((t) => t.fase === et.id).sort(melhor).slice(0, max);
    // etapa com pouca coisa na biblioteca: completa com o que sobrou das anteriores
    if (daqui.length < 3) daqui.push(...serve.filter((t) => ordemEtapa(t.fase!) < ordemEtapa(et.id) && !usados.has(t.id)).sort(melhor).slice(0, 3 - daqui.length));
    daqui.sort((a, b) => (a.semana ?? 99) - (b.semana ?? 99) || melhor(a, b));
    for (const t of daqui) { usados.add(t.id); trilha.push({ treino_id: t.id, fase: et.id, titulo: t.titulo, frente: t.frente }); }
  }
  // empresário não pula competência: a que ficou sem tarefa entra, no lugar da que menos pesa entre as repetidas
  const saber = (t: { treino_id: string; frente: string | null }) => tecnicaDe(t.treino_id, t.frente).id, ponto = new Map(serve.map((t) => [t.id, pontos(t)])), novas = new Set<string>();
  const base = (t: TreinoJogo) => { const i = ESSENCIAIS.indexOf(t.id); return i < 0 ? ESSENCIAIS.length : i; };
  for (const tec of TECNICAS) {
    if (trilha.some((t) => saber(t) === tec.id)) continue;
    const t = serve.filter((x) => tecnicaDe(x.id, x.frente).id === tec.id).sort((a, b) => base(a) - base(b) || ordemEtapa(b.fase!) - ordemEtapa(a.fase!) || a.titulo.localeCompare(b.titulo))[0];
    if (!t) continue;
    const fase = ETAPAS[Math.max(ordemEtapa(t.fase!), ordemEtapa(inicio))]!.id, daFase = trilha.filter((x) => x.fase === fase);
    const sai = daFase.length < max ? null : daFase.filter((x) => !novas.has(x.treino_id) && trilha.filter((y) => saber(y) === saber(x)).length > 1).sort((a, b) => ponto.get(a.treino_id)! - ponto.get(b.treino_id)!)[0];
    if (sai) trilha.splice(trilha.indexOf(sai), 1);
    const passo = { treino_id: t.id, fase, titulo: t.titulo, frente: t.frente }, depois = trilha.filter((x) => ordemEtapa(x.fase) <= ordemEtapa(fase)).length;
    novas.add(t.id); trilha.splice(depois, 0, passo);
  }
  return trilha;
}

// ── o estado do jogo
/** tarefa do plano ou aula fixada pelo consultor: já existe de verdade */
export interface Real { tipo: "tarefa" | "aula"; id: string; curso_id?: string | null; treino_id: string | null; titulo: string; frente: string | null; fase: Fase; obrigatorio: boolean; feita: boolean; feita_em: string | null; prazo: string | null; cancelada?: boolean }
export interface DadosJogo {
  inicio: Fase; aberta_ate: Fase | null; trilha: PassoTrilha[]; comecadas: string[]; reais: Real[];
  reunioes: number; notas_reuniao: number; semanas: string[]; hoje: string; certificado?: boolean;
  /** o que a equipe viu e confirmou, o que ele quer desenvolver e o maior estágio a que já chegou */
  reconhecimentos?: Reconhecimento[]; treinando?: string | null; aulas_feitas?: number; estagio?: number;
  /** terminou a entrada (onboarding) */ entrada?: boolean;
}
export type EstadoMissao = "feita" | "aberta" | "disponivel" | "trancada";
export interface Missao { chave: string; tipo: "tarefa" | "aula" | "modelo"; ref_id: string; curso_id: string | null; titulo: string; peca: PecaId; tecnica: string; fase: Fase; obrigatoria: boolean; estado: EstadoMissao; prazo: string | null; feita_em: string | null; atrasada: boolean }
export interface EtapaJogo { id: Fase; nome: string; estado: "vencida" | "atual" | "trancada" | "anterior"; feitas: number; total: number; faltam: number; missoes: Missao[] }
export interface Medalha { id: string; nome: string; como: string; ganha: boolean; feito: number; total: number }

/** segunda-feira da semana (data em AAAA-MM-DD) */
export function semanaDe(dia: string): string {
  const d = new Date(`${dia}T12:00:00Z`); d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d.toISOString().slice(0, 10);
}
const menos7 = (s: string) => new Date(Date.parse(`${s}T12:00:00Z`) - 7 * 86_400_000).toISOString().slice(0, 10);
/** de qual semana perguntar hoje: de segunda a quarta, a que passou; de quinta em diante, a atual */
export const semanaParaContar = (hoje: string) => { const s = semanaDe(hoje); return (Date.parse(`${hoje}T12:00:00Z`) - Date.parse(`${s}T12:00:00Z`)) / 86_400_000 >= 3 ? s : menos7(s); };
/** semanas seguidas com resposta; a que ainda está em tempo de responder não quebra a sequência */
export function sequencia(semanas: string[], hoje: string): number {
  const tem = new Set(semanas); let s = semanaParaContar(hoje), n = 0;
  if (tem.has(semanaDe(hoje))) s = semanaDe(hoje);
  if (!tem.has(s)) s = menos7(s);
  while (tem.has(s)) { n++; s = menos7(s); }
  return n;
}
/** a maior sequência já feita (a medalha não some quando a sequência quebra) */
export const maiorSequencia = (semanas: string[]) => { const tem = new Set(semanas); let maior = 0; for (const s0 of tem) { let n = 0, s = s0; while (tem.has(s)) { n++; s = menos7(s); } maior = Math.max(maior, n); } return maior; };

export const NOME_ETAPA: Record<string, string> = { kickoff: "Partida", implantacao: "Implantação", mes1: "Mês 1", mes2: "Mês 2", continuo: "Gestão contínua" };

/** o problema de dono que cada etapa resolve: enfraquece a cada tarefa e só sai quando a etapa fecha */
export const PROBLEMA: Record<string, { nome: string; texto: string }> = {
  kickoff: { nome: "Vender sem direção", texto: "Correr o dia inteiro sem saber o que vem primeiro." }, implantacao: { nome: "A bagunça do dia a dia", texto: "Conta, produto e documento, cada um em um canto." },
  mes1: { nome: "Preço no escuro", texto: "Vender bem e não saber quanto sobra." }, mes2: { nome: "Tudo depende de você", texto: "Se você para, a empresa para." }, continuo: { nome: "Crescer sem processo", texto: "Mais pedido virando mais problema." },
};

export function montarJogo(d: DadosJogo) {
  const ini = ordemEtapa(d.inicio), reaisVivos = d.reais.filter((r) => !r.cancelada);
  const saber = (treino: string | null, frente: string | null) => { const t = tecnicaDe(treino, frente); return { peca: t.pilar as PecaId, tecnica: t.id }; };
  const missaoDe = (r: Real, fase: Fase): Missao => ({ chave: `${r.tipo}:${r.id}`, tipo: r.tipo, ref_id: r.id, curso_id: r.curso_id ?? null, titulo: r.titulo, ...saber(r.treino_id, r.frente), fase, obrigatoria: r.obrigatorio, estado: r.feita ? "feita" : "aberta",
    prazo: r.prazo, feita_em: r.feita_em, atrasada: !r.feita && !!r.prazo && r.prazo < d.hoje });
  const usados = new Set<string>(), porEtapa = new Map<Fase, Missao[]>(ETAPAS.map((e) => [e.id, []]));
  for (const t of d.trilha) {
    const r = reaisVivos.find((x) => x.tipo === "tarefa" && x.treino_id === t.treino_id && !usados.has(x.id));
    if (r) { usados.add(r.id); porEtapa.get(t.fase)!.push(missaoDe(r, t.fase)); }
    // começada e depois cancelada pelo consultor: saiu do caminho
    else if (!d.comecadas.includes(t.treino_id)) porEtapa.get(t.fase)!.push({ chave: `modelo:${t.treino_id}`, tipo: "modelo", ref_id: t.treino_id, curso_id: null, titulo: t.titulo, ...saber(t.treino_id, t.frente), fase: t.fase, obrigatoria: true, estado: "trancada", prazo: null, feita_em: null, atrasada: false });
  }
  // o que o consultor combinou fora da trilha também é tarefa, e nunca fica trancado
  for (const r of reaisVivos) if (!usados.has(r.id)) porEtapa.get(r.fase)!.push(missaoDe(r, r.fase));

  const falta = (f: Fase) => porEtapa.get(f)!.filter((m) => m.obrigatoria && m.estado !== "feita").length;
  // a etapa abre quando todas as anteriores (desde a inicial) estão completas; uma vez aberta, não tranca de novo
  let aberta = Math.max(ini, d.aberta_ate ? ordemEtapa(d.aberta_ate) : ini);
  while (aberta < ETAPAS.length - 1 && ETAPAS.slice(ini, aberta + 1).every((e) => !falta(e.id)) && ETAPAS.slice(ini, aberta + 1).some((e) => porEtapa.get(e.id)!.length)) aberta++;
  // a atual é a primeira aberta que ainda tem tarefa
  const atual = ETAPAS.findIndex((e, i) => i >= ini && i <= aberta && falta(e.id) > 0), iAtual = atual < 0 ? aberta : atual;
  const etapas: EtapaJogo[] = ETAPAS.map((e, i) => {
    const missoes = porEtapa.get(e.id)!.map((m) => (m.tipo === "modelo" && i <= aberta ? { ...m, estado: "disponivel" as const } : m)), total = missoes.length, feitas = missoes.filter((m) => m.estado === "feita").length;
    const completa = total > 0 && !falta(e.id);
    return { id: e.id, nome: NOME_ETAPA[e.id] ?? e.curto, estado: i > aberta ? "trancada" : i < ini && !falta(e.id) ? (feitas ? "vencida" : "anterior") : completa ? "vencida" : "atual", feitas, total, faltam: falta(e.id), missoes };
  });
  const todas = etapas.flatMap((e) => e.missoes), feitas = todas.filter((m) => m.estado === "feita"), vencidas = etapas.filter((e) => e.estado === "vencida");
  const pecas = PECAS.map((p) => { const ms = todas.filter((m) => m.peca === p.id), f = ms.filter((m) => m.estado === "feita").length; return { id: p.id as PecaId, nome: p.nome as string, poder: p.poder as string, texto: p.texto as string, feitas: f, total: ms.length, nivel: nivelDaPeca(f, ms.length) }; });
  const nSemanas = new Set(d.semanas).size, recs = d.reconhecimentos ?? [];
  const forca = feitas.reduce((s, m) => s + (m.tipo === "aula" ? FORCA.aula : FORCA.missao), 0) + d.reunioes * FORCA.reuniao + d.notas_reuniao * FORCA.nota_reuniao + nSemanas * FORCA.semana + vencidas.length * FORCA.etapa + recs.length * FORCA.reconhecimento;
  const nivel = nivelDe(forca), piso = forcaDoNivel(nivel), teto = forcaDoNivel(nivel + 1);
  // próxima tarefa: a atrasada, depois a já começada, depois a que está livre, na ordem do caminho
  const ordem = (m: Missao) => (m.atrasada ? 0 : m.estado === "aberta" ? 1 : 2);
  const proxima = todas.filter((m) => m.estado === "aberta" || m.estado === "disponivel").sort((a, b) => ordem(a) - ordem(b) || ordemEtapa(a.fase) - ordemEtapa(b.fase))[0] ?? null;
  const noPrazo = feitas.filter((m) => m.prazo && m.feita_em && m.feita_em <= m.prazo).length, maior = maiorSequencia(d.semanas);
  const medida: Record<Medida, number> = { semanas_seguidas: maior, no_prazo: noPrazo, reunioes: d.reunioes, opinioes: nSemanas + d.notas_reuniao, aulas: Math.max(d.aulas_feitas ?? 0, feitas.filter((m) => m.tipo === "aula").length), iniciativas: d.comecadas.length };
  const habilidades = [
    ...TECNICAS.map((t) => { const ms = todas.filter((m) => m.tecnica === t.id); return lerTecnica(t, { feitas: ms.filter((m) => m.estado === "feita").length, total: ms.length }, recs); }),
    ...COMPORTAMENTOS.map((c) => lerComportamento(c, c.medida ? medida[c.medida] : 0, recs)),
  ];
  const tecnicas = habilidades.filter((h) => h.tipo === "tecnica"), lido = lerEstagio(habilidades);
  // estágio alcançado não se perde quando entra tarefa nova
  const estagio = Math.max(lido.estagio, d.estagio ?? 1);
  const med = (id: string, nome: string, como: string, feito: number, total: number): Medalha => ({ id, nome, como, feito: Math.min(feito, total), total, ganha: feito >= total });
  const medalhas: Medalha[] = [
    med("entrada", "Entrada concluída", "Conclua a entrada e conheça a sua consultoria.", d.entrada ? 1 : 0, 1),
    med("primeira", "Primeiro passo", "Conclua a primeira tarefa.", feitas.length, 1),
    med("reuniao", "Primeira reunião", "Faça a primeira reunião.", d.reunioes, 1),
    ...etapas.filter((e, i) => i >= ini && e.total > 0).map((e) => med(`etapa-${e.id}`, `${e.nome} concluída`, `Complete as tarefas obrigatórias de ${e.nome}.`, e.total - e.faltam, e.estado === "vencida" ? e.total - e.faltam : e.total)),
    med("prazo", "Prazo cumprido", "Entregue 5 tarefas dentro do prazo.", noPrazo, 5),
    med("voz", "Presença toda semana", "Conte como foi a semana 4 vezes seguidas.", maior, 4),
    med("dez", "Dez tarefas", "Conclua 10 tarefas.", feitas.length, 10),
    med("equipado", "Negócio inteiro", "Comece os seis pilares do negócio.", pecas.filter((p) => p.nivel > 0).length, PECAS.length),
    med("cinto", "Caixa de ferramentas", "Abra 6 ferramentas de trabalho.", tecnicas.filter((h) => h.nivel > 0).length, 6),
    med("dominio", "Primeiro domínio", "Domine uma competência técnica.", tecnicas.filter((h) => h.nivel === 3).length, 1),
    med("certificado", "Jornada completa", "Receba o certificado da consultoria.", d.certificado ? 1 : 0, 1),
  ];
  return { etapas, aberta_ate: ETAPAS[aberta]!.id, etapa_atual: ETAPAS[iAtual]!.id, feitas: feitas.length, total: todas.length, pct: todas.length ? Math.round((100 * feitas.length) / todas.length) : 0, atrasadas: todas.filter((m) => m.atrasada).length,
    forca, nivel, estagio, titulo: tituloDe(estagio), forma: estagio, falta_estagio: lido.estagio < estagio ? [] : lido.falta, no_nivel: { feito: forca - piso, total: teto - piso }, pecas, habilidades, treinando: d.treinando ?? null, desenvolver: desenvolverAgora(habilidades, { treinando: d.treinando ?? null, tecnica_da_vez: proxima?.tecnica ?? null }), medalhas, proxima, sequencia: sequencia(d.semanas, d.hoje), ultima_missao: feitas.map((m) => m.feita_em).filter((x): x is string => !!x).sort().at(-1) ?? null };
}
export type Jogo = ReturnType<typeof montarJogo>;

// ── o consultor cresce com os clientes: a força dele vem do progresso deles
export const ESTAGIOS_CONSULTOR = [{ desde: 1, nome: "Primeiros clientes" }, { desde: 3, nome: "Guia" }, { desde: 5, nome: "Guia experiente" }, { desde: 7, nome: "Referência" }, { desde: 9, nome: "Formador de empresários" }] as const;
export const FORCA_CONSULTOR = { missao_cliente: 2, etapa_cliente: 15, reuniao: 5, entrega_propria: 5, trilha_validada: 10, semana_boa: 3, reconhecimento: 3, estagio_cliente: 20 } as const;
export interface DadosConsultor { clientes: number; com_personagem: number; validadas: number; missoes: number; etapas: number; reunioes: number; entregas: number; semanas: number; semanas_boas: number; parados: number; reconhecidas: number; estagios: number }
export function lerConsultor(d: DadosConsultor) {
  const F = FORCA_CONSULTOR, forca = d.missoes * F.missao_cliente + d.etapas * F.etapa_cliente + d.reunioes * F.reuniao + d.entregas * F.entrega_propria + d.validadas * F.trilha_validada + d.semanas_boas * F.semana_boa + d.reconhecidas * F.reconhecimento + d.estagios * F.estagio_cliente;
  const nivel = nivelDe(forca), piso = forcaDoNivel(nivel), teto = forcaDoNivel(nivel + 1);
  const med = (id: string, nome: string, como: string, feito: number, total: number): Medalha => ({ id, nome, como, feito: Math.min(feito, total), total, ganha: total > 0 && feito >= total });
  const i = ESTAGIOS_CONSULTOR.filter((t) => nivel >= t.desde).length;
  return { forca, nivel, titulo: ESTAGIOS_CONSULTOR[i - 1]!.nome as string, forma: i, no_nivel: { feito: forca - piso, total: teto - piso }, medalhas: [
    med("personagens", "Todos na trilha", "Todos os clientes com a trilha montada.", d.com_personagem, d.clientes),
    med("validadas", "Estratégia conferida", "Todas as trilhas validadas por um especialista.", d.validadas, d.clientes),
    med("etapas", "Guia de etapa", "Leve clientes a concluir 5 etapas.", d.etapas, 5),
    med("missoes", "Cinquenta tarefas", "Clientes com 50 tarefas concluídas.", d.missoes, 50),
    med("formador", "Formador", "Reconheça 10 competências dos seus clientes.", d.reconhecidas, 10),
    med("ouvido", "Bom ouvinte", "Receba 10 semanas com nota 4 ou 5.", d.semanas_boas, 10),
  ] };
}
/** cliente parado: tem tarefa aberta ou livre e nada foi concluído há 14 dias (conta da última tarefa ou do começo) */
export const DIAS_PARADO = 14;
export const estaParado = (o: { faltam: number; desde: string; hoje: string }) => o.faltam > 0 && Date.parse(`${o.hoje}T12:00:00Z`) - Date.parse(`${o.desde}T12:00:00Z`) >= DIAS_PARADO * 86_400_000;
