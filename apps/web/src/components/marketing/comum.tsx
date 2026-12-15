/** Marketing: tipos, a lista da equipe e as peças que as telas do menu Marketing dividem (linha de tarefa e o diálogo dela). */
import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Link2, Lock, Trash2 } from "lucide-react";
import { marketing as M } from "@place2u/domain";
import { api } from "@/lib/api";
import { dayMonth, todayISO } from "@/lib/format";
import { cn } from "@/lib/cn";
import { Avatar, Button, Dialog, Field, Input, Select, Textarea } from "@/components/ui";

export interface Pessoa { id: string; nome: string; foto_url: string | null; tipo: string; tipo_txt: string }
export interface Ref { id: string; titulo: string; responsavel_nome: string | null }
export interface Tarefa {
  id: string; projeto_id: string | null; projeto_titulo: string | null; titulo: string; descricao: string | null; responsavel_id: string | null; responsavel_nome: string | null;
  prazo: string | null; status: M.StatusTarefa; prioridade: 1 | 2 | 3; entrega: string | null; depende: string[]; libera: string[]; espera: Ref[]; segura: Ref[];
  bloqueada: boolean; atrasada: boolean; concluida_em: string | null; criado_por: string | null; projeto_dono: string | null;
}

export function useEquipe() {
  return useQuery({ queryKey: ["mkt", "equipe"], queryFn: () => api.get<{ items: Pessoa[]; eu: string; gestor: boolean }>("/api/marketing/equipe"), staleTime: 5 * 60_000 });
}
/** depois de mexer em qualquer coisa do Marketing, as telas do menu recarregam */
export function useRecarregar() {
  const qc = useQueryClient();
  return () => void qc.invalidateQueries({ queryKey: ["mkt"] });
}
export const primeiro = (n: string | null | undefined) => (n ?? "").split(" ")[0] ?? "";
export const prazoTxt = (d: string | null) => {
  if (!d) return null;
  const hoje = todayISO();
  if (d === hoje) return "hoje";
  const amanha = new Date(Date.parse(`${hoje}T12:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
  return d === amanha ? "amanhã" : dayMonth(d);
};
const COR_STATUS: Record<M.StatusTarefa, string> = { a_fazer: "border-line", fazendo: "border-sky-500 bg-sky-500/15", revisao: "border-amber-500 bg-amber-500/15", feita: "border-emerald-500 bg-emerald-500" };

/** a bolinha de status: toque avança (a fazer → fazendo → revisão → feita). Bloqueada vira cadeado. */
export function BolinhaStatus({ t, onAvancar, disabled }: { t: Tarefa; onAvancar: () => void; disabled?: boolean }) {
  if (t.bloqueada && t.status === "a_fazer") return <span title="Esperando outra tarefa" className="grid h-6 w-6 shrink-0 place-items-center rounded-full border border-dashed border-ink-soft text-ink-soft"><Lock className="h-3 w-3" /></span>;
  return (
    <button type="button" disabled={disabled} onClick={(e) => { e.stopPropagation(); onAvancar(); }} aria-label={`Status: ${M.statusTxt(t.status)}. Avançar`}
      className={cn("grid h-6 w-6 shrink-0 place-items-center rounded-full border-2 transition hover:scale-110 disabled:opacity-50", COR_STATUS[t.status])}>
      {t.status === "feita" && <span className="text-[11px] font-bold text-white">✓</span>}
    </button>
  );
}
export const proximoStatus = (s: M.StatusTarefa): M.StatusTarefa => (s === "a_fazer" ? "fazendo" : s === "fazendo" ? "revisao" : s === "revisao" ? "feita" : "a_fazer");

export function useMudarTarefa() {
  const recarregar = useRecarregar();
  return useMutation({
    mutationFn: ({ id, ...b }: { id: string } & Record<string, unknown>) => api.patch<Tarefa>(`/api/marketing/tarefas/${id}`, b),
    onSuccess: (t, v) => { recarregar(); if (v.status === "feita") toast.success(t.segura.length || t.libera.length ? "Feita. Quem esperava por ela foi avisado." : "Feita."); },
    onError: (e) => toast.error((e as Error).message),
  });
}

/** uma linha de tarefa: status, título, de quem é, prazo e a dependência (espera / segura) */
export function LinhaTarefa({ t, onAbrir, mostrarProjeto = true, mostrarPessoa = true }: { t: Tarefa; onAbrir: (t: Tarefa) => void; mostrarProjeto?: boolean; mostrarPessoa?: boolean }) {
  const mudar = useMudarTarefa();
  const prazo = prazoTxt(t.prazo);
  return (
    <li className={cn("flex items-start gap-3 rounded-2xl px-3 py-2.5 transition hover:bg-canvas", t.status === "feita" && "opacity-60")}>
      <span className="pt-0.5"><BolinhaStatus t={t} disabled={mudar.isPending} onAvancar={() => mudar.mutate({ id: t.id, status: proximoStatus(t.status) })} /></span>
      <button type="button" onClick={() => onAbrir(t)} className="min-w-0 flex-1 text-left">
        <span className={cn("block font-medium leading-snug", t.status === "feita" && "line-through")}>{t.prioridade === 1 && <span className="mr-1 text-coral-600" title="Prioridade alta">●</span>}{t.titulo}</span>
        <span className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-ink-muted">
          {t.status !== "a_fazer" && t.status !== "feita" && <span className="font-semibold text-ink">{M.statusTxt(t.status)}</span>}
          {mostrarProjeto && t.projeto_titulo && <span>{t.projeto_titulo}</span>}
          {mostrarPessoa && t.responsavel_nome && <span>{primeiro(t.responsavel_nome)}</span>}
          {prazo && <span className={cn(t.atrasada && "font-semibold text-coral-600")}>{t.atrasada ? `atrasada desde ${prazo}` : `até ${prazo}`}</span>}
          {t.espera.length > 0 && <span className="inline-flex items-center gap-1"><Lock className="h-3 w-3" />espera {t.espera.map((e) => `${e.titulo}${e.responsavel_nome ? ` (${primeiro(e.responsavel_nome)})` : ""}`).join(", ")}</span>}
          {t.segura.length > 0 && <span className="font-semibold text-amber-600">{t.segura.length === 1 ? `${primeiro(t.segura[0]!.responsavel_nome) || "alguém"} espera por esta` : `${t.segura.length} tarefas esperam por esta`}</span>}
        </span>
      </button>
    </li>
  );
}

/** criar ou editar tarefa. Num projeto, escolhe de quais tarefas ela depende. */
export function TarefaDialog({ aberta, onClose, tarefa, projetoId, doProjeto = [] }: { aberta: boolean; onClose: () => void; tarefa?: Tarefa | null; projetoId?: string | null; doProjeto?: Tarefa[] }) {
  const eq = useEquipe(), recarregar = useRecarregar();
  const vazio = { titulo: "", descricao: "", responsavel_id: "", prazo: "", prioridade: 2, entrega: "", depende: [] as string[] };
  const [f, setF] = useState(vazio);
  useEffect(() => {
    if (!aberta) return;
    setF(tarefa ? { titulo: tarefa.titulo, descricao: tarefa.descricao ?? "", responsavel_id: tarefa.responsavel_id ?? "", prazo: tarefa.prazo ?? "", prioridade: tarefa.prioridade, entrega: tarefa.entrega ?? "", depende: tarefa.depende } : { ...vazio, responsavel_id: eq.data?.eu ?? "" });
  }, [aberta, tarefa?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const pid = tarefa?.projeto_id ?? projetoId ?? null;
  const salvar = useMutation({
    mutationFn: () => {
      const b = { titulo: f.titulo, descricao: f.descricao || null, responsavel_id: f.responsavel_id || null, prazo: f.prazo || null, prioridade: Number(f.prioridade), ...(pid ? { depende: f.depende } : {}) };
      return tarefa ? api.patch(`/api/marketing/tarefas/${tarefa.id}`, { ...b, entrega: f.entrega || null }) : api.post("/api/marketing/tarefas", { ...b, projeto_id: pid });
    },
    onSuccess: () => { toast.success(tarefa ? "Tarefa salva." : "Tarefa criada."); recarregar(); onClose(); },
    onError: (e) => toast.error((e as Error).message),
  });
  const mudar = useMudarTarefa();
  const apagar = useMutation({ mutationFn: () => api.del(`/api/marketing/tarefas/${tarefa!.id}`), onSuccess: () => { toast.success("Tarefa apagada."); recarregar(); onClose(); }, onError: (e) => toast.error((e as Error).message) });
  const outras = doProjeto.filter((o) => o.id !== tarefa?.id);
  return (
    <Dialog open={aberta} onOpenChange={(o) => !o && onClose()} title={tarefa ? "Tarefa" : "Nova tarefa"} size="lg"
      footer={<>
        {tarefa && <Button variant="ghost" className="mr-auto text-coral-600" loading={apagar.isPending} onClick={() => confirm("Apagar esta tarefa?") && apagar.mutate()}><Trash2 className="h-4 w-4" />Apagar</Button>}
        <Button variant="outline" onClick={onClose}>Fechar</Button>
        <Button loading={salvar.isPending} disabled={!f.titulo.trim()} onClick={() => salvar.mutate()}>{tarefa ? "Salvar" : "Criar tarefa"}</Button>
      </>}>
      <div className="grid gap-4">
        {tarefa && (
          <div>
            <span className="label">Andamento</span>
            <div className="flex flex-wrap gap-1.5">
              {M.STATUS_TAREFA.map((s) => <button key={s.id} type="button" disabled={mudar.isPending || (tarefa.bloqueada && s.id !== "a_fazer")} aria-pressed={tarefa.status === s.id}
                onClick={() => mudar.mutate({ id: tarefa.id, status: s.id }, { onSuccess: () => onClose() })} className={cn("chip h-9 px-3 disabled:opacity-40", tarefa.status === s.id && "chip-on")}>{s.label}</button>)}
            </div>
            {tarefa.bloqueada && <p className="hint">Só anda quando estiver feito: {tarefa.espera.map((e) => `${e.titulo}${e.responsavel_nome ? ` (${primeiro(e.responsavel_nome)})` : ""}`).join(", ")}.</p>}
          </div>
        )}
        <Field label="O que fazer"><Input autoFocus={!tarefa} value={f.titulo} maxLength={200} onChange={(e) => setF({ ...f, titulo: e.target.value })} placeholder="Roteiro dos 5 reels da Black Friday" /></Field>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Responsável"><Select value={f.responsavel_id} onChange={(e) => setF({ ...f, responsavel_id: e.target.value })}><option value="">Ninguém ainda</option>{eq.data?.items.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}</Select></Field>
          <Field label="Prazo"><Input type="date" value={f.prazo} onChange={(e) => setF({ ...f, prazo: e.target.value })} /></Field>
          <Field label="Prioridade"><Select value={f.prioridade} onChange={(e) => setF({ ...f, prioridade: Number(e.target.value) })}><option value={1}>Alta</option><option value={2}>Normal</option><option value={3}>Baixa</option></Select></Field>
        </div>
        <Field label="Detalhes"><Textarea rows={3} value={f.descricao} maxLength={4000} onChange={(e) => setF({ ...f, descricao: e.target.value })} placeholder="O que precisa sair, referências, combinados" /></Field>
        {pid && (
          <div>
            <span className="label">Só começa depois de</span>
            {outras.length === 0 ? <p className="text-sm text-ink-muted">Crie as outras tarefas do projeto para ligar uma na outra.</p> : (
              <ul className="max-h-52 space-y-1 overflow-y-auto rounded-2xl border border-line p-2">
                {outras.map((o) => { const on = f.depende.includes(o.id); return (
                  <li key={o.id}><label className="flex cursor-pointer items-center gap-2 rounded-xl px-2 py-1.5 text-sm hover:bg-canvas">
                    <input type="checkbox" checked={on} onChange={() => setF({ ...f, depende: on ? f.depende.filter((x) => x !== o.id) : [...f.depende, o.id] })} />
                    <span className="min-w-0 flex-1 truncate">{o.titulo}</span><span className="text-xs text-ink-muted">{primeiro(o.responsavel_nome)}{o.status === "feita" ? " · feita" : ""}</span>
                  </label></li>
                ); })}
              </ul>
            )}
          </div>
        )}
        {tarefa && <Field label="Entrega (link do arquivo, post ou pasta)"><div className="flex items-center gap-2"><Link2 className="h-4 w-4 shrink-0 text-ink-muted" /><Input value={f.entrega} maxLength={1000} onChange={(e) => setF({ ...f, entrega: e.target.value })} placeholder="https://" /></div></Field>}
      </div>
    </Dialog>
  );
}

export function PessoaMini({ nome, foto }: { nome: string; foto?: string | null }) {
  return <span className="inline-flex items-center gap-1.5 text-sm"><Avatar name={nome} src={foto} className="h-6 w-6 text-[10px]" />{primeiro(nome)}</span>;
}

/** barra de andamento: o preenchido é o feito */
export function Andamento({ pct, className }: { pct: number; className?: string }) {
  return (
    <div className={cn("h-2 w-full overflow-hidden rounded-full bg-canvas", className)} role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
      <div className={cn("h-full rounded-full transition-all", pct === 100 ? "bg-emerald-500" : "bg-brand-500")} style={{ width: `${pct}%` }} />
    </div>
  );
}
