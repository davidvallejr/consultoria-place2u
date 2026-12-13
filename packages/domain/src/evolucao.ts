/**
 * A evolução do seller: de quem vende a empresário do e-commerce. Doze competências técnicas (duas por pilar do negócio)
 * e dez comportamentos. O que dá para medir sai do que ele fez; dominar uma técnica e os comportamentos que só gente
 * enxerga dependem de alguém da equipe confirmar, com o motivo por escrito. Faturamento não entra. Funções puras.
 */
export type PilarId = "armadura" | "lanterna" | "bussola" | "botas" | "escudo" | "capa";
export interface Tecnica { id: string; nome: string; pilar: PilarId; porque: string; ajudar: string; frentes?: string[]; treinos?: string[] }

/** `treinos` manda; sem ele, vale a frente da missão */
export const TECNICAS: readonly Tecnica[] = [
  { id: "conta", nome: "Conta segura", pilar: "armadura", frentes: ["Conta"], porque: "Uma conta parada para o negócio inteiro.", ajudar: "Abra a conta com ele e peça que mostre quem tem acesso e o que está pendente." },
  { id: "rotina", nome: "Rotina de gestão", pilar: "armadura", frentes: ["Gestão"], porque: "Com rotina, a empresa anda sem depender da memória de ninguém.", ajudar: "Monte a semana dele em três horários fixos e confira na próxima reunião se foram cumpridos." },
  { id: "fotos", nome: "Foto que vende", pilar: "lanterna", treinos: ["fotos-ml", "capa-shopee", "enviar-fotos-produtos", "estudar-fotos-que-vendem", "aprovar-padrao-identidade-visual"], porque: "É a foto que decide se o comprador entra no anúncio.", ajudar: "Compare a capa dele com três concorrentes na busca e deixe que ele diga o que mudaria." },
  { id: "cadastro", nome: "Anúncio bem feito", pilar: "lanterna", frentes: ["Anúncios"], porque: "Título e ficha certos trazem quem já quer comprar.", ajudar: "Façam um anúncio juntos do começo ao fim. O segundo ele faz enquanto você olha." },
  { id: "margem", nome: "Preço com margem", pilar: "bussola", frentes: ["Preço & Margem"], porque: "Vender muito sem margem só aumenta o prejuízo.", ajudar: "Escolha o produto que mais vende e faça a conta com ele na calculadora do painel." },
  { id: "promocao", nome: "Promoção com critério", pilar: "bussola", frentes: ["Promoções"], porque: "Desconto bom é o que deixa lucro.", ajudar: "Antes de entrar na campanha, peça que ele teste o desconto e diga quanto sobra." },
  { id: "estoque", nome: "Estoque sem furo", pilar: "botas", treinos: ["estoque", "manter-estoque-curva-a", "repor-estoque-full", "informar-controle-estoque", "informar-normalizacao-estoque-integracao", "aprovar-entrada-full"], porque: "Produto que falta perde venda e posição.", ajudar: "Pegue os cinco mais vendidos e calcule com ele o dia de repor cada um." },
  { id: "envio", nome: "Envio no prazo", pilar: "botas", frentes: ["Logística"], treinos: ["enviar-pedidos-no-prazo"], porque: "Prazo cumprido protege a reputação e traz recompra.", ajudar: "Peça que ele descreva o caminho de um pedido, da venda à postagem, e ache onde ele para." },
  { id: "atendimento", nome: "Atendimento que resolve", pilar: "escudo", treinos: ["perguntas", "reclamacoes", "v-eletronicos-faq"], porque: "Resposta rápida fecha venda e evita reclamação.", ajudar: "Leiam juntos as últimas dez perguntas e escrevam a resposta pronta das três que se repetem." },
  { id: "reputacao", nome: "Reputação protegida", pilar: "escudo", frentes: ["Reputação & Atendimento"], porque: "A reputação decide quem o canal mostra primeiro.", ajudar: "Mostre o termômetro dele e peça que explique o que mais pesou no mês." },
  { id: "ads", nome: "Anúncio pago com limite", pilar: "capa", frentes: ["Marketing & Ads"], porque: "Anúncio pago só ajuda quando se sabe até onde dá para pagar.", ajudar: "Defina com ele o limite por venda antes de aumentar o investimento." },
  { id: "estrategia", nome: "Estratégia e metas", pilar: "capa", frentes: ["Estratégia"], porque: "Empresário decide para onde vai antes de correr.", ajudar: "Peça uma meta só para o mês e o que ele vai deixar de fazer para chegar nela." },
];
export const tecnicaDe = (treino: string | null | undefined, frente: string | null | undefined): Tecnica =>
  TECNICAS.find((t) => treino && t.treinos?.includes(treino)) ?? TECNICAS.find((t) => t.frentes?.includes(frente ?? "")) ?? TECNICAS[1]!;

