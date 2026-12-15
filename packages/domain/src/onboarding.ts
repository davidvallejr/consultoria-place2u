/**
 * A entrada do cliente é a primeira fase do jogo: um passo por vez, do avatar a como a consultoria funciona. O conteúdo segue o
 * Manual do CSM (o que o CS explicava no primeiro contato e no kickoff); sem terminar, ele não marca encontro nem abre o painel. A lista de passos é editável na tela
 * "Onboarding do cliente" (config.onboarding); aqui ficam o padrão da casa, o que é obrigatório e a ordem das liberações:
 *   perfil   → só a entrada aparece, e o primeiro encontro ainda não pode ser marcado;
 *   encontro → agenda, trilha e tarefas abertas; plano, aulas, cursos e biblioteca esperam o primeiro encontro;
 *   livre    → tudo aberto.
 */
import { AVATARES, BASES, CANAIS_JOGO, DICA_ESTILO, ESTILOS, ESTRUTURAS, MODELOS, MOMENTOS_JOGO, type AvatarId, type Personagem } from "./jogo.ts";
import { cnpjValido, UFS } from "./fechamento.ts";

export type Etapa = "perfil" | "encontro" | "livre";
/** as perguntas que montam a trilha: não saem da entrada, só mudam de texto, ícone e ordem */
export const PERFIL = ["avatar", "base", "momento", "canais", "modelo", "estrutura", "estilo", "negocio"] as const;
export type Pergunta = (typeof PERFIL)[number];
/** o que o CS perguntava no kickoff e o consultor precisa saber antes do encontro: entra uma vez só, aqui */
export const DADOS = ["objetivo", "numeros", "fiscal"] as const;
export type Dado = (typeof DADOS)[number];
export const ehDado = (t: string): t is Dado => (DADOS as readonly string[]).includes(t);
export const TIPOS = [...PERFIL, ...DADOS, "consultor", "equipe", "informacao"] as const;
export type Tipo = (typeof TIPOS)[number];
export const ehPergunta = (t: string): t is Pergunta => (PERFIL as readonly string[]).includes(t);
export const TIPO_NOME: Record<Tipo, string> = { avatar: "Escolha do avatar", base: "Pergunta: onde funciona", momento: "Pergunta: momento", canais: "Pergunta: canais", modelo: "Pergunta: negócio", estrutura: "Pergunta: equipe dele", estilo: "Pergunta: ritmo", negocio: "Pergunta: estado e nicho", objetivo: "Pergunta: o que é dar certo", numeros: "Pergunta: números do negócio", fiscal: "Pergunta: empresa e fiscal", consultor: "Apresentação do consultor", equipe: "Quem ajuda em quê", informacao: "Explicação" };

export const ONDE = { entrada: "Na entrada, antes de abrir o painel", preparo: "No painel, até o primeiro encontro", depois: "No painel, depois do primeiro encontro" } as const;
export type Onde = keyof typeof ONDE;
/** explicação só para quem contratou um tipo */
export const PARA = { todos: "Todos os clientes", consultoria: "Só consultoria", assessoria: "Só assessoria" } as const;
export type Para = keyof typeof PARA;
/** como os pontos aparecem */
export const VISUAL = { lista: "Lista", etapas: "Etapas numeradas, uma leva à outra", divisao: "40/60: a primeira metade é da equipe, a segunda é do cliente" } as const;
export type Visual = keyof typeof VISUAL;
/** nomes dos desenhos (lucide) que a tela oferece */
export const ICONES = ["UserRound", "Users", "HeartHandshake", "Handshake", "MessageCircle", "Phone", "Headphones", "CircleHelp", "LifeBuoy", "CalendarDays", "Clock", "Video", "BookOpen", "GraduationCap", "Map", "Route", "Flag", "Target", "Trophy", "Star", "Rocket", "Sparkles", "Lightbulb", "Compass", "Store", "ShoppingBag", "ShoppingCart", "Package", "Truck", "Tag", "Megaphone", "TrendingUp", "Wallet", "Receipt", "FileText", "ListChecks", "ClipboardCheck", "Key", "ShieldCheck", "Lock", "Bell", "Camera", "Gift", "Home"] as const;
export type Icone = (typeof ICONES)[number];

/** a pergunta no fim da explicação: ele só segue quando acerta, e pode tentar quantas vezes quiser */
export interface Conferir { pergunta: string; opcoes: string[]; certa: number; porque: string }
export interface Item { icone: Icone; titulo: string; texto: string }
/** quem aparece na apresentação: o consultor do cliente, todos de um cargo ou alguém escolhido */
export interface Contato { quem: "consultor" | "cargo" | "pessoa"; cargo: string | null; pessoa_id: string | null; papel: string; ajuda: string; link: string | null }
export interface Passo { id: string; tipo: Tipo; icone: Icone; titulo: string; texto: string; itens: Item[]; video: string | null; link: { rotulo: string; url: string } | null; pessoas: Contato[]; conferir: Conferir | null; para: Para; onde: Onde; visual: Visual; ativo: boolean }

