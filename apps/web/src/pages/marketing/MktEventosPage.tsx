/** Marketing › Eventos: o calendário de eventos do setor (feiras, lives, visitas, confra…) e o projeto de cada um. */
import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useMutation, useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { ExternalLink, MapPin, Plus } from "lucide-react";
import { marketing as M } from "@place2u/domain";
import { api } from "@/lib/api";
import { cap, MESES_LONGOS, weekday } from "@/lib/format";
import { cn } from "@/lib/cn";
import { Button, Dialog, Empty, Field, Input, LoadError, PageHeader, Select, Spinner, Tabs, Textarea } from "@/components/ui";
import { primeiro, useEquipe, useRecarregar } from "@/components/marketing/comum";

interface Evento { id: string; nome: string; tipo: string; inicio: string; fim: string | null; hora: string | null; local: string | null; link: string | null; descricao: string | null; responsavel_id: string | null; responsavel_nome: string | null; status: string; origem: string | null; projetos: { id: string; titulo: string; status: string }[] | null }
const STATUS_E: Record<string, string> = { previsto: "Previsto", confirmado: "Confirmado", realizado: "Realizado", cancelado: "Cancelado" };
const vazio = { nome: "", tipo: "evento", inicio: "", fim: "", hora: "", local: "", link: "", descricao: "", responsavel_id: "", status: "previsto" };

