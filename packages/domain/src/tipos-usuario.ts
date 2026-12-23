/**
 * Tipo de usuário × tela: o que cada tipo (consultor, CS, SDR…) vê no painel. A diretoria edita em
 * Configurações › Permissões; aqui ficam os tipos, as telas e o padrão.
 *
 * Esta camada SÓ RESTRINGE. Quem decide o alcance dos dados (só a carteira, só o próprio, tudo) continua sendo o
 * perfil de acesso (`usuarios.papel`, em permissoes.ts): as travas de carteira da API testam papel = 'especialista',
 * então CS, Growth, SDR etc. são TIPOS, nunca papéis novos (um papel novo escaparia dessas travas).
 *
 * Níveis: nao (some do menu, a tela não abre) · ver (só consulta) · editar.
 */
import { ehCargoLideranca } from "./slots.ts";
import type { Perfil } from "./permissoes.ts";

export type TipoUsuario = "diretoria" | "head" | "head_marketing" | "head_produto" | "head_canais" | "head_cs" | "head_comercial" | "estrategista" | "consultor" | "analista" | "cs" | "growth" | "closer" | "sdr" | "financeiro" | "administrativo" | "marketing" | "apoio";
export type NivelTela = "nao" | "ver" | "editar";
export const NIVEL_TELA_TXT: Record<NivelTela, string> = { nao: "Não vê", ver: "Só vê", editar: "Vê e altera" };

/** `papel`: o perfil de acesso usual do tipo (a tela de edição usa para mostrar o que o perfil não alcança) */
export const TIPOS_USUARIO: { id: TipoUsuario; label: string; foco: string; papel: Perfil; lidera?: boolean }[] = [
  { id: "diretoria", label: "Diretoria", foco: "Vê e altera tudo. Não dá para restringir.", papel: "admin", lidera: true },
  { id: "head", label: "Head geral", foco: "Todas as áreas: agenda, entrega e acompanhamento de toda a equipe.", papel: "head", lidera: true },
  { id: "head_marketing", label: "Head de Marketing", foco: "Gravações, datas de campanha, aulas e a equipe de Marketing.", papel: "head", lidera: true },
  { id: "head_produto", label: "Head de Produto", foco: "Método e entrega: central de entrega, dinâmica, treinos, aulas e dúvidas dos clientes.", papel: "head", lidera: true },
  { id: "head_canais", label: "Head de Canais", foco: "Entrega nos canais: carteiras, clientes e a equipe de consultores e analistas.", papel: "head", lidera: true },
  { id: "head_cs", label: "Head de CS", foco: "Atendimento, saúde dos clientes, renovação e a equipe de Sucesso do Cliente.", papel: "head", lidera: true },
  { id: "head_comercial", label: "Head Comercial", foco: "Reuniões de venda, propostas, cobranças e a equipe de closers, SDR e Growth.", papel: "head", lidera: true },
  { id: "estrategista", label: "Estrategista", foco: "Leitura da operação para direcionar o time.", papel: "head", lidera: true },
  { id: "consultor", label: "Consultor", foco: "A própria agenda, a carteira e as lições de casa.", papel: "especialista" },
  { id: "analista", label: "Analista", foco: "Execução das tarefas dos clientes.", papel: "especialista" },
  { id: "cs", label: "Sucesso do Cliente", foco: "Atendimento, contato e renovação.", papel: "especialista" },
  { id: "growth", label: "Growth", foco: "Reuniões de crescimento e propostas.", papel: "especialista" },
  { id: "closer", label: "Vendedor (closer)", foco: "Reuniões de venda, proposta e cobrança.", papel: "especialista" },
  { id: "sdr", label: "SDR (pré-vendas)", foco: "Conversas e reuniões que agenda.", papel: "especialista" },
  { id: "financeiro", label: "Financeiro", foco: "Cobranças, contratos e notas.", papel: "financeiro" },
  { id: "administrativo", label: "Administrativo", foco: "Cadastros, contratos e prestadores.", papel: "administrativo" },
  { id: "marketing", label: "Marketing", foco: "Gravações e datas de campanha.", papel: "marketing" },
  { id: "apoio", label: "Apoio (TI, RH e outros)", foco: "A própria agenda e as aulas.", papel: "especialista" },
];
export const ehTipo = (t: unknown): t is TipoUsuario => TIPOS_USUARIO.some((x) => x.id === t);
export const tipoTxt = (t: TipoUsuario) => TIPOS_USUARIO.find((x) => x.id === t)!.label;
/** lidera = menu completo no topo e multicalendário; os demais usam o menu lateral simples */
export const tipoLidera = (t: TipoUsuario) => !!TIPOS_USUARIO.find((x) => x.id === t)!.lidera;

