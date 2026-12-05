/** Painel do gestor (/dinamica): por especialista, horas por tipo (barra empilhada em CSS), reuniões × cota, tarefas atrasadas, próximos 7 dias sem janela. */
import { useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { api } from "@/lib/api";
import { TIPO, TIPOS, diasNoMes, mesDe, somaMes, type TipoEvento } from "@/lib/agenda";
import { MESES_LONGOS, addDays, dayMonth, parseDate, todayISO } from "@/lib/format";
import { Badge, Button, LoadError, PageHeader, Spinner } from "@/components/ui";
import { cn } from "@/lib/cn";

interface Dinamica {
  de: string; ate: string; hoje: string;
  especialistas: { id: string; nome: string; cor: string; funcao: "consultor" | "especialista"; horas: Partial<Record<TipoEvento, { horas: number; n: number }>>; contratos: { id: string; cliente: string; marcadas: number; cota: number }[];
    tarefas_atrasadas: { id: string; titulo: string; prazo: string; responsavel: string; cliente: string }[]; dias_sem_janela: string[] }[];
}

export default function DinamicaPage() {
  const [sp, setSp] = useSearchParams();
  const today = todayISO();
  const modo = sp.get("modo") === "semana" ? "semana" : "mes";
  const de = sp.get("de") ?? (modo === "semana" ? addDays(today, -((parseDate(today).getDay() + 6) % 7)) : mesDe(today));
  const ate = modo === "semana" ? addDays(de, 6) : addDays(de, diasNoMes(de) - 1);
  const set = (p: Record<string, string>) => { const n = new URLSearchParams(sp); for (const [k, v] of Object.entries(p)) n.set(k, v); setSp(n, { replace: true }); };
  const mover = (n: number) => set({ de: modo === "semana" ? addDays(de, 7 * n) : somaMes(de, n) });
  const q = useQuery({ queryKey: ["dinamica", de, ate], queryFn: () => api.get<Dinamica>(`/api/dinamica?de=${de}&ate=${ate}`) });
  const titulo = modo === "semana" ? `${dayMonth(de)} – ${dayMonth(ate)}` : `${MESES_LONGOS[parseDate(de).getMonth()]} ${parseDate(de).getFullYear()}`;
  const maxHoras = Math.max(1, ...(q.data?.especialistas ?? []).map((e) => Object.values(e.horas).reduce((s, h) => s + (h?.horas ?? 0), 0)));
  return (
    <div className="page py-6">
      <PageHeader title="Dinâmica do time" subtitle="Onde o tempo de cada especialista está indo, cota dos contratos e o que está atrasado."
        actions={<>
          <div className="flex rounded-full bg-canvas p-1 text-xs font-semibold">{(["semana", "mes"] as const).map((m) => <button key={m} type="button" onClick={() => { const n = new URLSearchParams(sp); n.set("modo", m); n.delete("de"); setSp(n, { replace: true }); }} className={cn("rounded-full px-3 py-1.5", modo === m ? "bg-surface shadow-card" : "text-ink-muted")}>{m === "semana" ? "Semana" : "Mês"}</button>)}</div>
          <Button variant="outline" size="icon" className="h-9 w-9" aria-label="Anterior" onClick={() => mover(-1)}><ChevronLeft className="h-4 w-4" /></Button>
          <span className="min-w-[9rem] text-center text-sm font-semibold first-letter:uppercase">{titulo}</span>
          <Button variant="outline" size="icon" className="h-9 w-9" aria-label="Próximo" onClick={() => mover(1)}><ChevronRight className="h-4 w-4" /></Button>
        </>} />
      {q.error ? <LoadError error={q.error} retry={() => q.refetch()} /> : !q.data ? <Spinner /> : (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-3 text-xs text-ink-muted">{TIPOS.map((t) => <span key={t.value} className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: t.cor }} />{t.label}</span>)}</div>
          {q.data.especialistas.map((e) => {
            const total = Object.values(e.horas).reduce((s, h) => s + (h?.horas ?? 0), 0);
            return (
              <section key={e.id} className="card p-5">
                <div className="flex flex-wrap items-center gap-3">
                  <span className="h-3 w-3 rounded-full" style={{ background: e.cor }} />
                  <h2 className="text-lg font-semibold tracking-tight">{e.nome}</h2>
                  <Badge>{e.funcao === "especialista" ? "especialista" : "consultor"}</Badge>
                  <span className="text-sm text-ink-muted">{total.toFixed(1)} h no período</span>
                  {e.tarefas_atrasadas.length > 0 && <Badge tone="bg-coral-950 text-coral-700 ring-coral-900">{e.tarefas_atrasadas.length} tarefa(s) atrasada(s)</Badge>}
                  {e.dias_sem_janela.length > 0 && <Badge tone="bg-amber-950/50 text-amber-300 ring-amber-900">{e.dias_sem_janela.length} dia(s) útil(eis) sem janela nos próximos 7</Badge>}
                </div>
                {/* barra empilhada em CSS */}
                <div className="mt-3 flex h-6 w-full overflow-hidden rounded-full bg-canvas" title={`${total.toFixed(1)} h`}>
                  {TIPOS.map((t) => { const h = e.horas[t.value]?.horas ?? 0; return h ? <div key={t.value} className="flex items-center justify-center text-[10px] font-semibold text-white" style={{ width: `${(h / maxHoras) * 100}%`, background: t.cor }} title={`${t.label}: ${h} h (${e.horas[t.value]?.n})`}>{h >= 2 ? `${h}h` : ""}</div> : null; })}
                </div>
                <div className="mt-4 grid gap-4 sm:grid-cols-3">
                  <div>
                    <p className="mb-1 text-xs font-semibold uppercase text-ink-soft">{e.funcao === "especialista" ? "Escalações × treinamentos" : "Reuniões × cota"}</p>
                    {e.funcao === "especialista" ? <p className="text-sm">{e.horas.escalacao?.n ?? 0} escalação(ões) · {e.horas.treinamento?.n ?? 0} treinamento(s) · {e.horas.gravacao?.n ?? 0} gravação(ões)</p> : !e.contratos.length ? <p className="text-sm text-ink-muted">Sem contrato ativo.</p> : <ul className="space-y-1 text-sm">{e.contratos.map((k) => <li key={k.id} className="flex justify-between gap-2"><span className="truncate">{k.cliente}</span><span className={cn("tabular-nums", k.marcadas < k.cota ? "text-amber-300" : "text-emerald-400")}>{k.marcadas}/{k.cota}</span></li>)}</ul>}
                  </div>
                  <div>
                    <p className="mb-1 text-xs font-semibold uppercase text-ink-soft">Tarefas atrasadas</p>
                    {!e.tarefas_atrasadas.length ? <p className="text-sm text-ink-muted">Nenhuma.</p> : <ul className="space-y-1 text-sm">{e.tarefas_atrasadas.slice(0, 6).map((t) => <li key={t.id} className="flex justify-between gap-2"><span className="truncate">{t.titulo} <span className="text-ink-soft">· {t.cliente}</span></span><span className="text-coral-700">{dayMonth(t.prazo)}</span></li>)}</ul>}
                  </div>
                  <div>
                    <p className="mb-1 text-xs font-semibold uppercase text-ink-soft">Horas por tipo</p>
                    <ul className="space-y-1 text-sm">{TIPOS.filter((t) => e.horas[t.value]).map((t) => <li key={t.value} className="flex justify-between"><span>{TIPO[t.value].label}</span><span className="tabular-nums">{e.horas[t.value]!.horas} h · {e.horas[t.value]!.n}</span></li>)}</ul>
                  </div>
                </div>
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
