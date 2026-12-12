/** A régua de eventos do Hoje e de Sua agenda: as próximas que interessam a quem está olhando (da empresa, minhas e, para a liderança, da equipe). */
import { useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { addDays, todayISO } from "@/lib/format";
import { datasQuery, deQuem, diaGrande, ehHoje, fimDe, horaTxt, naturezaDe, rotuloFalta, type DataImportante } from "@/lib/datas";
import { Button } from "@/components/ui";
import { DataDetalhe, IconeGrande } from "@/components/datas/IconeData";
import { AvisoPrevio, avisosDe } from "@/components/datas/AvisosPrevios";
import { DataDialog } from "@/components/datas/DatasDialogs";
import { cn } from "@/lib/cn";

const maiuscula = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
const MOSTRAR = 4, DIAS = 330;
export function DatasProximas() {
  const hoje = todayISO();
  const q = useQuery(datasQuery(hoje, addDays(hoje, DIAS)));
  const [ver, setVer] = useState<DataImportante | null>(null), [nova, setNova] = useState(false);
  if (!q.data) return q.error ? <p className="mt-6 text-sm text-coral-700">As datas não carregaram. <button type="button" className="underline" onClick={() => q.refetch()}>Tentar de novo</button></p> : null;
  const datas = q.data.datas.filter((d) => fimDe(d) >= hoje), cria = q.data.pode_criar || q.data.pode_gerir;
  // as próximas e, mesmo longe, os eventos presenciais: dá tempo de reservar o dia
  const mostrar = datas.filter((d, i) => i < MOSTRAR || d.tipo === "feira");
  const avisos = avisosDe(datas, hoje, hoje).get(hoje) ?? [];
  if (!datas.length && !cria) return null;
  return (
    <section className="mt-6" data-datas-hoje>
      <div className="mb-2 flex items-center justify-between gap-3">
        <h2 className="whitespace-nowrap text-lg font-semibold tracking-tight sm:text-xl">Eventos e datas</h2>
        <div className="flex items-center gap-3"><Link to="/datas-importantes" className="whitespace-nowrap text-sm font-semibold text-ink-muted underline hover:text-ink">Ver todas</Link>{cria && <Button size="sm" variant="outline" onClick={() => setNova(true)}><Plus className="h-4 w-4" />Nova</Button>}</div>
      </div>
      {!datas.length ? <p className="text-sm text-ink-muted">Nada marcado.</p> : (
        <ul className="flex snap-x overflow-x-auto rounded-2xl border border-line bg-surface" style={{ scrollbarWidth: "none" }}>{mostrar.map((d) => {
          const g = diaGrande(d), presencial = naturezaDe(d) === "presencial", agora = ehHoje(d, hoje), suave = presencial ? "text-white/70" : "text-ink-muted";
          return (
            <li key={`${d.id}-${d.data}`} className="w-40 shrink-0 grow snap-start border-l border-line first:border-l-0 sm:w-44">
              <button type="button" onClick={() => setVer(d)} data-marca={d.titulo} className={cn("flex h-full w-full flex-col p-4 text-left transition-colors focus-visible:ring-inset focus-visible:ring-offset-0", presencial ? "placa hover:brightness-125" : naturezaDe(d) === "feriado" ? "fechado hover:brightness-95" : "hover:bg-canvas")}>
                <span className="flex w-full items-start justify-between gap-2">
                  <span className="whitespace-nowrap"><span className="text-[28px] font-medium leading-none tracking-[-0.04em] tabular-nums">{g.dias}</span><span className={cn("ml-1.5 text-[13px]", suave)}>{g.mes}</span></span>
                  <IconeGrande d={d} tamanho={20} />
                </span>
                <span className="mt-5 line-clamp-2 text-sm font-semibold leading-snug">{d.titulo}</span>
                <span className={cn("mt-auto block w-full truncate pt-1 text-xs", agora ? cn("font-semibold", !presencial && "text-brand-800") : suave)}>{maiuscula(rotuloFalta(d, hoje))}{d.hora && `, ${horaTxt(d)}`}{d.relacao !== "empresa" && ` (${d.relacao === "eu" ? "minha" : deQuem(d)})`}</span>
              </button>
            </li>); })}</ul>)}
      {avisos.length > 0 && <div className="mt-2 flex flex-wrap items-center gap-x-3 px-1 text-sm"><span className="font-semibold">Hora de planejar:</span>{avisos.map((a) => <AvisoPrevio key={a.d.id} a={a} linha className="!w-auto text-sm hover:bg-surface" />)}</div>}
      <DataDetalhe d={ver} onClose={() => setVer(null)} />
      {nova && <DataDialog aberto onClose={() => setNova(false)} />}
    </section>
  );
}
