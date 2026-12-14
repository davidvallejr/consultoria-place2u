/**
 * A entrada do cliente é a primeira fase do jogo: um passo por vez, do avatar a como a consultoria funciona. O conteúdo segue o
 * Manual do CSM (o que o CS explicava no primeiro contato e no kickoff); sem terminar, ele não marca encontro nem abre o painel. A lista de passos é editável na tela
 * "Onboarding do cliente" (config.onboarding); aqui ficam o padrão da casa, o que é obrigatório e a ordem das liberações:
 *   perfil   → só a entrada aparece, e o primeiro encontro ainda não pode ser marcado;
 *   encontro → agenda, trilha e tarefas abertas; plano, aulas, cursos e biblioteca esperam o primeiro encontro;
 *   livre    → tudo aberto.
 */
import { AVATARES, CANAIS_JOGO, ESTILOS, ESTRUTURAS, MODELOS, MOMENTOS_JOGO, type AvatarId, type Personagem } from "./jogo.ts";
import { UFS } from "./fechamento.ts";

export type Etapa = "perfil" | "encontro" | "livre";
/** as perguntas que montam a trilha: não saem da entrada, só mudam de texto, ícone e ordem */
export const PERFIL = ["avatar", "momento", "canais", "modelo", "estrutura", "estilo", "negocio"] as const;
export type Pergunta = (typeof PERFIL)[number];
export const TIPOS = [...PERFIL, "objetivo", "consultor", "equipe", "informacao"] as const;
export type Tipo = (typeof TIPOS)[number];
export const ehPergunta = (t: string): t is Pergunta => (PERFIL as readonly string[]).includes(t);
export const TIPO_NOME: Record<Tipo, string> = { avatar: "Escolha do avatar", momento: "Pergunta: momento", canais: "Pergunta: canais", modelo: "Pergunta: negócio", estrutura: "Pergunta: equipe dele", estilo: "Pergunta: ritmo", negocio: "Pergunta: estado e nicho", objetivo: "Pergunta: o que é dar certo", consultor: "Apresentação do consultor", equipe: "Quem ajuda em quê", informacao: "Explicação" };

export const ONDE = { entrada: "Na entrada, antes de abrir o painel", preparo: "No painel, até o primeiro encontro", depois: "No painel, depois do primeiro encontro" } as const;
export type Onde = keyof typeof ONDE;
/** explicação só para quem contratou um tipo */
export const PARA = { todos: "Todos os clientes", consultoria: "Só consultoria", assessoria: "Só assessoria" } as const;
export type Para = keyof typeof PARA;
/** nomes dos desenhos (lucide) que a tela oferece */
export const ICONES = ["UserRound", "Users", "HeartHandshake", "Handshake", "MessageCircle", "Phone", "Headphones", "CircleHelp", "LifeBuoy", "CalendarDays", "Clock", "Video", "BookOpen", "GraduationCap", "Map", "Route", "Flag", "Target", "Trophy", "Star", "Rocket", "Sparkles", "Lightbulb", "Compass", "Store", "ShoppingBag", "ShoppingCart", "Package", "Truck", "Tag", "Megaphone", "TrendingUp", "Wallet", "Receipt", "FileText", "ListChecks", "ClipboardCheck", "Key", "ShieldCheck", "Lock", "Bell", "Camera", "Gift", "Home"] as const;
export type Icone = (typeof ICONES)[number];

/** a pergunta no fim da explicação: ele só segue quando acerta, e pode tentar quantas vezes quiser */
export interface Conferir { pergunta: string; opcoes: string[]; certa: number; porque: string }
export interface Item { icone: Icone; titulo: string; texto: string }
/** quem aparece na apresentação: o consultor do cliente, todos de um cargo ou alguém escolhido */
export interface Contato { quem: "consultor" | "cargo" | "pessoa"; cargo: string | null; pessoa_id: string | null; papel: string; ajuda: string; link: string | null }
export interface Passo { id: string; tipo: Tipo; icone: Icone; titulo: string; texto: string; itens: Item[]; video: string | null; link: { rotulo: string; url: string } | null; pessoas: Contato[]; conferir: Conferir | null; para: Para; onde: Onde; ativo: boolean }

