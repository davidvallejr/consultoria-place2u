/**
 * O menu do painel numa estrutura só (layout do fork place2u-consultoria): 5 grupos, cada um com suas abas.
 *   Hoje · Agenda · Clientes · Equipe · Mensagens
 * Daqui saem o topo, a barra do celular, o menu lateral (busca) e a faixa de abas de cada página.
 * "Configurações" não é grupo do topo: mora no menu da conta. Cada aba respeita o papel (`ve`).
 */
import { Briefcase, Receipt, Plug, Store, Bot, Wallet, BrainCircuit, CalendarDays, Clapperboard, Dumbbell, FileSignature, GraduationCap, Home, Inbox, LayoutGrid, LifeBuoy, MessageCircle, MessageCircleQuestion, Repeat, Settings2, TrendingUp, UserRound, Users, Workflow, type LucideIcon } from "lucide-react";
import { plataforma as P } from "@place2u/domain";
import type { Me } from "@/lib/session";

export interface Aba { to: string; label: string; icon: LucideIcon; ve: (me: Me) => boolean; end?: boolean; /** palavras extras para a busca do menu */ busca?: string; /** white label: só aparece se o plano libera o módulo */ modulo?: string }
export interface Grupo { id: string; label: string; icon: LucideIcon; abas: Aba[]; /** some da barra do celular (fica no menu lateral) */ soDesktop?: boolean }

const todos = () => true;
const admin = (me: Me) => me.isAdmin;
const naoMkt = (me: Me) => me.papel !== "marketing";
const adminOuMkt = (me: Me) => me.isAdmin || me.papel === "head" || me.papel === "marketing";
/** diretor e head: gestão da operação */
const gestao = (me: Me) => me.isAdmin || me.papel === "head";

export const GRUPOS: Grupo[] = [
  { id: "hoje", label: "Início", icon: Home, abas: [
    { to: "/hoje", label: "Início", icon: Home, ve: todos, end: true, busca: "início resumo do dia reuniões de hoje" },
    { to: "/minhas-notas-pj", label: "Minhas notas PJ", icon: Receipt, ve: (me) => !!me.pj?.prestador && !me.pj?.gerir, busca: "nota fiscal nfs-e xml pagamento pix meu cnpj mei prestador" },
  ] },
  { id: "agenda", label: "Agenda", icon: CalendarDays, abas: [
    { to: "/agenda", label: "Multicalendário", icon: CalendarDays, ve: todos, end: true, busca: "equipe horas livre ocupado squad canal" },
    { to: "/agenda/mes", label: "Grade mensal", icon: LayoutGrid, ve: todos, busca: "mês de uma pessoa" },
    { to: "/escalar", label: "Pedir ajuda", icon: LifeBuoy, ve: naoMkt, busca: "escalação especialista problema do cliente" },
    { to: "/gravar", label: "Gravar conteúdo", icon: Clapperboard, ve: adminOuMkt, busca: "gravação marketing reels pauta" },
    { to: "/rituais", label: "Rituais", icon: Repeat, ve: gestao, busca: "recorrentes 1:1 reunião de time treinamento" },
  ] },
  { id: "clientes", label: "Clientes", icon: Users, abas: [
    { to: "/contratos", label: "Contratos", icon: FileSignature, ve: naoMkt, busca: "cota do mês link do cliente consultoria assessoria" },
    { to: "/placepay", label: "PlacePay", icon: Wallet, ve: naoMkt, busca: "pagamento pix cartão mercado pago cobrança parcelas playparcela checkout vender fechamento" },
    { to: "/clientes", label: "Clientes", icon: Users, ve: gestao, busca: "cadastro empresa telefone notion" },
    { to: "/treinos", label: "Biblioteca de treinos", icon: Dumbbell, ve: naoMkt, busca: "modelos de tarefa passo a passo checklist vídeos mfit" },
    { to: "/duvidas", label: "Dúvidas frequentes", icon: MessageCircleQuestion, ve: naoMkt, busca: "grupos whatsapp atendimento perguntas dos clientes ranking o que criar de aula", modulo: "duvidas" },
    { to: "/cursos", label: "Aulas e cursos", icon: GraduationCap, ve: naoMkt, busca: "curso aula vídeo módulo plataforma vender conteúdo gravado" },
    { to: "/aprender", label: "Minhas aulas", icon: GraduationCap, ve: todos, busca: "novatos treinamento assistir aula onboarding da equipe aprender" },
  ] },
  { id: "equipe", label: "Gestão", icon: UserRound, soDesktop: true, abas: [
    { to: "/dinamica", label: "Dinâmica", icon: Workflow, ve: naoMkt, busca: "consultor especialista escalação treinamento carteira" },
    { to: "/especialistas", label: "Pessoas", icon: UserRound, ve: gestao, busca: "janelas horários função canais telefone" },
    { to: "/desenvolvimento", label: "Desenvolvimento", icon: TrendingUp, ve: gestao, busca: "supervisor 1:1 feedback disc competências matriz avaliação carteira capacidade time evolução" },
    { to: "/prestadores", label: "Prestadores PJ", icon: Briefcase, ve: (me) => !!me.pj?.gerir, end: true, busca: "pj cnpj mei contrata pj cadastro avulsos freelancer consultor analista" },
    { to: "/prestadores/notas", label: "Notas PJ", icon: Receipt, ve: (me) => !!me.pj?.gerir, busca: "nota fiscal nfs-e xml sugestão faturar aprovar pagar pix conciliação contador" },
  ] },
  { id: "mensagens", label: "Mensagens", icon: Inbox, abas: [
    { to: "/mensagens", label: "Caixa de entrada", icon: Inbox, ve: naoMkt, end: true, busca: "whatsapp conversas respostas", modulo: "whatsapp" },
    { to: "/automacoes", label: "Automações", icon: Bot, ve: admin, busca: "lembretes fila fluxos simulação envio real", modulo: "whatsapp" },
  ] },
];