const passo = (id: string, tipo: Tipo, icone: Icone, titulo: string, texto: string, mais: Partial<Passo> = {}): Passo => ({ id, tipo, icone, titulo, texto, itens: [], video: null, link: null, pessoas: [], conferir: null, para: "todos", onde: "entrada", visual: "lista", ativo: true, ...mais });
const item = (icone: Icone, titulo: string, texto: string): Item => ({ icone, titulo, texto });
const conferir = (pergunta: string, opcoes: string[], certa: number, porque: string): Conferir => ({ pergunta, opcoes, certa, porque });
const cargo = (cargo: string, papel: string, ajuda: string): Contato => ({ quem: "cargo", cargo, pessoa_id: null, papel, ajuda, link: null });

export const PADRAO: Passo[] = [
  passo("avatar", "avatar", "UserRound", "Bem-vindo à sua jornada de crescimento", "Você começa como vendedor e evolui para analista, consultor do próprio negócio, gestor e empresário. Escolha quem representa você. Dá para trocar depois."),
  passo("base", "base", "Store", "Onde o seu negócio funciona hoje?", "Todo empresário começa de algum lugar, e quase sempre bagunçado. Este vai ser o seu cenário: ele se organiza e cresce conforme você avança."),
  passo("momento", "momento", "Flag", "Em que ponto você está?", "Vamos conhecer você antes de qualquer coisa: a sua operação, o seu momento e os seus objetivos."),
  passo("canais", "canais", "Store", "Onde você vende ou quer vender?", "Pode marcar mais de um."),
  passo("modelo", "modelo", "Package", "Como é o seu negócio?", "As tarefas mudam conforme o que você vende."),
  passo("estrutura", "estrutura", "Users", "Quem trabalha com você?", "Assim o plano cabe no seu dia."),
  passo("estilo", "estilo", "Compass", "Como você prefere avançar?", "O seu consultor conduz os encontros do seu jeito."),
  passo("negocio", "negocio", "Truck", "De onde você envia e o que vende?", "Serve para prazo de entrega, regras do seu estado e exemplos do seu ramo."),
  passo("objetivo", "objetivo", "Target", "O que é sucesso para você?", "Antes de vender mais, definimos o que significa crescer para a sua operação. Escreva com as suas palavras. O seu consultor lê antes do primeiro encontro."),
  passo("numeros", "numeros", "TrendingUp", "Os números do seu negócio", "O seu consultor chega ao primeiro encontro já sabendo disto, e a conversa começa na solução. Pode ser um valor aproximado."),
  passo("fiscal", "fiscal", "FileText", "A sua empresa", "Serve para a nota fiscal sair e a conta não ser penalizada por atraso. Aqui você só informa: nunca pedimos senha."),
  passo("consultoria", "informacao", "Gift", "O que você recebe no Place Prime", "A direção é nossa, a execução é sua e o resultado é mensurável.", { para: "consultoria", itens: [
    item("UserRound", "Consultor dedicado", "Conhece a sua operação a fundo e direciona a estratégia com dados reais."),
    item("Video", "Encontros de 1 hora", "Pelo menos 2 por mês, online, direto na sua conta. No primeiro mês, até 6 horas."),
    item("Users", "Seu time participa", "Até 3 pessoas da sua equipe podem entrar nos encontros."),
    item("Clock", "Alinhamentos rápidos", "Conversas de cerca de 20 minutos, quando precisar ajustar algo."),
    item("MessageCircle", "Grupo no WhatsApp", "Com consultor, Sucesso do cliente e atendimento."),
    item("ListChecks", "Painel de tarefas", "Plano, prazos e resultados organizados aqui."),
    item("GraduationCap", "Aulas gravadas", "Conteúdo prático para você e o seu time, no próprio ritmo."),
    item("HeartHandshake", "Comunidade e Mesa Estratégica", "Troca com outros empresários e encontros sobre tendências, IA e legislação."),
  ], conferir: conferir("Na consultoria, quem faz as tarefas na sua conta?", ["Eu e minha equipe, com a orientação do consultor", "A Place2u faz tudo sozinha"], 0, "Na consultoria você aprende fazendo. O consultor mostra o caminho e acompanha, e o método fica com você.") }),
  passo("jornada", "informacao", "Route", "Sua jornada com o Place Prime", "Três coisas fazem a jornada andar: compromisso com os números, dedicação para aplicar e paciência com o tempo do algoritmo.", { para: "consultoria", visual: "etapas", itens: [
    item("HeartHandshake", "Boas-vindas", "Você conhece o processo e os próximos passos. É onde você está agora."),
    item("Target", "Diagnóstico estratégico", "Analisamos operação, mercado e metas."),
    item("Map", "Plano estratégico", "Prioridades, ações e metas claras para gerar resultado desde o início."),
    item("ClipboardCheck", "Gestão mensal", "Acompanhamos a operação e os indicadores com você."),
    item("TrendingUp", "Foco em performance", "Ajustes constantes, orientados por dados."),
    item("Rocket", "Escala e alavancagem", "Processos eficientes para crescer com segurança."),
  ] }),
  passo("responsabilidade", "informacao", "Handshake", "Responsabilidade na parceria", "Nós cuidamos da estratégia e da direção. Você cuida da execução. Juntos, geramos resultado.", { para: "consultoria", visual: "divisao", itens: [
    item("Compass", "Direcionamento estratégico", "Com base em dados, análises e visão de mercado."),
    item("Lightbulb", "Análise de dados", "Números viram decisões e oportunidades."),
    item("ClipboardCheck", "Plano de ação personalizado", "Ações práticas e mensuráveis para o seu negócio."),
    item("LifeBuoy", "Acompanhamento e suporte", "Monitoramos resultados e apoiamos quando precisar."),
    item("ListChecks", "Aplicar as ações e atualizar as tarefas", "É a aplicação que transforma direção em resultado."),
    item("Package", "Cuidar do dia a dia", "Estoque abastecido, envio no prazo e cliente respondido."),
    item("CalendarDays", "Participar das reuniões", "Precisa remarcar? Avise com pelo menos 24 horas."),
    item("MessageCircle", "Chamar o consultor", "Algo não está claro? Conte cedo, para ajustar a rota."),
  ], conferir: conferir("Na parceria, qual é a sua parte?", ["60%: aplicar o plano e cuidar da operação", "Nenhuma, é só esperar o resultado"], 0, "40% é direção, nossa. 60% é execução, sua. Um não anda sem o outro.") }),
  passo("assessoria", "informacao", "Rocket", "Como funciona a assessoria", "A gente executa o que está no seu contrato e você cuida do que só você pode fazer.", { para: "assessoria", itens: [
    item("TrendingUp", "A gente cuida", "Da estratégia e da execução dos serviços que você contratou."),
    item("Package", "Você cuida", "Do envio dos pedidos e da reposição do estoque."),
    item("CalendarDays", "Reunião de acompanhamento", "Mostramos o que foi feito, o que mudou e o que vem agora."),
  ], conferir: conferir("O que continua com você na assessoria?", ["O envio dos pedidos e o estoque", "Nada, a Place2u faz tudo"], 0, "Sem estoque e envio em dia, a conta perde posição. É a sua parte no resultado.") }),
  passo("parceria", "informacao", "Handshake", "O que faz dar certo", "Resultado em marketplace se constrói aos poucos, com as duas partes fazendo a sua.", { para: "assessoria", itens: [
    item("Package", "Estoque abastecido", "Principalmente dos produtos que mais vendem. Faltou estoque, o anúncio perde força."),
    item("ShieldCheck", "Conta sem penalidade", "Envie no prazo e responda os clientes. A reputação segura as vendas."),
    item("Clock", "Presença", "Precisa remarcar? Avise com pelo menos 24 horas."),
    item("MessageCircle", "Conversa aberta", "Algo não está claro ou não está funcionando? Conte cedo, para ajustar a rota."),
  ], conferir: conferir("O que mais derruba um anúncio que já vende?", ["Ficar sem estoque", "Trocar a cor da embalagem"], 0, "Anúncio sem estoque para de vender e perde posição. Voltar custa tempo e dinheiro.") }),
  passo("conta", "informacao", "ClipboardCheck", "Sua conta pronta para vender", "Ao terminar aqui, você vê a lista do que falta, avisa o que já fez e a equipe confere. Com o obrigatório pronto, a agenda abre sozinha.", { itens: [
    item("FileText", "CNPJ e parte fiscal", "Conta no CNPJ e configuração fiscal feita. Sem nota, o envio atrasa e a conta é punida."),
    item("Package", "Produtos", "Anúncios ativos ou uma lista do que vai cadastrar, com fotos."),
    item("Key", "Acesso da equipe", "Você convida a nossa equipe como colaboradora da conta. Senha nunca é pedida por mensagem."),
  ], conferir: conferir("Como a equipe entra na sua conta?", ["Mando a senha por mensagem", "Convido como colaboradora da conta"], 1, "O convite deixa você no controle: dá para ver o que cada um fez e tirar o acesso quando quiser.") }),
  passo("sistema", "informacao", "Map", "Como o seu painel funciona", "Tudo o que combinamos fica aqui, sempre no mesmo endereço.", { itens: [
    item("Route", "Trilha", "Suas tarefas, na ordem certa. Uma etapa termina, a próxima abre."),
    item("CalendarDays", "Reuniões", "Marque, remarque e entre na sala por aqui."),
    item("ListChecks", "Plano de ação", "O que ficou combinado, com prazo e responsável."),
    item("BookOpen", "Aulas", "Cursos e biblioteca, no seu ritmo, depois do primeiro encontro."),
  ], conferir: conferir("Onde fica o que combinamos no encontro?", ["No plano de ação, aqui no painel", "Só na conversa do WhatsApp"], 0, "O plano tem prazo, passo a passo e quem faz. É por ele que a gente acompanha a sua evolução.") }),
  passo("equipe", "equipe", "Headphones", "Com quem falar sobre cada assunto", "Fale com a pessoa certa e a resposta chega mais rápido.", { pessoas: [
    { quem: "consultor", cargo: null, pessoa_id: null, papel: "Seu consultor", ajuda: "Plano, estratégia e dúvidas das suas tarefas.", link: null },
    cargo("Sucesso do cliente", "Sucesso do cliente", "Acompanha a sua jornada inteira e faz a ponte com todo o time."),
    cargo("Financeiro", "Financeiro", "Parcelas, boletos e notas fiscais."),
  ] }),
  passo("consultor", "consultor", "HeartHandshake", "Quem caminha com você", "É esta pessoa que conduz os seus encontros e monta o seu plano. Depois é só deixar a conta pronta e escolher os horários."),
  passo("preparo", "informacao", "ClipboardCheck", "Chegue pronto ao primeiro encontro", "Com isto em mãos, o encontro já sai com decisões.", { onde: "preparo", itens: [
    item("Key", "Acesso à conta", "Confira se você entra na conta do marketplace."),
    item("Package", "Produtos principais", "Separe de 3 a 5 produtos, com custo e preço de venda."),
    item("Target", "Uma meta", "Pense no que precisa mudar primeiro no seu negócio."),
  ] }),
  passo("escada", "informacao", "TrendingUp", "A escada de valor", "Da clareza à escala: cada degrau traz mais resultado, estrutura e liberdade.", { onde: "depois", para: "consultoria", visual: "etapas", itens: [
    item("Lightbulb", "Entrada: pesquisa e plano de ação", "Clareza para decidir o próximo passo."),
    item("Target", "Intermediário: Place Prime", "Estratégia personalizada e acompanhamento contínuo. Você está aqui."),
    item("TrendingUp", "Avançado: Performance", "Gestão completa, com foco em escala e resultado."),
    item("Trophy", "Elite: Legado", "Estrutura, liderança e crescimento sustentável."),
  ] }),
  passo("ritmo", "informacao", "Rocket", "Como tirar mais do seu painel", "Um pouco por semana rende mais que tudo de uma vez.", { onde: "depois", itens: [
    item("ListChecks", "Comece pelo plano", "Faça primeiro a tarefa com a data mais próxima."),
    item("BookOpen", "Aula certa na hora certa", "Assista às aulas das tarefas que estão abertas."),
    item("MessageCircle", "Travou? Fale", "Conte onde parou antes do próximo encontro."),
  ] }),
];

