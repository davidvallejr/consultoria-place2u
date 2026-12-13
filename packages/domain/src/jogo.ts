/**
 * A trilha do cliente em forma de jogo. O cliente é o personagem principal: ele diz como é o negócio dele, a trilha sai
 * daí, cada missão feita fortalece uma peça do personagem e uma etapa só abre quando a anterior está completa.
 * Nada aqui olha faturamento conquistado: a força vem do que foi feito no processo. Funções puras; a API só traz os dados.
 */
import { ETAPAS, ordemEtapa } from "./jornada.ts";
import { treinoServe, type Fase, type FaixaFaturamento } from "./treinos.ts";

// ── quem é o personagem
export const MODELOS = { revenda: "Revendo marcas de terceiros", marca_propria: "Tenho marca própria", fabricante: "Fabrico o que vendo", importador: "Importo", sob_encomenda: "Faço sob encomenda" } as const;
export const ESTRUTURAS = { sozinho: "Faço tudo sozinho", pequena: "De 2 a 5 pessoas", equipe: "Mais de 5 pessoas" } as const;
export const MOMENTOS_JOGO = { zero: "Ainda não vendo", comecando: "Já vendi, mas não todo mês", vende: "Vendo todo mês" } as const;
export const ESTILOS = { direto: "Vou direto: pouca conversa, resultado logo", conversa: "Gosto de conversar e trocar ideia", passo: "Um passo de cada vez, com segurança", detalhe: "Quero entender os números e os detalhes" } as const;
/** como o consultor fala com cada estilo */
export const DICA_ESTILO: Record<Estilo, string> = {
  direto: "Comece pelo que muda na conta. Três pontos, um prazo, e deixe a decisão com ele.",
  conversa: "Abra perguntando como foi a semana. Conte casos e combine a próxima conversa antes de desligar.",
  passo: "Mostre o caminho inteiro e avance uma missão por vez. Avise antes de mudar o combinado.",
  detalhe: "Leve o número e de onde ele saiu. Mande por escrito e dê tempo para conferir.",
};
export const CANAIS_JOGO = ["ML", "SHO", "AMZ", "TTK"] as const;
export type Modelo = keyof typeof MODELOS; export type Estrutura = keyof typeof ESTRUTURAS; export type MomentoJogo = keyof typeof MOMENTOS_JOGO; export type Estilo = keyof typeof ESTILOS;
export interface Personagem { modelo: Modelo; estrutura: Estrutura; momento: MomentoJogo; estilo: Estilo; canais: string[]; uf: string | null; nicho: string | null }

/** Quem o cliente escolhe ser. É só aparência e nome: a trilha e a força não mudam com a escolha. */
export const AVATARES = [
  { id: "aurora", nome: "Aurora", lema: "A Guardiã. Protege o que constrói.", ela: true },
  { id: "dante", nome: "Dante", lema: "O Veterano. Já viu de tudo e segue em frente.", ela: false },
  { id: "valentina", nome: "Valentina", lema: "A Estrategista. Pensa três passos à frente.", ela: true },
  { id: "malik", nome: "Malik", lema: "O Veloz. Decide e faz.", ela: false },
  { id: "yara", nome: "Yara", lema: "A Desbravadora. Abre caminho onde não existe.", ela: true },
  { id: "kenji", nome: "Kenji", lema: "O Navegador. Nunca perde a direção.", ela: false },
] as const;
export type AvatarId = (typeof AVATARES)[number]["id"];
export const avatarDe = (id?: string | null) => AVATARES.find((a) => a.id === id) ?? null;

// ── as seis peças: cada frente de trabalho fortalece uma
export const PECAS = [
  { id: "armadura", nome: "Armadura", poder: "Casa em ordem", frentes: ["Conta", "Gestão"], texto: "Conta, documentos e rotina organizados." },
  { id: "lanterna", nome: "Lanterna", poder: "Vitrine", frentes: ["Anúncios"], texto: "Anúncios que o comprador encontra e entende." },
  { id: "bussola", nome: "Bússola", poder: "Preço certo", frentes: ["Preço & Margem", "Promoções"], texto: "Preço, margem e promoção calculados." },
  { id: "botas", nome: "Botas", poder: "Entrega", frentes: ["Logística"], texto: "Estoque e envio em dia." },
  { id: "escudo", nome: "Escudo", poder: "Confiança", frentes: ["Reputação & Atendimento"], texto: "Reputação e atendimento protegidos." },
  { id: "capa", nome: "Capa", poder: "Alcance", frentes: ["Marketing & Ads", "Estratégia"], texto: "Plano e divulgação para chegar mais longe." },
] as const;
export type PecaId = (typeof PECAS)[number]["id"];
export const pecaDaFrente = (f: string | null | undefined): PecaId => PECAS.find((p) => (p.frentes as readonly string[]).includes(f ?? ""))?.id ?? "armadura";
export const NIVEL_PECA = ["Por conquistar", "Primeiro nível", "Segundo nível", "Nível máximo"] as const;
/** 0 nada feito, 1 começou, 2 metade ou mais, 3 tudo */
export const nivelDaPeca = (feitas: number, total: number): 0 | 1 | 2 | 3 => (!feitas ? 0 : feitas >= total ? 3 : feitas / total >= 0.5 ? 2 : 1);

