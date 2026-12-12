/** Avisos antecipados no calendário ("Faltam 30 dias: Black Friday"), para a equipe se planejar. Regra dos dias: packages/domain/src/datas.ts */
import { datas as D } from "@place2u/domain";
import type { DataImportante } from "@/lib/datas";
import { addDays, todayISO } from "@/lib/format";
import { DataPopover } from "@/components/datas/IconeData";
import { cn } from "@/lib/cn";

export type Aviso = { d: DataImportante; faltam: number };
export type AvisosDoDia = Map<string, Aviso[]>;
/** até onde buscar as datas para saber os avisos de um período que termina em `ate` */
export const ateComAvisos = (ate: string) => addDays(ate, D.AVISOS_ANTES[0]);
/** os de dias que já passaram não ajudam mais ninguém a planejar */
export const avisosDe = (datas: DataImportante[], de: string, ate: string): AvisosDoDia => D.avisosPorDia(datas, de < todayISO() ? todayISO() : de, ate);

/** `curto` = só "30 d" (mês no celular); `linha` = tudo em uma linha */
export function AvisoPrevio({ a, curto, linha, className }: { a: Aviso; curto?: boolean; linha?: boolean; className?: string }) {
  const texto = `Faltam ${a.faltam} dias: ${a.d.titulo}`;
  return (
    <DataPopover d={a.d}>
      <button type="button" title={texto} aria-label={texto} data-aviso={a.faltam} className={cn("block w-full min-w-0 rounded-md px-1.5 py-0.5 text-left text-[11px] leading-[1.3] hover:bg-canvas", curto && "px-0 text-center", className)}>
        {curto ? <span className="font-semibold tabular-nums text-brand-800">{a.faltam} d</span>
          : linha ? <span className="block truncate"><span className="font-semibold tabular-nums text-brand-800">Em {a.faltam} dias</span> <span className="text-ink-muted">{a.d.titulo}</span></span>
          : <><span className="block tabular-nums text-ink-muted">Faltam <b className="font-semibold text-brand-800">{a.faltam} dias</b></span><span className="block truncate font-medium text-ink">{a.d.titulo}</span></>}
      </button>
    </DataPopover>
  );
}

const MAX = 2, ALTO = 34;
/** a linha "Para planejar" do multicalendário, embaixo da faixa de eventos */
export function FaixaAvisos({ avisos, dias, cellW, canto }: { avisos: AvisosDoDia; dias: string[]; cellW: number; canto: React.ReactNode }) {
  const maior = Math.min(MAX, Math.max(0, ...dias.map((d) => avisos.get(d)?.length ?? 0)));
  if (!maior) return null;
  return (
    <div className="flex border-t border-line/60" data-faixa-avisos>
      {canto}
      {dias.map((d) => { const l = avisos.get(d) ?? [], cabem = l.length > MAX ? 1 : MAX; return (
        <div key={d} className="shrink-0 overflow-hidden border-r border-line/60 px-0.5" style={{ width: cellW, height: maior * ALTO + 4 }}>
          {l.slice(0, cabem).map((a) => <AvisoPrevio key={`${a.d.id}-${a.faltam}`} a={a} />)}
          {l.length > cabem && <span title={l.slice(cabem).map((a) => `Faltam ${a.faltam} dias: ${a.d.titulo}`).join("\n")} className="block px-1.5 text-[11px] font-semibold text-ink-muted">+{l.length - cabem} avisos</span>}
        </div>); })}
    </div>
  );
}
