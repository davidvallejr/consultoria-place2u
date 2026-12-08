/**
 * Trilhas de integração: a gestão atribui um curso a uma pessoa, a um setor ou a "todo novato", com prazo.
 * Calculado (sem linha por pessoa): quem entra no setor ou chega depois da trilha de novato já a recebe.
 */
import { addDaysIso, todaySP } from "./dates.ts";

export interface Atribuicao { id: string; curso_id: string; usuario_id: string | null; setor: string | null; todo_novato: boolean; obrigatorio: boolean; prazo_dias: number | null; em: string }
export interface PessoaTrilha { id: string; setores: string[]; criado_em: string }
export interface TrilhaDaPessoa { curso_id: string; obrigatorio: boolean; inicio: string; prazo: string | null; atribuicao_ids: string[] }
export type StatusTrilha = "em_dia" | "atrasado" | "concluido";
export const STATUS_TRILHA: Record<StatusTrilha, string> = { em_dia: "Em dia", atrasado: "Atrasado", concluido: "Concluído" };

/** o dia em São Paulo (a atribuição às 22h é do mesmo dia, não do seguinte em UTC) */
const dia = (d: string) => todaySP(new Date(d));
/** a atribuição vale para a pessoa? novato = quem tem login criado a partir da data da atribuição */
export const vale = (a: Atribuicao, p: PessoaTrilha) =>
  a.usuario_id ? a.usuario_id === p.id : a.setor ? p.setores.includes(a.setor) : a.todo_novato && p.criado_em >= a.em;

/**
 * As trilhas da pessoa, uma por curso: o prazo conta da atribuição (ou da chegada da pessoa, se veio depois).
 * Várias atribuições do mesmo curso: obrigatório se alguma for, e vale o prazo mais curto.
 * ponytail: quem muda de setor depois herda o início da atribuição (pode já nascer atrasado); linha por pessoa se isso incomodar.
 */
export function trilhasDaPessoa(atribs: Atribuicao[], p: PessoaTrilha): TrilhaDaPessoa[] {
  const por = new Map<string, TrilhaDaPessoa>();
  for (const a of atribs.filter((x) => vale(x, p))) {
    const inicio = dia(a.em > p.criado_em ? a.em : p.criado_em);
    const prazo = a.prazo_dias != null ? addDaysIso(inicio, a.prazo_dias) : null;
    const t = por.get(a.curso_id);
    if (!t) { por.set(a.curso_id, { curso_id: a.curso_id, obrigatorio: a.obrigatorio, inicio, prazo, atribuicao_ids: [a.id] }); continue; }
    t.obrigatorio ||= a.obrigatorio;
    t.inicio = inicio < t.inicio ? inicio : t.inicio;
    t.prazo = t.prazo && prazo ? (prazo < t.prazo ? prazo : t.prazo) : t.prazo ?? prazo;
    t.atribuicao_ids.push(a.id);
  }
  return [...por.values()].sort((a, b) => (a.prazo ?? "9999").localeCompare(b.prazo ?? "9999"));
}

/** concluído = todas as aulas feitas (curso sem aula nunca conclui); atrasado = passou do prazo (o dia do prazo ainda é em dia) */
export const statusTrilha = (o: { feitas: number; total: number; prazo: string | null; hoje: string }): StatusTrilha =>
  o.total > 0 && o.feitas >= o.total ? "concluido" : o.prazo && o.prazo < o.hoje ? "atrasado" : "em_dia";

/** resumo da pessoa nos obrigatórios: atrasado se algum atrasou, concluído se todos, senão em dia; sem obrigatório = null */
export function statusDaPessoa(st: StatusTrilha[]): StatusTrilha | null {
  if (!st.length) return null;
  return st.includes("atrasado") ? "atrasado" : st.every((s) => s === "concluido") ? "concluido" : "em_dia";
}

/** texto do certificado de curso, congelado na emissão (o resto do modelo — título, assinatura, cor, fundo — é o da escola) */
export const textoCertificadoCurso = (aulas: number, segundosVistos: number) =>
  `Certificamos que {CLIENTE} concluiu o curso {CURSO}, com ${aulas === 1 ? "1 aula" : "{AULAS} aulas"}${segundosVistos > 0 ? " e {HORAS} de conteúdo assistido" : ""}.`;