/** medidos pelo que ele faz (`passos` = quanto precisa para cada nível) ou, sem `medida`, reconhecidos pela equipe */
export type Medida = "semanas_seguidas" | "no_prazo" | "reunioes" | "opinioes" | "aulas" | "iniciativas";
export interface Comportamento { id: string; nome: string; amuleto: string; porque: string; ajudar: string; medida?: Medida; unidade?: [string, string]; passos: [number, number, number] }
export const COMPORTAMENTOS: readonly Comportamento[] = [
  { id: "constancia", nome: "Constância", amuleto: "Chama", medida: "semanas_seguidas", unidade: ["semana seguida com a sua resposta", "semanas seguidas com a sua resposta"], passos: [1, 4, 8], porque: "Negócio cresce com quem aparece toda semana, inclusive nas difíceis.", ajudar: "Combine um dia fixo para ele responder a semana e comente a resposta dele na reunião." },
  { id: "compromisso", nome: "Compromisso", amuleto: "Ampulheta", medida: "no_prazo", unidade: ["missão entregue no prazo", "missões entregues no prazo"], passos: [1, 5, 12], porque: "Fornecedor, equipe e comprador confiam em quem cumpre o que combinou.", ajudar: "Deixe que ele escolha a data. Prazo que ele mesmo deu é mais fácil de cumprir." },
  { id: "presenca", nome: "Presença", amuleto: "Âncora", medida: "reunioes", unidade: ["reunião feita", "reuniões feitas"], passos: [1, 3, 6], porque: "O dono que acompanha enxerga o problema antes de virar prejuízo.", ajudar: "Termine cada reunião com a próxima marcada e com uma decisão para ele trazer." },
  { id: "franqueza", nome: "Franqueza", amuleto: "Sino", medida: "opinioes", unidade: ["opinião enviada", "opiniões enviadas"], passos: [1, 5, 12], porque: "Quem fala cedo o que não está bom corrige mais barato.", ajudar: "Agradeça a nota baixa e diga o que vai mudar por causa dela." },
  { id: "aprendizado", nome: "Aprendizado", amuleto: "Luneta", medida: "aulas", unidade: ["aula concluída", "aulas concluídas"], passos: [1, 5, 12], porque: "O marketplace muda o tempo todo. Quem estuda muda antes.", ajudar: "Indique uma aula por vez e peça que ele conte o que aplicou." },
  { id: "iniciativa", nome: "Iniciativa", amuleto: "Faísca", medida: "iniciativas", unidade: ["missão começada por conta própria", "missões começadas por conta própria"], passos: [1, 5, 12], porque: "Empresário não espera ser cobrado para começar.", ajudar: "No lugar de mandar a tarefa, pergunte qual ele quer começar primeiro." },
  { id: "decisao", nome: "Decisão", amuleto: "Chave", passos: [1, 2, 3], porque: "Decidir com a informação que se tem faz a empresa andar.", ajudar: "Leve duas opções com o custo de cada uma e espere ele escolher." },
  { id: "foco", nome: "Foco", amuleto: "Flecha", passos: [1, 2, 3], porque: "Terminar uma frente rende mais do que abrir cinco.", ajudar: "Quando surgir ideia nova, anote e pergunte o que sai do plano para ela entrar." },
  { id: "resiliencia", nome: "Resiliência", amuleto: "Raiz", passos: [1, 2, 3], porque: "Queda de venda acontece com todos. A diferença está na resposta.", ajudar: "Num mês ruim, comece pelo que ele controla e escolha uma ação para a mesma semana." },
  { id: "delegacao", nome: "Delegação", amuleto: "Coroa", passos: [1, 2, 3], porque: "Sem delegar, o negócio para quando o dono para.", ajudar: "Escolha com ele uma tarefa repetida para passar adiante, com passo a passo escrito." },
];
export const HABILIDADES = [...TECNICAS.map((t) => t.id), ...COMPORTAMENTOS.map((c) => c.id)] as [string, ...string[]];
/** o que a equipe pode reconhecer: técnicas e os comportamentos que o sistema não mede */
export const reconhecivel = (id: string) => TECNICAS.some((t) => t.id === id) || COMPORTAMENTOS.some((c) => c.id === id && !c.medida);
export const nomeHabilidade = (id: string) => TECNICAS.find((t) => t.id === id)?.nome ?? COMPORTAMENTOS.find((c) => c.id === id)?.nome ?? id;
export const MOTIVO_MIN = 10;