const passo = (id: string, tipo: Tipo, icone: Icone, titulo: string, texto: string, mais: Partial<Passo> = {}): Passo => ({ id, tipo, icone, titulo, texto, itens: [], video: null, link: null, pessoas: [], conferir: null, para: "todos", onde: "entrada", ativo: true, ...mais });
const item = (icone: Icone, titulo: string, texto: string): Item => ({ icone, titulo, texto });
const conferir = (pergunta: string, opcoes: string[], certa: number, porque: string): Conferir => ({ pergunta, opcoes, certa, porque });
const cargo = (cargo: string, papel: string, ajuda: string): Contato => ({ quem: "cargo", cargo, pessoa_id: null, papel, ajuda, link: null });

export const PADRAO: Passo[] = [
  passo("avatar", "avatar", "UserRound", "Sua evolução começa aqui", "Escolha quem vai representar você, de vendedor a empresário do e-commerce. Dá para trocar depois."),
  passo("momento", "momento", "Flag", "Em que ponto você está?", "A sua trilha começa daqui."),
  passo("canais", "canais", "Store", "Onde você vende ou quer vender?", "Pode marcar mais de um."),
  passo("modelo", "modelo", "Package", "Como é o seu negócio?", "As missões mudam conforme o que você vende."),
  passo("estrutura", "estrutura", "Users", "Quem trabalha com você?", "Assim o plano cabe no seu dia."),
  passo("estilo", "estilo", "Compass", "Como você prefere avançar?", "O seu consultor conduz os encontros do seu jeito."),
  passo("negocio", "negocio", "Truck", "De onde você envia e o que vende?", "Serve para prazo de entrega, regras do seu estado e exemplos do seu ramo."),
  passo("objetivo", "objetivo", "Target", "O que precisa acontecer para você dizer que deu certo?", "Escreva com as suas palavras. O seu consultor lê antes do primeiro encontro."),
  passo("consultoria", "informacao", "Video", "Como funciona a consultoria", "Você executa na sua conta e a gente conduz ao seu lado.", { para: "consultoria", itens: [
    item("Video", "Encontros ao vivo", "Online, com um especialista, direto na sua conta. Ficam gravados para você rever."),
    item("TrendingUp", "Diagnóstico", "Olhamos produtos, margem, estoque, concorrência e os números da conta."),
    item("ListChecks", "Plano de ação", "Cada encontro termina com tarefas e prazos, dentro deste painel."),
    item("MessageCircle", "Entre os encontros", "Você faz as tarefas e tira dúvidas com a equipe."),
  ], conferir: conferir("Na consultoria, quem faz as tarefas na sua conta?", ["Eu e minha equipe, com a orientação do consultor", "A Place2u faz tudo sozinha"], 0, "Na consultoria você aprende fazendo. O consultor mostra o caminho e acompanha, e o método fica com você.") }),
  passo("assessoria", "informacao", "Rocket", "Como funciona a assessoria", "A gente executa o que está no seu contrato e você cuida do que só você pode fazer.", { para: "assessoria", itens: [
    item("TrendingUp", "A gente cuida", "Da estratégia e da execução dos serviços que você contratou."),
    item("Package", "Você cuida", "Do envio dos pedidos e da reposição do estoque."),
    item("CalendarDays", "Reunião de acompanhamento", "Mostramos o que foi feito, o que mudou e o que vem agora."),
  ], conferir: conferir("O que continua com você na assessoria?", ["O envio dos pedidos e o estoque", "Nada, a Place2u faz tudo"], 0, "Sem estoque e envio em dia, a conta perde posição. É a sua parte no resultado.") }),
  passo("parceria", "informacao", "Handshake", "O que faz dar certo", "Resultado em marketplace se constrói aos poucos, com as duas partes fazendo a sua.", { itens: [
    item("Package", "Estoque abastecido", "Principalmente dos produtos que mais vendem. Faltou estoque, o anúncio perde força."),
    item("ShieldCheck", "Conta sem penalidade", "Envie no prazo e responda os clientes. A reputação segura as vendas."),
    item("Clock", "Presença", "Precisa remarcar? Avise com pelo menos 24 horas."),
    item("MessageCircle", "Conversa aberta", "Algo não está claro ou não está funcionando? Conte cedo, para ajustar a rota."),
  ], conferir: conferir("O que mais derruba um anúncio que já vende?", ["Ficar sem estoque", "Trocar a cor da embalagem"], 0, "Anúncio sem estoque para de vender e perde posição. Voltar custa tempo e dinheiro.") }),
  passo("conta", "informacao", "ClipboardCheck", "Sua conta pronta para vender", "Antes do primeiro encontro a equipe confere estes pontos com você.", { itens: [
    item("FileText", "CNPJ e parte fiscal", "Conta no CNPJ e configuração fiscal feita. Sem nota, o envio atrasa e a conta é punida."),
    item("Package", "Produtos", "Anúncios ativos ou uma lista do que vai cadastrar, com fotos."),
    item("Key", "Acesso da equipe", "Você convida a nossa equipe como colaboradora da conta. Senha nunca é pedida por mensagem."),
  ], conferir: conferir("Como a equipe entra na sua conta?", ["Mando a senha por mensagem", "Convido como colaboradora da conta"], 1, "O convite deixa você no controle: dá para ver o que cada um fez e tirar o acesso quando quiser.") }),
  passo("sistema", "informacao", "Map", "Como o seu painel funciona", "Tudo o que combinamos fica aqui, sempre no mesmo endereço.", { itens: [
    item("Route", "Trilha", "Suas missões, na ordem certa. Uma etapa termina, a próxima abre."),
    item("CalendarDays", "Reuniões", "Marque, remarque e entre na sala por aqui."),
    item("ListChecks", "Plano de ação", "O que ficou combinado, com prazo e responsável."),
    item("BookOpen", "Aulas", "Cursos e biblioteca, no seu ritmo, depois do primeiro encontro."),
  ], conferir: conferir("Onde fica o que combinamos no encontro?", ["No plano de ação, aqui no painel", "Só na conversa do WhatsApp"], 0, "O plano tem prazo, passo a passo e quem faz. É por ele que a gente acompanha a sua evolução.") }),
  passo("equipe", "equipe", "Headphones", "Com quem falar sobre cada assunto", "Fale com a pessoa certa e a resposta chega mais rápido.", { pessoas: [
    { quem: "consultor", cargo: null, pessoa_id: null, papel: "Seu consultor", ajuda: "Plano, estratégia e dúvidas das suas missões.", link: null },
    cargo("Sucesso do cliente", "Sucesso do cliente", "Acompanha a sua jornada inteira e faz a ponte com todo o time."),
    cargo("Financeiro", "Financeiro", "Parcelas, boletos e notas fiscais."),
  ] }),
  passo("consultor", "consultor", "HeartHandshake", "Quem caminha com você", "É esta pessoa que conduz os seus encontros e monta o seu plano. Conclua e escolha o horário do primeiro."),
  passo("preparo", "informacao", "ClipboardCheck", "Chegue pronto ao primeiro encontro", "Com isto em mãos, o encontro já sai com decisões.", { onde: "preparo", itens: [
    item("Key", "Acesso à conta", "Confira se você entra na conta do marketplace."),
    item("Package", "Produtos principais", "Separe de 3 a 5 produtos, com custo e preço de venda."),
    item("Target", "Uma meta", "Pense no que precisa mudar primeiro no seu negócio."),
  ] }),
  passo("ritmo", "informacao", "Rocket", "Como tirar mais do seu painel", "Um pouco por semana rende mais que tudo de uma vez.", { onde: "depois", itens: [
    item("ListChecks", "Comece pelo plano", "Faça primeiro a tarefa com a data mais próxima."),
    item("BookOpen", "Aula certa na hora certa", "Assista às aulas das missões que estão abertas."),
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
      onde: tipo !== "informacao" ? "entrada" : x.onde in ONDE ? (x.onde as Onde) : "entrada", ativo: perg || x.ativo !== false });
  }
  if (!out.length) return structuredClone(PADRAO);
  // pergunta que faltar volta no lugar dela: sem as sete não há trilha
  PERFIL.forEach((t, i) => { if (!unicos.has(t)) { const antes = out.findIndex((p) => p.tipo === PERFIL[i - 1]); out.splice(antes + 1, 0, structuredClone(PADRAO.find((p) => p.tipo === t)!)); } });
  return [...out.filter((p) => p.tipo === "avatar"), ...out.filter((p) => p.tipo !== "avatar")];
}