/** a equipe de cada head de área: no Acompanhamento (avaliação, DISC, combinados) ele só alcança estas pessoas. Quem não está aqui (diretoria, head geral) alcança todas */
export const EQUIPE_DO_HEAD: Partial<Record<TipoUsuario, TipoUsuario[]>> = {
  head_marketing: ["marketing"],
  head_produto: [], // cuida do método, não de pessoas
  head_canais: ["consultor", "analista"],
  head_cs: ["cs"],
  head_comercial: ["closer", "sdr", "growth"],
};
export const alcancaPessoa = (tipo: TipoUsuario | undefined, pessoa: { papel: string; cargo?: string | null; tipo_uso?: string | null }): boolean => {
  const equipe = tipo && EQUIPE_DO_HEAD[tipo];
  return !equipe || equipe.includes(tipoDoUsuario(pessoa));
};

/** o tipo da pessoa: o escolhido pela diretoria ou, sem escolha, o que o perfil e o cargo dizem */
export function tipoDoUsuario(u: { papel: string; cargo?: string | null; tipo_uso?: string | null }): TipoUsuario {
  if (u.papel === "admin") return "diretoria"; // nunca restringe a diretoria
  if (ehTipo(u.tipo_uso) && u.tipo_uso !== "diretoria") return u.tipo_uso;
  if (u.papel === "head" || u.papel === "financeiro" || u.papel === "administrativo" || u.papel === "marketing" || u.papel === "closer") return u.papel;
  const cargo = u.cargo ?? "";
  if (ehCargoLideranca(cargo)) return "head";
  if (/^consultor/i.test(cargo)) return "consultor";
  if (["Sucesso do cliente", "Atendimento"].includes(cargo)) return "cs";
  if (cargo === "Comercial") return "closer";
  if (cargo === "Marketing") return "marketing";
  if (cargo === "Financeiro") return "financeiro";
  if (cargo === "Administrativo") return "administrativo";
  if (["TI", "RH"].includes(cargo)) return "apoio";
  return "analista"; // Analista, Estagiário, Especialista, sem cargo
}

