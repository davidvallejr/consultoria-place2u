/**
 * Plano de ação estilo MFIT: cada tarefa é um "treino" — frente de trabalho, prioridade, responsável, prazo, checklist de
 * passos e passo a passo em imagens/vídeos (upload ou link). Quadro agrupado por frente com progresso; clique abre a ficha.
 */
import { useState } from "react";
import { CheckCircle2, Film, Image as ImageIcon, Play } from "lucide-react";
import { temas as T } from "@place2u/domain";
import { dayMonth } from "@/lib/format";
import { Badge, Dialog } from "@/components/ui";
import { cn } from "@/lib/cn";
import { TarefaEditor, type Andamento, type Bloco } from "@/components/TarefaPagina";

export type Resp = "especialista" | "cliente" | "equipe" | "sistema";
export const RESP_TXT: Record<Resp, string> = { especialista: "consultor", cliente: "cliente", equipe: "equipe Place2u", sistema: "sistema" };
export interface Passo { texto: string; feito: boolean }
export interface Midia { id?: string; tipo: "imagem" | "video" | "link"; url: string; legenda: string | null; capa?: string | null }
export interface Tarefa { id: string; titulo: string; descricao?: string | null; responsavel: Resp; prazo: string | null; status: "aberta" | "feita" | "cancelada"; passos: Passo[]; frente: string | null; prioridade: number; midias: Midia[]; andamento?: Andamento; blocos?: Bloco[]; n_blocos?: number; concluida_em?: string | null; ultima_revisao?: { resultado: string; em: string; observacao: string | null } | null }
const PRIO = { 1: { t: "alta", tone: "bg-coral-950 text-coral-700 ring-coral-900" }, 2: { t: "normal", tone: "bg-surface text-ink-muted ring-line" }, 3: { t: "baixa", tone: "bg-surface text-ink-muted ring-line" } } as Record<number, { t: string; tone: string }>;
export const progresso = (t: Tarefa) => (t.status === "feita" ? 100 : t.passos?.length ? Math.round((100 * t.passos.filter((p) => p.feito).length) / t.passos.length) : 0);
const hoje = () => new Date().toISOString().slice(0, 10);

/** Player externo: YouTube, Vimeo, Panda Video, Bunny Stream, Loom e Google Drive viram embed; o resto é link. */
export function embedDe(url: string): string | null {
  const yt = url.match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?v=|shorts\/|embed\/|live\/))([\w-]{6,})/);
  if (yt) return `https://www.youtube.com/embed/${yt[1]}`;
  const vm = url.match(/vimeo\.com\/(?:video\/)?(\d+)/);
  if (vm) return `https://player.vimeo.com/video/${vm[1]}`;
  const lo = url.match(/loom\.com\/(?:share|embed)\/([\w-]+)/);
  if (lo) return `https://www.loom.com/embed/${lo[1]}`;
  const dr = url.match(/drive\.google\.com\/file\/d\/([\w-]+)/);
  if (dr) return `https://drive.google.com/file/d/${dr[1]}/preview`;
  if (/pandavideo\.com(\.br)?\/embed|mediadelivery\.net\/(embed|play)/.test(url)) return url; // Panda Video · Bunny Stream
  return null;
}

