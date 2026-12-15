/** Marketing › Painel: o que é meu agora, o que acabou de ser liberado para mim, rotinas do cargo, projetos, eventos e gravações. */
import { useState } from "react";
import { Link } from "react-router-dom";
import { useMutation, useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { CalendarDays, Clapperboard, Plus, Unlock } from "lucide-react";
import { marketing as M } from "@place2u/domain";
import { api } from "@/lib/api";
import { hora } from "@/lib/agenda";
import { cap, dayMonth, fullDate, plural } from "@/lib/format";
import { cn } from "@/lib/cn";
import { Button, LoadError, PageHeader, Spinner } from "@/components/ui";
import { Andamento, LinhaTarefa, TarefaDialog, primeiro, useRecarregar, type Tarefa } from "@/components/marketing/comum";

interface Painel {
  hoje: string; minhas: Tarefa[];
  liberadas: { id: string; titulo: string; projeto_titulo: string | null; liberada_em: string; por: string | null }[];
  rotinas: { id: string; titulo: string; frequencia: M.Frequencia; feito: boolean }[];
  projetos: { id: string; titulo: string; prazo: string | null; progresso: number; total: number; feitas: number; atrasadas: number; dono_nome: string | null; status: string }[];
  eventos: { id: string; nome: string; tipo: string; inicio: string; fim: string | null; hora: string | null; local: string | null; status: string }[];
  gravacoes: { id: string; titulo: string; inicio: string; pessoa: string; canal: string | null; quantidade: number | null; decisao: string }[];
  time: { atrasadas: number; abertas: number; feitas_7d: number };
}

export default function MktPainelPage() {
  const q = useQuery({ queryKey: ["mkt", "painel"], queryFn: () => api.get<Painel>("/api/marketing/painel"), refetchInterval: 60_000 });
  const [aberta, setAberta] = useState<Tarefa | null>(null), [nova, setNova] = useState(false);
  const recarregar = useRecarregar();
  const rotina = useMutation({ mutationFn: ({ id, feito }: { id: string; feito: boolean }) => api.post(`/api/marketing/rotinas/${id}/feito`, { feito }), onSuccess: recarregar, onError: (e) => toast.error((e as Error).message) });
  if (q.error) return <div className="page py-6"><LoadError error={q.error} retry={() => q.refetch()} /></div>;
  if (!q.data) return <div className="flex h-60 items-center justify-center"><Spinner className="h-7 w-7" /></div>;
  const d = q.data, livres = d.minhas.filter((t) => !t.bloqueada || t.status !== "a_fazer"), esperando = d.minhas.filter((t) => t.bloqueada && t.status === "a_fazer");
  const rotinasAbertas = d.rotinas.filter((r) => !r.feito).length;
  return (
    <div className="page py-6">
      <PageHeader title="Marketing" subtitle={cap(fullDate(d.hoje))}
        actions={<><Button variant="outline" onClick={() => setNova(true)}><Plus className="h-4 w-4" />Tarefa</Button><Link to="/gravar" className="btn-principal inline-flex h-10 items-center gap-2 rounded-full bg-brand-600 px-4 text-sm font-semibold text-white"><Clapperboard className="h-4 w-4" />Marcar gravação</Link></>} />

      {d.liberadas.length > 0 && (
        <section className="mb-5 rounded-3xl border border-emerald-500/40 bg-emerald-500/10 p-4">
          <h2 className="mb-2 flex items-center gap-2 font-semibold"><Unlock className="h-4 w-4 text-emerald-600" />Liberou para você</h2>
          <ul className="space-y-1 text-sm">{d.liberadas.map((l) => <li key={l.id}><button type="button" className="text-left hover:underline" onClick={() => setAberta(d.minhas.find((t) => t.id === l.id) ?? null)}><b>{l.titulo}</b>{l.projeto_titulo ? ` · ${l.projeto_titulo}` : ""}<span className="text-ink-muted">{l.por ? ` · ${primeiro(l.por)} terminou a parte dele` : ""}</span></button></li>)}</ul>
        </section>
      )}

      <div className="grid gap-5 lg:grid-cols-[1.4fr_1fr]">
        <div className="space-y-5">
          <section className="card p-5">
            <h2 className="mb-1 text-lg font-semibold">É com você</h2>
            <p className="mb-3 text-sm text-ink-muted">{livres.length ? `${plural(livres.length, "tarefa", "tarefas")} que já podem andar.` : "Nada parado com você."} Toque na bolinha para avançar.</p>
            {livres.length > 0 && <ul className="-mx-3">{livres.map((t) => <LinhaTarefa key={t.id} t={t} onAbrir={setAberta} mostrarPessoa={false} />)}</ul>}
            {esperando.length > 0 && (
              <>
                <h3 className="mb-1 mt-4 text-sm font-semibold text-ink-muted">Esperando outras pessoas</h3>
                <ul className="-mx-3">{esperando.map((t) => <LinhaTarefa key={t.id} t={t} onAbrir={setAberta} mostrarPessoa={false} />)}</ul>
              </>
            )}
            <Link to="/marketing/tarefas" className="mt-3 inline-block text-sm font-semibold text-brand-600 hover:underline">Todas as tarefas</Link>
          </section>

          <section className="card p-5">
            <div className="mb-3 flex items-baseline justify-between gap-2"><h2 className="text-lg font-semibold">Projetos andando</h2><Link to="/marketing/projetos" className="text-sm font-semibold text-brand-600 hover:underline">Ver todos</Link></div>
            {d.projetos.length === 0 ? <p className="text-sm text-ink-muted">Nenhum projeto em andamento. Crie um em Projetos ou rode um processo.</p> : (
              <ul className="space-y-3">{d.projetos.map((p) => (
                <li key={p.id}><Link to={`/marketing/projetos/${p.id}`} className="block rounded-2xl px-1 py-1 hover:bg-canvas">
                  <span className="flex items-baseline justify-between gap-3"><span className="font-medium">{p.titulo}</span><span className="text-sm tabular-nums text-ink-muted">{p.progresso}%</span></span>
                  <Andamento pct={p.progresso} className="my-1.5" />
                  <span className="text-xs text-ink-muted">{p.feitas} de {p.total} feitas{p.prazo ? ` · entrega ${dayMonth(p.prazo)}` : ""}{p.dono_nome ? ` · ${primeiro(p.dono_nome)}` : ""}{p.atrasadas ? <b className="text-coral-600"> · {plural(p.atrasadas, "atrasada", "atrasadas")}</b> : null}</span>
                </Link></li>
              ))}</ul>
            )}
          </section>
        </div>

        <div className="space-y-5">
          {d.rotinas.length > 0 && (
            <section className="card p-5">
              <h2 className="mb-1 text-lg font-semibold">Rotina do cargo</h2>
              <p className="mb-2 text-sm text-ink-muted">{rotinasAbertas ? `${plural(rotinasAbertas, "item", "itens")} deste período.` : "Tudo em dia neste período."}</p>
              <ul className="space-y-1">{d.rotinas.map((r) => (
                <li key={r.id}><label className="flex cursor-pointer items-center gap-2.5 rounded-xl px-1 py-1.5 hover:bg-canvas">
                  <input type="checkbox" checked={r.feito} disabled={rotina.isPending} onChange={() => rotina.mutate({ id: r.id, feito: !r.feito })} className="h-4 w-4" />
                  <span className={cn("flex-1 text-sm", r.feito && "text-ink-muted line-through")}>{r.titulo}</span>
                  <span className="text-xs text-ink-muted">{M.FREQUENCIAS.find((f) => f.id === r.frequencia)?.label}</span>
                </label></li>
              ))}</ul>
            </section>
          )}

          <section className="card p-5">
            <div className="mb-3 flex items-baseline justify-between gap-2"><h2 className="text-lg font-semibold">Gravações</h2><Link to="/gravar" className="text-sm font-semibold text-brand-600 hover:underline">Marcar</Link></div>
            {d.gravacoes.length === 0 ? <p className="text-sm text-ink-muted">Nenhuma gravação marcada.</p> : (
              <ul className="space-y-2 text-sm">{d.gravacoes.map((g) => (
                <li key={g.id} className="flex items-start gap-2">
                  <span className={cn("mt-1.5 h-2 w-2 shrink-0 rounded-full", g.decisao === "aceito" ? "bg-emerald-500" : "bg-amber-500")} />
                  <span className="min-w-0 flex-1"><b>{primeiro(g.pessoa)}</b> · {dayMonth(g.inicio.slice(0, 10))} às {hora(g.inicio)}{g.canal ? ` · ${g.quantidade} ${M.canalTxt(g.canal)}` : ""}
                    <span className="block text-xs text-ink-muted">{g.decisao === "aceito" ? "Aceita: está na agenda" : "Esperando a pessoa aceitar"}</span></span>
                </li>
              ))}</ul>
            )}
          </section>

          <section className="card p-5">
            <div className="mb-3 flex items-baseline justify-between gap-2"><h2 className="text-lg font-semibold">Próximos eventos</h2><Link to="/marketing/eventos" className="text-sm font-semibold text-brand-600 hover:underline">Calendário</Link></div>
            {d.eventos.length === 0 ? <p className="text-sm text-ink-muted">Nada nos próximos 60 dias.</p> : (
              <ul className="space-y-2.5">{d.eventos.map((e) => (
                <li key={e.id} className="flex items-center gap-3">
                  <span className="grid w-12 shrink-0 place-items-center rounded-xl border border-line py-1 text-center leading-tight"><span className="text-lg font-semibold tabular-nums">{e.inicio.slice(8, 10)}</span><span className="text-[11px] text-ink-muted">{dayMonth(e.inicio).split(" ")[1] ?? ""}</span></span>
                  <span className="min-w-0"><span className="block truncate font-medium">{e.nome}</span><span className="text-xs text-ink-muted">{M.TIPOS_EVENTO_MKT.find((t) => t.id === e.tipo)?.label}{e.hora ? ` · ${e.hora}` : ""}{e.local ? ` · ${e.local}` : ""}</span></span>
                </li>
              ))}</ul>
            )}
          </section>

          <section className="card grid grid-cols-3 gap-2 p-5 text-center">
            <div><p className="text-2xl font-semibold tabular-nums">{d.time.abertas}</p><p className="text-xs text-ink-muted">abertas no time</p></div>
            <div><p className={cn("text-2xl font-semibold tabular-nums", d.time.atrasadas > 0 && "text-coral-600")}>{d.time.atrasadas}</p><p className="text-xs text-ink-muted">atrasadas</p></div>
            <div><p className="text-2xl font-semibold tabular-nums">{d.time.feitas_7d}</p><p className="text-xs text-ink-muted">feitas em 7 dias</p></div>
            <Link to="/marketing/produtividade" className="col-span-3 mt-1 inline-flex items-center justify-center gap-1 text-sm font-semibold text-brand-600 hover:underline"><CalendarDays className="h-4 w-4" />Produtividade de cada um</Link>
          </section>
        </div>
      </div>
      <TarefaDialog aberta={!!aberta || nova} tarefa={aberta} onClose={() => { setAberta(null); setNova(false); }} />
    </div>
  );
}
