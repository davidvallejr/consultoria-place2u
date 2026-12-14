/** Quem representa o cliente, e como essa pessoa muda de vendedor a empresário. */
import { evolucao as E, jogo as J } from "@place2u/domain";
import { cn } from "@/lib/cn";
import { Heroi } from "./Heroi";

export function EscolherHeroi({ valor, onChange, forma, nome }: { /** do cliente: o personagem escolhido leva o nome dele */ nome: string; valor: string | null; onChange: (id: J.AvatarId) => void; forma: number }) {
  const ela = J.avatarDe(valor)?.ela;
  return (
    <div className="space-y-7" data-escolher-heroi>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
        {J.AVATARES.map((a) => { const dele = valor === a.id, [traco, ...resto] = a.lema.split(". "); return (
          <button key={a.id} type="button" aria-pressed={valor === a.id} onClick={() => onChange(a.id)}
            className={cn("group flex flex-col items-center rounded-2xl border px-2 pb-3 pt-4 text-center transition", valor === a.id ? "border-[var(--escola,#ff6f21)] bg-[var(--escola,#ff6f21)]/10 ring-1 ring-[var(--escola,#ff6f21)]" : "border-line hover:border-ink-soft")}>
            <Heroi avatar={a.id} forma={forma} className="h-36 w-full" />
            <span className="mt-2 font-semibold">{dele ? nome : traco}</span><span className="text-sm leading-snug text-ink-muted">{dele ? a.lema : resto.join(". ")}</span>
          </button>); })}
      </div>
      {valor && <div data-carreira><p className="font-semibold">A evolução de {nome}</p>
        <ol className="mt-3 grid grid-cols-5 gap-1">{E.ESTAGIOS.map((e, i) => (
          <li key={e.nome} className="min-w-0 text-center"><Heroi avatar={valor} forma={i + 1} className="h-20 w-full sm:h-28" /><span className={cn("mt-1 block text-[11px] leading-tight sm:text-sm", i + 1 === forma ? "font-semibold" : "text-ink-muted")}>{(ela ? e.ela : e.nome).split(" ")[0]}</span></li>))}</ol></div>}
    </div>
  );
}
