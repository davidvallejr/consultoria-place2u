/**
 * Agenda individual no formato do Google Agenda (/agenda/pessoa/:id): semana de segunda a domingo, horas na vertical,
 * a disponibilidade em faixa clara, compromissos do sistema + o que veio do Google dele (indexado). A gestão e o Sucesso do
 * Cliente abrem a de qualquer um; o prestador abre a própria (e bloqueia horário por aqui).
 */
import { useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, ChevronLeft, ChevronRight, Lock, Plus } from "lucide-react";
import { api } from "@/lib/api";
import { corDe, diaDe, hora, type Agenda, type Evento, type Janelas, type DiaSemana } from "@/lib/agenda";
import { agendaDeTodos, useMe } from "@/lib/session";
import { Button, LoadError, Spinner } from "@/components/ui";
import { BloquearDialog } from "@/components/agenda/BloquearDialog";
import { MarcarConsultoriaDialog } from "@/components/agenda/MarcarConsultoriaDialog";
import { semEco } from "@/components/EventoDialogs";
import { ChipData } from "@/components/datas/IconeData";
import { AvisoPrevio, ateComAvisos, avisosDe } from "@/components/datas/AvisosPrevios";
import { Marca } from "@/components/datas/FaixaDatas";
import { cobre, daPessoa, datasQuery } from "@/lib/datas";
import { cn } from "@/lib/cn";

