/** O conteúdo do curso ao lado da aula: módulos que abrem e fecham, cada um com quantas aulas já foram vistas. O da aula atual abre sozinho. */
import { useEffect, useState } from "react";
import { CheckCircle2, ChevronDown, Circle } from "lucide-react";
import { cn } from "@/lib/cn";

export interface ModuloCurso { id: string; titulo: string; aulas: { id: string; titulo: string; concluida: boolean }[] }
export function ModulosCurso({ modulos, aulaId, onAbrir }: { modulos: ModuloCurso[]; aulaId: string | null; onAbrir: (id: string) => void }) {
  const atual = modulos.find((m) => m.aulas.some((a) => a.id === aulaId))?.id;
  const [abertos, setAbertos] = useState<string[]>(atual ? [atual] : []);
  useEffect(() => { if (atual) setAbertos((x) => (x.includes(atual) ? x : [...x, atual])); }, [atual]);
  return (
    <nav aria-label="Aulas do curso" className="card divide-y divide-line overflow-hidden lg:max-h-[calc(100dvh-17rem)] lg:overflow-y-auto">
      {modulos.map((m) => {
        const aberto = abertos.includes(m.id);
        return (
          <div key={m.id}>
            <button type="button" aria-expanded={aberto} aria-controls={`modulo-${m.id}`} onClick={() => setAbertos((x) => (aberto ? x.filter((i) => i !== m.id) : [...x, m.id]))} className="flex min-h-14 w-full items-center gap-3 px-4 py-3 text-left hover:bg-canvas">
              <span className="min-w-0 flex-1"><span className="block text-sm font-semibold leading-snug">{m.titulo}</span><span className="block text-xs tabular-nums text-ink-muted">{m.aulas.filter((a) => a.concluida).length} de {m.aulas.length} {m.aulas.length === 1 ? "aula" : "aulas"}</span></span>
              <ChevronDown aria-hidden className={cn("h-4 w-4 shrink-0 text-ink-soft transition-transform", aberto && "rotate-180")} />
            </button>
            <ul id={`modulo-${m.id}`} hidden={!aberto} className="space-y-0.5 px-2 pb-3">
              {m.aulas.map((x) => (
                <li key={x.id}><button type="button" aria-current={x.id === aulaId ? "true" : undefined} onClick={() => onAbrir(x.id)} className={cn("flex min-h-11 w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-sm hover:bg-canvas", x.id === aulaId && "bg-canvas font-semibold")}>
                  {x.concluida ? <CheckCircle2 aria-label="Assistida" className="h-4 w-4 shrink-0 text-emerald-400" /> : <Circle aria-hidden className={cn("h-4 w-4 shrink-0", x.id === aulaId ? "text-[var(--escola,#ff6f21)]" : "text-ink-soft")} />}<span className="min-w-0 flex-1">{x.titulo}</span>
                </button></li>
              ))}
            </ul>
          </div>
        );
      })}
    </nav>
  );
}
