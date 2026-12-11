/**
 * Permissões por perfil: uma tabela só (perfil × área) que alimenta o menu, a tela Configurações › Permissões e as
 * travas da API. Níveis:
 *   gerir    vê e altera tudo da área (inclusive cadastro)
 *   ver      só consulta (a API recusa alteração)
 *   carteira só o que é da própria carteira de clientes
 *   proprio  só o que é da própria pessoa (as próprias notas, a própria agenda)
 * Sem nível = a área não aparece e a API recusa.
 * Diretoria vê tudo e ainda pode abrir o painel "como" qualquer pessoa (só leitura) para conferir o que falta.
 */
export type Perfil = "admin" | "head" | "especialista" | "financeiro" | "administrativo" | "marketing" | "closer" | "prestador" | "cliente";
export type Area = "agenda" | "clientes" | "contratos" | "cobrancas" | "whatsapp" | "equipe" | "desenvolvimento" | "prestadores" | "treinamentos" | "configuracoes";
export type Nivel = "gerir" | "ver" | "carteira" | "proprio";

export const PERFIS: { value: Perfil; label: string; foco: string }[] = [
  { value: "admin", label: "Diretoria", foco: "Vê tudo e abre o painel como qualquer pessoa para conferir o que falta." },
  { value: "head", label: "Head", foco: "Análise da equipe: gaps, desenvolvimento e problemas por carteira e por projeto." },
  { value: "especialista", label: "Consultor / analista", foco: "Os clientes da própria carteira." },
  { value: "financeiro", label: "Financeiro", foco: "Pagamentos, cobranças, problemas financeiros e plano de ação." },
  { value: "administrativo", label: "Administrativo", foco: "Prestadores, notas fiscais, contratos e novas contratações." },
  { value: "marketing", label: "Marketing", foco: "Gravações e conteúdo." },
  { value: "closer", label: "Closer", foco: "Só o gerador de cobranças da venda." },
  { value: "prestador", label: "Prestador PJ avulso", foco: "Só as próprias notas e pagamentos." },
];

export const AREAS: { id: Area; label: string }[] = [
  { id: "agenda", label: "Agenda e reuniões" },
  { id: "clientes", label: "Clientes: ficha, plano de ação e jornada" },
  { id: "contratos", label: "Contratos" },
  { id: "cobrancas", label: "Cobranças e pagamentos (PlacePay)" },
  { id: "whatsapp", label: "WhatsApp e automações" },
  { id: "equipe", label: "Parceiros e novos contratos" },
  { id: "desenvolvimento", label: "Acompanhamento de contratos e dinâmica" },
  { id: "prestadores", label: "Prestadores PJ e notas fiscais" },
  { id: "treinamentos", label: "Capacitação e aulas" },
  { id: "configuracoes", label: "Configurações e integrações" },
];

const TUDO = Object.fromEntries(AREAS.map((a) => [a.id, "gerir"])) as Record<Area, Nivel>;

export const MATRIZ: Record<Perfil, Partial<Record<Area, Nivel>>> = {
  admin: TUDO,
  head: { agenda: "gerir", clientes: "gerir", contratos: "ver", cobrancas: "ver", whatsapp: "gerir", equipe: "ver", desenvolvimento: "gerir", prestadores: "ver", treinamentos: "gerir" },
  especialista: { agenda: "carteira", clientes: "carteira", contratos: "carteira", cobrancas: "carteira", whatsapp: "carteira", treinamentos: "ver", prestadores: "proprio" },
  financeiro: { agenda: "ver", clientes: "ver", contratos: "ver", cobrancas: "gerir", prestadores: "gerir", treinamentos: "ver" },
  administrativo: { agenda: "ver", clientes: "gerir", contratos: "gerir", cobrancas: "ver", equipe: "gerir", prestadores: "gerir", treinamentos: "ver" },
  marketing: { agenda: "ver", treinamentos: "ver" },
  closer: { cobrancas: "proprio" },
  prestador: { prestadores: "proprio" },
  cliente: {},
};

export const NIVEL_TXT: Record<Nivel, string> = { gerir: "Vê e altera", ver: "Só vê", carteira: "Só a carteira", proprio: "Só o próprio" };

export const nivel = (perfil: string, area: Area): Nivel | null => MATRIZ[perfil as Perfil]?.[area] ?? null;
/** pode ao menos ver a área (qualquer nível) */
export const ve = (perfil: string, area: Area) => nivel(perfil, area) != null;
/** pode alterar tudo da área (cadastro, configuração, aprovar) */
export const gere = (perfil: string, area: Area) => nivel(perfil, area) === "gerir";
/** vê a área inteira (não só a própria carteira ou o próprio) */
export const veTudo = (perfil: string, area: Area) => { const n = nivel(perfil, area); return n === "gerir" || n === "ver"; };

/**
 * Trava da API para os perfis que nasceram com esta tabela (financeiro, administrativo, prestador): rota de área sem
 * nível → bloqueia; área "ver" → só leitura. Os perfis antigos seguem com as travas que já existem em cada rota.
 */
const ROTAS: [RegExp, Area][] = [
  [/^\/api\/(whatsapp|conversas|automacoes|atendimento)(\/|$)/, "whatsapp"],
  [/^\/api\/(desenvolvimento|dinamica|rituais)(\/|$)/, "desenvolvimento"],
  [/^\/api\/(integracoes|ia|plataforma-admin)(\/|$)/, "configuracoes"],
  [/^\/api\/placepay(\/|$)/, "cobrancas"],
  [/^\/api\/prestadores-pj(\/|$)/, "prestadores"],
  [/^\/api\/(clientes|tarefas|planos|jornada)(\/|$)/, "clientes"],
  [/^\/api\/contratos(\/|$)/, "contratos"],
];
export const PERFIS_NOVOS: Perfil[] = ["financeiro", "administrativo", "prestador"];
/** o prestador avulso só usa a própria área de notas */
const SO_PRESTADOR = /^\/api\/(minha-pj|auth|me|ver-como|financas)(\/|$)/;

export function bloqueio(perfil: string, caminho: string, metodo: string): string | null {
  if (!PERFIS_NOVOS.includes(perfil as Perfil)) return null;
  if (perfil === "prestador") return SO_PRESTADOR.test(caminho) ? null : "Seu acesso é só às suas notas e pagamentos.";
  const area = ROTAS.find(([re]) => re.test(caminho))?.[1];
  if (!area) return null;
  const n = nivel(perfil, area);
  if (!n) return "Esta área não faz parte do seu perfil.";
  if (n === "ver" && !["GET", "HEAD"].includes(metodo)) return "Seu perfil só consulta esta área.";
  return null;
}