/** mídia: imagem, vídeo enviado (player próprio, com capa) ou link (players externos viram embed; com capa, só carrega no play) */
export function MidiaView({ m, compacto }: { m: Midia; compacto?: boolean }) {
  const [tocar, setTocar] = useState(false);
  const emb = m.tipo === "link" ? embedDe(m.url) : null;
  const leg = m.legenda && <p className="truncate bg-surface px-2 py-1 text-[11px] text-ink-muted">{m.legenda}</p>;
  if (m.tipo === "imagem") return <a href={m.url} target="_blank" rel="noreferrer" className="block overflow-hidden rounded-xl border border-line bg-canvas"><img src={m.url} alt={m.legenda ?? ""} className={cn("w-full object-cover", compacto ? "h-24" : "max-h-96")} loading="lazy" />{leg}</a>;
  if (m.tipo === "video") return <div className="overflow-hidden rounded-xl border border-line bg-black"><video src={m.url} poster={m.capa ?? undefined} controls preload="metadata" className={cn("w-full", compacto ? "h-24 object-cover" : "aspect-video")} />{leg}</div>;
  if (emb && !compacto) return (
    <div className="overflow-hidden rounded-xl border border-line bg-black">
      {m.capa && !tocar
        ? <button type="button" onClick={() => setTocar(true)} className="group relative block aspect-video w-full"><img src={m.capa} alt={m.legenda ?? "capa do vídeo"} className="h-full w-full object-cover" /><span className="absolute inset-0 flex items-center justify-center bg-black/25 transition group-hover:bg-black/10"><span className="flex h-16 w-16 items-center justify-center rounded-full bg-brand-700 text-white shadow-pop"><Play className="ml-1 h-7 w-7" /></span></span></button>
        : <iframe src={`${emb}${tocar ? (emb.includes("?") ? "&" : "?") + "autoplay=1" : ""}`} title={m.legenda ?? "vídeo"} className="aspect-video w-full" allow="autoplay; fullscreen; picture-in-picture" allowFullScreen />}
      {leg}
    </div>
  );
  if (m.capa && compacto) return <div className="relative overflow-hidden rounded-xl border border-line"><img src={m.capa} alt="" className="h-24 w-full object-cover" /><Play className="absolute left-1/2 top-1/2 h-6 w-6 -translate-x-1/2 -translate-y-1/2 text-white drop-shadow" /></div>;
  return <a href={m.url} target="_blank" rel="noreferrer" className={cn("flex items-center gap-2 rounded-xl border border-line bg-canvas px-3 text-xs font-semibold text-brand-800 hover:bg-brand-50", compacto ? "h-24 justify-center" : "py-2")}><Film className="h-4 w-4" />{m.legenda || "abrir vídeo / link"}</a>;
}

/** Checklist dos passos (ticável quando `onToggle` vem) */
export function Checklist({ passos, onToggle }: { passos: Passo[]; onToggle?: (i: number, feito: boolean) => void }) {
  if (!passos?.length) return null;
  return <ol className="checklist space-y-1">{passos.map((p, i) => <li key={i} className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-0.5 h-4 w-4 accent-emerald-600" checked={p.feito} disabled={!onToggle} onChange={(e) => onToggle?.(i, e.target.checked)} /><span className={cn("flex-1", p.feito && "line-through text-ink-muted")}><span className="mr-1 text-ink-soft">{i + 1}.</span>{p.texto}</span></li>)}</ol>;
}

/** Cartão do treino */
export function TarefaCard({ t, onClick, compacto }: { t: Tarefa; onClick?: () => void; compacto?: boolean }) {
  const pct = progresso(t), atrasada = t.status === "aberta" && !!t.prazo && String(t.prazo).slice(0, 10) < hoje();
  const capa = t.midias?.find((m) => m.tipo === "imagem");
  return (
    <button type="button" onClick={onClick} className={cn("card flex w-full flex-col gap-2 p-3 text-left transition hover:shadow-soft", t.status === "feita" && "opacity-70")}>
      {capa && !compacto && <img src={capa.url} alt="" className="h-24 w-full rounded-xl object-cover" loading="lazy" />}
      <div className="flex items-start gap-2"><CheckCircle2 className={cn("mt-0.5 h-4 w-4 shrink-0", t.status === "feita" ? "text-emerald-400" : "text-ink-soft")} /><span className={cn("flex-1 text-sm font-semibold leading-tight", t.status === "feita" && "line-through")}>{t.titulo}</span></div>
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

/** Página da tarefa na lateral (equipe): o editor estilo Notion; "Abrir como página" leva a /tarefas/:id. */
export function TarefaDialog({ tarefaId, onClose, podeEditar }: { tarefaId: string | null; onClose: () => void; podeEditar: boolean }) {
  return (
    <Dialog open={!!tarefaId} onOpenChange={(v) => !v && onClose()} side size="lg" title="Tarefa do plano">
      {tarefaId && <TarefaEditor tarefaId={tarefaId} podeEditar={podeEditar} />}
    </Dialog>
  );
}