// ── força e nível
export const FORCA = { missao: 10, aula: 5, reuniao: 8, nota_reuniao: 3, semana: 5, etapa: 20 } as const;
/** força para chegar ao nível n: 0, 20, 60, 120, 200, 300… */
export const forcaDoNivel = (n: number) => 10 * n * (n - 1);
export const nivelDe = (forca: number) => { let n = 1; while (forcaDoNivel(n + 1) <= forca) n++; return n; };
export const TITULOS = [{ desde: 1, nome: "Recém-chegado" }, { desde: 3, nome: "Desperto" }, { desde: 5, nome: "Construtor" }, { desde: 7, nome: "Comandante" }, { desde: 9, nome: "O Escolhido" }] as const;
const TITULO_ELA: Record<string, string> = { "Recém-chegado": "Recém-chegada", Desperto: "Desperta", Construtor: "Construtora", "O Escolhido": "A Escolhida" };
/** o título acompanha o personagem escolhido: "O Escolhido" ou "A Escolhida" */
export const tituloDe = (nivel: number, avatar?: string | null): string => { const t = [...TITULOS].reverse().find((x) => nivel >= x.desde)!.nome; return avatarDe(avatar)?.ela ? TITULO_ELA[t] ?? t : t; };
/** 1 a 5: o desenho do personagem muda junto com o título */
export const formaDe = (nivel: number) => TITULOS.filter((t) => nivel >= t.desde).length;

// ── montar a trilha
export interface TreinoJogo { id: string; titulo: string; frente: string | null; fase: string | null; semana: number | null; canal: string | null; nivel: string | null; nichos: string[] | null; ufs: string[] | null; faixas: FaixaFaturamento[] | null }
export interface PassoTrilha { treino_id: string; fase: Fase; titulo: string; frente: string | null }
/** o que sustenta qualquer operação: entra antes do resto em cada etapa */
const ESSENCIAIS = ["preencher-formulario-onboarding", "definir-criterio-sucesso", "precificacao", "entrar-no-grupo-oficial", "liberar-usuario-secundario-ml", "liberar-acesso-shopee", "configurar-acesso-parceiro-amazon", "v-tiktok-validacao", "nf-e", "alinhar-metas", "enviar-fotos-produtos", "envios", "perguntas", "fotos-ml", "titulo-ml", "capa-shopee", "estoque", "promocoes-ml", "participar-reuniao-mensal", "manter-estoque-curva-a", "enviar-pedidos-no-prazo", "reclamacoes"];
/** resolvidos em outro lugar do painel: não viram missão */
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

/** Escolhe as missões da biblioteca que servem para este personagem, etapa por etapa. Mesma entrada, mesma trilha. */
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
  return trilha;
}

// ── o estado do jogo
/** tarefa do plano ou aula fixada pelo consultor: já existe de verdade */
export interface Real { tipo: "tarefa" | "aula"; id: string; curso_id?: string | null; treino_id: string | null; titulo: string; frente: string | null; fase: Fase; obrigatorio: boolean; feita: boolean; feita_em: string | null; prazo: string | null; cancelada?: boolean }
export interface DadosJogo {
  inicio: Fase; aberta_ate: Fase | null; trilha: PassoTrilha[]; comecadas: string[]; reais: Real[];
  reunioes: number; notas_reuniao: number; semanas: string[]; hoje: string; certificado?: boolean;
}
export type EstadoMissao = "feita" | "aberta" | "disponivel" | "trancada";
export interface Missao { chave: string; tipo: "tarefa" | "aula" | "modelo"; ref_id: string; curso_id: string | null; titulo: string; peca: PecaId; fase: Fase; obrigatoria: boolean; estado: EstadoMissao; prazo: string | null; feita_em: string | null; atrasada: boolean }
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