const texto = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const icone = (v: unknown, padrao: Icone): Icone => ((ICONES as readonly unknown[]).includes(v) ? (v as Icone) : padrao);
/** só endereço completo com https: nada de javascript: nem caminho solto */
export const endereco = (v: unknown): string | null => { const t = texto(v, 500); return /^https:\/\/[^\s<>"']+\.[^\s<>"']+$/i.test(t) ? t : null; };
const lista = (v: unknown): Record<string, any>[] => (Array.isArray(v) ? v.filter((x) => x && typeof x === "object") : []);

/** sem pergunta, sem duas opções ou sem resposta certa, não há o que conferir */
function lerConferir(v: any): Conferir | null {
  if (!v || typeof v !== "object") return null;
  const brutas = Array.isArray(v.opcoes) ? v.opcoes.slice(0, 5).map((o: unknown) => texto(o, 160)) : [], certa = brutas[Number(v.certa)], opcoes = brutas.filter(Boolean), pergunta = texto(v.pergunta, 200);
  return pergunta && certa && opcoes.length > 1 ? { pergunta, opcoes, certa: opcoes.indexOf(certa), porque: texto(v.porque, 400) } : null;
}
/** lê o que está gravado (ou o que a tela mandou): completa o que falta, garante as perguntas e o avatar em primeiro */
export function lerPassos(bruto: unknown): Passo[] {
  const vistos = new Set<string>(), unicos = new Set<Tipo>(), out: Passo[] = [];
  for (const x of lista(bruto).slice(0, 60)) {
    const id = texto(x.id, 60), tipo = x.tipo as Tipo;
    if (!/^[\w-]+$/.test(id) || vistos.has(id) || !TIPOS.includes(tipo) || (tipo !== "informacao" && unicos.has(tipo))) continue;
    vistos.add(id); unicos.add(tipo);
    const pad = PADRAO.find((p) => p.tipo === tipo && (tipo !== "informacao" || p.id === id)), perg = ehPergunta(tipo);
    out.push({ id, tipo, icone: icone(x.icone, pad?.icone ?? "Lightbulb"), titulo: texto(x.titulo, 120) || pad?.titulo || "Sem título", texto: texto(x.texto, 1500),
      itens: lista(x.itens).slice(0, 12).map((i) => ({ icone: icone(i.icone, "Star"), titulo: texto(i.titulo, 100), texto: texto(i.texto, 400) })).filter((i) => i.titulo || i.texto),
      video: endereco(x.video), link: endereco(x.link?.url) ? { rotulo: texto(x.link.rotulo, 60) || "Abrir", url: endereco(x.link.url)! } : null,
      pessoas: tipo !== "equipe" ? [] : lista(x.pessoas).slice(0, 12).filter((p) => p.quem === "consultor" || (p.quem === "cargo" && texto(p.cargo, 80)) || (p.quem === "pessoa" && texto(p.pessoa_id, 60)))
        .map((p) => ({ quem: p.quem, cargo: p.quem === "cargo" ? texto(p.cargo, 80) : null, pessoa_id: p.quem === "pessoa" ? texto(p.pessoa_id, 60) : null, papel: texto(p.papel, 80), ajuda: texto(p.ajuda, 300), link: endereco(p.link) })),
      conferir: tipo === "informacao" ? lerConferir(x.conferir) : null, para: tipo === "informacao" && x.para in PARA ? (x.para as Para) : "todos",
      onde: tipo !== "informacao" ? "entrada" : x.onde in ONDE ? (x.onde as Onde) : "entrada", visual: x.visual in VISUAL ? (x.visual as Visual) : "lista", ativo: perg || x.ativo !== false });
  }
  if (!out.length) return structuredClone(PADRAO);
  // pergunta que faltar volta no lugar dela: sem elas não há trilha
  PERFIL.forEach((t, i) => { if (!unicos.has(t)) { const antes = out.findIndex((p) => p.tipo === PERFIL[i - 1]); out.splice(antes + 1, 0, structuredClone(PADRAO.find((p) => p.tipo === t)!)); } });
  // roteiro salvo antes de existirem: os dados do negócio entram depois do objetivo (ou da última pergunta)
  for (const t of DADOS) if (!unicos.has(t)) { const i = Math.max(out.findIndex((p) => p.tipo === "objetivo"), out.findIndex((p) => p.tipo === "numeros"), out.map((p) => ehPergunta(p.tipo)).lastIndexOf(true)); out.splice(i + 1, 0, structuredClone(PADRAO.find((p) => p.tipo === t)!)); }
  return [...out.filter((p) => p.tipo === "avatar"), ...out.filter((p) => p.tipo !== "avatar")];
}

export const ESTOQUES = { proprio: "Tenho estoque pronto para enviar", encomenda: "Compro ou produzo depois da venda", terceiros: "O fornecedor envia por mim", sem: "Ainda não tenho estoque" } as const;
export const PRECOS = { custo: "Custo mais margem, na ponta do lápis", concorrente: "Olho o preço do concorrente", chute: "No sentimento" } as const;
export const INDICADORES = { faturamento: "Faturamento", margem: "Lucro que sobra", volume: "Número de vendas", ads: "Retorno dos anúncios pagos", operacao: "Operação organizada" } as const;
export const CERTIFICADOS = { tem: "Tenho e está válido", vencido: "Está vencido", nao_tem: "Não tenho" } as const;
export const REGIMES = { mei: "MEI", simples: "Simples Nacional", presumido: "Lucro presumido", real: "Lucro real" } as const;
/** valores em reais por mês; margem em %, null = não sabe; ads 0 = não investe; erp vazio = não usa */
export interface Numeros { faturamento: number; margem: number | null; preco: keyof typeof PRECOS; estoque: keyof typeof ESTOQUES; ads: number; erp: string; meta: number; indicador: keyof typeof INDICADORES }
/** nunca senha. cnpj vazio = ainda não tem */
export interface Fiscal { cnpj: string; inscricao_estadual: string; certificado_a1: keyof typeof CERTIFICADOS; regime: keyof typeof REGIMES | ""; decisor: string; quem_paga: string }
export type Respostas = Partial<Personagem> & { avatar?: AvatarId | null; objetivo?: string; numeros?: Partial<Numeros>; fiscal?: Partial<Fiscal> };
const valor = (v: unknown, max = 1e9) => (typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= max ? Math.round(v) : null);
export function lerNumeros(r: unknown): Numeros | null {
  const x = ((r as { numeros?: unknown } | null)?.numeros ?? {}) as Record<string, unknown>, faturamento = valor(x.faturamento), meta = valor(x.meta), ads = valor(x.ads), margem = x.margem == null ? null : valor(x.margem, 100);
  return faturamento == null || !meta || ads == null || (x.margem != null && margem == null) || !uma(PRECOS, x.preco) || !uma(ESTOQUES, x.estoque) || !uma(INDICADORES, x.indicador) ? null
    : { faturamento, margem, preco: x.preco, estoque: x.estoque, ads, erp: texto(x.erp, 60), meta, indicador: x.indicador };
}
export function lerFiscal(r: unknown): Fiscal | null {
  const x = ((r as { fiscal?: unknown } | null)?.fiscal ?? {}) as Record<string, unknown>, cnpj = String(x.cnpj ?? "").replace(/\D/g, ""), decisor = texto(x.decisor, 120), quem_paga = texto(x.quem_paga, 120);
  return (cnpj && !cnpjValido(cnpj)) || !uma(CERTIFICADOS, x.certificado_a1) || (x.regime && !uma(REGIMES, x.regime)) || decisor.length < 2 || quem_paga.length < 2 ? null
    : { cnpj, inscricao_estadual: texto(x.inscricao_estadual, 30), certificado_a1: x.certificado_a1, regime: (x.regime || "") as Fiscal["regime"], decisor, quem_paga };
}
/** a resposta de um dado do negócio, conferida; null = não serve */
export const lerDado = (t: Dado, v: unknown): Respostas | null => { const r = t === "objetivo" ? lerObjetivo(v) : t === "numeros" ? lerNumeros(v) : lerFiscal(v); return r ? ({ [t]: r } as Respostas) : null; };

const reais = (n: number) => `R$ ${n.toLocaleString("pt-BR")}`;
/** o que o consultor precisa olhar antes do primeiro encontro (era o CS que percebia no kickoff) */
export function riscos(r: Respostas): string[] {
  const n = lerNumeros(r), f = lerFiscal(r), out: string[] = [];
  if (n) {
    if (n.margem == null) out.push("Não sabe a margem: comece pelo preço."); else if (n.margem < 10) out.push(`Margem de ${n.margem}%: qualquer desconto vira prejuízo.`);
    if (n.preco === "chute") out.push("Define o preço no sentimento.");
    if (n.faturamento > 0 && n.meta > n.faturamento * 3) out.push(`A meta (${reais(n.meta)}) é ${Math.round(n.meta / n.faturamento)} vezes o que fatura hoje: alinhe o prazo.`);
    if (n.estoque === "sem") out.push("Ainda não tem estoque."); else if (n.estoque !== "proprio") out.push("Não envia do próprio estoque: confira o prazo de postagem.");
  }
  if (f) { if (!f.cnpj) out.push("Ainda não tem CNPJ."); if (f.certificado_a1 !== "tem") out.push("Sem certificado A1 válido: a nota fiscal pode travar o envio."); }
  return out;
}
/** o contexto do cliente em linhas prontas: [assunto, texto]. Substitui o repasse do CS ao consultor. */
export function resumo(r: Respostas): [string, string][] {
  const n = lerNumeros(r), f = lerFiscal(r), o = lerObjetivo(r), nome = <T extends object>(m: T, k: unknown) => (uma(m, k) ? String(m[k]) : null), out: [string, string][] = [];
  if (o) out.push(["Sucesso para ele", o]);
  const neg = [nome(MOMENTOS_JOGO, r.momento), nome(MODELOS, r.modelo), nome(BASES, r.base), nome(ESTRUTURAS, r.estrutura), r.canais?.length ? `Canais: ${r.canais.join(", ")}` : null, r.nicho && r.uf ? `${r.nicho}, envia de ${r.uf}` : null].filter(Boolean);
  if (neg.length) out.push(["Negócio", `${neg.join(". ")}.`]);
  if (n) out.push(["Números", `Fatura ${reais(n.faturamento)} por mês e quer chegar a ${reais(n.meta)}. Vai medir por: ${INDICADORES[n.indicador].toLowerCase()}. Margem: ${n.margem == null ? "não sabe" : `${n.margem}%`}. Preço: ${PRECOS[n.preco].toLowerCase()}. Estoque: ${ESTOQUES[n.estoque].toLowerCase()}. Anúncios pagos: ${n.ads ? `${reais(n.ads)} por mês` : "não investe"}. ERP: ${n.erp || "não usa"}.`]);
  if (f) out.push(["Empresa", `${f.cnpj ? `CNPJ ${f.cnpj}` : "Sem CNPJ"}${f.regime ? `, ${REGIMES[f.regime]}` : ""}. Certificado A1: ${CERTIFICADOS[f.certificado_a1].toLowerCase()}. Decide: ${f.decisor}. Paga: ${f.quem_paga}.`]);
  const rs = riscos(r);
  if (rs.length) out.push(["Atenção", rs.join(" ")]);
  if (uma(ESTILOS, r.estilo)) out.push(["Como conduzir", DICA_ESTILO[r.estilo]]);
  return out;
}
/**
 * O cobrador: o cliente respondeu no WhatsApp e ainda tem pendência. O sistema responde só com o que está aqui; o resto vai para uma pessoa.
 * (Mesma ideia do agente autônomo do Litoral Reservas: responde sozinho dentro das guardas e "chamar a equipe" é a saída de emergência.)
 */
export const promptCobrador = (o: { nome: string; falta: string[]; link: string; consultor: string | null; acessos: string[] }) => `Você é o assistente de onboarding da Place2u no WhatsApp. ${o.nome} comprou a consultoria de marketplace e ainda não teve o primeiro encontro${o.consultor ? ` com ${o.consultor}` : ""}. O seu único trabalho é ajudar esta pessoa a concluir o que falta, para que ela mesma marque o encontro sem depender de ninguém da equipe.

O que falta, em ordem:
${o.falta.map((f) => `- ${f}`).join("\n")}

Tudo é feito no painel do cliente: ${o.link}
${o.acessos.length ? `\nComo dar acesso à conta, sempre por convite e nunca por senha:\n${o.acessos.map((a) => `- ${a}`).join("\n")}\n` : ""}
Como responder: uma mensagem curta de WhatsApp, em português do Brasil, em tom humano e direto, sem markdown. Responda a dúvida e termine com o próximo passo e o link do painel. Use só as informações acima: não invente prazos, preços, promessas de resultado nem passos que não estão aqui. Nunca peça senha; se a pessoa mandar uma, diga para não enviar e usar o convite.

Se a mensagem não for sobre concluir o onboarding (reclamação, cancelamento, pagamento, problema na conta do marketplace, pedido para falar com uma pessoa) ou se você não conseguir responder com o que está acima, responda apenas com uma linha começando por "PESSOA:" e o motivo em poucas palavras.`;
export const lerCobrador = (t: string): { pessoa: string } | { resposta: string } => { const m = /^\s*PESSOA:\s*(.*)/i.exec(t); return m || !t.trim() ? { pessoa: (m?.[1] ?? "").trim().slice(0, 200) || "Não soube responder" } : { resposta: t.trim().slice(0, 1200) }; };
/** respostas automáticas por conversa, por dia: passou disso, é conversa para gente */
export const COBRADOR_POR_DIA = 6;

/** dias depois da compra em que o sistema lembra o cliente do que falta; passado o último prazo, uma pessoa é chamada */
export const MARCOS = [1, 2, 4] as const, DIAS_PARA_PESSOA = 6;
/** o lembrete que vale hoje. Depois de 7 dias não manda mais: quem estava parado antes de a régua existir não recebe nada. */
export const marcoDe = (dias: number) => (dias > 7 ? null : [...MARCOS].reverse().find((m) => dias >= m) ?? null);
export const OBJETIVO_MIN = 10;
export const lerObjetivo = (v: unknown) => { const t = texto((v as { objetivo?: unknown } | null)?.objetivo, 600); return t.length >= OBJETIVO_MIN ? t : null; };
const uma = <T extends object>(o: T, v: unknown): v is keyof T => typeof v === "string" && Object.hasOwn(o, v);
/** a resposta de uma pergunta, conferida; null = não serve */
export function lerResposta(t: Pergunta, v: unknown): Respostas | null {
  const x = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  switch (t) {
    case "avatar": return AVATARES.some((a) => a.id === x.avatar) ? { avatar: x.avatar as AvatarId } : null;
    case "base": return uma(BASES, x.base) ? { base: x.base } : null;
    case "momento": return uma(MOMENTOS_JOGO, x.momento) ? { momento: x.momento } : null;
    case "modelo": return uma(MODELOS, x.modelo) ? { modelo: x.modelo } : null;
    case "estrutura": return uma(ESTRUTURAS, x.estrutura) ? { estrutura: x.estrutura } : null;
    case "estilo": return uma(ESTILOS, x.estilo) ? { estilo: x.estilo } : null;
    case "canais": { const c = [...new Set(Array.isArray(x.canais) ? x.canais : [])].filter((k) => (CANAIS_JOGO as readonly unknown[]).includes(k)); return c.length ? { canais: c as Personagem["canais"] } : null; }
    case "negocio": { const nicho = texto(x.nicho, 60); return (UFS as readonly unknown[]).includes(x.uf) && nicho ? { uf: x.uf as string, nicho } : null; }
  }
}
export const respondida = (t: Pergunta, r: Respostas) => lerResposta(t, r) !== null;

/** os passos que este cliente precisa cumprir: quem já teve encontro só responde as perguntas */
export const passosDaEntrada = (passos: Passo[], jaEncontrou: boolean, tipo: Exclude<Para, "todos">) => passos.filter((p) => p.ativo && p.onde === "entrada" && (p.para === "todos" || p.para === tipo) && (!jaEncontrou || ehPergunta(p.tipo)));
export const cumprido = (p: Passo, r: Respostas, feitos: string[]) => (ehPergunta(p.tipo) ? respondida(p.tipo, r) : ehDado(p.tipo) ? !!lerDado(p.tipo, r) : feitos.includes(p.id));
export function etapaDe(o: { aplica: boolean; concluida: boolean; encontros: number; liberado: boolean }): Etapa {
  if (!o.aplica) return "livre";
  if (!o.concluida) return "perfil";
  return o.encontros > 0 || o.liberado ? "livre" : "encontro";
}

export interface PessoaBase { id: string; nome: string; cargo: string | null; foto_url: string | null; apresentacao: string | null }
export interface Apresentado { papel: string; ajuda: string; link: string | null; consultor: boolean; pessoas: { nome: string; foto_url: string | null; cargo: string | null; apresentacao: string | null }[] }
const nomeCurto = (n: string) => { const p = n.trim().split(/\s+/); return p.length > 1 ? `${p[0]} ${p.at(-1)}` : p[0] ?? ""; };
export const apresentar = (e: PessoaBase) => ({ nome: nomeCurto(e.nome), foto_url: e.foto_url, cargo: e.cargo, apresentacao: e.apresentacao });
/** troca "o consultor", "o cargo" e "a pessoa" por gente de verdade. Sem ninguém no cargo, a linha some; sem consultor, ela fica esperando. */
export function resolverPessoas(contatos: Contato[], equipe: PessoaBase[], consultor: PessoaBase | null): Apresentado[] {
  return contatos.flatMap((c) => {
    const gente = c.quem === "consultor" ? (consultor ? [consultor] : []) : equipe.filter((e) => (c.quem === "cargo" ? e.cargo === c.cargo : e.id === c.pessoa_id)).slice(0, 4);
    return gente.length || c.quem === "consultor" ? [{ papel: c.papel || c.cargo || gente[0]?.cargo || "", ajuda: c.ajuda, link: c.link, consultor: c.quem === "consultor", pessoas: gente.map(apresentar) }] : [];
  });
}

// ── o painel do CS
export const DIFICULDADES = { tempo: "Ainda não teve tempo", passo: "Não entendeu um passo", acesso: "Não conseguiu abrir o link", pessoa: "Quer falar com alguém antes", consultor: "Está esperando o consultor", insatisfeito: "Está insatisfeito", sem_resposta: "Não respondeu", outro: "Outro motivo", pediu_ajuda: "Pediu ajuda pelo painel" } as const;
export type Dificuldade = keyof typeof DIFICULDADES;
/** horas sem terminar a entrada até o CS ser avisado (o manual pede o cliente recebido nas primeiras 24 horas) */
export const HORAS_PARA_CHAMAR = 24;
export type SituacaoCS = "nao_comecou" | "parado" | "andando" | "liberar" | "agendar" | "sem_contrato" | "marcado" | "pronto";
export const SITUACAO_CS: Record<SituacaoCS, string> = { nao_comecou: "Não começou", parado: "Parou no meio", andando: "Fazendo agora", liberar: "Concluiu, falta a conta pronta", agendar: "Concluiu, falta agendar", sem_contrato: "Concluiu, falta o consultor", marcado: "Encontro marcado", pronto: "Já teve o primeiro encontro" };
export function situacaoCS(o: { etapa: Etapa; feitos: number; horas_parado: number; tem_contrato: boolean; agenda_aberta: boolean; proximo: string | null; encontros: number }): SituacaoCS {
  if (o.etapa === "perfil") return !o.feitos ? "nao_comecou" : o.horas_parado >= HORAS_PARA_CHAMAR ? "parado" : "andando";
  if (o.encontros > 0) return "pronto";
  return !o.tem_contrato ? "sem_contrato" : o.proximo ? "marcado" : o.agenda_aberta ? "agendar" : "liberar";
}
/** cenário de entrada do Manual do CSM, pelo que ele respondeu. É uma sugestão: o bônus de cadastro o CS confere no contrato. */
export function cenario(momento: string | undefined): { nome: string; acao: string } | null {
  if (momento === "zero") return { nome: "Começando do zero", acao: "Ajudar a criar a conta, a parte fiscal e os primeiros cadastros antes do consultor. Tem bônus de cadastro? Envie a planilha e peça as fotos." };
  if (momento === "comecando") return { nome: "Conta com poucas vendas", acao: "Conferir CNPJ, parte fiscal e produtos ativos. Sem produto ativo, combine o prazo do cadastro antes do consultor." };
  return momento === "vende" ? { nome: "Conta que já vende", acao: "Pegar o acesso pela conta de colaborador, alinhar as metas e liberar para o consultor." } : null;
}

/** O mesmo telefone? O WhatsApp às vezes tira o 9 do celular e põe o 55: compara o DDD e os 8 últimos números. */
export function mesmoTelefone(a: string | null | undefined, b: string | null | undefined): boolean {
  const n = (x: string | null | undefined) => { let d = String(x ?? "").replace(/\D/g, ""); if (d.length >= 12 && d.startsWith("55")) d = d.slice(2); return d.length >= 10 ? { ddd: d.slice(0, 2), fim: d.slice(-8) } : null; };
  const x = n(a), y = n(b);
  return !!x && !!y && x.ddd === y.ddd && x.fim === y.fim;
}
/** "não", "pare", "sair": o cliente não quer o link por aqui */
export const recusou = (texto: string) => /^\s*(n[aã]o|nao quero|pare|parar|sair|cancelar|n)\b/i.test(texto.normalize("NFC"));
