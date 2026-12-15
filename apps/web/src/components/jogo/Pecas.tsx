/** Conquistas e barra de nível: o que o seller já conquistou e o que falta. */
import { Award, Boxes, Building2, Calculator, ClipboardList, DoorOpen, Flag, Footprints, Handshake, Hourglass, Image, Megaphone, MessageCircle, Mountain, Shield, Truck, type LucideIcon } from "lucide-react";
import { jogo as J } from "@place2u/domain";
import { cn } from "@/lib/cn";
import { Reacao } from "./Guia";

const ICONE: Record<J.PecaId, LucideIcon> = { armadura: Building2, lanterna: Image, bussola: Calculator, botas: Truck, escudo: MessageCircle, capa: Megaphone };
export const IconePeca = ({ id, className }: { id: J.PecaId; className?: string }) => { const I = ICONE[id]; return <I className={className} aria-hidden />; };

const DESENHO: Record<string, LucideIcon> = { entrada: DoorOpen, primeira: Footprints, reuniao: Handshake, prazo: Hourglass, voz: Megaphone, dez: Flag, equipado: ClipboardList, cinto: Boxes, dominio: Award, formador: Award, certificado: Award, personagens: Flag, validadas: Shield, etapas: Mountain, missoes: Boxes, ouvido: Megaphone };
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
  <div><div className="h-2.5 overflow-hidden rounded-full bg-ink/10" role="progressbar" aria-valuemin={0} aria-valuemax={jogo.no_nivel.total} aria-valuenow={jogo.no_nivel.feito} aria-label={`Pontos para o nível ${jogo.nivel + 1}`}><div className="h-full rounded-full bg-[var(--escola,#ff6f21)] transition-[width] duration-1000" style={{ width: `${Math.max(3, (100 * jogo.no_nivel.feito) / jogo.no_nivel.total)}%` }} /></div>
    <p className="mt-1.5 text-sm text-ink-muted">Faltam {jogo.no_nivel.total - jogo.no_nivel.feito} pontos para o nível {jogo.nivel + 1}.</p></div>
);
/** o que cada pilar já pôs no negócio e o próximo equipamento */
export const Equipamentos = ({ pecas }: { pecas: J.Jogo["pecas"] }) => (
  <ul className="grid grid-cols-2 gap-2.5 sm:gap-3 lg:grid-cols-3" data-equipamentos>{pecas.map((p) => { const e = J.EQUIPAMENTOS[p.id], tem = p.nivel > 0; return (
    <li key={p.id} className={cn("flex flex-col gap-2.5 rounded-2xl p-3.5 ring-1 ring-line xl:flex-row xl:gap-3.5 xl:p-4", tem ? "bg-surface" : "bg-canvas")}>
      <span className={cn("grid h-12 w-12 shrink-0 place-items-center rounded-xl", tem ? "bg-[var(--escola,#ff6f21)] text-black" : "text-ink-soft ring-1 ring-dashed ring-line")}><IconePeca id={p.id} className="h-6 w-6" /></span>
      <div className="min-w-0"><p className="text-sm text-ink-muted">{p.poder}</p><p className="font-semibold leading-snug">{tem ? e[p.nivel - 1] : e[0]}</p>
        <p className="mt-1.5 flex gap-1" role="img" aria-label={`Nível ${p.nivel} de 3`}>{[1, 2, 3].map((n) => <span key={n} className={cn("h-1.5 w-7 rounded-full", p.nivel >= n ? "bg-[var(--escola,#ff6f21)]" : "bg-ink/15")} />)}</p>
        <p className="mt-1.5 text-sm text-ink-muted">{p.nivel === 3 ? "Completo." : !p.total ? "Nenhuma tarefa deste pilar na sua trilha agora." : tem ? `Próximo: ${e[p.nivel]!.toLowerCase()}. ${p.feitas} de ${p.total} tarefas.` : "Você ganha com a primeira tarefa."}</p></div>
    </li>); })}</ul>
);
/** o problema da etapa: enfraquece a cada tarefa concluída */
export function Problema({ etapa }: { etapa: J.EtapaJogo }) {
  const p = J.PROBLEMA[etapa.id], resta = etapa.total ? Math.round((100 * (etapa.total - etapa.feitas)) / etapa.total) : 0;
  return !p || !etapa.total ? null : (
    <div className="mb-5 flex items-center gap-4 border-b border-line pb-5" data-problema={etapa.id}>
      {/* David do Valle sente a dor do problema, pensa enquanto ele diminui e comemora quando acaba */}
      <Reacao pose={!etapa.faltam ? "vitoria" : etapa.missoes.some((m) => m.atrasada) ? "cabisbaixo" : etapa.feitas ? "pensa" : "desespero"} className="h-[84px] w-20 shrink-0" />
      <div className="min-w-0 flex-1"><div className="flex flex-wrap items-baseline justify-between gap-x-4"><p><span className="text-ink-muted">Problema para resolver: </span><span className="font-semibold">{p.nome}</span></p><p className="text-sm text-ink-muted">{etapa.faltam ? `${etapa.faltam === 1 ? "Falta 1 tarefa" : `Faltam ${etapa.faltam} tarefas`}` : "Resolvido"}</p></div>
      <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-emerald-600/25" role="progressbar" aria-label={`Quanto resta de: ${p.nome}`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={resta}><div className="h-full rounded-full bg-coral-600 transition-[width] duration-1000" style={{ width: `${resta}%` }} /></div>
      <p className="mt-1.5 text-sm text-ink-muted">{p.texto}</p></div>
    </div>);
}
