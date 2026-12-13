/**
 * Escolha de horário (adaptado do AgendaParceiro do Litoral): 14 dias em colunas, botões de hora livres vindos de `base`
 * (`/api/public/c/:token/slots` para o cliente; `/api/slots?…` para o Marketing). Toque na hora → onEscolher(inicio ISO).
 */
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { api } from "@/lib/api";
import { diaDe, hora } from "@/lib/agenda";
import { Button, LoadError, Spinner } from "@/components/ui";
import { cn } from "@/lib/cn";

const addDia = (d: string, n: number) => new Date(Date.parse(`${d}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const hojeSP = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
const SEM = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
const MES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
interface Resp { de: string; ate: string; slots: { inicio: string; fim: string }[]; meses_esgotados?: string[]; encerrado?: boolean }

export function EscolherHorario({ base, escolhido, onEscolher }: { base: string; escolhido: string | null; onEscolher: (inicio: string) => void }) {
  const [de, setDe] = useState(hojeSP());
  const q = useQuery({ queryKey: ["escolher-horario", base, de], queryFn: () => api.get<Resp>(`${base}${base.includes("?") ? "&" : "?"}de=${de}`) });
  const g = q.data;
  const [diaCel, setDiaCel] = useState<string | null>(null);
  const porDia = new Map<string, string[]>();
  for (const s of g?.slots ?? []) { const d = diaDe(s.inicio); porDia.set(d, [...(porDia.get(d) ?? []), s.inicio]); }
  const dias = g ? Array.from({ length: Math.max(1, Math.round((Date.parse(g.ate) - Date.parse(g.de)) / 86_400_000) + 1) }, (_, i) => addDia(g.de, i)) : [];
  const livres = dias.filter((d) => porDia.has(d)), aberto = diaCel && porDia.has(diaCel) ? diaCel : livres[0];
  const esg = [...(g?.meses_esgotados ?? [])].sort().at(-1), depois = esg ? new Date(Date.UTC(Number(esg.slice(0, 4)), Number(esg.slice(5, 7)), 1)).toISOString().slice(0, 10) : null;
  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2">
        <Button size="icon" variant="outline" className="h-9 w-9" aria-label="Anteriores" disabled={de <= hojeSP()} onClick={() => setDe(addDia(de, -14) < hojeSP() ? hojeSP() : addDia(de, -14))}><ChevronLeft className="h-4 w-4" /></Button>
        <Button size="sm" variant="outline" className="h-9" onClick={() => setDe(hojeSP())}>Hoje</Button>
        <Button size="icon" variant="outline" className="h-9 w-9" aria-label="Próximos" disabled={!!g?.encerrado} onClick={() => setDe(addDia(de, 14))}><ChevronRight className="h-4 w-4" /></Button>
        {g && <span className="text-sm text-ink-muted">{g.de.slice(8, 10)}/{g.de.slice(5, 7)} – {g.ate.slice(8, 10)}/{g.ate.slice(5, 7)}</span>}
        {q.isFetching && <Spinner className="h-4 w-4" />}
      </div>
      {!g && q.error ? <LoadError error={q.error} retry={() => q.refetch()} /> : !g ? <Spinner /> : g.encerrado ? <p className="rounded-2xl bg-canvas p-4 text-sm text-ink-muted">O contrato termina antes deste período.</p> : (
        <>
          {g.meses_esgotados?.length ? <p className="rounded-2xl bg-amber-950/50 px-4 py-2 text-sm text-amber-300">Cota do mês usada em {g.meses_esgotados.map((m) => MES[Number(m.slice(5, 7)) - 1]).join(", ")}; o próximo mês abre dia 01.{depois && !g.slots.length && <button type="button" onClick={() => setDe(depois)} className="ml-1.5 inline-flex min-h-9 items-center font-semibold underline underline-offset-2">Ver {MES[Number(depois.slice(5, 7)) - 1]}</button>}</p> : null}
          {/* celular: primeiro o dia, depois a hora, em botões grandes */}
          {livres.length > 0 && (
            <div className="space-y-4 sm:hidden">
              <div className="sem-barra -mx-4 flex gap-2 overflow-x-auto px-4 py-1">{livres.map((d) => { const dt = new Date(`${d}T12:00:00Z`), on = d === aberto; return (
                <button key={d} type="button" aria-pressed={on} onClick={() => setDiaCel(d)} className={cn("flex h-[68px] w-[60px] shrink-0 flex-col items-center justify-center rounded-2xl leading-none", on ? "bg-ink text-canvas" : "bg-surface ring-1 ring-line")}>
                  <span className="text-xs opacity-70">{SEM[dt.getUTCDay()]}</span><span className="my-1 text-xl font-semibold">{dt.getUTCDate()}</span><span className="text-[11px] opacity-70">{MES[dt.getUTCMonth()]}</span>
                </button>); })}</div>
              <div className="grid grid-cols-4 gap-2">{porDia.get(aberto!)!.map((h) => <button key={h} type="button" aria-pressed={escolhido === h} onClick={() => onEscolher(h)} className={cn("h-12 rounded-2xl text-[15px] font-semibold tabular-nums", escolhido === h ? "bg-[var(--escola,#ea580c)] text-white" : "bg-surface ring-1 ring-line")}>{hora(h)}</button>)}</div>
            </div>
          )}
          <div className={cn("sem-barra overflow-x-auto pb-1", livres.length ? "max-sm:hidden" : "hidden")}>
            <div className="flex gap-1.5">
              {dias.map((d) => {
                const horas = porDia.get(d) ?? [];
                const dt = new Date(`${d}T12:00:00Z`);
                return (
                  <div key={d} className="w-[72px] shrink-0">
                    <div className={cn("mb-1 rounded-lg py-1 text-center", horas.length ? "bg-canvas" : "text-ink-soft")}>
                      <span className="block text-[10px] uppercase text-ink-muted">{SEM[dt.getUTCDay()]}</span>
                      <span className="text-sm font-semibold">{dt.getUTCDate()} {MES[dt.getUTCMonth()]}</span>
                    </div>
                    <div className="flex flex-col gap-1">
                      {horas.map((h) => <button key={h} type="button" onClick={() => onEscolher(h)} className={cn("chip h-8 justify-center px-0 text-sm", escolhido === h && "chip-on")}>{hora(h)}</button>)}
                      {!horas.length && <span className="py-2 text-center text-[11px] text-ink-soft">—</span>}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
          {!g.slots.length && !g.meses_esgotados?.length && <p className="text-sm text-ink-muted">Nenhum horário livre nestes 14 dias. Tente os próximos.</p>}
        </>
      )}
    </div>
  );
}