export type Respostas = Partial<Personagem> & { avatar?: AvatarId | null; objetivo?: string };
export const OBJETIVO_MIN = 10;
export const lerObjetivo = (v: unknown) => { const t = texto((v as { objetivo?: unknown } | null)?.objetivo, 600); return t.length >= OBJETIVO_MIN ? t : null; };
const uma = <T extends object>(o: T, v: unknown): v is keyof T => typeof v === "string" && Object.hasOwn(o, v);
/** a resposta de uma pergunta, conferida; null = não serve */
export function lerResposta(t: Pergunta, v: unknown): Respostas | null {
  const x = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  switch (t) {
    case "avatar": return AVATARES.some((a) => a.id === x.avatar) ? { avatar: x.avatar as AvatarId } : null;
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
export const cumprido = (p: Passo, r: Respostas, feitos: string[]) => (ehPergunta(p.tipo) ? respondida(p.tipo, r) : p.tipo === "objetivo" ? !!lerObjetivo(r) : feitos.includes(p.id));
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
export const DIFICULDADES = { tempo: "Ainda não teve tempo", passo: "Não entendeu um passo", acesso: "Não conseguiu abrir o link", pessoa: "Quer falar com alguém antes", sem_resposta: "Não respondeu", outro: "Outro motivo", pediu_ajuda: "Pediu ajuda pelo painel" } as const;
export type Dificuldade = keyof typeof DIFICULDADES;
/** horas sem terminar a entrada até o CS ser avisado (o manual pede o cliente recebido nas primeiras 24 horas) */
export const HORAS_PARA_CHAMAR = 24;
export type SituacaoCS = "nao_comecou" | "parado" | "andando" | "agendar" | "sem_contrato" | "marcado" | "pronto";
export const SITUACAO_CS: Record<SituacaoCS, string> = { nao_comecou: "Não começou", parado: "Parou no meio", andando: "Fazendo agora", agendar: "Concluiu, falta agendar", sem_contrato: "Concluiu, falta o consultor", marcado: "Encontro marcado", pronto: "Já teve o primeiro encontro" };
export function situacaoCS(o: { etapa: Etapa; feitos: number; horas_parado: number; tem_contrato: boolean; proximo: string | null; encontros: number }): SituacaoCS {
  if (o.etapa === "perfil") return !o.feitos ? "nao_comecou" : o.horas_parado >= HORAS_PARA_CHAMAR ? "parado" : "andando";
  if (o.encontros > 0) return "pronto";
  return !o.tem_contrato ? "sem_contrato" : o.proximo ? "marcado" : "agendar";
}
/** cenário de entrada do Manual do CSM, pelo que ele respondeu. É uma sugestão: o bônus de cadastro o CS confere no contrato. */
export function cenario(momento: string | undefined): { nome: string; acao: string } | null {
  if (momento === "zero") return { nome: "Começando do zero", acao: "Ajudar a criar a conta, a parte fiscal e os primeiros cadastros antes do consultor. Tem bônus de cadastro? Envie a planilha e peça as fotos." };
  if (momento === "comecando") return { nome: "Conta com poucas vendas", acao: "Conferir CNPJ, parte fiscal e produtos ativos. Sem produto ativo, combine o prazo do cadastro antes do consultor." };
  return momento === "vende" ? { nome: "Conta que já vende", acao: "Pegar o acesso pela conta de colaborador, alinhar as metas e liberar para o consultor." } : null;
}
