/**
 * Uma reunião no painel do cliente (/c/:token/r/:id ou, logado, /meu/r/:id). Nada de tudo numa tela só:
 * abas Assistir (gravação embutida) · Plano (o que foi montado e confirmado na sala, em 5W2H) · Resumo (o resumo aprovado e os deveres).
 */
import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, Lock, PlayCircle, ListChecks, FileText } from "lucide-react";
import { planoVivo as PV } from "@place2u/domain";
import { api } from "@/lib/api";
import { dayMonth, fullDate } from "@/lib/format";
import { LoadError, Spinner } from "@/components/ui";
import { TextoResumo } from "@/components/cliente/BarraCliente";
import { ClienteShell } from "@/components/ClienteShell";
import { cn } from "@/lib/cn";
import { Avaliar } from "@/components/Avaliar";

interface Reuniao {
  id: string; titulo: string; inicio: string; fim: string; status: string; consultor: string;
  gravacao: { embed: string | null; link: string | null } | null; gravacao_status: string | null;
  plano_vivo: PV.PlanoVivo | null;
  resumo: { resumo: string; decisoes: string[]; proximos_passos: { titulo: string; responsavel: string }[]; aprovado_em: string } | null;
  tarefas: { id: string; titulo: string; responsavel: string; prazo: string | null; status: string }[];
}
type Aba = "assistir" | "plano" | "resumo";
const COR: Record<PV.Natureza, string> = { entrega: "bg-sky-500/10 text-sky-300 ring-sky-500/20", dever: "bg-amber-500/10 text-amber-300 ring-amber-500/25", aprovado: "bg-emerald-500/10 text-emerald-300 ring-emerald-500/25", nao_aprovado: "bg-rose-500/10 text-rose-700 ring-rose-500/25" };

