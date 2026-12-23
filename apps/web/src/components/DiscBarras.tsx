/** Estilo de comunicação (DISC) em barras, com a cor e a letra de cada traço, e a leitura pelos dois traços mais fortes. */
import { desenvolvimento as D } from "@place2u/domain";

/** paleta do Painel do Squad: sempre acompanhada da letra (cor sozinha não informa) */
export const COR_DISC: Record<D.Traco, string> = { D: "#C84A4A", I: "#E0A938", S: "#5B9D7D", C: "#4A6FA5" };

export function DiscBarras({ disc }: { disc: D.Disc | null }) {
  const l = D.lerDisc(disc);
  if (!disc || !l) return null;
  return (
    <div className="mt-4 rounded-2xl bg-canvas p-3 text-sm">
      <div className="font-semibold">Estilo: {l.nome}</div>
      <ul className="mt-2 space-y-1.5">
        {(Object.keys(D.DISC) as D.Traco[]).map((t) => (
          <li key={t} className="grid grid-cols-[7.5rem_minmax(0,1fr)_2.5rem] items-center gap-2 text-xs">
            <span className={l.tracos.includes(t) ? "font-semibold" : "text-ink-muted"}>{t} · {D.DISC[t].nome}</span>
            <span aria-hidden className="h-2 overflow-hidden rounded-full bg-ink/10"><span className="block h-full rounded-full" style={{ width: `${Math.min(100, disc[t])}%`, background: COR_DISC[t] }} /></span>
            <span className="text-right tabular-nums">{disc[t]}%</span>
          </li>
        ))}
      </ul>
      <div className="mt-3 text-ink-muted"><span className="font-semibold text-ink">Flui melhor com cliente:</span> {l.flui.join(", ").toLowerCase()}.</div>
      {l.cuidados.length > 0 && <>
        <div className="mt-2 font-semibold">Como conduzir os demais</div>
        <ul className="mt-0.5 space-y-0.5 text-ink-muted">{l.cuidados.map(([perfil, dica]) => <li key={perfil}><span className="text-ink">{perfil}:</span> {dica}</li>)}</ul>
      </>}
    </div>
  );
}
