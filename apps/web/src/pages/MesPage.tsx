/**
 * Visão mensal clássica (7×6) de UM especialista: seletor no topo (o especialista logado só vê o próprio),
 * mesmos chips do multicalendário; clique no dia abre a coluna do dia com as horas 07–21.
 */
import { useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight, LayoutGrid, Plus } from "lucide-react";
import { useMe } from "@/lib/session";
import { agendaQuery, corDe, diaDe, hora, mesDe, somaMes, type Evento } from "@/lib/agenda";
import { MESES_LONGOS, addDays, parseDate, todayISO } from "@/lib/format";
import { Button, Dialog, LoadError, Select, Spinner } from "@/components/ui";
import { Chip, DetalheEvento, MarcarDialog, ehOcupado, semEco, type MarcarInicial } from "@/components/EventoDialogs";
import { ChipData } from "@/components/datas/IconeData";
import { AvisoPrevio, ateComAvisos, avisosDe } from "@/components/datas/AvisosPrevios";
import { Marca } from "@/components/datas/FaixaDatas";
import { cobre, daPessoa, datasQuery } from "@/lib/datas";
import { cn } from "@/lib/cn";

const WD = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
const H0 = 7, H1 = 21, PX_HORA = 48;

export default function MesPage() {
  const me = useMe();
  const [sp, setSp] = useSearchParams();
  const today = todayISO();
  const mes = sp.get("mes") ?? mesDe(today);
  const q = useQuery(agendaQuery(mes));
  const especialistas = q.data?.especialistas ?? [];
  const eid = sp.get("especialista") ?? me.data?.especialistaId ?? especialistas[0]?.id ?? "";
  const esp = especialistas.find((e) => e.id === eid);
  const set = (k: string, v: string) => { const p = new URLSearchParams(sp); p.set(k, v); setSp(p, { replace: true }); };
  const [aberto, setAberto] = useState<Evento | null>(null);
  const [dia, setDia] = useState<string | null>(null);
  const [marcar, setMarcar] = useState<MarcarInicial | null>(null);

  const porDia = useMemo(() => {
    const m = new Map<string, Evento[]>();
    for (const e of q.data?.eventos ?? []) { if (e.especialista_id !== eid && !(e.participantes ?? []).includes(eid)) continue; const k = diaDe(e.inicio); m.set(k, [...(m.get(k) ?? []), e]); }
    for (const l of m.values()) l.sort((a, b) => a.inicio.localeCompare(b.inicio));
    return m;
  }, [q.data, eid]);
  // grade 7×6 começando no domingo da semana do dia 01
  const primeiro = parseDate(mes).getDay();
  const celulas = Array.from({ length: 42 }, (_, i) => addDays(mes, i - primeiro));
  const dt = parseDate(mes);
  const qDatas = useQuery(datasQuery(celulas[0]!, ateComAvisos(celulas[41]!)));
  const datasEm = (d: string) => (qDatas.data?.datas ?? []).filter((x) => cobre(x, d) && (x.alcance === "empresa" || daPessoa(x, eid)));
  const avisos = avisosDe(qDatas.data?.datas ?? [], celulas[0]!, celulas[41]!);

  return (
    <div className="page py-5">
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <h1 className="mr-2 text-xl font-bold tracking-tight first-letter:uppercase">{MESES_LONGOS[dt.getMonth()]} {dt.getFullYear()}</h1>
        <Button variant="outline" size="icon" className="h-9 w-9" aria-label="Mês anterior" onClick={() => set("mes", somaMes(mes, -1))}><ChevronLeft className="h-4 w-4" /></Button>
        <Button variant="outline" size="sm" className="h-9" onClick={() => set("mes", mesDe(today))}>Hoje</Button>
        <Button variant="outline" size="icon" className="h-9 w-9" aria-label="Próximo mês" onClick={() => set("mes", somaMes(mes, 1))}><ChevronRight className="h-4 w-4" /></Button>
        {especialistas.length > 1 && <Select value={eid} onChange={(e) => set("especialista", e.target.value)} className="h-9 w-56 py-0 text-sm">{especialistas.map((e) => <option key={e.id} value={e.id}>{e.nome}</option>)}</Select>}
        {esp && <span className="h-3 w-3 rounded-full" style={{ background: esp.cor }} />}
        {q.isFetching && <Spinner className="h-4 w-4" />}
        <div className="ml-auto flex items-center gap-2">
          {me.data && <Button size="sm" className="h-9" onClick={() => setMarcar({ especialista_id: eid })}><Plus className="h-4 w-4" />Marcar</Button>}
          <div className="flex rounded-full bg-canvas p-1 text-xs font-semibold">
            <Link to="/agenda" className="flex items-center gap-1 rounded-full px-3 py-1.5 text-ink-muted hover:text-ink"><LayoutGrid className="h-3.5 w-3.5" />Multi</Link>
            <span className="rounded-full bg-surface px-3 py-1.5 shadow-card">Mês</span>
          </div>
        </div>
      </div>
      {q.error ? <LoadError error={q.error} retry={() => q.refetch()} /> : !q.data ? <div className="flex h-[40vh] items-center justify-center"><Spinner className="h-7 w-7" /></div> : (
        <div className="card overflow-hidden">
          <div className="grid grid-cols-7 border-b border-line bg-canvas/60 text-center text-[11px] font-semibold uppercase text-ink-muted">{WD.map((w) => <div key={w} className="py-2">{w}</div>)}</div>
          <div className="grid grid-cols-7">
            {celulas.map((d, i) => {
              const fora = d.slice(0, 7) !== mes.slice(0, 7);
              const ds = datasEm(d), av = avisos.get(d) ?? [], evs = semEco(porDia.get(d) ?? [], ds), cabem = Math.max(1, 4 - Math.min(2, ds.length) - Math.min(1, av.length));
              return (
                <div key={d} role="button" tabIndex={0} onClick={() => setDia(d)} onKeyDown={(e) => e.key === "Enter" && setDia(d)}
                  className={cn("flex min-h-[96px] cursor-pointer flex-col gap-[3px] border-b border-line/60 p-1 text-left hover:bg-brand-50 sm:min-h-[112px]", i % 7 !== 6 && "border-r", fora && "bg-surface text-ink-soft", d === today && "bg-brand-50/40")}>
                  <span className={cn("mb-0.5 flex h-6 w-6 items-center justify-center rounded-full text-xs font-semibold", d === today && "bg-ink text-canvas")}>{Number(d.slice(8, 10))}</span>
                  {ds.slice(0, 2).map((x) => (x.alcance === "pessoal" ? <ChipData key={x.id} d={x} compacto={window.innerWidth < 640} /> : <Marca key={x.id} d={x} pequeno className={cn("h-8 w-full shrink-0 max-sm:justify-center max-sm:px-0 max-sm:[&>span:last-child]:hidden", fora && "opacity-50")} />))}
                  {av.slice(0, 1).map((a) => <AvisoPrevio key={a.d.id} a={a} linha curto={window.innerWidth < 640} className={cn("shrink-0", fora && "opacity-50")} />)}
                  {evs.slice(0, cabem).map((e) => <Chip key={e.id} e={e} compacto={window.innerWidth < 640} />)}
                  {evs.length > cabem || ds.length > 2 || av.length > 1 ? <span className="px-1 text-[10px] font-semibold text-ink-muted">+{Math.max(0, evs.length - cabem) + Math.max(0, ds.length - 2) + Math.max(0, av.length - 1)} mais</span> : null}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* coluna do dia: horas 07–21 com os eventos posicionados pelo horário */}
      <Dialog open={!!dia} onOpenChange={(v) => !v && setDia(null)} side size="sm" title={dia ? parseDate(dia).toLocaleDateString("pt-BR", { weekday: "long", day: "2-digit", month: "long" }) : ""} description={esp?.nome}
        footer={dia && dia >= today && me.data ? <Button size="sm" onClick={() => { setMarcar({ especialista_id: eid, dia }); }}><Plus className="h-4 w-4" />Marcar neste dia</Button> : undefined}>
        {dia && datasEm(dia).length > 0 && <div className="mb-5 space-y-1.5">{datasEm(dia).map((x) => <ChipData key={x.id} d={x} className="h-8 px-2 text-sm" />)}</div>}
        {dia && !!avisos.get(dia)?.length && <div className="mb-5"><p className="mb-1 text-xs font-semibold text-ink-muted">Para planejar</p>{avisos.get(dia)!.map((a) => <AvisoPrevio key={a.d.id} a={a} linha className="-mx-1.5 text-sm" />)}</div>}
        {dia && (
          <div className="relative" style={{ height: (H1 - H0) * PX_HORA }}>
            {Array.from({ length: H1 - H0 }, (_, i) => (
              <div key={i} className="absolute left-0 right-0 flex border-t border-line/70 text-[10px] text-ink-soft" style={{ top: i * PX_HORA, height: PX_HORA }}><span className="w-10 -translate-y-2 bg-surface pr-1 text-right tabular-nums">{String(H0 + i).padStart(2, "0")}:00</span></div>
            ))}
            {semEco(porDia.get(dia) ?? [], datasEm(dia)).map((e) => {
              const [h, m] = hora(e.inicio).split(":").map(Number), [h2, m2] = hora(e.fim).split(":").map(Number);
              const top = ((h - H0) * 60 + m) * (PX_HORA / 60), alt = Math.max(22, ((h2 - h) * 60 + (m2 - m)) * (PX_HORA / 60) - 2);
              const cor = corDe(e), oc = ehOcupado(e), pend = !oc && e.confirmacao === "pendente" && !!e.cliente_id && e.status === "marcado";
              return (
                <button key={e.id} type="button" onClick={() => setAberto(e)} className={cn("absolute left-11 right-1 overflow-hidden rounded-lg border px-2 py-1 text-left text-xs font-semibold", oc ? "border-line bg-surface text-ink-muted" : pend ? "border-dashed bg-surface opacity-70" : "text-white")}
                  style={{ top, height: alt, ...(oc ? {} : pend ? { borderColor: cor, color: cor } : { background: cor, borderColor: cor }) }}>
                  <span className="tabular-nums">{hora(e.inicio)}–{hora(e.fim)}</span> {oc ? "Ocupado" : e.titulo.replace(/^\[Place2u\]\s*/, "")}
                </button>
              );
            })}
          </div>
        )}
      </Dialog>
      <DetalheEvento e={aberto} onClose={() => setAberto(null)} />
      <MarcarDialog aberto={!!marcar} inicial={marcar ?? {}} especialistas={especialistas} onClose={() => setMarcar(null)} />
    </div>
  );
}
