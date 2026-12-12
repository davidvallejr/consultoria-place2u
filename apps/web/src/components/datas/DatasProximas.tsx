/** "Datas importantes" do Hoje: as próximas que interessam a quem está olhando (da empresa, minhas e, para a liderança, da equipe). */
import { useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { addDays, todayISO } from "@/lib/format";
import { datasQuery, deQuem, ehHoje, fimDe, horaTxt, periodoCurto, rotuloFalta, type DataImportante } from "@/lib/datas";
import { Button } from "@/components/ui";
import { DataDetalhe, IconeTipo } from "@/components/datas/IconeData";
import { DataDialog } from "@/components/datas/DatasDialogs";
import { cn } from "@/lib/cn";

const MOSTRAR = 4;
export function DatasProximas() {
  const hoje = todayISO();
  const q = useQuery(datasQuery(hoje, addDays(hoje, 60)));
  const [ver, setVer] = useState<DataImportante | null>(null), [nova, setNova] = useState(false);
  if (!q.data) return q.error ? <p className="mt-6 text-sm text-coral-700">As datas não carregaram. <button type="button" className="underline" onClick={() => q.refetch()}>Tentar de novo</button></p> : null;
  const datas = q.data.datas.filter((d) => fimDe(d) >= hoje), cria = q.data.pode_criar || q.data.pode_gerir;
  if (!datas.length && !cria) return null;
  return (
    <section className="mt-6" data-datas-hoje>
      <div className="mb-2 flex items-center justify-between gap-3">
        <h2 className="whitespace-nowrap text-lg font-semibold tracking-tight sm:text-xl">Datas importantes</h2>
        <div className="flex items-center gap-3"><Link to="/datas-importantes" className="whitespace-nowrap text-sm font-semibold text-ink-muted underline hover:text-ink">Ver todas</Link>{cria && <Button size="sm" variant="outline" onClick={() => setNova(true)}><Plus className="h-4 w-4" />Nova</Button>}</div>
      </div>
      {!datas.length ? <p className="text-sm text-ink-muted">Nada nos próximos 60 dias.</p> : (
        <ul className="overflow-hidden rounded-2xl border border-line bg-surface">{datas.slice(0, MOSTRAR).map((d) => (
          <li key={`${d.id}-${d.data}`} className="border-b border-line/70 last:border-0">
            <button type="button" onClick={() => setVer(d)} className="flex min-h-12 w-full items-center gap-3 px-4 py-2 text-left text-sm hover:brightness-110" style={ehHoje(d, hoje) ? { background: `${d.cor}26` } : undefined}>
              <IconeTipo tipo={d.tipo} oculta={d.oculta} className="h-5 w-5" style={{ color: d.cor }} />
              <span className="min-w-0 flex-1 truncate font-semibold">{d.titulo}</span>
              {d.relacao !== "empresa" && <span className="hidden text-ink-muted sm:inline">{deQuem(d)}</span>}
              <span className="whitespace-nowrap tabular-nums text-ink-muted">{periodoCurto(d)}{d.hora && <> · {d.hora}<span className="hidden sm:inline">{horaTxt(d).slice(5)}</span></>}</span>
              <span className={cn("hidden w-24 text-right sm:block", ehHoje(d, hoje) ? "font-semibold" : "text-ink-muted")}>{rotuloFalta(d, hoje)}</span>
            </button>
          </li>))}</ul>)}
      <DataDetalhe d={ver} onClose={() => setVer(null)} />
      {nova && <DataDialog aberto onClose={() => setNova(false)} />}
    </section>
  );
}
