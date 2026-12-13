/** Quem o cliente quer ser: os seis personagens, com a força que ele já tem. */
import { jogo as J } from "@place2u/domain";
import { cn } from "@/lib/cn";
import { Heroi } from "./Heroi";
import type { PecaResumo } from "./tipos";

export const PECAS_NO_MAXIMO: PecaResumo[] = J.PECAS.map((p) => ({ id: p.id, nivel: 3 }));
export function EscolherHeroi({ valor, onChange, forma, pecas }: { valor: string | null; onChange: (id: J.AvatarId) => void; forma: number; pecas: PecaResumo[] }) {
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3" data-escolher-heroi>
      {J.AVATARES.map((a) => (
        <button key={a.id} type="button" aria-pressed={valor === a.id} onClick={() => onChange(a.id)}
          className={cn("group flex flex-col items-center rounded-2xl border px-2 pb-3 pt-4 text-center transition", valor === a.id ? "border-[var(--escola,#ff6f21)] bg-[var(--escola,#ff6f21)]/10 ring-1 ring-[var(--escola,#ff6f21)]" : "border-line hover:border-ink-soft")}>
          <Heroi avatar={a.id} forma={forma} pecas={pecas} className="h-36 w-full transition-transform duration-300 group-hover:scale-105 group-aria-pressed:scale-105" />
          <span className="mt-2 font-semibold">{a.nome}</span><span className="text-sm leading-snug text-ink-muted">{a.lema}</span>
        </button>
      ))}
    </div>
  );
}
