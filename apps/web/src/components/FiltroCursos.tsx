/** Filtro dos cursos (todos, em andamento, não começou, assistido) e o atalho para continuar de onde parou: cliente e equipe. */
import { Link } from "react-router-dom";
import { ChevronRight } from "lucide-react";
import { SITUACAO_CURSO_TXT, situacaoCurso, video as V, type SituacaoCurso } from "@place2u/domain";
import { cn } from "@/lib/cn";

export interface Continuar { curso_id: string; aula_id: string; titulo: string; curso: string; posicao_s: number }
export interface CursoFiltravel { progresso: { feitas: number; total: number }; comecou?: boolean }
export const situacaoDe = (k: CursoFiltravel) => situacaoCurso(k.progresso, k.comecou);

export function FiltroCursos({ cursos, valor, onChange, className }: { cursos: CursoFiltravel[]; valor: SituacaoCurso | null; onChange: (v: SituacaoCurso | null) => void; className?: string }) {
  const n = (s: SituacaoCurso) => cursos.filter((k) => situacaoDe(k) === s).length;
  return (
    <div role="group" aria-label="Filtrar cursos" className={cn("flex gap-2 overflow-x-auto pb-1", className)}>
      <button type="button" aria-pressed={!valor} onClick={() => onChange(null)} className={cn("chip min-h-10 shrink-0", !valor && "chip-on")}>Todos</button>
      {(["andamento", "pendente", "assistido"] as const).map((s) => <button key={s} type="button" aria-pressed={valor === s} disabled={!n(s)} onClick={() => onChange(valor === s ? null : s)} className={cn("chip min-h-10 shrink-0 disabled:opacity-50", valor === s && "chip-on")}>{SITUACAO_CURSO_TXT[s]} <span className="tabular-nums opacity-70">{n(s)}</span></button>)}
    </div>
  );
}
export function ContinuarAula({ c, para }: { c: Continuar; para: string }) {
  return (
    <Link to={para} data-continuar className="mb-5 flex max-w-2xl items-center gap-4 rounded-2xl bg-surface px-5 py-4 ring-1 ring-line transition hover:ring-ink-soft">
      <span className="min-w-0 flex-1"><span className="block text-sm text-ink-muted">Continue de onde parou{c.posicao_s > 5 ? `, em ${V.mmss(c.posicao_s)}` : ""}</span><span className="mt-0.5 block font-semibold leading-snug">{c.titulo}</span><span className="block truncate text-sm text-ink-muted">{c.curso}</span></span>
      <ChevronRight className="h-5 w-5 shrink-0 text-ink-soft" />
    </Link>
  );
}
