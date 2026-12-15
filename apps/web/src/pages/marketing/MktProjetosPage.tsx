/**
 * Marketing › Projetos: a lista (andamento pelo que está feito) e o projeto aberto, desenhado como uma corrente de etapas:
 * a etapa 2 só anda quando o que ela espera da etapa 1 está feito. O projeto só fecha em 100% com todas as tarefas feitas.
 */
import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useMutation, useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { ArrowLeft, Lock, Plus, Trash2 } from "lucide-react";
import { marketing as M } from "@place2u/domain";
import { api } from "@/lib/api";
import { dayMonth, plural } from "@/lib/format";
import { cn } from "@/lib/cn";
import { Button, Dialog, Empty, Field, Input, LoadError, PageHeader, Select, Spinner, Tabs, Textarea } from "@/components/ui";
import { Andamento, BolinhaStatus, TarefaDialog, prazoTxt, primeiro, proximoStatus, useEquipe, useMudarTarefa, useRecarregar, type Tarefa } from "@/components/marketing/comum";

interface Projeto { id: string; titulo: string; descricao: string | null; tipo: string; dono_id: string | null; dono_nome: string | null; inicio: string | null; prazo: string | null; status: string; evento_id: string | null; evento_nome: string | null; plano_id: string | null; plano_titulo: string | null; criado_por: string | null; total: number; feitas: number; atrasadas: number; progresso: number; pessoas: string[] }
const STATUS_P: Record<string, string> = { planejado: "Planejado", andamento: "Em andamento", pausado: "Pausado", concluido: "Concluído", cancelado: "Cancelado" };

export default function MktProjetosPage() {
  const { id } = useParams();
  return id ? <ProjetoAberto id={id} /> : <ListaProjetos />;
}

function ListaProjetos() {
  const [aba, setAba] = useState<"ativos" | "concluido">("ativos");
  const [novo, setNovo] = useState(false);
  const q = useQuery({ queryKey: ["mkt", "projetos", aba], queryFn: () => api.get<{ items: Projeto[] }>(`/api/marketing/projetos?status=${aba}`) });
  return (
    <div className="page py-6">
      <PageHeader title="Projetos" subtitle="Trabalho que depende de mais de uma pessoa: cada um faz a sua parte e o projeto só fecha com tudo feito."
        actions={<><Link to="/marketing/processos" className="chip h-10">Rodar um processo</Link><Button onClick={() => setNovo(true)}><Plus className="h-4 w-4" />Novo projeto</Button></>} />
      <Tabs className="mb-5" value={aba} onChange={setAba} items={[{ value: "ativos", label: "Em andamento" }, { value: "concluido", label: "Concluídos" }]} />
      {q.error ? <LoadError error={q.error} retry={() => q.refetch()} /> : !q.data ? <Spinner className="h-7 w-7" /> : !q.data.items.length ? <Empty title={aba === "ativos" ? "Nenhum projeto andando" : "Nenhum projeto concluído"}>Um projeto junta as tarefas de várias pessoas, uma esperando a outra.</Empty> : (
        <ul className="grid gap-3 md:grid-cols-2">{q.data.items.map((p) => (
          <li key={p.id}><Link to={`/marketing/projetos/${p.id}`} className="card block p-5 transition hover:border-ink-soft">
            <span className="flex items-start justify-between gap-3"><span className="font-semibold leading-snug">{p.titulo}</span><span className={cn("text-2xl font-semibold tabular-nums", p.progresso === 100 && "text-emerald-600")}>{p.progresso}%</span></span>
            <Andamento pct={p.progresso} className="my-3" />
            <span className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-ink-muted">
              <span>{M.TIPOS_PROJETO.find((t) => t.id === p.tipo)?.label}</span>
              <span>{p.feitas} de {p.total} feitas</span>
              {p.prazo && <span>entrega {dayMonth(p.prazo)}</span>}
              {p.dono_nome && <span>dono: {primeiro(p.dono_nome)}</span>}
              {p.evento_nome && <span>{p.evento_nome}</span>}
              {p.status === "pausado" && <b>Pausado</b>}
              {p.atrasadas > 0 && <b className="text-coral-600">{plural(p.atrasadas, "atrasada", "atrasadas")}</b>}
            </span>
          </Link></li>
        ))}</ul>
      )}
      <ProjetoDialog aberto={novo} onClose={() => setNovo(false)} />
    </div>
  );
}