export interface TelaPainel {
  /** a rota do menu (a chave guardada na configuração) */
  id: string; label: string; grupo: string;
  /** sem edição própria: só "vê" ou "não vê" */
  soVer?: boolean;
  /** exclusiva destes tipos: para os outros fica sempre "não vê", mesmo que a configuração diga outra coisa */
  so?: TipoUsuario[];
  /** rotas da API que são só desta tela: "nao" bloqueia tudo, "ver" bloqueia escrita */
  api?: RegExp;
  /** rotas que outras telas também leem: nunca bloqueia leitura, só a escrita de quem não é "editar" */
  escrita?: RegExp;
}
const PJ_NOTAS = "(mes|notas|sugestoes|conciliacao[^/]*|[^/]+/notas)";
export const TELAS: TelaPainel[] = [
  { id: "/agenda", label: "Multicalendário", grupo: "Agenda", soVer: true },
  { id: "/datas-importantes", label: "Datas importantes", grupo: "Agenda", escrita: /^\/api\/datas-importantes(\/|$)/ },
  { id: "/agenda/mes", label: "Grade mensal", grupo: "Agenda", soVer: true },
  { id: "/reunioes-realizadas", label: "Reuniões realizadas", grupo: "Agenda", soVer: true, api: /^\/api\/reunioes\/realizadas\/?$/ },
  { id: "/escalar", label: "Pedir ajuda", grupo: "Agenda", soVer: true },
  { id: "/gravar", label: "Gravar conteúdo", grupo: "Agenda", soVer: true, so: ["diretoria", "marketing", "head_marketing"], api: /^\/api\/slots\/gravacao\/?$/ },
  // Marketing: menu próprio, só a equipe de Marketing e a diretoria (nenhuma configuração libera para outro tipo)
  { id: "/marketing", label: "Marketing (tarefas, projetos, eventos e plano)", grupo: "Marketing", soVer: true, so: ["diretoria", "marketing", "head_marketing"], api: /^\/api\/marketing(\/|$)/ },
  { id: "/carteira", label: "Minha carteira", grupo: "Carteira", soVer: true },
  { id: "/acompanhamento", label: "Saúde dos clientes", grupo: "Carteira", api: /^\/api\/saude(\/|$)/ },
  { id: "/contratos", label: "Contratos", grupo: "Carteira", escrita: /^\/api\/contratos(\/(config|[0-9a-f-]{36}))?\/?$/ },
  { id: "/placepay", label: "Cobranças", grupo: "Carteira", escrita: /^\/api\/placepay(\/|$)/ },
  { id: "/propostas", label: "Gerador de proposta", grupo: "Carteira", soVer: true },
  { id: "/clientes", label: "Clientes (todos)", grupo: "Clientes", escrita: /^\/api\/clientes(\/[0-9a-f-]{36}(\/novo-link)?)?\/?$/ },
  // a própria apresentação e a situação do cliente da carteira são conferidas na rota
  { id: "/onboarding", label: "Onboarding do cliente", grupo: "Clientes", escrita: /^\/api\/onboarding\/?$/ },
  { id: "/canais", label: "Conversa da equipe", grupo: "Equipe", api: /^\/api\/canais(\/|$)/ },
  { id: "/atendimento", label: "Fila de atendimento", grupo: "WhatsApp", api: /^\/api\/atendimento(?!\/sino)(\/|$)/ },
  { id: "/mensagens", label: "Conversas", grupo: "WhatsApp", api: /^\/api\/conversas(\/|$)/ },
  { id: "/gestao", label: "Central de entrega", grupo: "Gestão", soVer: true, api: /^\/api\/entrega(\/|$)/ },
  { id: "/dinamica", label: "Dinâmica", grupo: "Gestão", soVer: true, api: /^\/api\/dinamica(\/|$)/ },
  { id: "/especialistas", label: "Parceiros", grupo: "Gestão", escrita: /^\/api\/especialistas\/?$/ },
  // a ficha da própria pessoa (/pessoas/:id) continua aberta para ela: quem confere é a própria rota
  { id: "/desenvolvimento", label: "Acompanhamento", grupo: "Gestão", api: /^\/api\/desenvolvimento(\/competencias.*)?\/?$/, escrita: /^\/api\/desenvolvimento(\/|$)/ },
  { id: "/rituais", label: "Rituais", grupo: "Gestão", api: /^\/api\/rituais(\/|$)/ },
  { id: "/prestadores", label: "Prestadores PJ", grupo: "Gestão", api: new RegExp(`^/api/prestadores-pj(?!/${PJ_NOTAS}(/|$))(/|$)`) },
  { id: "/prestadores/notas", label: "Notas PJ", grupo: "Gestão", api: new RegExp(`^/api/prestadores-pj/${PJ_NOTAS}(/|$)`) },
  { id: "/treinos", label: "Montar plano", grupo: "Capacitação", escrita: /^\/api\/treinos(?!\/[^/]+\/aplicar)(\/|$)/ },
  { id: "/cursos", label: "Aulas e cursos", grupo: "Capacitação", escrita: /^\/api\/cursos(\/|$)/ },
  { id: "/portal-cursos", label: "Portal de cursos (leads e vendas)", grupo: "Capacitação", soVer: true, so: ["diretoria", "head", "head_marketing", "head_produto", "head_canais", "head_cs", "head_comercial"], api: /^\/api\/portal-cursos(\/|$)/ },
  { id: "/aprender", label: "Minhas aulas", grupo: "Capacitação", soVer: true },
  { id: "/duvidas", label: "Dúvidas dos clientes", grupo: "Capacitação", api: /^\/api\/duvidas(\/|$)/ },
  // desligada para a equipe por decisão da diretoria (dez/2026); na Place2u quem usa é marcado em usuarios.financas (lib/auth.ts)
  { id: "/financeiro", label: "Finanças (pessoal)", grupo: "Finanças", soVer: true, so: ["diretoria"], api: /^\/api\/financas\/(entrar|acesso)\/?$/ },
];
const POR_ID = new Map(TELAS.map((t) => [t.id, t]));