export function montarJogo(d: DadosJogo) {
  const ini = ordemEtapa(d.inicio), reaisVivos = d.reais.filter((r) => !r.cancelada);
  const missaoDe = (r: Real, fase: Fase): Missao => ({ chave: `${r.tipo}:${r.id}`, tipo: r.tipo, ref_id: r.id, curso_id: r.curso_id ?? null, titulo: r.titulo, peca: pecaDaFrente(r.frente), fase, obrigatoria: r.obrigatorio, estado: r.feita ? "feita" : "aberta",
    prazo: r.prazo, feita_em: r.feita_em, atrasada: !r.feita && !!r.prazo && r.prazo < d.hoje });
  const usados = new Set<string>(), porEtapa = new Map<Fase, Missao[]>(ETAPAS.map((e) => [e.id, []]));
  for (const t of d.trilha) {
    const r = reaisVivos.find((x) => x.tipo === "tarefa" && x.treino_id === t.treino_id && !usados.has(x.id));
    if (r) { usados.add(r.id); porEtapa.get(t.fase)!.push(missaoDe(r, t.fase)); }
    // começada e depois cancelada pelo consultor: saiu do caminho
    else if (!d.comecadas.includes(t.treino_id)) porEtapa.get(t.fase)!.push({ chave: `modelo:${t.treino_id}`, tipo: "modelo", ref_id: t.treino_id, curso_id: null, titulo: t.titulo, peca: pecaDaFrente(t.frente), fase: t.fase, obrigatoria: true, estado: "trancada", prazo: null, feita_em: null, atrasada: false });
  }
  // o que o consultor combinou fora da trilha também é missão, e nunca fica trancado
  for (const r of reaisVivos) if (!usados.has(r.id)) porEtapa.get(r.fase)!.push(missaoDe(r, r.fase));

  const falta = (f: Fase) => porEtapa.get(f)!.filter((m) => m.obrigatoria && m.estado !== "feita").length;
  // a etapa abre quando todas as anteriores (desde a inicial) estão completas; uma vez aberta, não tranca de novo
  let aberta = Math.max(ini, d.aberta_ate ? ordemEtapa(d.aberta_ate) : ini);
  while (aberta < ETAPAS.length - 1 && ETAPAS.slice(ini, aberta + 1).every((e) => !falta(e.id)) && ETAPAS.slice(ini, aberta + 1).some((e) => porEtapa.get(e.id)!.length)) aberta++;
  // a atual é a primeira aberta que ainda tem missão
  const atual = ETAPAS.findIndex((e, i) => i >= ini && i <= aberta && falta(e.id) > 0), iAtual = atual < 0 ? aberta : atual;
  const etapas: EtapaJogo[] = ETAPAS.map((e, i) => {
    const missoes = porEtapa.get(e.id)!.map((m) => (m.tipo === "modelo" && i <= aberta ? { ...m, estado: "disponivel" as const } : m)), total = missoes.length, feitas = missoes.filter((m) => m.estado === "feita").length;
    const completa = total > 0 && !falta(e.id);
    return { id: e.id, nome: NOME_ETAPA[e.id] ?? e.curto, estado: i > aberta ? "trancada" : i < ini && !falta(e.id) ? (feitas ? "vencida" : "anterior") : completa ? "vencida" : "atual", feitas, total, faltam: falta(e.id), missoes };
  });
  const todas = etapas.flatMap((e) => e.missoes), feitas = todas.filter((m) => m.estado === "feita"), vencidas = etapas.filter((e) => e.estado === "vencida");
  const pecas = PECAS.map((p) => { const ms = todas.filter((m) => m.peca === p.id), f = ms.filter((m) => m.estado === "feita").length; return { id: p.id as PecaId, nome: p.nome as string, poder: p.poder as string, texto: p.texto as string, feitas: f, total: ms.length, nivel: nivelDaPeca(f, ms.length) }; });
  const nSemanas = new Set(d.semanas).size;
  const forca = feitas.reduce((s, m) => s + (m.tipo === "aula" ? FORCA.aula : FORCA.missao), 0) + d.reunioes * FORCA.reuniao + d.notas_reuniao * FORCA.nota_reuniao + nSemanas * FORCA.semana + vencidas.length * FORCA.etapa;
  const nivel = nivelDe(forca), piso = forcaDoNivel(nivel), teto = forcaDoNivel(nivel + 1);
  // próxima missão: a atrasada, depois a já começada, depois a que está livre, na ordem do caminho
  const ordem = (m: Missao) => (m.atrasada ? 0 : m.estado === "aberta" ? 1 : 2);
  const proxima = todas.filter((m) => m.estado === "aberta" || m.estado === "disponivel").sort((a, b) => ordem(a) - ordem(b) || ordemEtapa(a.fase) - ordemEtapa(b.fase))[0] ?? null;
  const noPrazo = feitas.filter((m) => m.prazo && m.feita_em && m.feita_em <= m.prazo).length, maior = maiorSequencia(d.semanas);
  const med = (id: string, nome: string, como: string, feito: number, total: number): Medalha => ({ id, nome, como, feito: Math.min(feito, total), total, ganha: feito >= total });
  const medalhas: Medalha[] = [
    med("primeira", "Primeiro passo", "Conclua a primeira missão.", feitas.length, 1),
    med("reuniao", "Frente a frente", "Faça a primeira reunião.", d.reunioes, 1),
    ...etapas.filter((e, i) => i >= ini && e.total > 0).map((e) => med(`etapa-${e.id}`, `${e.nome} vencida`, `Complete as missões obrigatórias de ${e.nome}.`, e.total - e.faltam, e.estado === "vencida" ? e.total - e.faltam : e.total)),
    med("prazo", "Palavra dada", "Entregue 5 missões dentro do prazo.", noPrazo, 5),
    med("voz", "Voz ativa", "Conte como foi a semana 4 vezes seguidas.", maior, 4),
    med("dez", "Dez missões", "Conclua 10 missões.", feitas.length, 10),
    med("equipado", "Equipamento completo", "Comece as seis peças do personagem.", pecas.filter((p) => p.nivel > 0).length, PECAS.length),
    med("certificado", "Jornada completa", "Receba o certificado da consultoria.", d.certificado ? 1 : 0, 1),
  ];
  return { etapas, aberta_ate: ETAPAS[aberta]!.id, etapa_atual: ETAPAS[iAtual]!.id, feitas: feitas.length, total: todas.length, pct: todas.length ? Math.round((100 * feitas.length) / todas.length) : 0, atrasadas: todas.filter((m) => m.atrasada).length,
    forca, nivel, titulo: tituloDe(nivel), forma: formaDe(nivel), no_nivel: { feito: forca - piso, total: teto - piso }, pecas, medalhas, proxima, sequencia: sequencia(d.semanas, d.hoje), ultima_missao: feitas.map((m) => m.feita_em).filter((x): x is string => !!x).sort().at(-1) ?? null };
}
export type Jogo = ReturnType<typeof montarJogo>;

