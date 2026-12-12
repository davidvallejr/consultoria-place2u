/**
 * Datas importantes: os tipos (cada situação com cor e ícone), os três alcances e quem enxerga a data de quem.
 *
 *  empresa  Black Friday, confraternização… toda a equipe vê
 *  equipe   apresentação de metas, entrega de projeto… só quem está ligado e a liderança dessas pessoas
 *  pessoal  médico, filho, viagem… só a própria pessoa e a liderança (a pessoa pode esconder o motivo: "reservada")
 *
 * Liderança = tipo de usuário que lidera (diretoria, heads): enxerga as pessoas da equipe dela ("abaixo") e quem está
 * acima dela. Head de uma área não vê a data pessoal da equipe de outra área.
 */
import { EQUIPE_DO_HEAD, tipoDoUsuario, tipoLidera } from "./tipos-usuario.ts";

export type Alcance = "empresa" | "equipe" | "pessoal";
export const ALCANCES: { id: Alcance; label: string; quemVe: string }[] = [
  { id: "pessoal", label: "Só minha", quemVe: "Só você e a sua liderança." },
  { id: "equipe", label: "Da equipe", quemVe: "Quem você ligar à data e a liderança dessas pessoas." },
  { id: "empresa", label: "Da empresa", quemVe: "Toda a equipe." },
];

export interface TipoDeData { id: string; label: string; cor: string; /** nome do ícone (a tela tem o desenho) */ icone: string; em: Alcance[] }
export const TIPOS_DE_DATA: TipoDeData[] = [
  // pessoais
  { id: "medico", label: "Médico ou saúde", cor: "#06b6d4", icone: "Stethoscope", em: ["pessoal"] },
  { id: "familia", label: "Filhos e família", cor: "#ec4899", icone: "Baby", em: ["pessoal"] },
  { id: "viagem", label: "Viagem", cor: "#0ea5e9", icone: "Plane", em: ["pessoal", "equipe"] },
  { id: "ferias", label: "Férias ou folga", cor: "#14b8a6", icone: "Palmtree", em: ["pessoal"] },
  { id: "aniversario", label: "Aniversário", cor: "#f472b6", icone: "Cake", em: ["pessoal", "equipe", "empresa"] },
  { id: "estudo", label: "Prova ou aula", cor: "#a855f7", icone: "BookOpen", em: ["pessoal"] },
  { id: "pessoal", label: "Outro compromisso", cor: "#64748b", icone: "CalendarHeart", em: ["pessoal"] },
  // trabalho
  { id: "metas", label: "Apresentação de metas", cor: "#f97316", icone: "Target", em: ["pessoal", "equipe", "empresa"] },
  { id: "entrega", label: "Entrega de projeto", cor: "#22c55e", icone: "PackageCheck", em: ["pessoal", "equipe", "empresa"] },
  { id: "apresentacao", label: "Apresentação", cor: "#8b5cf6", icone: "Presentation", em: ["pessoal", "equipe", "empresa"] },
  { id: "prazo", label: "Prazo", cor: "#ef4444", icone: "AlarmClock", em: ["pessoal", "equipe", "empresa"] },
  { id: "treinamento", label: "Treinamento", cor: "#0891b2", icone: "GraduationCap", em: ["pessoal", "equipe", "empresa"] },
  { id: "feira", label: "Feira ou visita", cor: "#d97706", icone: "MapPin", em: ["pessoal", "equipe", "empresa"] },
  // empresa e varejo
  { id: "evento", label: "Data comemorativa", cor: "#6366f1", icone: "Gift", em: ["empresa"] },
  { id: "campanha", label: "Campanha", cor: "#f59e0b", icone: "Megaphone", em: ["empresa", "equipe"] },
  { id: "lancamento", label: "Lançamento", cor: "#10b981", icone: "Rocket", em: ["empresa", "equipe"] },
  { id: "tendencia", label: "Tendência", cor: "#7c3aed", icone: "TrendingUp", em: ["empresa"] },
  { id: "festa", label: "Confraternização", cor: "#db2777", icone: "PartyPopper", em: ["empresa", "equipe"] },
  { id: "feriado", label: "Feriado", cor: "#84cc16", icone: "Sun", em: ["empresa"] },
];
export const tipoDeData = (id: string): TipoDeData => TIPOS_DE_DATA.find((t) => t.id === id) ?? TIPOS_DE_DATA.find((t) => t.id === "evento")!;