export default function ClienteReuniaoPage() {
  const { token = "", id = "" } = useParams();
  const base = token ? `/api/public/c/${token}` : "/api/cliente";
  const voltar = token ? `/c/${token}` : "/meu";
  const q = useQuery({ queryKey: ["cliente-reuniao", token, id], queryFn: () => api.get<Reuniao>(`${base}/reuniao/${id}`) });
  const r = q.data;
  const [aba, setAba] = useState<Aba | null>(null);
  const atual: Aba = aba ?? (r?.gravacao ? "assistir" : r?.plano_vivo ? "plano" : "resumo");
  const abas: { k: Aba; t: string; Icon: typeof PlayCircle }[] = [{ k: "assistir", t: "Assistir", Icon: PlayCircle }, { k: "plano", t: "Plano", Icon: ListChecks }, { k: "resumo", t: "Resumo", Icon: FileText }];
  const dia = (s: string) => s.slice(0, 10);
  return (
    <ClienteShell estreito base={base} acoes={<Link to={voltar} className="inline-flex items-center gap-1.5 text-sm font-medium text-ink-muted hover:text-ink"><ArrowLeft className="h-4 w-4" />Meu painel</Link>}>
      {q.error ? <LoadError error={q.error} retry={() => q.refetch()} /> : !r ? <Spinner /> : (
        <article className="folha abrir space-y-6 p-5 sm:p-10">
          <header>
            <p className="text-sm text-ink-muted">{fullDate(dia(r.inicio))} · com {r.consultor.split(" ")[0]}</p>
            <h1 className="mt-1 text-[26px] font-semibold leading-tight sm:text-[38px]">{r.titulo}</h1>
          </header>
          {(r.status === "realizado" || (r.status === "marcado" && Date.parse(r.fim) < Date.now())) && <Avaliar base={base} fonte="reuniao" refId={r.id} pergunta="Como foi esta reunião?" className="rounded-2xl border border-line p-4" />}
          <nav className="flex gap-1 rounded-full bg-ink/5 p-1 text-sm" role="tablist">
            {abas.map(({ k, t, Icon }) => (
              <button key={k} type="button" role="tab" aria-selected={atual === k} onClick={() => setAba(k)} className={cn("flex flex-1 items-center justify-center gap-1.5 rounded-full px-2 py-2.5 font-medium sm:px-3 transition", atual === k ? "bg-surface text-ink shadow" : "text-ink-muted hover:text-ink")}>
                <Icon className="h-4 w-4 shrink-0" />{t}
              </button>
            ))}
          </nav>

          {atual === "assistir" && (r.gravacao?.embed
            ? <div className="aspect-video overflow-hidden rounded-2xl bg-black"><iframe src={r.gravacao.embed} title="Gravação da reunião" allow="autoplay; fullscreen" allowFullScreen className="h-full w-full" /></div>
            : r.gravacao?.link ? <a href={r.gravacao.link} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 rounded-full bg-brand-700 px-4 py-2 font-semibold text-white"><PlayCircle className="h-4 w-4" />Abrir a gravação</a>
            : <p className="rounded-2xl border border-dashed border-line p-6 text-center text-ink-muted">{r.gravacao_status && r.gravacao_status !== "erro" ? "A gravação está sendo preparada e aparece aqui em breve." : "Esta reunião não tem gravação disponível."}</p>)}

          {atual === "plano" && (!r.plano_vivo ? <p className="text-ink-muted">Nenhum plano foi montado nesta reunião.</p> : (
            <div className="space-y-5">
              {r.plano_vivo.fase === "confirmado"
                ? <p className="flex items-center gap-1.5 text-sm text-emerald-300"><Lock className="h-4 w-4" />Confirmado por {Object.values(r.plano_vivo.confirmacoes).map((c) => c?.nome.split(" ")[0]).join(" e ")}</p>
                : <p className="text-sm text-amber-300">Plano ainda não confirmado pelos dois lados.</p>}
              {(["proximo_passo", "proxima_etapa"] as const).map((et) => {
                const itens = r.plano_vivo!.itens.filter((i) => i.etapa === et);
                return itens.length ? (
                  <section key={et}>
                    <h2 className="mb-2 text-lg font-semibold">{PV.ETAPA_TXT[et]}</h2>
                    <ul className="space-y-2">
                      {itens.map((i) => (
                        <li key={i.id} className="rounded-2xl border border-line p-4">
                          <span className={cn("rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1", COR[i.natureza])}>{PV.NATUREZA_TXT[i.natureza]}</span>
                          <p className="mt-2 font-medium">{i.o_que}</p>
                          <dl className="mt-2 grid grid-cols-1 gap-x-6 gap-y-1 text-sm sm:grid-cols-2">
                            {PV.CAMPOS_5W2H.filter((c) => c.k !== "o_que" && String(i[c.k]).trim()).map((c) => (
                              <div key={c.k} className="flex gap-2"><dt className="w-16 shrink-0 text-ink-soft">{c.rotulo}</dt><dd>{c.k === "quando" ? dayMonth(i.quando) : i[c.k]}</dd></div>
                            ))}
                          </dl>
                        </li>
                      ))}
                    </ul>
                  </section>
                ) : null;
              })}
            </div>
          ))}

          {atual === "resumo" && (
            <div className="space-y-5">
              {r.resumo ? (<>
                <TextoResumo texto={r.resumo.resumo} className="leading-relaxed sm:text-lg" />
                {r.resumo.decisoes.length > 0 && <section><h2 className="mb-1 font-semibold">Definições</h2><ul className="list-disc space-y-1 pl-5">{r.resumo.decisoes.map((d, k) => <li key={k}>{d}</li>)}</ul></section>}
              </>) : <p className="text-ink-muted">O resumo desta reunião ainda não foi aprovado.</p>}
              {r.tarefas.length > 0 && (
                <section>
                  <h2 className="mb-2 font-semibold">Deveres e entregas que saíram daqui</h2>
                  <ul className="divide-y divide-line rounded-2xl border border-line">
                    {r.tarefas.map((t) => (
                      <li key={t.id}><Link to={`${voltar}/t/${t.id}`} className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-ink/5">
                        <span className={cn(t.status === "feita" && "text-ink-soft line-through")}>{t.titulo}</span>
                        <span className="shrink-0 text-xs text-ink-muted">{t.responsavel === "cliente" ? "você" : "equipe"}{t.prazo ? ` · até ${dayMonth(String(t.prazo).slice(0, 10))}` : ""}</span>
                      </Link></li>
                    ))}
                  </ul>
                </section>
              )}
            </div>
          )}
        </article>
      )}
    </ClienteShell>
  );
}