// ── o consultor também é personagem: a força dele vem do progresso dos clientes
export const FORCA_CONSULTOR = { missao_cliente: 2, etapa_cliente: 15, reuniao: 5, entrega_propria: 5, trilha_validada: 10, semana_boa: 3 } as const;
export interface DadosConsultor { clientes: number; com_personagem: number; validadas: number; missoes: number; etapas: number; reunioes: number; entregas: number; semanas: number; semanas_boas: number; parados: number }
export function lerConsultor(d: DadosConsultor) {
  const F = FORCA_CONSULTOR, forca = d.missoes * F.missao_cliente + d.etapas * F.etapa_cliente + d.reunioes * F.reuniao + d.entregas * F.entrega_propria + d.validadas * F.trilha_validada + d.semanas_boas * F.semana_boa;
  const nivel = nivelDe(forca), piso = forcaDoNivel(nivel), teto = forcaDoNivel(nivel + 1);
  const med = (id: string, nome: string, como: string, feito: number, total: number): Medalha => ({ id, nome, como, feito: Math.min(feito, total), total, ganha: total > 0 && feito >= total });
  return { forca, nivel, titulo: tituloDe(nivel), forma: formaDe(nivel), no_nivel: { feito: forca - piso, total: teto - piso }, medalhas: [
    med("personagens", "Todos em jogo", "Todos os clientes com personagem criado.", d.com_personagem, d.clientes),
    med("validadas", "Estratégia conferida", "Todas as trilhas validadas por um especialista.", d.validadas, d.clientes),
    med("etapas", "Guia de etapa", "Leve clientes a vencer 5 etapas.", d.etapas, 5),
    med("missoes", "Cinquenta missões", "Clientes com 50 missões concluídas.", d.missoes, 50),
    med("ouvido", "Bom ouvinte", "Receba 10 semanas com nota 4 ou 5.", d.semanas_boas, 10),
  ] };
}
/** cliente parado: tem missão aberta ou livre e nada foi concluído há 14 dias (conta da última missão ou do começo) */
export const DIAS_PARADO = 14;
export const estaParado = (o: { faltam: number; desde: string; hoje: string }) => o.faltam > 0 && Date.parse(`${o.hoje}T12:00:00Z`) - Date.parse(`${o.desde}T12:00:00Z`) >= DIAS_PARADO * 86_400_000;