/** lembretes no sininho: quantos dias antes (0 = no dia) */
export const LEMBRETES: { dias: number; label: string }[] = [{ dias: 0, label: "No dia" }, { dias: 1, label: "1 dia antes" }, { dias: 3, label: "3 dias antes" }, { dias: 7, label: "1 semana antes" }, { dias: 15, label: "15 dias antes" }, { dias: 30, label: "1 mês antes" }];
export const faltaTxt = (n: number) => (n <= 0 ? "é hoje" : n === 1 ? "é amanhã" : `faltam ${n} dias`);

/**
 * Aviso antecipado no calendário, para planejar: "faltam 30 dias: Black Friday". Só datas da empresa, calculado na hora
 * (mudou ou apagou a data, o aviso acompanha). Feriado que não vende (Tiradentes, Finados) e aniversário avisam só uma vez.
 */
export const AVISOS_ANTES = [90, 60, 30, 20, 15] as const;
interface ParaAviso { titulo: string; tipo: string; data: string; alcance: Alcance; recorrente?: string | null }
export function avisosAntes(d: Omit<ParaAviso, "data">): readonly number[] {
  if (d.alcance !== "empresa" || d.recorrente === "mensal") return [];
  if (d.tipo !== "feriado" && d.tipo !== "aniversario") return AVISOS_ANTES;
  return d.tipo === "feriado" && /\bnatal\b|crian[cç]as|p[aá]scoa/i.test(d.titulo) ? AVISOS_ANTES : [15];
}
/** dia → avisos daquele dia, o evento mais perto primeiro. Só dias de `de` a `ate` */
export function avisosPorDia<T extends ParaAviso>(datas: T[], de: string, ate: string): Map<string, { d: T; faltam: number }[]> {
  const m = new Map<string, { d: T; faltam: number }[]>();
  for (const d of datas) for (const n of avisosAntes(d)) {
    const dia = new Date(Date.parse(`${d.data}T12:00:00Z`) - n * 86_400_000).toISOString().slice(0, 10);
    if (dia >= de && dia <= ate) m.set(dia, [...(m.get(dia) ?? []), { d, faltam: n }].sort((a, b) => a.faltam - b.faltam));
  }
  return m;
}

export interface PessoaDatas { id: string; papel: string | null; cargo?: string | null; tipo_uso?: string | null; responde_a?: string | null }
export type Relacao = "eu" | "abaixo" | "acima";

/** o que `outra` é para `quem`, para efeito de data pessoal. null = não vê */
export function relacaoDatas(quem: PessoaDatas, outra: PessoaDatas): Relacao | null {
  if (quem.id === outra.id) return "eu";
  const tipo = (p: PessoaDatas) => tipoDoUsuario({ ...p, papel: p.papel ?? "especialista" });
  const meu = tipo(quem), dela = tipo(outra);
  if (outra.responde_a && outra.responde_a === quem.id) return "abaixo";
  if (!tipoLidera(meu)) return null;
  if (dela === "diretoria") return "acima"; // entre diretores também: um vê o outro
  if (quem.responde_a && quem.responde_a === outra.id) return "acima";
  if (meu === "diretoria") return "abaixo";
  if (dela === "head") return "acima"; // head geral está acima dos heads de área
  const equipe = EQUIPE_DO_HEAD[meu];
  return !equipe || equipe.includes(dela) ? "abaixo" : null;
}