export const NIVEL_TECNICA = ["Por aprender", "Aprendendo", "Praticando", "Domina"] as const;
export const NIVEL_COMPORTAMENTO = ["Por desenvolver", "Começou", "Firme", "Marca do dono"] as const;
export type Nivel = 0 | 1 | 2 | 3;
export interface Reconhecimento { id: string; habilidade: string; motivo: string; por: string; por_id: string | null; em: string }
export interface Habilidade { id: string; tipo: "tecnica" | "comportamento"; nome: string; pilar: PilarId | null; amuleto: string | null; porque: string; nivel: Nivel; nivel_nome: string; feito: number; total: number; proximo: string | null; reconhecimentos: Reconhecimento[]; reconhece: boolean }

const n1 = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;
export function lerTecnica(t: Tecnica, m: { feitas: number; total: number }, recs: Reconhecimento[]): Habilidade {
  const r = recs.filter((x) => x.habilidade === t.id), metade = Math.ceil(m.total / 2), falta = m.total - m.feitas;
  // sem missão na trilha, só a equipe pode dizer que ele sabe; com missão, dominar pede as duas coisas
  const nivel = (!m.total ? Math.min(3, r.length) : falta <= 0 && r.length ? 3 : m.feitas && m.feitas >= metade ? 2 : m.feitas || r.length ? 1 : 0) as Nivel;
  const missoes = (n: number) => n1(n, "missão", "missões");
  const proximo = nivel === 3 ? null : !m.total ? "Nenhuma missão dela na trilha agora. Avança quando a sua equipe vê você fazendo." : !m.feitas ? "Conclua a primeira missão desta competência." : nivel === 1 ? `Mais ${missoes(metade - m.feitas)} para chegar a Praticando.`
    : falta > 0 ? `${falta === 1 ? "Falta" : "Faltam"} ${missoes(falta)} e a confirmação da equipe.` : "Mostre na reunião que você faz sem ajuda. Quem confirma é a sua equipe.";
  return { id: t.id, tipo: "tecnica", nome: t.nome, pilar: t.pilar, amuleto: null, porque: t.porque, nivel, nivel_nome: NIVEL_TECNICA[nivel], feito: m.feitas, total: m.total, proximo, reconhecimentos: r, reconhece: true };
}
export function lerComportamento(c: Comportamento, valor: number, recs: Reconhecimento[]): Habilidade {
  const r = recs.filter((x) => x.habilidade === c.id), v = c.medida ? valor : r.length, nivel = c.passos.filter((p) => v >= p).length as Nivel, alvo = c.passos[Math.min(2, nivel)]!;
  const proximo = nivel === 3 ? null : c.medida ? `${v} de ${alvo} ${alvo === 1 ? c.unidade![0] : c.unidade![1]}.` : r.length ? `Reconhecido ${r.length === 1 ? "uma vez" : `${r.length} vezes`}. Avança quando a equipe vê de novo.` : "Avança quando a sua equipe vê você agindo assim.";
  return { id: c.id, tipo: "comportamento", nome: c.nome, pilar: null, amuleto: c.amuleto, porque: c.porque, nivel, nivel_nome: NIVEL_COMPORTAMENTO[nivel], feito: Math.min(v, alvo), total: alvo, proximo, reconhecimentos: r, reconhece: !c.medida };
}

