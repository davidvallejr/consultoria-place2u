/** A biblioteca de aulas: as aulas-chave e as favoritas em cima, e embaixo a estante, um curso ao lado do outro por plataforma. */
import { Link } from "react-router-dom";
import { CheckCircle2, ChevronRight, Star } from "lucide-react";
import { porPlataforma } from "@place2u/domain";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { cn } from "@/lib/cn";

export interface AulaFixa { aula_id: string; curso_id: string; titulo: string; curso: string; concluida: boolean }
export function AulasFixas({ titulo, texto, aulas, para }: { titulo: string; texto?: string; aulas: AulaFixa[] | undefined; para: (a: AulaFixa) => string }) {
  if (!aulas?.length) return null;
  return (
    <section className="mb-8" data-aulas-fixas>
      <h3 className="text-xl font-semibold">{titulo}</h3>
      {texto && <p className="mt-0.5 text-sm text-ink-muted">{texto}</p>}
      <ol className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">{aulas.map((a) => (
        <li key={a.aula_id}><Link to={para(a)} className="flex h-full min-h-16 items-center gap-3 rounded-2xl bg-surface px-4 py-3 ring-1 ring-line transition hover:ring-ink-soft">
          <span className="min-w-0 flex-1"><span className="line-clamp-2 font-semibold leading-snug">{a.titulo}</span><span className="block truncate text-sm text-ink-muted">{a.curso}</span></span>
          {a.concluida ? <CheckCircle2 aria-label="Assistida" className="h-5 w-5 shrink-0 text-emerald-400" /> : <ChevronRight className="h-5 w-5 shrink-0 text-ink-soft" />}
        </Link></li>))}
      </ol>
    </section>
  );
}

export interface CursoEstante { id: string; titulo: string; secao?: string | null; capa_url: string | null; capa_vertical_url?: string | null; progresso: { feitas: number; total: number; pct: number } }
export function Estante({ cursos, para }: { cursos: CursoEstante[]; para: (k: CursoEstante) => string }) {
  // prateleira com um curso só divide a linha com a próxima
  return (
    <div className="flex flex-wrap gap-x-5 gap-y-5">{porPlataforma(cursos).map((sec) => (
      <div key={sec.nome} className={cn("min-w-0 max-w-full", sec.cursos.length > 1 && "w-full sm:w-auto", sec.cursos.length === 1 && "w-[calc(50%-10px)] sm:w-auto")}>
        <h3 className={cn("mb-4 text-xl font-semibold", sec.cursos.length === 1 && "truncate sm:max-w-[188px]")} title={sec.nome}>{sec.nome}</h3>
        <div className="-mx-4 flex scroll-px-4 snap-x gap-4 overflow-x-auto px-4 pb-6 pt-1 sm:-mx-1 sm:px-1">{sec.cursos.map((k) => (
          <Link key={k.id} to={para(k)} className={cn("objeto shrink-0 snap-start sm:w-[188px]", sec.cursos.length === 1 ? "w-full" : "w-[168px]")}>
            <div className="aspect-[2/3] bg-canvas">{k.capa_vertical_url || k.capa_url ? <img src={(k.capa_vertical_url || k.capa_url)!} alt="" className="h-full w-full object-cover" loading="lazy" /> : <div className="flex h-full items-center justify-center p-3 text-center text-sm font-semibold text-ink-muted">{k.titulo}</div>}</div>
            <div className="space-y-1.5 p-2.5"><p className="line-clamp-2 text-sm font-semibold leading-snug">{k.titulo}</p><div className="flex items-center gap-2 text-[11px] text-ink-muted"><div className="h-1.5 flex-1 overflow-hidden rounded-full bg-canvas"><div className="h-full rounded-full bg-[var(--escola,#ff6f21)]" style={{ width: `${k.progresso.pct}%` }} /></div>{k.progresso.feitas}/{k.progresso.total}</div></div>
          </Link>))}
        </div>
      </div>))}
    </div>
  );
}

/** a estrela de cada pessoa da equipe: o conteúdo fica à mão em Minhas aulas e abre a lista de Montar plano */
export function Estrela({ treinoId, titulo, favorito, onMudou }: { treinoId: string; titulo: string; favorito: boolean; onMudou?: () => void }) {
  const qc = useQueryClient();
  const m = useMutation({ mutationFn: () => api.put(`/api/aprender/favoritos/${treinoId}`, { favorito: !favorito }), onSuccess: () => { for (const k of ["aprender", "busca-conteudo", "treinos", "cliente-aula"]) void qc.invalidateQueries({ queryKey: [k] }); onMudou?.(); }, onError: (e) => toast.error((e as Error).message) });
  const on = m.isPending ? !favorito : favorito;
  return <button type="button" aria-pressed={on} aria-label={`${on ? "Tirar das favoritas" : "Favoritar"}: ${titulo}`} title={on ? "Tirar das favoritas" : "Favoritar"} disabled={m.isPending} onClick={() => m.mutate()} className="grid h-10 w-10 shrink-0 place-items-center rounded-full text-ink-soft hover:bg-canvas hover:text-ink"><Star className={cn("h-5 w-5", on && "fill-amber-400 text-amber-400")} /></button>;
}
