/**
 * Marketing › Processos: o jeito certo de fazer o que se repete (lançar uma campanha, cobrir um evento, publicar um vídeo).
 * Cada passo tem quem faz, em quantos dias e de quais passos depende. "Rodar" transforma o processo num projeto pronto.
 */
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useMutation, useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { ArrowDown, ArrowUp, Play, Plus, X } from "lucide-react";
import { marketing as M } from "@place2u/domain";
import { api } from "@/lib/api";
import { todayISO } from "@/lib/format";
import { cn } from "@/lib/cn";
import { Button, Dialog, Empty, Field, Input, LoadError, PageHeader, Select, Spinner } from "@/components/ui";
import { primeiro, useEquipe, useRecarregar } from "@/components/marketing/comum";

interface Processo { id: string; titulo: string; objetivo: string | null; passos: M.PassoProcesso[]; ativo: boolean; autor: string | null; atualizado_em: string }
type Passo = { titulo: string; descricao: string; responsavel_id: string; dias: string; depende: number[] };

export default function MktProcessosPage() {
  const eq = useEquipe(), recarregar = useRecarregar(), nav = useNavigate();
  const q = useQuery({ queryKey: ["mkt", "processos"], queryFn: () => api.get<{ items: Processo[] }>("/api/marketing/processos") });
  const [form, setForm] = useState<null | { id?: string; titulo: string; objetivo: string; passos: Passo[] }>(null);
  const [rodar, setRodar] = useState<null | { p: Processo; titulo: string; inicio: string; prazo: string }>(null);
  const gestor = !!eq.data?.gestor, nome = (id?: string | null) => primeiro(eq.data?.items.find((p) => p.id === id)?.nome);
  const salvar = useMutation({
    mutationFn: () => { const { id, ...b } = form!; const x = { ...b, objetivo: b.objetivo || null, passos: b.passos.filter((s) => s.titulo.trim()).map((s) => ({ titulo: s.titulo, descricao: s.descricao || null, responsavel_id: s.responsavel_id || null, dias: s.dias === "" ? null : Number(s.dias), depende: s.depende })) };
      return id ? api.put(`/api/marketing/processos/${id}`, { ...x, ativo: true }) : api.post("/api/marketing/processos", x); },
    onSuccess: () => { toast.success("Processo salvo."); setForm(null); recarregar(); }, onError: (e) => toast.error((e as Error).message),
  });
  const apagar = useMutation({ mutationFn: (id: string) => api.del(`/api/marketing/processos/${id}`), onSuccess: () => { toast.success("Processo apagado."); setForm(null); recarregar(); }, onError: (e) => toast.error((e as Error).message) });
  const virar = useMutation({ mutationFn: () => api.post<{ id: string }>(`/api/marketing/processos/${rodar!.p.id}/projeto`, { titulo: rodar!.titulo, inicio: rodar!.inicio, prazo: rodar!.prazo || null }), onSuccess: (r) => { toast.success("Projeto criado: cada pessoa já recebeu a parte dela."); recarregar(); nav(`/marketing/projetos/${r.id}`); }, onError: (e) => toast.error((e as Error).message) });
  const passoVazio = (): Passo => ({ titulo: "", descricao: "", responsavel_id: "", dias: "", depende: [] });
  const setPasso = (i: number, p: Partial<Passo>) => setForm((f) => f && { ...f, passos: f.passos.map((s, j) => (j === i ? { ...s, ...p } : s)) });
  const mover = (i: number, d: -1 | 1) => setForm((f) => { if (!f) return f; const j = i + d; if (j < 0 || j >= f.passos.length) return f; const ps = [...f.passos]; [ps[i], ps[j]] = [ps[j]!, ps[i]!];
    // as dependências apontam por posição: troca os índices e descarta o que ficaria apontando para frente
    const troca = (x: number) => (x === i ? j : x === j ? i : x); return { ...f, passos: ps.map((s, k) => ({ ...s, depende: s.depende.map(troca).filter((x) => x < k) })) }; });
  const tirar = (i: number) => setForm((f) => f && { ...f, passos: f.passos.filter((_, j) => j !== i).map((s) => ({ ...s, depende: s.depende.filter((x) => x !== i).map((x) => (x > i ? x - 1 : x)) })) });
  return (
    <div className="page py-6">
      <PageHeader title="Processos" subtitle="O passo a passo do que se repete. Rodar um processo cria o projeto com as tarefas, os responsáveis e a ordem."
        actions={gestor && <Button onClick={() => setForm({ titulo: "", objetivo: "", passos: [passoVazio()] })}><Plus className="h-4 w-4" />Novo processo</Button>} />
      {q.error ? <LoadError error={q.error} retry={() => q.refetch()} /> : !q.data ? <Spinner className="h-7 w-7" /> : !q.data.items.length ? <Empty title="Nenhum processo escrito">{gestor ? "Escreva o que o time repete: publicar um vídeo do YouTube, cobrir um evento, lançar uma campanha." : "O head de Marketing escreve os processos do setor."}</Empty> : (
        <ul className="grid gap-3 md:grid-cols-2">{q.data.items.map((p) => (
          <li key={p.id} className="card flex flex-col p-5">
            <h2 className="font-semibold">{p.titulo}</h2>
            {p.objetivo && <p className="mt-1 text-sm text-ink-muted">{p.objetivo}</p>}
            <ol className="mt-3 flex-1 space-y-1 text-sm">{p.passos.map((s, i) => (
              <li key={i} className="flex gap-2"><span className="w-5 shrink-0 tabular-nums text-ink-muted">{i + 1}.</span><span className="min-w-0 flex-1">{s.titulo}<span className="text-ink-muted">{s.responsavel_id ? ` · ${nome(s.responsavel_id)}` : ""}{s.dias != null ? ` · dia ${s.dias}` : ""}{s.depende?.length ? ` · depois do ${s.depende.map((d) => d + 1).join(", ")}` : ""}</span></span></li>
            ))}</ol>
            <div className="mt-4 flex gap-2">
              <Button size="sm" onClick={() => setRodar({ p, titulo: p.titulo, inicio: todayISO(), prazo: "" })}><Play className="h-4 w-4" />Rodar</Button>
              {gestor && <Button size="sm" variant="outline" onClick={() => setForm({ id: p.id, titulo: p.titulo, objetivo: p.objetivo ?? "", passos: p.passos.map((s) => ({ titulo: s.titulo, descricao: s.descricao ?? "", responsavel_id: s.responsavel_id ?? "", dias: s.dias == null ? "" : String(s.dias), depende: s.depende ?? [] })) })}>Editar</Button>}
            </div>
          </li>
        ))}</ul>
      )}

      <Dialog open={!!form} onOpenChange={(o) => !o && setForm(null)} title={form?.id ? "Editar processo" : "Novo processo"} size="xl"
        footer={<>{form?.id && <Button variant="ghost" className="mr-auto text-coral-600" loading={apagar.isPending} onClick={() => confirm("Apagar este processo? Os projetos já criados ficam.") && apagar.mutate(form.id!)}>Apagar</Button>}<Button variant="outline" onClick={() => setForm(null)}>Cancelar</Button><Button loading={salvar.isPending} disabled={!form?.titulo.trim()} onClick={() => salvar.mutate()}>Salvar processo</Button></>}>
        {form && <div className="grid gap-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Nome do processo"><Input autoFocus value={form.titulo} maxLength={200} onChange={(e) => setForm({ ...form, titulo: e.target.value })} placeholder="Vídeo do YouTube, da pauta à publicação" /></Field>
            <Field label="Resultado esperado"><Input value={form.objetivo} maxLength={2000} onChange={(e) => setForm({ ...form, objetivo: e.target.value })} /></Field>
          </div>
          <ol className="space-y-3">{form.passos.map((s, i) => (
            <li key={i} className="rounded-2xl border border-line p-3">
              <div className="flex items-start gap-2">
                <span className="mt-2 w-6 shrink-0 text-sm font-semibold tabular-nums text-ink-muted">{i + 1}.</span>
                <div className="grid min-w-0 flex-1 gap-2 sm:grid-cols-[1fr_11rem_6rem]">
                  <Input value={s.titulo} maxLength={200} aria-label={`Passo ${i + 1}`} onChange={(e) => setPasso(i, { titulo: e.target.value })} placeholder="O que fazer neste passo" />
                  <Select value={s.responsavel_id} aria-label="Quem faz" onChange={(e) => setPasso(i, { responsavel_id: e.target.value })}><option value="">Quem faz?</option>{eq.data?.items.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}</Select>
                  <Input type="number" min={0} max={365} value={s.dias} aria-label="Prazo em dias a partir do início" onChange={(e) => setPasso(i, { dias: e.target.value })} placeholder="Dia" />
                </div>
                <div className="flex shrink-0">
                  <button type="button" aria-label="Subir" className="rounded-full p-1.5 text-ink-muted hover:bg-canvas disabled:opacity-30" disabled={i === 0} onClick={() => mover(i, -1)}><ArrowUp className="h-4 w-4" /></button>
                  <button type="button" aria-label="Descer" className="rounded-full p-1.5 text-ink-muted hover:bg-canvas disabled:opacity-30" disabled={i === form.passos.length - 1} onClick={() => mover(i, 1)}><ArrowDown className="h-4 w-4" /></button>
                  <button type="button" aria-label="Tirar passo" className="rounded-full p-1.5 text-ink-muted hover:bg-canvas hover:text-coral-600" onClick={() => tirar(i)}><X className="h-4 w-4" /></button>
                </div>
              </div>
              {i > 0 && <div className="mt-2 flex flex-wrap items-center gap-1.5 pl-8 text-xs"><span className="text-ink-muted">Só começa depois do passo</span>{form.passos.slice(0, i).map((_, d) => { const on = s.depende.includes(d); return <button key={d} type="button" aria-pressed={on} onClick={() => setPasso(i, { depende: on ? s.depende.filter((x) => x !== d) : [...s.depende, d] })} className={cn("chip h-7 px-2.5 text-xs", on && "chip-on")}>{d + 1}</button>; })}</div>}
            </li>
          ))}</ol>
          <Button variant="outline" onClick={() => setForm({ ...form, passos: [...form.passos, { ...passoVazio(), depende: form.passos.length ? [form.passos.length - 1] : [] }] })}><Plus className="h-4 w-4" />Passo</Button>
          <p className="hint">"Dia" é o prazo contado do início do projeto (0 = no dia em que começa). Um passo novo já vem ligado ao anterior; desligue para os dois andarem juntos.</p>
        </div>}
      </Dialog>

      <Dialog open={!!rodar} onOpenChange={(o) => !o && setRodar(null)} title="Rodar o processo" description={rodar ? `Cria um projeto com os ${rodar.p.passos.length} passos de "${rodar.p.titulo}" e avisa cada responsável.` : ""}
        footer={<><Button variant="outline" onClick={() => setRodar(null)}>Cancelar</Button><Button loading={virar.isPending} disabled={!rodar?.titulo.trim()} onClick={() => virar.mutate()}><Play className="h-4 w-4" />Criar projeto</Button></>}>
        {rodar && <div className="grid gap-4">
          <Field label="Nome do projeto"><Input autoFocus value={rodar.titulo} maxLength={200} onChange={(e) => setRodar({ ...rodar, titulo: e.target.value })} placeholder="Vídeo: 5 erros no anúncio" /></Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Começa em"><Input type="date" value={rodar.inicio} onChange={(e) => setRodar({ ...rodar, inicio: e.target.value })} /></Field>
            <Field label="Entrega"><Input type="date" value={rodar.prazo} min={rodar.inicio} onChange={(e) => setRodar({ ...rodar, prazo: e.target.value })} /></Field>
          </div>
        </div>}
      </Dialog>
      {!gestor && q.data && <p className="mt-6 text-sm text-ink-muted">Quem escreve e muda os processos é o head de Marketing ou a diretoria; qualquer pessoa do time pode rodar.</p>}
    </div>
  );
}