// ── os estágios do seller: cada um pede competência, não pontos
interface Pede { tecnicas?: number; praticando?: number; dominadas?: number; comportamentos?: number; firmes?: number }
export const ESTAGIOS: readonly { nome: string; ela: string; texto: string; pede: Pede }[] = [
  { nome: "Vendedor iniciante", ela: "Vendedora iniciante", texto: "Está montando a base para vender.", pede: {} },
  { nome: "Vendedor em operação", ela: "Vendedora em operação", texto: "A conta funciona e os pedidos têm caminho certo.", pede: { tecnicas: 3, comportamentos: 1 } },
  { nome: "Operador de marketplace", ela: "Operadora de marketplace", texto: "Conhece as alavancas e trabalha com método.", pede: { tecnicas: 6, praticando: 3, comportamentos: 3 } },
  { nome: "Gestor de e-commerce", ela: "Gestora de e-commerce", texto: "Decide por margem, estoque e meta.", pede: { praticando: 6, dominadas: 2, comportamentos: 5, firmes: 2 } },
  { nome: "Empresário do e-commerce", ela: "Empresária do e-commerce", texto: "Comanda uma empresa que anda sem depender só do dono.", pede: { praticando: 8, dominadas: 5, comportamentos: 7, firmes: 4 } },
];
const PEDIDO: Record<keyof Pede, [string, string]> = {
  tecnicas: ["competência técnica iniciada", "competências técnicas iniciadas"], praticando: ["competência técnica em prática", "competências técnicas em prática"], dominadas: ["competência técnica dominada", "competências técnicas dominadas"],
  comportamentos: ["comportamento de empresário iniciado", "comportamentos de empresário iniciados"], firmes: ["comportamento de empresário firme", "comportamentos de empresário firmes"],
};
export interface Requisito { texto: string; feito: number; total: number; ok: boolean }
/** em que estágio ele está (1 a 5) e o que falta para o próximo */
export function lerEstagio(hs: Habilidade[]) {
  const n = (tipo: Habilidade["tipo"], nivel: number) => hs.filter((h) => h.tipo === tipo && h.nivel >= nivel).length;
  const tem: Required<Pede> = { tecnicas: n("tecnica", 1), praticando: n("tecnica", 2), dominadas: n("tecnica", 3), comportamentos: n("comportamento", 1), firmes: n("comportamento", 2) };
  const req = (p: Pede): Requisito[] => (Object.entries(p) as [keyof Pede, number][]).map(([k, t]) => ({ texto: PEDIDO[k][t === 1 ? 0 : 1], feito: Math.min(tem[k], t), total: t, ok: tem[k] >= t }));
  let i = 0; while (i < ESTAGIOS.length - 1 && req(ESTAGIOS[i + 1]!.pede).every((r) => r.ok)) i++;
  return { estagio: i + 1, falta: ESTAGIOS[i + 1] ? req(ESTAGIOS[i + 1]!.pede) : [] };
}
export const nomeEstagio = (estagio: number, ela?: boolean) => { const e = ESTAGIOS[Math.max(1, Math.min(ESTAGIOS.length, estagio)) - 1]!; return ela ? e.ela : e.nome; };

/** o que a equipe deve desenvolver agora: uma técnica (a da próxima missão) e um comportamento (o que ele escolheu ou o mais atrás) */
export function desenvolverAgora(hs: Habilidade[], o: { treinando: string | null; tecnica_da_vez: string | null }) {
  const t = hs.filter((h) => h.tipo === "tecnica"), c = hs.filter((h) => h.tipo === "comportamento"), escolhida = hs.find((h) => h.id === o.treinando && h.nivel < 3);
  const pronta = t.find((h) => h.total > 0 && h.feito >= h.total && h.nivel < 3); // fez tudo: falta só alguém confirmar
  const tecnica = (escolhida?.tipo === "tecnica" ? escolhida : null) ?? pronta ?? t.find((h) => h.id === o.tecnica_da_vez && h.nivel < 3) ?? t.filter((h) => h.total > 0 && h.nivel < 3).sort((a, b) => a.nivel - b.nivel)[0] ?? null;
  const comportamento = (escolhida?.tipo === "comportamento" ? escolhida : null) ?? c.filter((h) => h.nivel < 3).sort((a, b) => a.nivel - b.nivel)[0] ?? null;
  const ajuda = (id: string) => [...TECNICAS, ...COMPORTAMENTOS].find((x) => x.id === id)!.ajudar;
  return [tecnica, comportamento].filter((h): h is Habilidade => !!h).map((h) => ({ id: h.id, nome: h.nome, tipo: h.tipo, nivel_nome: h.nivel_nome, ajudar: h === pronta ? "Já fez todas as missões. Peça que faça uma vez na sua frente, sem ajuda, e confirme o domínio." : ajuda(h.id), escolhida: h === escolhida }));
}
