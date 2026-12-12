/** A linha grande de eventos do Hoje e de Sua agenda: as próximas que interessam a quem está olhando (da empresa, minhas e, para a liderança, da equipe). */
import { useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { addDays, todayISO } from "@/lib/format";
import { datasQuery, deQuem, ehHoje, fimDe, horaTxt, periodoCurto, rotuloFalta, type DataImportante } from "@/lib/datas";
import { Button } from "@/components/ui";
import { DataDetalhe, IconeGrande } from "@/components/datas/IconeData";
import { DataDialog } from "@/components/datas/DatasDialogs";
import { cn } from "@/lib/cn";

const MOSTRAR = 4, DIAS = 330;
export function DatasProximas() {
  const hoje = todayISO();
  const q = useQuery(datasQuery(hoje, addDays(hoje, DIAS)));
  const [ver, setVer] = useState<DataImportante | null>(null), [nova, setNova] = useState(false);
  if (!q.data) return q.error ? <p className="mt-6 text-sm text-coral-700">As datas não carregaram. <button type="button" className="underline" onClick={() => q.refetch()}>Tentar de novo</button></p> : null;
  const datas = q.data.datas.filter((d) => fimDe(d) >= hoje), cria = q.data.pode_criar || q.data.pode_gerir;
  // as próximas e, mesmo longe, os eventos presenciais: dá tempo de reservar o dia
  const mostrar = datas.filter((d, i) => i < MOSTRAR || d.tipo === "feira");
  if (!datas.length && !cria) return null;
  return (
    <section className="mt-6" data-datas-hoje>
      <div className="mb-2 flex items-center justify-between gap-3">
        <h2 className="whitespace-nowrap text-lg font-semibold tracking-tight sm:text-xl">Eventos e datas</h2>
        <div className="flex items-center gap-3"><Link to="/datas-importantes" className="whitespace-nowrap text-sm font-semibold text-ink-muted underline hover:text-ink">Ver todas</Link>{cria && <Button size="sm" variant="outline" onClick={() => setNova(true)}><Plus className="h-4 w-4" />Nova</Button>}</div>
      </div>
      {!datas.length ? <p className="text-sm text-ink-muted">Nada marcado.</p> : (
        <ul className="-mx-1 flex snap-x gap-2 overflow-x-auto px-1 pb-2">{mostrar.map((d) => (
          <li key={`${d.id}-${d.data}`} className="snap-start">
            <button type="button" onClick={() => setVer(d)} data-marca={d.titulo} className={cn("flex h-full w-44 items-center gap-3 rounded-2xl border px-3 py-2.5 text-left hover:brightness-95", d.tipo === "feira" && "border-2")} style={{ background: `${d.cor}${ehHoje(d, hoje) ? "33" : "17"}`, borderColor: d.tipo === "feira" ? d.cor : `${d.cor}55` }}>
              <IconeGrande d={d} tamanho={30} />
              <span className="min-w-0 flex-1">
                <span className="line-clamp-2 text-sm font-bold leading-tight">{d.titulo}</span>
                <span className="mt-0.5 block text-xs tabular-nums text-ink-muted">{periodoCurto(d)}{d.hora && ` · ${horaTxt(d)}`}</span>
                <span className={cn("block truncate text-xs", ehHoje(d, hoje) ? "font-semibold" : "text-ink-muted")}>{rotuloFalta(d, hoje)}{d.relacao !== "empresa" && ` · ${deQuem(d)}`}</span>
              </span>
            </button>
          </li>))}</ul>)}
      <DataDetalhe d={ver} onClose={() => setVer(null)} />
      {nova && <DataDialog aberto onClose={() => setNova(false)} />}
    </section>
  );
}