export type MapaTelas = Record<string, NivelTela>;
export type ConfigTelas = Partial<Record<TipoUsuario, MapaTelas>>;

const E = "editar", V = "ver";
const BASE: MapaTelas = { "/canais": E, "/datas-importantes": V, "/aprender": E, "/financeiro": E };
/** o que todo head de área tem: a agenda do time, datas, rituais e o acompanhamento da própria equipe */
const HEAD: MapaTelas = { ...BASE, "/portal-cursos": E, "/agenda": E, "/agenda/mes": E, "/datas-importantes": E, "/rituais": E, "/desenvolvimento": E };
/** o padrão da casa: cada tipo só com o que usa no dia. O que não está aqui = não vê. */
export const PADRAO: Record<Exclude<TipoUsuario, "diretoria">, MapaTelas> = {
  head: Object.fromEntries(TELAS.map((t) => [t.id, t.id.startsWith("/prestadores") || t.id === "/contratos" ? V : E])) as MapaTelas,
  head_marketing: { ...HEAD, "/gravar": E, "/marketing": E, "/cursos": E, "/treinos": E, "/duvidas": V },
  head_produto: { ...HEAD, "/acompanhamento": V, "/onboarding": E, "/desenvolvimento": "nao", "/gestao": E, "/dinamica": E, "/clientes": V, "/treinos": E, "/cursos": E, "/duvidas": E },
  head_canais: { ...HEAD, "/acompanhamento": E, "/onboarding": E, "/carteira": E, "/clientes": E, "/contratos": V, "/escalar": E, "/atendimento": E, "/mensagens": E, "/gestao": E, "/dinamica": E, "/especialistas": V, "/treinos": E, "/cursos": E, "/duvidas": E },
  head_cs: { ...HEAD, "/acompanhamento": E, "/onboarding": E, "/carteira": E, "/clientes": E, "/contratos": V, "/escalar": E, "/atendimento": E, "/mensagens": E, "/gestao": E, "/dinamica": E, "/treinos": E, "/cursos": E, "/duvidas": E },
  head_comercial: { ...HEAD, "/reunioes-realizadas": E, "/propostas": E, "/placepay": E, "/contratos": V, "/clientes": V, "/mensagens": E, "/treinos": E, "/cursos": E },
  estrategista: { ...BASE, "/acompanhamento": V, "/onboarding": V, "/agenda": E, "/datas-importantes": E, "/agenda/mes": E, "/reunioes-realizadas": E, "/contratos": V, "/clientes": V, "/atendimento": V, "/mensagens": V, "/gestao": E, "/dinamica": E, "/desenvolvimento": V, "/treinos": E, "/cursos": E },
  consultor: { ...BASE, "/acompanhamento": E, "/onboarding": V, "/datas-importantes": E, "/carteira": E, "/escalar": E, "/mensagens": E, "/atendimento": E, "/treinos": E, "/cursos": E },
  analista: { ...BASE, "/acompanhamento": V, "/carteira": E, "/escalar": E, "/mensagens": E, "/atendimento": E, "/treinos": E },
  cs: { ...BASE, "/acompanhamento": E, "/onboarding": E, "/carteira": E, "/contratos": V, "/escalar": E, "/mensagens": E, "/atendimento": E, "/duvidas": E },
  growth: { ...BASE, "/carteira": E, "/reunioes-realizadas": E, "/propostas": E, "/placepay": E, "/mensagens": E },
  closer: { ...BASE, "/reunioes-realizadas": E, "/propostas": E, "/placepay": E, "/mensagens": E },
  sdr: { ...BASE, "/reunioes-realizadas": E, "/mensagens": E },
  financeiro: { ...BASE, "/placepay": E, "/contratos": V, "/clientes": V, "/prestadores": E, "/prestadores/notas": E },
  administrativo: { ...BASE, "/contratos": E, "/clientes": E, "/placepay": V, "/especialistas": E, "/prestadores": E, "/prestadores/notas": E },
  marketing: { ...BASE, "/gravar": E, "/marketing": E },
  apoio: { ...BASE },
};

