/** Marketing › Plano: objetivos por mês ou trimestre, com o número da meta, onde está agora e os projetos que empurram cada um. */
import { useState } from "react";
import { Link } from "react-router-dom";
import { useMutation, useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { Plus } from "lucide-react";
import { marketing as M } from "@place2u/domain";
import { api } from "@/lib/api";
import { cap } from "@/lib/format";
import { cn } from "@/lib/cn";
import { Button, Dialog, Empty, Field, Input, LoadError, PageHeader, Select, Spinner, Textarea } from "@/components/ui";
import { Andamento, primeiro, useEquipe, useRecarregar } from "@/components/marketing/comum";

interface Objetivo { id: string; periodo: string; titulo: string; objetivo: string | null; indicador: string | null; meta: number | null; atual: number | null; canal: string | null; dono_id: string | null; dono_nome: string | null; situacao: string; projetos: { id: string; titulo: string; status: string; total: number; feitas: number }[] | null }
const COR: Record<string, string> = { no_rumo: "bg-emerald-500", atencao: "bg-amber-500", fora: "bg-coral-500", concluido: "bg-ink-soft" };
const num = (n: number | null) => (n == null ? "—" : n.toLocaleString("pt-BR", { maximumFractionDigits: 2 }));
const mesAtual = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" }).slice(0, 7);

export default function MktPlanoPage() {
  const eq = useEquipe(), recarregar = useRecarregar();
  const q = useQuery({ queryKey: ["mkt", "plano"], queryFn: () => api.get<{ items: Objetivo[] }>("/api/marketing/plano") });
  const [form, setForm] = useState<null | { id?: string; periodo: string; titulo: string; objetivo: string; indicador: string; meta: string; atual: string; canal: string; dono_id: string; situacao: string }>(null);
  const gestor = !!eq.data?.gestor;
  const salvar = useMutation({
    mutationFn: () => { const { id, ...b } = form!; const n = (s: string) => (s.trim() === "" ? null : Number(s.replace(/\./g, "").replace(",", "."))); const x = { ...b, objetivo: b.objetivo || null, indicador: b.indicador || null, canal: b.canal || null, dono_id: b.dono_id || null, meta: n(b.meta), atual: n(b.atual) };
      return id ? api.patch(`/api/marketing/plano/${id}`, gestor ? x : { atual: x.atual, situacao: x.situacao }) : api.post("/api/marketing/plano", x); },
    onSuccess: () => { toast.success("Plano salvo."); setForm(null); recarregar(); }, onError: (e) => toast.error((e as Error).message),
  });
  const apagar = useMutation({ mutationFn: (id: string) => api.del(`/api/marketing/plano/${id}`), onSuccess: () => { toast.success("Objetivo apagado."); setForm(null); recarregar(); }, onError: (e) => toast.error((e as Error).message) });
  const periodos = new Map<string, Objetivo[]>();
  for (const o of q.data?.items ?? []) periodos.set(o.periodo, [...(periodos.get(o.periodo) ?? []), o]);
  const abrir = (o?: Objetivo) => setForm(o ? { id: o.id, periodo: o.periodo, titulo: o.titulo, objetivo: o.objetivo ?? "", indicador: o.indicador ?? "", meta: o.meta == null ? "" : String(o.meta).replace(".", ","), atual: o.atual == null ? "" : String(o.atual).replace(".", ","), canal: o.canal ?? "", dono_id: o.dono_id ?? "", situacao: o.situacao } : { periodo: mesAtual(), titulo: "", objetivo: "", indicador: "", meta: "", atual: "", canal: "", dono_id: "", situacao: "no_rumo" });
  return (
    <div className="page py-6">
      <PageHeader title="Plano" subtitle="Onde o Marketing quer chegar em cada mês ou trimestre, e o que está levando até lá." actions={gestor && <Button onClick={() => abrir()}><Plus className="h-4 w-4" />Objetivo</Button>} />
      {q.error ? <LoadError error={q.error} retry={() => q.refetch()} /> : !q.data ? <Spinner className="h-7 w-7" /> : !q.data.items.length ? <Empty title="Plano em branco">{gestor ? "Comece pelos objetivos do trimestre: seguidores, leads, inscritos no evento. Depois ligue os projetos a eles." : "O head de Marketing monta o plano. Você atualiza o número dos objetivos que são seus."}</Empty> : (
        <div className="space-y-6">{[...periodos].map(([per, os]) => (
          <section key={per}>
            <h2 className="mb-2 text-sm font-semibold text-ink-muted">{cap(M.periodoTxt(per))}</h2>
            <ul className="grid gap-3 md:grid-cols-2">{os.map((o) => { const pct = o.meta && o.atual != null ? Math.max(0, Math.min(100, Math.round((o.atual / o.meta) * 100))) : null; return (
              <li key={o.id}><button type="button" onClick={() => abrir(o)} className="card block w-full p-5 text-left transition hover:border-ink-soft">
                <span className="flex items-start gap-2"><span className={cn("mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full", COR[o.situacao])} title={M.SITUACOES_PLANO.find((s) => s.id === o.situacao)?.label} /><span className="font-semibold leading-snug">{o.titulo}</span></span>
                {o.objetivo && <span className="mt-1 block text-sm text-ink-muted">{o.objetivo}</span>}
                {o.meta != null && <span className="mt-3 block"><span className="flex items-baseline justify-between text-sm"><span>{o.indicador ?? "Meta"}</span><span className="tabular-nums"><b>{num(o.atual)}</b> de {num(o.meta)}</span></span><Andamento pct={pct ?? 0} className="mt-1.5" /></span>}
                <span className="mt-3 flex flex-wrap gap-x-3 text-xs text-ink-muted">{o.dono_nome && <span>dono: {primeiro(o.dono_nome)}</span>}{o.canal && <span>{o.canal}</span>}<span>{M.SITUACOES_PLANO.find((s) => s.id === o.situacao)?.label}</span></span>
                {!!o.projetos?.length && <span className="mt-2 flex flex-wrap gap-1.5">{o.projetos.map((p) => <Link key={p.id} to={`/marketing/projetos/${p.id}`} onClick={(e) => e.stopPropagation()} className="chip h-7 px-2.5 text-xs">{p.titulo} · {p.total ? Math.floor((p.feitas / p.total) * 100) : 0}%</Link>)}</span>}
              </button></li>
            ); })}</ul>
          </section>
        ))}</div>
      )}
      <Dialog open={!!form} onOpenChange={(o) => !o && setForm(null)} title={form?.id ? "Objetivo" : "Novo objetivo"} size="lg"
        footer={<>{form?.id && gestor && <Button variant="ghost" className="mr-auto text-coral-600" loading={apagar.isPending} onClick={() => confirm("Apagar este objetivo?") && apagar.mutate(form.id!)}>Apagar</Button>}<Button variant="outline" onClick={() => setForm(null)}>Cancelar</Button><Button loading={salvar.isPending} disabled={!form?.titulo.trim()} onClick={() => salvar.mutate()}>Salvar</Button></>}>
        {form && <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Objetivo" className="sm:col-span-2"><Input disabled={!gestor} value={form.titulo} maxLength={200} onChange={(e) => setForm({ ...form, titulo: e.target.value })} placeholder="Crescer o Instagram" /></Field>
          <Field label="Período" hint="Mês (2027-01) ou trimestre (2027-T1)"><Input disabled={!gestor} value={form.periodo} maxLength={7} onChange={(e) => setForm({ ...form, periodo: e.target.value.toUpperCase().replace("T", "T") })} /></Field>
          <Field label="Dono"><Select disabled={!gestor} value={form.dono_id} onChange={(e) => setForm({ ...form, dono_id: e.target.value })}><option value="">Ninguém</option>{eq.data?.items.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}</Select></Field>
          <Field label="Indicador"><Input disabled={!gestor} value={form.indicador} maxLength={200} onChange={(e) => setForm({ ...form, indicador: e.target.value })} placeholder="Seguidores" /></Field>
          <Field label="Canal"><Input disabled={!gestor} value={form.canal} maxLength={80} onChange={(e) => setForm({ ...form, canal: e.target.value })} placeholder="Instagram" /></Field>
          <Field label="Meta"><Input disabled={!gestor} inputMode="decimal" value={form.meta} onChange={(e) => setForm({ ...form, meta: e.target.value })} /></Field>
          <Field label="Onde está agora"><Input inputMode="decimal" value={form.atual} onChange={(e) => setForm({ ...form, atual: e.target.value })} /></Field>
          <Field label="Situação" className="sm:col-span-2"><div className="flex flex-wrap gap-1.5">{M.SITUACOES_PLANO.map((s) => <button key={s.id} type="button" aria-pressed={form.situacao === s.id} onClick={() => setForm({ ...form, situacao: s.id })} className={cn("chip h-9 px-3", form.situacao === s.id && "chip-on")}><span className={cn("h-2 w-2 rounded-full", COR[s.id])} />{s.label}</button>)}</div></Field>
          <Field label="Como vamos chegar" className="sm:col-span-2"><Textarea disabled={!gestor} rows={3} value={form.objetivo} maxLength={2000} onChange={(e) => setForm({ ...form, objetivo: e.target.value })} /></Field>
        </div>}
      </Dialog>
    </div>
  );
}