function ProjetoDialog({ aberto, onClose, projeto }: { aberto: boolean; onClose: () => void; projeto?: Projeto }) {
  const eq = useEquipe(), recarregar = useRecarregar(), nav = useNavigate();
  const ev = useQuery({ queryKey: ["mkt", "eventos", "proximos"], enabled: aberto, queryFn: () => api.get<{ items: { id: string; nome: string; inicio: string }[] }>("/api/marketing/eventos?quando=proximos") });
  const pl = useQuery({ queryKey: ["mkt", "plano"], enabled: aberto, queryFn: () => api.get<{ items: { id: string; titulo: string; periodo: string }[] }>("/api/marketing/plano") });
  const [f, setF] = useState(() => ({ titulo: projeto?.titulo ?? "", descricao: projeto?.descricao ?? "", tipo: projeto?.tipo ?? "campanha", dono_id: projeto?.dono_id ?? "", inicio: projeto?.inicio ?? "", prazo: projeto?.prazo ?? "", evento_id: projeto?.evento_id ?? "", plano_id: projeto?.plano_id ?? "" }));
  const salvar = useMutation({
    mutationFn: () => { const b = { ...f, descricao: f.descricao || null, dono_id: f.dono_id || null, inicio: f.inicio || null, prazo: f.prazo || null, evento_id: f.evento_id || null, plano_id: f.plano_id || null }; return projeto ? api.patch(`/api/marketing/projetos/${projeto.id}`, b) : api.post<{ id: string }>("/api/marketing/projetos", b); },
    onSuccess: (r) => { recarregar(); onClose(); if (!projeto) { toast.success("Projeto criado. Agora divida em tarefas."); nav(`/marketing/projetos/${(r as { id: string }).id}`); } else toast.success("Projeto salvo."); },
    onError: (e) => toast.error((e as Error).message),
  });
  return (
    <Dialog open={aberto} onOpenChange={(o) => !o && onClose()} title={projeto ? "Editar projeto" : "Novo projeto"} size="lg"
      footer={<><Button variant="outline" onClick={onClose}>Cancelar</Button><Button loading={salvar.isPending} disabled={!f.titulo.trim()} onClick={() => salvar.mutate()}>{projeto ? "Salvar" : "Criar projeto"}</Button></>}>
      <div className="grid gap-4">
        <Field label="Nome"><Input autoFocus value={f.titulo} maxLength={200} onChange={(e) => setF({ ...f, titulo: e.target.value })} placeholder="Campanha Black Friday 2027" /></Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Tipo"><Select value={f.tipo} onChange={(e) => setF({ ...f, tipo: e.target.value })}>{M.TIPOS_PROJETO.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}</Select></Field>
          <Field label="Dono (responde pelo todo)"><Select value={f.dono_id} onChange={(e) => setF({ ...f, dono_id: e.target.value })}><option value="">Você</option>{eq.data?.items.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}</Select></Field>
          <Field label="Começa em"><Input type="date" value={f.inicio} onChange={(e) => setF({ ...f, inicio: e.target.value })} /></Field>
          <Field label="Entrega"><Input type="date" value={f.prazo} onChange={(e) => setF({ ...f, prazo: e.target.value })} /></Field>
          <Field label="Evento ligado"><Select value={f.evento_id} onChange={(e) => setF({ ...f, evento_id: e.target.value })}><option value="">Nenhum</option>{ev.data?.items.map((x) => <option key={x.id} value={x.id}>{x.nome} · {dayMonth(x.inicio)}</option>)}</Select></Field>
          <Field label="Objetivo do plano"><Select value={f.plano_id} onChange={(e) => setF({ ...f, plano_id: e.target.value })}><option value="">Nenhum</option>{pl.data?.items.map((x) => <option key={x.id} value={x.id}>{x.titulo} · {M.periodoTxt(x.periodo)}</option>)}</Select></Field>
        </div>
        <Field label="Para que serve"><Textarea rows={3} value={f.descricao} maxLength={4000} onChange={(e) => setF({ ...f, descricao: e.target.value })} placeholder="Resultado esperado e o que fica de fora" /></Field>
      </div>
    </Dialog>
  );
}

