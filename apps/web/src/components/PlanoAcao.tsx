/**
 * Plano de ação estilo MFIT: cada tarefa é um "treino" — frente de trabalho, prioridade, responsável, prazo, checklist de
 * passos e passo a passo em imagens/vídeos (upload ou link). Quadro agrupado por frente com progresso; clique abre a ficha.
 */
import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { BookmarkPlus, CheckCircle2, Film, Image as ImageIcon, Link2, Plus, Trash2, Upload } from "lucide-react";
import { temas as T } from "@place2u/domain";
import { api } from "@/lib/api";
import { dayMonth } from "@/lib/format";
import { Badge, Button, Dialog, Field, Input, Select, Spinner, Textarea } from "@/components/ui";
import { cn } from "@/lib/cn";

export type Resp = "especialista" | "cliente" | "equipe" | "sistema";
export const RESP_TXT: Record<Resp, string> = { especialista: "consultor", cliente: "cliente", equipe: "equipe Place2u", sistema: "sistema" };
export interface Passo { texto: string; feito: boolean }
export interface Midia { id?: string; tipo: "imagem" | "video" | "link"; url: string; legenda: string | null }
export interface Tarefa { id: string; titulo: string; descricao?: string | null; responsavel: Resp; prazo: string | null; status: "aberta" | "feita" | "cancelada"; passos: Passo[]; frente: string | null; prioridade: number; midias: Midia[] }
const PRIO = { 1: { t: "alta", tone: "bg-coral-50 text-coral-700 ring-coral-100" }, 2: { t: "normal", tone: "bg-slate-100 text-slate-700 ring-slate-200" }, 3: { t: "baixa", tone: "bg-slate-50 text-slate-500 ring-slate-200" } } as Record<number, { t: string; tone: string }>;
export const progresso = (t: Tarefa) => (t.status === "feita" ? 100 : t.passos?.length ? Math.round((100 * t.passos.filter((p) => p.feito).length) / t.passos.length) : 0);
const hoje = () => new Date().toISOString().slice(0, 10);

/** mídia: imagem, vídeo ou link (YouTube/Loom viram embed) */
export function MidiaView({ m, compacto }: { m: Midia; compacto?: boolean }) {
  const yt = m.url.match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?v=|shorts\/|embed\/))([\w-]{6,})/);
  if (m.tipo === "imagem") return <a href={m.url} target="_blank" rel="noreferrer" className="block overflow-hidden rounded-xl border border-line bg-canvas"><img src={m.url} alt={m.legenda ?? ""} className={cn("w-full object-cover", compacto ? "h-24" : "max-h-72")} loading="lazy" />{m.legenda && <p className="truncate px-2 py-1 text-[11px] text-ink-muted">{m.legenda}</p>}</a>;
  if (m.tipo === "video") return <div className="overflow-hidden rounded-xl border border-line bg-black"><video src={m.url} controls preload="metadata" className={cn("w-full", compacto ? "h-24" : "max-h-72")} />{m.legenda && <p className="truncate bg-white px-2 py-1 text-[11px] text-ink-muted">{m.legenda}</p>}</div>;
  if (yt && !compacto) return <div className="overflow-hidden rounded-xl border border-line"><iframe src={`https://www.youtube.com/embed/${yt[1]}`} title={m.legenda ?? "vídeo"} className="aspect-video w-full" allowFullScreen />{m.legenda && <p className="truncate px-2 py-1 text-[11px] text-ink-muted">{m.legenda}</p>}</div>;
  return <a href={m.url} target="_blank" rel="noreferrer" className={cn("flex items-center gap-2 rounded-xl border border-line bg-canvas px-3 text-xs font-semibold text-brand-800 hover:bg-brand-50", compacto ? "h-24 justify-center" : "py-2")}><Film className="h-4 w-4" />{m.legenda || "abrir vídeo / link"}</a>;
}