/** Menu da conta → Configurações: o que se ajusta uma vez e não é tarefa do dia. */
export const CONFIGURACOES: Grupo = { id: "configuracoes", label: "Configurações", icon: Settings2, abas: [
  { to: "/integracoes", label: "Integrações", icon: Plug, ve: admin, busca: "api crm whatsapp google agenda calendar meet drive meta facebook instagram calendly smtp email webhook chaves conectar" },
  { to: "/whatsapp", label: "WhatsApp", icon: MessageCircle, ve: admin, busca: "qr code parear conexão número", modulo: "whatsapp" },
  { to: "/plano", label: "Seu plano", icon: Store, ve: (me) => me.isAdmin && !!me.modulos && !me.modulos.includes("*"), busca: "plano assinatura upgrade módulos limites mudar de plano" },
  { to: "/plataforma", label: "Plataforma (white label)", icon: Store, ve: (me) => me.isAdmin && !!me.modulos?.includes("*"), busca: "vender consultorias planos white label vallepay assinaturas" },
  { to: "/prestadores/config", label: "Prestadores PJ", icon: Receipt, ve: admin, busca: "tomador nfs-e gateway focus certificado a1 autocadastro prazo da nota" },
  { to: "/ia", label: "Inteligência artificial", icon: BrainCircuit, ve: admin, busca: "chave anthropic copiloto termômetro plano por ia", modulo: "ia" },
] };

const TODOS = [...GRUPOS, CONFIGURACOES];

/** Abas que este usuário vê no grupo. */
/** o plano da consultoria libera o módulo? (sem `modulos` no /api/me = Place2u, tudo liberado) */
export const liberado = (me: Me, modulo?: string) => !modulo || !me.modulos || me.modulos.includes("*") || me.modulos.includes(modulo);
export const abasDo = (g: Grupo, me: Me) => g.abas.filter((a) => a.ve(me) && liberado(me, a.modulo) && P.menuDoUso(me.usos, a.to));
/** Grupos com pelo menos uma aba visível; `to` = primeira aba visível. */
export function gruposDo(me: Me): (Grupo & { to: string; end?: boolean })[] {
  // só equipe: o grupo "Clientes" fica só com biblioteca e aulas, então vira "Treinamentos"
  const soEquipe = !!me.usos?.length && !me.usos.includes("clientes");
  return GRUPOS.flatMap((g) => { const abas = abasDo(g, me); return abas.length ? [{ ...g, label: soEquipe && g.id === "clientes" ? "Treinamentos" : g.label, abas, to: abas[0]!.to, end: abas[0]!.end }] : []; });
}
/** A aba e o grupo da página atual (prefixo mais longo que casa, p/ /especialistas/<id>). */
export function ondeEstou(caminho: string): { grupo: Grupo; aba: Aba } | null {
  let melhor: { grupo: Grupo; aba: Aba } | null = null;
  for (const g of TODOS) for (const a of g.abas) {
    const casa = a.end ? caminho === a.to : caminho === a.to || caminho.startsWith(a.to + "/");
    if (casa && (!melhor || a.to.length > melhor.aba.to.length)) melhor = { grupo: g, aba: a };
  }
  return melhor;
}
/** Busca do menu lateral: grupos e abas que casam com o texto (sem acento), já filtrados pelo papel. */
export function buscarNoMenu(me: Me, busca: string): { grupo: Grupo; abas: Aba[] }[] {
  const q = semAcento(busca.trim());
  return TODOS.map((g) => ({ grupo: g, abas: abasDo(g, me).filter((a) => !q || semAcento(`${a.label} ${a.busca ?? ""} ${g.label}`).includes(q)) })).filter((x) => x.abas.length);
}
const semAcento = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