function ProjetoAberto({ id }: { id: string }) {
  const nav = useNavigate(), recarregar = useRecarregar(), eq = useEquipe();
  const q = useQuery({ queryKey: ["mkt", "projeto", id], queryFn: () => api.get<Projeto & { tarefas: Tarefa[]; camadas: string[][] }>(`/api/marketing/projetos/${id}`) });
  const [aberta, setAberta] = useState<Tarefa | null>(null), [nova, setNova] = useState(false), [editar, setEditar] = useState(false);
  const mudar = useMudarTarefa();
  const status = useMutation({ mutationFn: (s: string) => api.patch(`/api/marketing/projetos/${id}`, { status: s }), onSuccess: () => { recarregar(); toast.success("Projeto atualizado."); }, onError: (e) => toast.error((e as Error).message) });
  const apagar = useMutation({ mutationFn: () => api.del(`/api/marketing/projetos/${id}`), onSuccess: () => { recarregar(); nav("/marketing/projetos"); toast.success("Projeto apagado."); }, onError: (e) => toast.error((e as Error).message) });
  if (q.error) return <div className="page py-6"><LoadError error={q.error} retry={() => q.refetch()} /></div>;
  if (!q.data) return <div className="flex h-60 items-center justify-center"><Spinner className="h-7 w-7" /></div>;
  const p = q.data, por = new Map(p.tarefas.map((t) => [t.id, t]));
  const pessoas = (eq.data?.items ?? []).filter((x) => p.pessoas.includes(x.id));
  return (
    <div className="page py-6">
      <Link to="/marketing/projetos" className="mb-3 inline-flex items-center gap-1 text-sm text-ink-muted hover:text-ink"><ArrowLeft className="h-4 w-4" />Projetos</Link>
      <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 max-w-2xl">
          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">{p.titulo}</h1>
          <p className="mt-1 text-sm text-ink-muted">{[M.TIPOS_PROJETO.find((t) => t.id === p.tipo)?.label, STATUS_P[p.status], p.dono_nome && `dono: ${p.dono_nome}`, p.prazo && `entrega ${dayMonth(p.prazo)}`, p.evento_nome, p.plano_titulo && `plano: ${p.plano_titulo}`].filter(Boolean).join(" · ")}</p>
          {p.descricao && <p className="mt-2 whitespace-pre-line text-sm">{p.descricao}</p>}
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => setEditar(true)}>Editar</Button>
          {p.status === "andamento" && <Button variant="outline" loading={status.isPending} onClick={() => status.mutate("pausado")}>Pausar</Button>}
          {(p.status === "pausado" || p.status === "planejado") && <Button variant="outline" loading={status.isPending} onClick={() => status.mutate("andamento")}>Retomar</Button>}
          <Button variant="ghost" className="text-coral-600" loading={apagar.isPending} onClick={() => confirm(`Apagar o projeto "${p.titulo}" e todas as tarefas dele?`) && apagar.mutate()}><Trash2 className="h-4 w-4" /></Button>
        </div>
      </div>

      <section className="card mb-6 flex flex-wrap items-center gap-5 p-5">
        <div className="text-4xl font-semibold tabular-nums">{p.progresso}%</div>
        <div className="min-w-[12rem] flex-1">
          <Andamento pct={p.progresso} className="h-3" />
          <p className="mt-1.5 text-sm text-ink-muted">{p.total === 0 ? "Sem tarefas ainda." : p.progresso === 100 ? "Tudo feito: projeto concluído." : `${p.feitas} de ${p.total} feitas. Só fecha em 100% quando todas estiverem feitas.`}{p.atrasadas ? <b className="text-coral-600"> {plural(p.atrasadas, "atrasada", "atrasadas")}.</b> : null}</p>
        </div>
        {pessoas.length > 0 && <div className="text-sm text-ink-muted">Quem está nele: {pessoas.map((x) => primeiro(x.nome)).join(", ")}</div>}
      </section>

      <div className="mb-3 flex items-center justify-between gap-3"><h2 className="text-lg font-semibold">Etapas</h2><Button onClick={() => setNova(true)}><Plus className="h-4 w-4" />Tarefa</Button></div>
      {p.tarefas.length === 0 ? <Empty title="Divida o projeto em tarefas">Cada tarefa tem um responsável. Ligue uma na outra: quem depende só começa quando a anterior estiver feita.</Empty> : (
        <ol className="flex gap-4 overflow-x-auto pb-4">
          {p.camadas.map((ids, i) => {
            const ts = ids.map((x) => por.get(x)!).filter(Boolean), feita = ts.every((t) => t.status === "feita");
            return (
              <li key={i} className="flex w-72 shrink-0 flex-col">
                <div className="mb-2 flex items-center gap-2 px-1">
                  <span className={cn("grid h-7 w-7 place-items-center rounded-full text-sm font-semibold", feita ? "bg-emerald-500 text-white" : "border border-line bg-surface")}>{feita ? "✓" : i + 1}</span>
                  <span className="text-sm font-semibold">{i === 0 ? "Começa já" : `Depois da etapa ${i}`}</span>
                  {i < p.camadas.length - 1 && <span aria-hidden className="ml-auto h-px flex-1 bg-line" />}
                </div>
                <ul className="space-y-2">{ts.map((t) => (
                  <li key={t.id}>
                    <div role="button" tabIndex={0} onClick={() => setAberta(t)} onKeyDown={(e) => e.key === "Enter" && setAberta(t)}
                      className={cn("cursor-pointer rounded-2xl border bg-surface p-3 shadow-card transition hover:border-ink-soft", t.bloqueada && t.status === "a_fazer" ? "border-dashed border-line" : "border-line", t.atrasada && "border-coral-500/60", t.status === "feita" && "opacity-60")}>
                      <div className="flex items-start gap-2.5">
                        <BolinhaStatus t={t} disabled={mudar.isPending} onAvancar={() => mudar.mutate({ id: t.id, status: proximoStatus(t.status) })} />
                        <span className={cn("min-w-0 flex-1 text-sm font-medium leading-snug", t.status === "feita" && "line-through")}>{t.titulo}</span>
                      </div>
                      <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-0.5 pl-8 text-xs text-ink-muted">
                        <span className="font-semibold text-ink">{t.responsavel_nome ? primeiro(t.responsavel_nome) : "sem responsável"}</span>
                        {t.status !== "a_fazer" && <span>{M.statusTxt(t.status)}</span>}
                        {t.prazo && <span className={cn(t.atrasada && "font-semibold text-coral-600")}>{t.atrasada ? "atrasada" : "até"} {prazoTxt(t.prazo)}</span>}
                      </div>
                      {t.espera.length > 0 && <p className="mt-1.5 flex items-start gap-1 pl-8 text-xs text-ink-muted"><Lock className="mt-0.5 h-3 w-3 shrink-0" />espera {t.espera.map((e) => primeiro(e.responsavel_nome) || e.titulo).join(", ")}</p>}
                    </div>
                  </li>
                ))}</ul>
              </li>
            );
          })}
        </ol>
      )}
      <TarefaDialog aberta={!!aberta || nova} tarefa={aberta} projetoId={id} doProjeto={p.tarefas} onClose={() => { setAberta(null); setNova(false); }} />
      {editar && <ProjetoDialog aberto onClose={() => setEditar(false)} projeto={p} />}
    </div>
  );
}
