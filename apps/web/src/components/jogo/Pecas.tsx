/** Medalhas e barra de nível: o que o seller já conquistou e o que falta. */
import { Award, Boxes, Compass, Crown, DoorOpen, Flag, Footprints, Handshake, Hourglass, Lamp, Megaphone, Mountain, Shield, Shirt, Swords, type LucideIcon } from "lucide-react";
import { jogo as J } from "@place2u/domain";
import { cn } from "@/lib/cn";

const ICONE: Record<J.PecaId, LucideIcon> = { armadura: Shirt, lanterna: Lamp, bussola: Compass, botas: Footprints, escudo: Shield, capa: Megaphone };
export const IconePeca = ({ id, className }: { id: J.PecaId; className?: string }) => { const I = ICONE[id]; return <I className={className} aria-hidden />; };

const DESENHO: Record<string, LucideIcon> = { entrada: DoorOpen, primeira: Footprints, reuniao: Handshake, prazo: Hourglass, voz: Megaphone, dez: Flag, equipado: Swords, cinto: Boxes, dominio: Award, formador: Award, certificado: Crown, personagens: Flag, validadas: Shield, etapas: Mountain, missoes: Boxes, ouvido: Megaphone };
export function Medalhas({ medalhas, className }: { medalhas: J.Medalha[]; className?: string }) {
  const lista = [...medalhas].sort((a, b) => Number(b.ganha) - Number(a.ganha) || b.feito / b.total - a.feito / a.total);
  return (
    <ul className={cn("grid grid-cols-2 gap-x-5 gap-y-6 sm:grid-cols-3 lg:grid-cols-4", className)}>
      {lista.map((m) => { const I = DESENHO[m.id] ?? (m.id.startsWith("etapa-") ? Mountain : Award); return (
        <li key={m.id} className="min-w-0 text-center" data-medalha={m.ganha ? "ganha" : "falta"}>
          <svg viewBox="0 0 80 84" className="mx-auto h-[76px] w-[72px]" aria-hidden>
            <path d="M25 48 16 80l13-5 8 9 5-30zM55 48l9 32-13-5-8 9-5-30z" fill={m.ganha ? "var(--escola,#ff6f21)" : "rgb(var(--c-line))"} />
            <circle cx="40" cy="34" r="31" fill={m.ganha ? "#ffc857" : "rgb(var(--c-canvas))"} stroke={m.ganha ? "#d99a1e" : "rgb(var(--c-line))"} strokeWidth="4" strokeDasharray={m.ganha ? undefined : "5 5"} />
            <foreignObject x="24" y="18" width="32" height="32"><I style={{ width: 32, height: 32 }} color={m.ganha ? "#5b3d04" : "rgb(var(--c-ink-soft))"} strokeWidth={1.8} /></foreignObject>
          </svg>
          <p className={cn("mt-2 text-sm font-semibold", !m.ganha && "text-ink-muted")}>{m.nome}</p>
          <p className="mt-0.5 text-xs leading-snug text-ink-muted">{m.ganha ? "Conquistada" : <>{m.como}{m.total > 1 && <span className="tabular-nums"> {m.feito} de {m.total}.</span>}</>}</p>
        </li>); })}
    </ul>
  );
}
export const BarraForca = ({ jogo }: { jogo: { nivel: number; no_nivel: { feito: number; total: number } } }) => (
  <div><div className="h-2.5 overflow-hidden rounded-full bg-ink/10" role="progressbar" aria-valuemin={0} aria-valuemax={jogo.no_nivel.total} aria-valuenow={jogo.no_nivel.feito} aria-label={`Força para o nível ${jogo.nivel + 1}`}><div className="h-full rounded-full bg-[var(--escola,#ff6f21)] transition-[width] duration-1000" style={{ width: `${Math.max(3, (100 * jogo.no_nivel.feito) / jogo.no_nivel.total)}%` }} /></div>
    <p className="mt-1.5 text-sm text-ink-muted">Faltam {jogo.no_nivel.total - jogo.no_nivel.feito} de força para o nível {jogo.nivel + 1}.</p></div>
);