export default function MktEventosPage() {
  const [aba, setAba] = useState<"proximos" | "passados">("proximos");
  const [form, setForm] = useState<null | (typeof vazio & { id?: string })>(null);
  const eq = useEquipe(), recarregar = useRecarregar(), nav = useNavigate();
  const q = useQuery({ queryKey: ["mkt", "eventos", aba], queryFn: () => api.get<{ hoje: string; items: Evento[] }>(`/api/marketing/eventos?quando=${aba}`) });
  const salvar = useMutation({
    mutationFn: () => { const { id, ...b } = form!; const x = { ...b, fim: b.fim || null, hora: b.hora || "", local: b.local || null, link: b.link || "", descricao: b.descricao || null, responsavel_id: b.responsavel_id || null }; return id ? api.patch(`/api/marketing/eventos/${id}`, x) : api.post("/api/marketing/eventos", x); },
    onSuccess: () => { toast.success(form?.id ? "Evento salvo." : "Evento cadastrado."); setForm(null); recarregar(); }, onError: (e) => toast.error((e as Error).message),
  });
  const apagar = useMutation({ mutationFn: (id: string) => api.del(`/api/marketing/eventos/${id}`), onSuccess: () => { toast.success("Evento apagado."); setForm(null); recarregar(); }, onError: (e) => toast.error((e as Error).message) });
  const projeto = useMutation({ mutationFn: (e: Evento) => api.post<{ id: string }>("/api/marketing/projetos", { titulo: e.nome, tipo: "evento", evento_id: e.id, prazo: e.inicio, responsavel_id: undefined, dono_id: e.responsavel_id }), onSuccess: (r) => { recarregar(); nav(`/marketing/projetos/${r.id}`); }, onError: (e) => toast.error((e as Error).message) });
  // agrupa por mês
  const meses = new Map<string, Evento[]>();
  for (const e of q.data?.items ?? []) meses.set(e.inicio.slice(0, 7), [...(meses.get(e.inicio.slice(0, 7)) ?? []), e]);
  return (
    <div className="page py-6">
      <PageHeader title="Eventos" subtitle="Tudo o que vai acontecer e pede preparo do Marketing." actions={<Button onClick={() => setForm({ ...vazio })}><Plus className="h-4 w-4" />Cadastrar evento</Button>} />
      <Tabs className="mb-5" value={aba} onChange={setAba} items={[{ value: "proximos", label: "Próximos" }, { value: "passados", label: "Já passaram" }]} />
      {q.error ? <LoadError error={q.error} retry={() => q.refetch()} /> : !q.data ? <Spinner className="h-7 w-7" /> : !q.data.items.length ? <Empty title="Nenhum evento aqui">Cadastre feiras, lives, visitas e datas internas para o time se preparar.</Empty> : (
        <div className="space-y-6">{[...meses].map(([mes, evs]) => (
          <section key={mes}>
            <h2 className="mb-2 text-sm font-semibold text-ink-muted">{cap(MESES_LONGOS[Number(mes.slice(5, 7)) - 1]!)} de {mes.slice(0, 4)}</h2>
            <ul className="space-y-2">{evs.map((e) => (
              <li key={e.id} className={cn("card flex gap-4 p-4", e.status === "cancelado" && "opacity-50")}>
                <button type="button" onClick={() => setForm({ id: e.id, nome: e.nome, tipo: e.tipo, inicio: e.inicio, fim: e.fim ?? "", hora: e.hora ?? "", local: e.local ?? "", link: e.link ?? "", descricao: e.descricao ?? "", responsavel_id: e.responsavel_id ?? "", status: e.status })}
                  className="grid w-14 shrink-0 place-items-center self-start rounded-2xl border border-line py-1.5 text-center leading-tight hover:border-ink-soft" aria-label={`Editar ${e.nome}`}>
                  <span className="text-xl font-semibold tabular-nums">{e.inicio.slice(8, 10)}</span><span className="text-[11px] text-ink-muted">{weekday(e.inicio)}</span>
                </button>
                <div className="min-w-0 flex-1">
                  <p className="font-semibold">{e.nome}{e.fim && e.fim !== e.inicio && <span className="font-normal text-ink-muted"> até {e.fim.slice(8, 10)}/{e.fim.slice(5, 7)}</span>}</p>
                  <p className="mt-0.5 flex flex-wrap gap-x-3 gap-y-0.5 text-sm text-ink-muted">
                    <span>{M.TIPOS_EVENTO_MKT.find((t) => t.id === e.tipo)?.label}</span><span>{STATUS_E[e.status]}</span>
                    {e.hora && <span>{e.hora}</span>}
                    {e.local && <span className="inline-flex items-center gap-1"><MapPin className="h-3.5 w-3.5" />{e.local}</span>}
                    {e.responsavel_nome && <span>com {primeiro(e.responsavel_nome)}</span>}
                    {e.link && <a href={e.link} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-brand-600 hover:underline">link<ExternalLink className="h-3 w-3" /></a>}
                  </p>
                  {e.descricao && <p className="mt-1 text-sm">{e.descricao}</p>}
                  <div className="mt-2 flex flex-wrap gap-2 text-sm">
                    {e.projetos?.map((p) => <Link key={p.id} to={`/marketing/projetos/${p.id}`} className="chip h-8 px-3 text-xs">{p.titulo}</Link>)}
                    {!e.projetos?.length && e.status !== "cancelado" && e.status !== "realizado" && <button type="button" className="text-sm font-semibold text-brand-600 hover:underline" disabled={projeto.isPending} onClick={() => projeto.mutate(e)}>Montar o projeto do evento</button>}
                  </div>
                </div>
              </li>
            ))}</ul>
          </section>
        ))}</div>
      )}
      <Dialog open={!!form} onOpenChange={(o) => !o && setForm(null)} title={form?.id ? "Evento" : "Cadastrar evento"} size="lg"
        footer={<>{form?.id && <Button variant="ghost" className="mr-auto text-coral-600" loading={apagar.isPending} onClick={() => confirm("Apagar este evento?") && apagar.mutate(form.id!)}>Apagar</Button>}<Button variant="outline" onClick={() => setForm(null)}>Cancelar</Button><Button loading={salvar.isPending} disabled={!form?.nome.trim() || !form?.inicio} onClick={() => salvar.mutate()}>Salvar</Button></>}>
        {form && <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Nome" className="sm:col-span-2"><Input autoFocus value={form.nome} maxLength={200} onChange={(e) => setForm({ ...form, nome: e.target.value })} placeholder="Feira do Empreendedor, live com a Shopee…" /></Field>
          <Field label="Tipo"><Select value={form.tipo} onChange={(e) => setForm({ ...form, tipo: e.target.value })}>{M.TIPOS_EVENTO_MKT.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}</Select></Field>
          <Field label="Situação"><Select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>{Object.entries(STATUS_E).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></Field>
          <Field label="Dia"><Input type="date" value={form.inicio} onChange={(e) => setForm({ ...form, inicio: e.target.value })} /></Field>
          <Field label="Até (se durar mais de um dia)"><Input type="date" value={form.fim} min={form.inicio} onChange={(e) => setForm({ ...form, fim: e.target.value })} /></Field>
          <Field label="Hora"><Input type="time" value={form.hora} onChange={(e) => setForm({ ...form, hora: e.target.value })} /></Field>
          <Field label="Quem cuida"><Select value={form.responsavel_id} onChange={(e) => setForm({ ...form, responsavel_id: e.target.value })}><option value="">Ninguém ainda</option>{eq.data?.items.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}</Select></Field>
          <Field label="Local"><Input value={form.local} maxLength={300} onChange={(e) => setForm({ ...form, local: e.target.value })} /></Field>
          <Field label="Link"><Input value={form.link} maxLength={500} onChange={(e) => setForm({ ...form, link: e.target.value })} placeholder="https://" /></Field>
          <Field label="Detalhes" className="sm:col-span-2"><Textarea rows={3} value={form.descricao} maxLength={4000} onChange={(e) => setForm({ ...form, descricao: e.target.value })} /></Field>
        </div>}
      </Dialog>
    </div>
  );
}