/** Checklist dos passos (ticável quando `onToggle` vem) */
export function Checklist({ passos, onToggle }: { passos: Passo[]; onToggle?: (i: number, feito: boolean) => void }) {
  if (!passos?.length) return null;
  return <ol className="space-y-1">{passos.map((p, i) => <li key={i} className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-0.5 h-4 w-4 accent-emerald-600" checked={p.feito} disabled={!onToggle} onChange={(e) => onToggle?.(i, e.target.checked)} /><span className={cn("flex-1", p.feito && "line-through text-ink-muted")}><span className="mr-1 text-ink-soft">{i + 1}.</span>{p.texto}</span></li>)}</ol>;
}

/** Cartão do treino */
export function TarefaCard({ t, onClick, compacto }: { t: Tarefa; onClick?: () => void; compacto?: boolean }) {
  const pct = progresso(t), atrasada = t.status === "aberta" && !!t.prazo && String(t.prazo).slice(0, 10) < hoje();
  const capa = t.midias?.find((m) => m.tipo === "imagem");
  return (
    <button type="button" onClick={onClick} className={cn("card flex w-full flex-col gap-2 p-3 text-left transition hover:shadow-soft", t.status === "feita" && "opacity-70")}>
      {capa && !compacto && <img src={capa.url} alt="" className="h-24 w-full rounded-xl object-cover" loading="lazy" />}
      <div className="flex items-start gap-2"><CheckCircle2 className={cn("mt-0.5 h-4 w-4 shrink-0", t.status === "feita" ? "text-emerald-600" : "text-ink-soft")} /><span className={cn("flex-1 text-sm font-semibold leading-tight", t.status === "feita" && "line-through")}>{t.titulo}</span></div>
      <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
        <Badge>{RESP_TXT[t.responsavel] ?? t.responsavel}</Badge>
        {t.prioridade === 1 && <Badge tone={PRIO[1].tone}>prioridade alta</Badge>}
        {t.prazo && <span className={cn(atrasada ? "font-semibold text-coral-700" : "text-ink-soft")}>{atrasada ? "atrasada · " : ""}{dayMonth(String(t.prazo).slice(0, 10))}</span>}
        {t.midias?.length > 0 && <span className="ml-auto flex items-center gap-1 text-ink-soft">{t.midias.some((m) => m.tipo === "imagem") && <ImageIcon className="h-3.5 w-3.5" />}{t.midias.some((m) => m.tipo !== "imagem") && <Film className="h-3.5 w-3.5" />}{t.midias.length}</span>}
      </div>
      {t.passos?.length > 0 && <div className="flex items-center gap-2 text-[11px] text-ink-muted"><div className="h-1.5 flex-1 overflow-hidden rounded-full bg-canvas"><div className="h-full rounded-full bg-emerald-500" style={{ width: `${pct}%` }} /></div>{t.passos.filter((p) => p.feito).length}/{t.passos.length} passos</div>}
    </button>
  );
}

/** Quadro por frente de trabalho */
export function PlanoAcao({ tarefas, onAbrir, titulo = "Plano de ação" }: { tarefas: Tarefa[]; onAbrir: (t: Tarefa) => void; titulo?: string }) {
  const frentes = [...new Set(tarefas.map((t) => t.frente ?? "Geral"))].sort((a, b) => (a === "Geral" ? 1 : b === "Geral" ? -1 : T.FRENTES.indexOf(a) - T.FRENTES.indexOf(b)));
  const feitas = tarefas.filter((t) => t.status === "feita").length, pct = tarefas.length ? Math.round((100 * feitas) / tarefas.length) : 0;
  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-3"><h2 className="font-semibold">{titulo}</h2><span className="text-sm text-ink-muted">{feitas} de {tarefas.length} treinos feitos · {pct}%</span><div className="ml-auto h-2 w-40 overflow-hidden rounded-full bg-canvas"><div className="h-full rounded-full bg-emerald-500" style={{ width: `${pct}%` }} /></div></div>
      {!tarefas.length ? <p className="text-sm text-ink-muted">Sem tarefas. Elas nascem dos entregáveis do contrato e do plano aprovado depois de cada reunião.</p> : frentes.map((f) => {
        const ts = tarefas.filter((t) => (t.frente ?? "Geral") === f), ok = ts.filter((t) => t.status === "feita").length;
        return (
          <section key={f} className="mb-4">
            <div className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-ink-soft"><span>{f}</span><span className="rounded-full bg-canvas px-1.5 normal-case tracking-normal">{ok}/{ts.length}</span><div className="h-1 w-16 overflow-hidden rounded-full bg-canvas"><div className="h-full bg-emerald-500" style={{ width: `${ts.length ? (100 * ok) / ts.length : 0}%` }} /></div></div>
            <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">{ts.map((t) => <TarefaCard key={t.id} t={t} onClick={() => onAbrir(t)} />)}</div>
          </section>
        );
      })}
    </div>
  );
}

/** Ficha do treino (equipe): edita tudo, sobe imagens/vídeos, cola links, monta o checklist */
export function TarefaDialog({ tarefaId, onClose, podeEditar }: { tarefaId: string | null; onClose: () => void; podeEditar: boolean }) {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["tarefa", tarefaId], enabled: !!tarefaId, queryFn: () => api.get<Tarefa>(`/api/tarefas/${tarefaId}`) });
  const t = q.data;
  const [novoPasso, setNovoPasso] = useState("");
  const [link, setLink] = useState({ url: "", legenda: "" });
  const [legendaArq, setLegendaArq] = useState("");
  const [desc, setDesc] = useState<string | null>(null);
  useEffect(() => { setNovoPasso(""); setLink({ url: "", legenda: "" }); setDesc(null); }, [tarefaId]);
  const inval = () => { qc.invalidateQueries({ queryKey: ["tarefa", tarefaId] }); qc.invalidateQueries({ queryKey: ["ficha-cliente"] }); qc.invalidateQueries({ queryKey: ["pos"] }); qc.invalidateQueries({ queryKey: ["guia"] }); };
  const mfit = useMutation({ mutationFn: (b: Record<string, unknown>) => api.patch(`/api/tarefas/${tarefaId}/mfit`, b), onSuccess: inval, onError: (e) => toast.error((e as Error).message) });
  const geral = useMutation({ mutationFn: (b: Record<string, unknown>) => api.patch(`/api/tarefas/${tarefaId}`, b), onSuccess: inval, onError: (e) => toast.error((e as Error).message) });
  const subir = useMutation({ mutationFn: (f: File) => { const fd = new FormData(); fd.append("arquivo", f); if (legendaArq.trim()) fd.append("legenda", legendaArq.trim()); return api.post(`/api/tarefas/${tarefaId}/midias`, fd); }, onSuccess: () => { toast.success("Mídia adicionada."); setLegendaArq(""); inval(); }, onError: (e) => toast.error((e as Error).message) });
  const colar = useMutation({ mutationFn: () => api.post(`/api/tarefas/${tarefaId}/midias`, { url: link.url.trim(), legenda: link.legenda.trim() || null }), onSuccess: () => { setLink({ url: "", legenda: "" }); inval(); }, onError: (e) => toast.error((e as Error).message) });
  const apagar = useMutation({ mutationFn: (mid: string) => api.del(`/api/tarefas/${tarefaId}/midias/${mid}`), onSuccess: inval, onError: (e) => toast.error((e as Error).message) });
  const salvarTreino = useMutation({ mutationFn: () => api.post(`/api/tarefas/${tarefaId}/salvar-como-treino`), onSuccess: () => { toast.success("Salvo na biblioteca de treinos."); qc.invalidateQueries({ queryKey: ["treinos"] }); }, onError: (e) => toast.error((e as Error).message) });
  const setPassos = (passos: Passo[]) => mfit.mutate({ passos });
  return (
    <Dialog open={!!tarefaId} onOpenChange={(v) => !v && onClose()} side size="md" title={t?.titulo ?? "Tarefa"} description={t ? `${RESP_TXT[t.responsavel] ?? t.responsavel}${t.prazo ? ` · até ${dayMonth(String(t.prazo).slice(0, 10))}` : ""}` : undefined}
      footer={t && podeEditar ? <><Button variant="ghost" className="mr-auto" loading={salvarTreino.isPending} onClick={() => salvarTreino.mutate()} title="Guardar como modelo reaproveitável"><BookmarkPlus className="h-4 w-4" />Salvar como treino</Button><Button variant="ghost" onClick={onClose}>Fechar</Button><Button variant={t.status === "feita" ? "outline" : "primary"} loading={geral.isPending} onClick={() => geral.mutate({ status: t.status === "feita" ? "aberta" : "feita" })}><CheckCircle2 className="h-4 w-4" />{t.status === "feita" ? "Reabrir" : "Concluir treino"}</Button></> : undefined}>
      {!t ? <Spinner /> : (
        <div className="space-y-4 text-sm">
          <div className="grid grid-cols-2 gap-2">
            <Field label="Frente"><Select value={t.frente ?? ""} disabled={!podeEditar} onChange={(e) => mfit.mutate({ frente: e.target.value || null })} className="h-9 text-xs"><option value="">Geral</option>{T.FRENTES.map((f) => <option key={f} value={f}>{f}</option>)}</Select></Field>
            <Field label="Prioridade"><Select value={t.prioridade} disabled={!podeEditar} onChange={(e) => mfit.mutate({ prioridade: Number(e.target.value) })} className="h-9 text-xs"><option value={1}>alta</option><option value={2}>normal</option><option value={3}>baixa</option></Select></Field>
            <Field label="Responsável"><Select value={t.responsavel} disabled={!podeEditar} onChange={(e) => geral.mutate({ responsavel: e.target.value })} className="h-9 text-xs">{(Object.keys(RESP_TXT) as Resp[]).map((r) => <option key={r} value={r}>{RESP_TXT[r]}</option>)}</Select></Field>
            <Field label="Prazo"><Input type="date" value={t.prazo ? String(t.prazo).slice(0, 10) : ""} disabled={!podeEditar} onChange={(e) => geral.mutate({ prazo: e.target.value || null })} className="h-9 text-xs" /></Field>
          </div>
          <Field label="Como fazer (descrição)"><Textarea value={desc ?? t.descricao ?? ""} disabled={!podeEditar} onChange={(e) => setDesc(e.target.value)} onBlur={() => { if (desc != null && desc !== (t.descricao ?? "")) mfit.mutate({ descricao: desc }); }} className="min-h-[56px] text-sm" placeholder="O objetivo deste treino e o que o cliente ganha com ele." /></Field>
          <section>
            <p className="mb-1.5 text-xs font-semibold uppercase text-ink-soft">Checklist · {t.passos.filter((p) => p.feito).length}/{t.passos.length}</p>
            <Checklist passos={t.passos} onToggle={podeEditar ? (i, feito) => setPassos(t.passos.map((p, j) => (j === i ? { ...p, feito } : p))) : undefined} />
            {podeEditar && <div className="mt-2 flex gap-2"><Input value={novoPasso} onChange={(e) => setNovoPasso(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && novoPasso.trim()) { setPassos([...t.passos, { texto: novoPasso.trim(), feito: false }]); setNovoPasso(""); } }} placeholder="Novo passo (Enter adiciona)" className="h-9 text-sm" /><Button size="sm" variant="outline" className="h-9" disabled={!novoPasso.trim()} onClick={() => { setPassos([...t.passos, { texto: novoPasso.trim(), feito: false }]); setNovoPasso(""); }}><Plus className="h-4 w-4" /></Button></div>}
            {podeEditar && t.passos.length > 0 && <button type="button" className="mt-1 text-[11px] text-ink-muted underline" onClick={() => setPassos(t.passos.slice(0, -1))}>remover o último passo</button>}
          </section>
          <section>
            <p className="mb-1.5 text-xs font-semibold uppercase text-ink-soft">Passo a passo em imagens e vídeos · {t.midias.length}</p>
            {t.midias.length > 0 && <div className="grid grid-cols-2 gap-2">{t.midias.map((m) => <div key={m.id} className="relative"><MidiaView m={m} compacto />{podeEditar && <button type="button" aria-label="Remover" onClick={() => apagar.mutate(m.id!)} className="absolute right-1 top-1 rounded-full bg-white/90 p-1 text-coral-600 shadow"><Trash2 className="h-3.5 w-3.5" /></button>}</div>)}</div>}
            {podeEditar && (
              <div className="mt-2 space-y-2 rounded-2xl bg-canvas p-3">
                <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-dashed border-line bg-white px-3 py-2 text-xs font-semibold hover:border-brand-300"><Upload className="h-4 w-4" />{subir.isPending ? "Enviando…" : "Subir imagem ou vídeo"}<input type="file" accept="image/*,video/*" className="hidden" disabled={subir.isPending} onChange={(e) => { const f = e.target.files?.[0]; if (f) subir.mutate(f); e.target.value = ""; }} /></label>
                <Input value={legendaArq} onChange={(e) => setLegendaArq(e.target.value)} placeholder="Legenda do próximo arquivo (opcional)" className="h-8 text-xs" />
                <div className="flex gap-2"><Input value={link.url} onChange={(e) => setLink({ ...link, url: e.target.value })} placeholder="Link de vídeo (YouTube, Loom, Drive)" className="h-8 text-xs" /><Input value={link.legenda} onChange={(e) => setLink({ ...link, legenda: e.target.value })} placeholder="Legenda" className="h-8 w-32 text-xs" /><Button size="sm" variant="outline" className="h-8" disabled={!/^https?:\/\//.test(link.url.trim())} loading={colar.isPending} onClick={() => colar.mutate()}><Link2 className="h-3.5 w-3.5" /></Button></div>
              </div>
            )}
          </section>
        </div>
      )}
    </Dialog>
  );
}
