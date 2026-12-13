/** Em que prateleira o curso aparece: a plataforma que ele ensina. A seção escrita no curso manda; sem ela, sai do título. */
export const PLATAFORMAS_CURSO = ["Mercado Livre", "Shopee", "Amazon", "TikTok Shop", "Magalu", "Shein", "ERP e sistemas", "Finanças e preço", "Marketing e gestão", "Para a equipe"] as const;
const REGRAS: [RegExp, (typeof PLATAFORMAS_CURSO)[number]][] = [
  [/^vendas \d|do consultor\b|\bcloser\b|\bsdr\b/, "Para a equipe"],
  [/mercado ?livre|mercado ?ads|\bmeli\b/, "Mercado Livre"], [/shopee/, "Shopee"], [/amazon/, "Amazon"], [/tik ?tok/, "TikTok Shop"], [/magalu|magazine luiza/, "Magalu"], [/shein/, "Shein"],
  [/\berp\b|bling|\btiny\b|olist/, "ERP e sistemas"], [/financ|precifica|tribut|fiscal/, "Finanças e preço"],
];
export function plataformaDoCurso(k: { titulo: string; secao?: string | null }): string {
  if (k.secao?.trim()) return k.secao.trim();
  const t = k.titulo.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  return REGRAS.find(([re]) => re.test(t))?.[1] ?? "Marketing e gestão";
}
/** prateleiras na ordem da casa; as escritas à mão vêm antes */
export function porPlataforma<T extends { titulo: string; secao?: string | null }>(cursos: T[]): { nome: string; cursos: T[] }[] {
  const m = new Map<string, T[]>();
  for (const k of cursos) { const p = plataformaDoCurso(k); m.set(p, [...(m.get(p) ?? []), k]); }
  const pos = (n: string) => (PLATAFORMAS_CURSO as readonly string[]).indexOf(n);
  return [...m].map(([nome, cs]) => ({ nome, cursos: cs })).sort((a, b) => pos(a.nome) - pos(b.nome));
}

export type SituacaoCurso = "pendente" | "andamento" | "assistido";
export const SITUACAO_CURSO_TXT: Record<SituacaoCurso, string> = { andamento: "Em andamento", pendente: "Não começou", assistido: "Assistido" };
export const situacaoCurso = (p: { feitas: number; total: number }, comecou = false): SituacaoCurso => (p.total > 0 && p.feitas >= p.total ? "assistido" : p.feitas > 0 || comecou ? "andamento" : "pendente");
/**
 * Onde a pessoa parou: a aula mexida por último, se ainda não terminou; senão, a próxima não vista do mesmo curso.
 * `aulas` na ordem do curso.
 */
export function ondeParou<A extends { id: string; curso_id: string }>(aulas: A[], feitas: Set<string>, ultima: string | null): A | null {
  const a = aulas.find((x) => x.id === ultima);
  if (!a) return null;
  if (!feitas.has(a.id)) return a;
  const doCurso = aulas.filter((x) => x.curso_id === a.curso_id), i = doCurso.indexOf(a);
  return [...doCurso.slice(i + 1), ...doCurso.slice(0, i)].find((x) => !feitas.has(x.id)) ?? null;
}
