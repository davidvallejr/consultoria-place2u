/** Marketing › Tarefas: as minhas, as do time por pessoa e as rotinas de cada cargo. */
import { useMemo, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { Plus, Trash2 } from "lucide-react";
import { marketing as M } from "@place2u/domain";
import { api } from "@/lib/api";
import { cn } from "@/lib/cn";
import { Button, Dialog, Empty, Field, Input, LoadError, PageHeader, Select, Spinner, Tabs, Textarea } from "@/components/ui";
import { LinhaTarefa, TarefaDialog, useEquipe, useRecarregar, type Tarefa } from "@/components/marketing/comum";

type Aba = "minhas" | "time" | "rotinas";
interface Rotina { id: string; usuario_id: string; usuario_nome: string; titulo: string; descricao: string | null; frequencia: M.Frequencia; feito: boolean; criado_por: string }

export default function MktTarefasPage() {
  const [aba, setAba] = useState<Aba>("minhas");
  const [pessoa, setPessoa] = useState("todos");
  const [aberta, setAberta] = useState<Tarefa | null>(null), [nova, setNova] = useState(false);
  const eq = useEquipe();
  const quem = aba === "minhas" ? "eu" : pessoa;
  const q = useQuery({ queryKey: ["mkt", "tarefas", quem], enabled: aba !== "rotinas", queryFn: () => api.get<{ items: Tarefa[] }>(`/api/marketing/tarefas?quem=${quem}`) });
  const grupos = useMemo(() => {
    const ts = q.data?.items ?? [];
    return [
      { k: "atrasadas", t: "Atrasadas", l: ts.filter((t) => t.atrasada) },
      { k: "andando", t: "Andando", l: ts.filter((t) => !t.atrasada && (t.status === "fazendo" || t.status === "revisao")) },
      { k: "livres", t: "Podem começar", l: ts.filter((t) => !t.atrasada && t.status === "a_fazer" && !t.bloqueada) },
      { k: "esperando", t: "Esperando outra tarefa", l: ts.filter((t) => !t.atrasada && t.status === "a_fazer" && t.bloqueada) },
      { k: "feitas", t: "Feitas nos últimos 7 dias", l: ts.filter((t) => t.status === "feita") },
    ].filter((g) => g.l.length);
  }, [q.data]);
  return (
    <div className="page py-6">
      <PageHeader title="Tarefas" subtitle="As suas, as do time e a rotina de cada cargo." actions={aba !== "rotinas" && <Button onClick={() => setNova(true)}><Plus className="h-4 w-4" />Nova tarefa</Button>} />
      <div className="mb-5 flex flex-wrap items-center gap-3">
        <Tabs value={aba} onChange={setAba} items={[{ value: "minhas", label: "Minhas" }, { value: "time", label: "Do time" }, { value: "rotinas", label: "Rotinas do cargo" }]} />
        {aba === "time" && <Select value={pessoa} onChange={(e) => setPessoa(e.target.value)} className="w-56" aria-label="Pessoa"><option value="todos">Todas as pessoas</option>{eq.data?.items.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}</Select>}
      </div>
      {aba === "rotinas" ? <Rotinas /> : q.error ? <LoadError error={q.error} retry={() => q.refetch()} /> : !q.data ? <div className="flex h-40 items-center justify-center"><Spinner className="h-7 w-7" /></div>
        : !grupos.length ? <Empty title={aba === "minhas" ? "Nenhuma tarefa com você" : "Nenhuma tarefa aberta"}>Crie uma tarefa solta ou abra um projeto para dividir o trabalho com o time.</Empty> : (
        <div className="space-y-5">{grupos.map((g) => (
          <section key={g.k} className="card p-4 sm:p-5">
            <h2 className={cn("mb-2 font-semibold", g.k === "atrasadas" && "text-coral-600")}>{g.t} <span className="font-normal text-ink-muted">{g.l.length}</span></h2>
            <ul className="-mx-3">{g.l.map((t) => <LinhaTarefa key={t.id} t={t} onAbrir={setAberta} mostrarPessoa={aba !== "minhas"} />)}</ul>
          </section>
        ))}</div>
      )}
      <TarefaDialog aberta={!!aberta || nova} tarefa={aberta} onClose={() => { setAberta(null); setNova(false); }} />
    </div>
  );
}

function Rotinas() {
  const eq = useEquipe(), recarregar = useRecarregar();
  const [quem, setQuem] = useState("eu");
  const q = useQuery({ queryKey: ["mkt", "rotinas", quem], queryFn: () => api.get<{ items: Rotina[] }>(`/api/marketing/rotinas?usuario=${quem}`) });
  const [form, setForm] = useState<null | { usuario_id: string; titulo: string; descricao: string; frequencia: M.Frequencia }>(null);
  const criar = useMutation({ mutationFn: () => api.post("/api/marketing/rotinas", { ...form, descricao: form!.descricao || null }), onSuccess: () => { toast.success("Rotina criada."); setForm(null); recarregar(); }, onError: (e) => toast.error((e as Error).message) });
  const feito = useMutation({ mutationFn: ({ id, f }: { id: string; f: boolean }) => api.post(`/api/marketing/rotinas/${id}/feito`, { feito: f }), onSuccess: recarregar, onError: (e) => toast.error((e as Error).message) });
  const tirar = useMutation({ mutationFn: (id: string) => api.del(`/api/marketing/rotinas/${id}`), onSuccess: () => { toast.success("Rotina tirada."); recarregar(); }, onError: (e) => toast.error((e as Error).message) });
  const gestor = !!eq.data?.gestor, eu = eq.data?.eu;
  const porPessoa = new Map<string, Rotina[]>();
  for (const r of q.data?.items ?? []) porPessoa.set(r.usuario_nome, [...(porPessoa.get(r.usuario_nome) ?? []), r]);
  return (
    <>
      <p className="mb-4 max-w-2xl text-sm text-ink-muted">O que o cargo pede todo dia, toda semana ou todo mês, além das tarefas e projetos. Cada período se marca uma vez; a produtividade mostra quanto foi cumprido.</p>
      <div className="mb-4 flex flex-wrap gap-2">
        {gestor && <Select value={quem} onChange={(e) => setQuem(e.target.value)} className="w-56" aria-label="De quem"><option value="eu">As minhas</option><option value="todos">De todo o time</option>{eq.data?.items.filter((p) => p.id !== eu).map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}</Select>}
        <Button variant="outline" onClick={() => setForm({ usuario_id: quem !== "eu" && quem !== "todos" ? quem : eu ?? "", titulo: "", descricao: "", frequencia: "semanal" })}><Plus className="h-4 w-4" />Nova rotina</Button>
      </div>
      {!q.data ? <Spinner className="h-6 w-6" /> : !q.data.items.length ? <Empty title="Nenhuma rotina">Ex.: responder comentários todo dia, relatório de alcance toda segunda, calendário do mês seguinte todo dia 20.</Empty> : (
        <div className="space-y-4">{[...porPessoa].map(([nome, rs]) => (
          <section key={nome} className="card p-4 sm:p-5">
            {quem === "todos" && <h2 className="mb-2 font-semibold">{nome}</h2>}
            {M.FREQUENCIAS.map((f) => { const l = rs.filter((r) => r.frequencia === f.id); return l.length ? (
              <div key={f.id} className="mb-2 last:mb-0">
                <h3 className="mb-1 text-sm font-semibold text-ink-muted">{f.label}</h3>
                <ul>{l.map((r) => (
                  <li key={r.id} className="flex items-center gap-2.5 rounded-xl px-1 py-1.5 hover:bg-canvas">
                    <input type="checkbox" aria-label={r.titulo} checked={r.feito} disabled={feito.isPending || (r.usuario_id !== eu && !gestor)} onChange={() => feito.mutate({ id: r.id, f: !r.feito })} className="h-4 w-4" />
                    <span className="min-w-0 flex-1"><span className={cn("text-sm", r.feito && "text-ink-muted line-through")}>{r.titulo}</span>{r.descricao && <span className="block text-xs text-ink-muted">{r.descricao}</span>}</span>
                    {(gestor || r.criado_por === eu) && <button type="button" aria-label="Tirar rotina" className="rounded-full p-1.5 text-ink-soft hover:bg-surface hover:text-coral-600" onClick={() => confirm(`Tirar "${r.titulo}"?`) && tirar.mutate(r.id)}><Trash2 className="h-4 w-4" /></button>}
                  </li>
                ))}</ul>
              </div>
            ) : null; })}
          </section>
        ))}</div>
      )}
      <Dialog open={!!form} onOpenChange={(o) => !o && setForm(null)} title="Nova rotina" footer={<><Button variant="outline" onClick={() => setForm(null)}>Cancelar</Button><Button loading={criar.isPending} disabled={!form?.titulo.trim()} onClick={() => criar.mutate()}>Criar rotina</Button></>}>
        {form && <div className="grid gap-4">
          {gestor && <Field label="De quem"><Select value={form.usuario_id} onChange={(e) => setForm({ ...form, usuario_id: e.target.value })}>{eq.data?.items.map((p) => <option key={p.id} value={p.id}>{p.nome}{p.id === eu ? " (você)" : ""}</option>)}</Select></Field>}
          <Field label="O que fazer"><Input autoFocus value={form.titulo} maxLength={200} onChange={(e) => setForm({ ...form, titulo: e.target.value })} placeholder="Relatório de alcance do Instagram" /></Field>
          <Field label="Com que frequência"><div className="flex flex-wrap gap-1.5">{M.FREQUENCIAS.map((f) => <button key={f.id} type="button" aria-pressed={form.frequencia === f.id} onClick={() => setForm({ ...form, frequencia: f.id })} className={cn("chip h-9 px-3", form.frequencia === f.id && "chip-on")}>{f.label}</button>)}</div></Field>
          <Field label="Como fazer (opcional)"><Textarea rows={3} value={form.descricao} maxLength={2000} onChange={(e) => setForm({ ...form, descricao: e.target.value })} /></Field>
          {!gestor && <p className="hint">Rotinas de outras pessoas são definidas pelo head de Marketing ou pela diretoria.</p>}
        </div>}
      </Dialog>
    </>
  );
}