const H0 = 7, H1 = 22, PX = 44; // 07h–22h, 44 px por hora
const somaDias = (d: string, n: number) => new Date(Date.parse(`${d}T12:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
const segunda = (d: string) => { const w = new Date(`${d}T12:00:00Z`).getUTCDay(); return somaDias(d, w === 0 ? -6 : 1 - w); };
const minDoDia = (iso: string) => { const [h, m] = hora(iso).split(":").map(Number); return h * 60 + m; };
const hojeSP = () => diaDe(new Date().toISOString());
/** getUTCDay() → chave e rótulo (domingo = 0) */
const SEMANA: { key: DiaSemana; label: string }[] = [{ key: "dom", label: "Dom" }, { key: "seg", label: "Seg" }, { key: "ter", label: "Ter" }, { key: "qua", label: "Qua" }, { key: "qui", label: "Qui" }, { key: "sex", label: "Sex" }, { key: "sab", label: "Sáb" }];

export default function AgendaPessoaPage() {
  const { id = "" } = useParams();
  const me = useMe();
  const [ini, setIni] = useState(() => segunda(hojeSP()));
  const [bloquear, setBloquear] = useState(false), [consultoria, setConsultoria] = useState(false);
  const dias = Array.from({ length: 7 }, (_, i) => somaDias(ini, i));
  const q = useQuery({ queryKey: ["agenda", "pessoa", id, ini], queryFn: () => api.get<Agenda & { eventos: Evento[] }>(`/api/agenda?de=${ini}&dias=7`) });
  const qDatas = useQuery(datasQuery(ini, ateComAvisos(dias[6]!)));
  const datas = (qDatas.data?.datas ?? []).filter((d) => d.alcance === "empresa" || daPessoa(d, id));
  const avisos = avisosDe(datas, ini, dias[6]!);
  const pessoa = useQuery({ queryKey: ["especialista", id], queryFn: () => api.get<{ nome: string; janelas: Janelas | null; cargo: string | null; nivel_fila: string | null; google_conectado?: boolean }>(`/api/especialistas/${id}`) });
  const evs = useMemo(() => (q.data?.eventos ?? []).filter((e) => e.status !== "cancelado" && (e.especialista_id === id || (e.participantes ?? []).includes(id))), [q.data, id]);
  const souEu = me.data?.especialistaId === id, gestor = agendaDeTodos(me.data);
  const nome = pessoa.data?.nome ?? q.data?.especialistas.find((p) => p.id === id)?.nome ?? "";
  const agora = new Date(), hojeD = hojeSP();
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Link to="/agenda" className="inline-flex items-center gap-1 text-sm text-ink-muted hover:text-ink"><ArrowLeft className="h-4 w-4" />Agenda</Link>
        <h1 className="mr-2 text-2xl font-semibold">{nome || "…"}</h1>
        <Button size="sm" variant="outline" onClick={() => setIni(segunda(hojeSP()))}>Hoje</Button>
        <button type="button" aria-label="Semana anterior" onClick={() => setIni(somaDias(ini, -7))} className="rounded-full p-1.5 hover:bg-canvas"><ChevronLeft className="h-5 w-5" /></button>
        <button type="button" aria-label="Próxima semana" onClick={() => setIni(somaDias(ini, 7))} className="rounded-full p-1.5 hover:bg-canvas"><ChevronRight className="h-5 w-5" /></button>
        <span className="text-sm text-ink-muted">{new Date(`${ini}T12:00:00Z`).toLocaleDateString("pt-BR", { day: "numeric", month: "short" })} – {new Date(`${somaDias(ini, 6)}T12:00:00Z`).toLocaleDateString("pt-BR", { day: "numeric", month: "short", year: "numeric" })}</span>
        {q.isFetching && <Spinner className="h-4 w-4" />}
        <div className="ml-auto flex gap-2">
          {souEu && <Button size="sm" variant="outline" onClick={() => setBloquear(true)}><Lock className="h-4 w-4" />Bloquear horário</Button>}
          {gestor && <Button size="sm" onClick={() => setConsultoria(true)}><Plus className="h-4 w-4" />Marcar consultoria</Button>}
        </div>
      </div>
      {q.error ? <LoadError error={q.error} retry={() => q.refetch()} /> : (
        <div className="overflow-x-auto rounded-2xl border border-line bg-surface" data-agenda-pessoa>
          <div className="grid min-w-[760px]" style={{ gridTemplateColumns: `52px repeat(7, 1fr)` }}>
            <div />
            {dias.map((d) => { const dt = new Date(`${d}T12:00:00Z`); return (
              <div key={d} className="border-b border-l border-line py-2 text-center">
                <div className="text-[11px] uppercase text-ink-muted">{SEMANA[dt.getUTCDay()].label}</div>
                <div className={cn("mx-auto mt-0.5 flex h-8 w-8 items-center justify-center rounded-full text-lg", d === hojeD && "bg-brand-700 text-white")}>{dt.getUTCDate()}</div>
                <div className="mt-1 space-y-[3px] px-1">{datas.filter((x) => cobre(x, d)).map((x) => (x.alcance === "pessoal" ? <ChipData key={x.id} d={x} /> : <Marca key={x.id} d={x} pequeno className="min-h-9 w-full" />))}{(avisos.get(d) ?? []).map((a) => <AvisoPrevio key={`${a.d.id}-${a.faltam}`} a={a} />)}</div>
              </div>); })}
            <div className="relative" style={{ height: (H1 - H0) * PX }}>
              {Array.from({ length: H1 - H0 }, (_, i) => <span key={i} className="absolute right-1.5 -translate-y-2 text-[10px] text-ink-soft" style={{ top: i * PX }}>{i ? `${String(H0 + i).padStart(2, "0")}:00` : ""}</span>)}
            </div>
            {dias.map((d) => {
              const dw = SEMANA[new Date(`${d}T12:00:00Z`).getUTCDay()].key;
              const faixas = (dw && pessoa.data?.janelas?.[dw]) || [];
              const doDia = semEco(evs.filter((e) => diaDe(e.inicio) === d), datas.filter((x) => cobre(x, d)));
              return (
                <div key={d} className="relative border-l border-line" style={{ height: (H1 - H0) * PX }}>
                  {Array.from({ length: H1 - H0 }, (_, i) => <div key={i} className="absolute inset-x-0 border-t border-line/60" style={{ top: i * PX }} />)}
                  {faixas.map((f, i) => { const [a, b] = f.ini.split(":").map(Number), [c, e2] = f.fim.split(":").map(Number); const t = Math.max(0, (a * 60 + b - H0 * 60) / 60 * PX), h = ((c * 60 + e2) - (a * 60 + b)) / 60 * PX;
                    return <div key={i} title="Disponível" className="absolute inset-x-0 bg-emerald-500/[0.07]" style={{ top: t, height: h }} />; })}
                  {d === hojeD && <div className="absolute inset-x-0 z-20 h-0.5 bg-coral-500" style={{ top: (agora.getHours() * 60 + agora.getMinutes() - H0 * 60) / 60 * PX }} />}
                  {doDia.map((e) => {
                    const t = (minDoDia(e.inicio) - H0 * 60) / 60 * PX, h = Math.max(18, (minDoDia(e.fim) - minDoDia(e.inicio)) / 60 * PX - 2);
                    const google = e.origem === "google_busy" || e.origem === "google_sync";
                    return (
                      <div key={e.id} title={`${hora(e.inicio)}–${hora(e.fim)} · ${e.titulo}`} className={cn("absolute left-0.5 right-1 z-10 overflow-hidden rounded-md px-1.5 py-0.5 text-[11px] leading-tight text-white shadow-sm", google && "opacity-80 [background-image:repeating-linear-gradient(45deg,transparent,transparent_4px,rgba(255,255,255,.12)_4px,rgba(255,255,255,.12)_8px)]")}
                        style={{ top: Math.max(0, t), height: h, background: corDe(e) }}>
                        <div className="truncate font-semibold">{e.tipo === "pessoal" && !google ? "🔒 " : ""}{e.cliente_empresa || e.cliente_nome || e.titulo}</div>
                        {h > 30 && <div className="truncate opacity-85">{hora(e.inicio)}–{hora(e.fim)}{google ? " · Google" : ""}</div>}
                      </div>
                    );
                  })}
                </div>
              );
            })}
          </div>
        </div>
      )}
      <p className="text-xs text-ink-soft">Verde: horário de atendimento. Listrado: compromisso do Google.</p>
      {souEu && <BloquearDialog aberto={bloquear} especialistaId={id} onClose={() => setBloquear(false)} />}
      {gestor && <MarcarConsultoriaDialog aberto={consultoria} onClose={() => setConsultoria(false)} />}
    </div>
  );
}