const valido = (n: unknown): n is NivelTela => n === "nao" || n === "ver" || n === "editar";
/** níveis do tipo em todas as telas: o que a diretoria gravou, senão o padrão. `casa` falso (outra consultoria do white label) = sem padrão, tudo liberado até ela configurar */
export function telasDoTipo(tipo: TipoUsuario, config?: ConfigTelas | null, casa = true): MapaTelas {
  return Object.fromEntries(TELAS.map((t) => {
    if (tipo === "diretoria") return [t.id, "editar"];
    if (casa && t.so && !t.so.includes(tipo)) return [t.id, "nao"];
    const gravado = config?.[tipo]?.[t.id];
    const n: NivelTela = valido(gravado) ? gravado : casa ? PADRAO[tipo][t.id] ?? "nao" : "editar";
    return [t.id, t.soVer && n === "ver" ? "editar" : n];
  }));
}
/** só o que difere do padrão (é o que vai para o banco: mudar o padrão no código continua valendo para o resto) */
export function diferencas(tipo: TipoUsuario, mapa: MapaTelas, casa = true): MapaTelas {
  const padrao = telasDoTipo(tipo, null, casa);
  return Object.fromEntries(Object.entries(mapa).filter(([id, n]) => POR_ID.has(id) && valido(n) && padrao[id] !== n));
}

/** Trava da API: motivo do bloqueio ou null. */
export function bloqueioTela(telas: MapaTelas, caminho: string, metodo: string): string | null {
  const escreve = !["GET", "HEAD"].includes(metodo);
  for (const t of TELAS) {
    const n = telas[t.id] ?? "editar";
    if (n === "editar") continue;
    if (n === "nao" && t.api?.test(caminho)) return `"${t.label}" não está liberada para o seu tipo de usuário.`;
    if (escreve && (t.api?.test(caminho) || t.escrita?.test(caminho))) return `Seu tipo de usuário não altera "${t.label}".`;
  }
  return null;
}

/** a tela do menu a que a página pertence para efeito de trava. Páginas de detalhe (/clientes/:id, /especialistas/:id, /desenvolvimento/:id) ficam com a regra da própria API */
export function telaDaRota(caminho: string): string | null {
  const c = caminho.replace(/\/+$/, "") || "/";
  if (c === "/agenda/equipe") return "/agenda";
  if (c === "/agenda") return null; // sem multicalendário, /agenda mostra a agenda simples
  if (c.startsWith("/financeiro/") || c === "/minhas-financas") return "/financeiro";
  if (/^\/cursos\/[^/]+$/.test(c)) return "/cursos";
  if (c.startsWith("/portal-cursos/")) return "/portal-cursos";
  if (c.startsWith("/marketing/")) return "/marketing";
  return POR_ID.has(c) ? c : null;
}
