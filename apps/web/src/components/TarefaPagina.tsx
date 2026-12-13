/**
 * Página da tarefa estilo Notion: título, propriedades, objetivo/estratégia, passo a passo em blocos (texto, título, passo
 * numerado, imagem, vídeo, áudio, arquivo para baixar, link, aviso), checklist e a trilha de provas (orientado, enviado, visto, marcado, revisado).
 * A mesma página abre na lateral (TarefaDialog), em tela cheia (/tarefas/:id) e, só leitura, para o cliente.
 */
import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { AlertTriangle, ArrowDown, ArrowUp, BookmarkPlus, Captions, Wand2, CheckCircle2, Download, File as FileIcon, FileArchive, FileSpreadsheet, FileText, Film, Headphones, Paperclip, Heading2, Image as ImageIcon, Link2, ListOrdered, Maximize2, Pilcrow, Plus, ShieldCheck, Trash2, Upload } from "lucide-react";
import { historico, temas as T } from "@place2u/domain";
import { api } from "@/lib/api";
import { dayMonth } from "@/lib/format";
import { Badge, Button, Field, Input, Select, Spinner, Textarea } from "@/components/ui";
import { cn } from "@/lib/cn";
import { PlayerMedido, type Medir } from "@/components/PlayerMedido";
import { video } from "@place2u/domain";
import { Checklist, MidiaView, RESP_TXT, embedDe, type Passo, type Resp, type Tarefa } from "@/components/PlanoAcao";

export type TipoBloco = "texto" | "titulo" | "passo" | "imagem" | "video" | "audio" | "arquivo" | "link" | "aviso";
export type Subida = { tipo: "imagem" | "video" | "audio" | "arquivo"; url: string; nome?: string };
export interface Bloco { id: string; tipo: TipoBloco; texto?: string; url?: string; legenda?: string | null; capa?: string | null; transcricao?: string | null }
export type Andamento = "a_fazer" | "fazendo" | "revisar";
export const ANDAMENTO_TXT: Record<Andamento, string> = { a_fazer: "A fazer", fazendo: "Fazendo", revisar: "Revisar" };
export interface Registro { seq: number; tipo: string; por_tipo: string; por_nome: string | null; em: string; dados: Record<string, any>; hash: string }
export const ROTULO_REGISTRO: Record<string, string> = { criada: "Orientação criada", conteudo: "Orientação atualizada", orientacao_enviada: "Orientação enviada ao cliente", vista: "Cliente abriu o passo a passo", passo: "Passo marcado", concluida: "Concluída", reaberta: "Reaberta", revisada: "Revisada no encontro", video_assistido: "Assistiu o vídeo (85%+)", video_incompleto: "Tentou concluir sem assistir o vídeo", editada: "Editada", excluida: "Excluída do plano", restaurada: "Voltou para o plano" };
export const RESULTADO_TXT: Record<string, { t: string; tone: string; ic: string }> = {
  feito: { t: "feito", tone: "bg-emerald-950/50 text-emerald-300 ring-emerald-900", ic: "✅" }, parcial: { t: "parcial", tone: "bg-amber-950/50 text-amber-300 ring-amber-900", ic: "◐" },
  nao_feito: { t: "não fez", tone: "bg-coral-950 text-coral-700 ring-coral-900", ic: "✗" }, revisitar: { t: "revisitar", tone: "bg-sky-950/50 text-sky-300 ring-sky-900", ic: "↺" },
};
const novoId = () => Math.random().toString(36).slice(2, 10);
const dataHora = (iso: string) => new Date(iso).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "2-digit", hour: "2-digit", minute: "2-digit" });

/** Passo a passo só leitura (cliente e quem não edita). */
/** `medir`: na tela do cliente os vídeos usam o player medido (sem pular, até 1,5x, 85% para concluir). */
export function BlocosView({ blocos, medir }: { blocos: Bloco[]; medir?: Medir }) {
  let n = 0;
  if (!blocos?.length) return null;
  return (
    <div className="space-y-3">
      {blocos.map((b) => {
        if (b.tipo === "titulo") return <h3 key={b.id} className="pt-2 text-base font-semibold tracking-tight">{b.texto}</h3>;
        if (b.tipo === "texto") return <p key={b.id} className="whitespace-pre-wrap text-sm leading-relaxed">{b.texto}</p>;
        if (b.tipo === "aviso") return <p key={b.id} className="flex gap-2 rounded-2xl border border-amber-900 bg-amber-950/50 px-3 py-2 text-sm text-amber-200"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /><span className="whitespace-pre-wrap">{b.texto}</span></p>;
        if (b.tipo === "passo") { n++; return <div key={b.id} className="flex gap-3"><span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-brand-600 text-xs font-bold text-white">{n}</span><p className="flex-1 whitespace-pre-wrap pt-1 text-sm leading-relaxed">{b.texto}</p></div>; }
        if (b.tipo === "arquivo") return b.url ? <ArquivoView key={b.id} url={b.url} nome={b.legenda} /> : null;
        if (b.url && medir && video.MEDIDOS.includes(b.tipo) && video.fonteDoVideo(b.url, b.tipo)) return <PlayerMedido key={b.id} bloco={{ ...b, url: b.url }} medir={medir} />;
        if (b.tipo === "audio") return b.url ? <AudioView key={b.id} url={b.url} legenda={b.legenda} /> : null;
        if (b.url) return <MidiaView key={b.id} m={{ tipo: b.tipo === "imagem" ? "imagem" : b.tipo === "video" ? "video" : "link", url: b.url, legenda: b.legenda ?? null, capa: b.capa ?? null }} />;
        return null;
      })}
    </div>
  );
}

/** Áudio sem medição (equipe e prévia do editor): player nativo. */
function AudioView({ url, legenda }: { url: string; legenda?: string | null }) {
  return <div className="rounded-xl border border-line bg-surface px-3 py-2">{legenda && <p className="mb-1 flex items-center gap-1.5 text-xs font-semibold"><Headphones className="h-3.5 w-3.5" />{legenda}</p>}<audio src={url} controls preload="metadata" className="w-full" /></div>;
}

/** Arquivo para baixar: nome, ícone do tipo e "Baixar" (o download sai com o nome original). */
export function ArquivoView({ url, nome }: { url: string; nome?: string | null }) {
  const ext = (url.match(/\.(\w{1,5})(\?|$)/)?.[1] ?? "").toLowerCase();
  const Icone = ext === "pdf" || ext === "docx" ? FileText : ext === "xlsx" || ext === "csv" ? FileSpreadsheet : ext === "zip" ? FileArchive : FileIcon;
  const titulo = nome?.trim() || `arquivo.${ext}`;
  const baixar = ext && !titulo.toLowerCase().endsWith(`.${ext}`) ? `${titulo}.${ext}` : titulo;
  return (
    <div className="flex items-center gap-3 rounded-xl border border-line bg-surface px-3 py-2.5">
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-brand-50 text-brand-800"><Icone className="h-5 w-5" /></span>
      <div className="min-w-0 flex-1"><p className="truncate text-sm font-semibold">{titulo}</p><p className="text-[11px] uppercase text-ink-soft">{ext || "arquivo"}</p></div>
      <a href={url} download={baixar} className="inline-flex items-center gap-1 rounded-full bg-brand-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-brand-800"><Download className="h-3.5 w-3.5" />Baixar</a>
    </div>
  );
}

const ACEITA: Record<"imagem" | "video" | "audio" | "arquivo", string> = { imagem: "image/*", video: "video/*", audio: ".mp3,.m4a,.ogg,.oga,.wav,.aac", arquivo: ".pdf,.xlsx,.docx,.csv,.zip" };
const ADD: { tipo: TipoBloco; t: string; icon: typeof Pilcrow }[] = [
  { tipo: "texto", t: "Texto", icon: Pilcrow }, { tipo: "titulo", t: "Título", icon: Heading2 }, { tipo: "passo", t: "Passo", icon: ListOrdered },
  { tipo: "imagem", t: "Imagem", icon: ImageIcon }, { tipo: "video", t: "Vídeo", icon: Film }, { tipo: "audio", t: "Áudio", icon: Headphones }, { tipo: "arquivo", t: "Arquivo", icon: Paperclip }, { tipo: "link", t: "Link / YouTube", icon: Link2 }, { tipo: "aviso", t: "Aviso", icon: AlertTriangle },
];

/** Editor de blocos: "+" adiciona, ↑↓ reordena, ✕ apaga; texto salva ao sair do campo, o resto na hora. */
export function BlocosEditor({ blocos, onSalvar, subir, chave, onChecklist, titulo }: { blocos: Bloco[]; onSalvar: (b: Bloco[]) => void; subir: (f: File) => Promise<Subida>; chave: string; /** itens gerados da transcrição entram no checklist */ onChecklist?: (itens: string[]) => void; titulo?: string }) {
  const [bs, setBs] = useState<Bloco[]>(blocos ?? []);
  const [enviando, setEnviando] = useState(false);
  const [novo, setNovo] = useState<string | null>(null); // bloco recém-criado recebe o cursor
  const arquivo = useRef<HTMLInputElement>(null);
  useEffect(() => { setBs(blocos ?? []); }, [chave]); // eslint-disable-line react-hooks/exhaustive-deps
  const salvar = (novo: Bloco[]) => { setBs(novo); onSalvar(novo); };
  const mudar = (id: string, p: Partial<Bloco>) => setBs((x) => x.map((b) => (b.id === id ? { ...b, ...p } : b)));
  const mover = (i: number, d: -1 | 1) => { const j = i + d; if (j < 0 || j >= bs.length) return; const n = [...bs]; [n[i], n[j]] = [n[j], n[i]]; salvar(n); };
  const adicionar = (tipo: TipoBloco) => {
    if (tipo in ACEITA && arquivo.current) { arquivo.current.accept = ACEITA[tipo as keyof typeof ACEITA]; arquivo.current.click(); return; }
    const id = novoId(); setNovo(id);
    salvar([...bs, { id, tipo, texto: "", ...(tipo === "link" ? { url: "", legenda: "" } : {}) }]);
  };
  const aoEscolher = async (f: File | undefined) => {
    if (!f) return;
    setEnviando(true);
    try { const r = await subir(f); salvar([...bs, { id: novoId(), tipo: r.tipo, url: r.url, legenda: r.tipo === "arquivo" ? (r.nome ?? "") : "" }]); }
    catch (e) { toast.error((e as Error).message); } finally { setEnviando(false); }
  };
  let n = 0;
  return (
    <div className="space-y-2">
      {bs.map((b, i) => {
        const num = b.tipo === "passo" ? ++n : 0;
        const campo = "min-h-[40px] border-transparent bg-transparent px-2 text-sm hover:border-line focus:border-brand-300 focus:bg-surface";
        return (
          <div key={b.id} className="group flex items-start gap-1.5 rounded-2xl px-1 py-1 hover:bg-canvas/60">
            <div className="flex shrink-0 flex-col opacity-40 transition group-hover:opacity-100">
              <button type="button" aria-label="Subir" onClick={() => mover(i, -1)} className="rounded p-0.5 hover:bg-canvas"><ArrowUp className="h-3.5 w-3.5" /></button>
              <button type="button" aria-label="Descer" onClick={() => mover(i, 1)} className="rounded p-0.5 hover:bg-canvas"><ArrowDown className="h-3.5 w-3.5" /></button>
            </div>
            <div className="min-w-0 flex-1">
              {b.tipo === "titulo" && <Input autoFocus={b.id === novo} value={b.texto ?? ""} onChange={(e) => mudar(b.id, { texto: e.target.value })} onBlur={() => onSalvar(bs)} placeholder="Título da seção" className={cn(campo, "h-10 text-base font-semibold")} />}
              {(b.tipo === "texto" || b.tipo === "aviso" || b.tipo === "passo") && (
                <div className={cn("flex gap-2", b.tipo === "aviso" && "rounded-2xl border border-amber-900 bg-amber-950/40 pl-2")}>
                  {b.tipo === "passo" && <span className="mt-2 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-brand-600 text-[11px] font-bold text-white">{num}</span>}
                  {b.tipo === "aviso" && <AlertTriangle className="mt-2.5 h-4 w-4 shrink-0 text-amber-300" />}
                  <Textarea autoFocus={b.id === novo} value={b.texto ?? ""} onChange={(e) => mudar(b.id, { texto: e.target.value })} onBlur={() => onSalvar(bs)} placeholder={b.tipo === "passo" ? "Descreva o passo: onde clicar, o que preencher…" : b.tipo === "aviso" ? "Atenção: o que não pode dar errado" : "Escreva… (estratégia, contexto, explicação)"} className={cn(campo, "[field-sizing:content]")} />
                </div>
              )}
              {(b.tipo === "imagem" || b.tipo === "video") && b.url && <div className="space-y-1"><MidiaView m={{ tipo: b.tipo, url: b.url, legenda: null, capa: b.capa ?? null }} /><Input value={b.legenda ?? ""} onChange={(e) => mudar(b.id, { legenda: e.target.value })} onBlur={() => onSalvar(bs)} placeholder={b.tipo === "video" ? "Título do vídeo (do que se trata)" : "Legenda (opcional)"} className="h-8 text-xs" />
                {b.tipo === "video" && <VideoExtras b={b} titulo={titulo} subir={subir} mudar={(p) => { const n = bs.map((x) => (x.id === b.id ? { ...x, ...p } : x)); salvar(n); }} inserirPassos={(passos) => { const i = bs.findIndex((x) => x.id === b.id); salvar([...bs.slice(0, i + 1), ...passos.map((texto) => ({ id: novoId(), tipo: "passo" as const, texto })), ...bs.slice(i + 1)]); }} onChecklist={onChecklist} />}</div>}
              {(b.tipo === "audio" || b.tipo === "arquivo") && b.url && <div className="space-y-1">{b.tipo === "audio" ? <AudioView url={b.url} /> : <ArquivoView url={b.url} nome={b.legenda} />}<Input value={b.legenda ?? ""} onChange={(e) => mudar(b.id, { legenda: e.target.value })} onBlur={() => onSalvar(bs)} placeholder={b.tipo === "audio" ? "Título do áudio (do que se trata)" : "Nome do arquivo"} className="h-8 text-xs" /></div>}
              {b.tipo === "link" && (
                <div className="space-y-1">
                  <div className="flex gap-2"><Input autoFocus={b.id === novo} value={b.url ?? ""} onChange={(e) => mudar(b.id, { url: e.target.value })} onBlur={() => onSalvar(bs)} placeholder="https://youtube.com/… · Loom · Drive · artigo" className="h-9 text-xs" /><Input value={b.legenda ?? ""} onChange={(e) => mudar(b.id, { legenda: e.target.value })} onBlur={() => onSalvar(bs)} placeholder="Legenda" className="h-9 w-36 text-xs" /></div>
                  {/^https?:\/\//.test(b.url ?? "") && <MidiaView m={{ tipo: "link", url: b.url!, legenda: b.legenda ?? null, capa: b.capa ?? null }} />}
                  {embedDe(b.url ?? "") && <VideoExtras b={b} titulo={titulo} subir={subir} mudar={(p) => { const n = bs.map((x) => (x.id === b.id ? { ...x, ...p } : x)); salvar(n); }} inserirPassos={(passos) => { const i = bs.findIndex((x) => x.id === b.id); salvar([...bs.slice(0, i + 1), ...passos.map((texto) => ({ id: novoId(), tipo: "passo" as const, texto })), ...bs.slice(i + 1)]); }} onChecklist={onChecklist} />}
                </div>
              )}
            </div>
            <button type="button" aria-label="Apagar bloco" onClick={() => salvar(bs.filter((x) => x.id !== b.id))} className="mt-1 shrink-0 rounded-full p-1 text-ink-soft opacity-40 transition hover:bg-canvas hover:text-coral-600 group-hover:opacity-100"><Trash2 className="h-3.5 w-3.5" /></button>
          </div>
        );
      })}
      <div className="flex flex-wrap items-center gap-1.5 rounded-2xl border border-dashed border-line p-2">
        <Plus className="h-4 w-4 text-ink-soft" />
        {ADD.map((a) => <button key={a.tipo} type="button" disabled={enviando} onClick={() => adicionar(a.tipo)} className="inline-flex items-center gap-1 rounded-full bg-canvas px-2.5 py-1 text-xs font-semibold text-ink-muted hover:bg-brand-50 hover:text-brand-800 disabled:opacity-50"><a.icon className="h-3.5 w-3.5" />{a.t}</button>)}
        {enviando && <span className="flex items-center gap-1 text-xs text-ink-muted"><Upload className="h-3.5 w-3.5 animate-pulse" />enviando…</span>}
        <input ref={arquivo} type="file" className="hidden" onChange={(e) => { void aoEscolher(e.target.files?.[0]); e.target.value = ""; }} />
      </div>
    </div>
  );
}

/** Abaixo do vídeo: capa (imagem) e "Transcrição e passo a passo" — transcreve (vídeo da plataforma) ou cola, e gera passos + checklist. */
function VideoExtras({ b, titulo, subir, mudar, inserirPassos, onChecklist }: { b: Bloco; titulo?: string; subir: (f: File) => Promise<Subida>; mudar: (p: Partial<Bloco>) => void; inserirPassos: (passos: string[]) => void; onChecklist?: (itens: string[]) => void }) {
  const [texto, setTexto] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState<null | "capa" | "transcrever" | "passos">(null);
  const capa = useRef<HTMLInputElement>(null);
  const t = texto ?? b.transcricao ?? "";
  const rodar = async (o: "capa" | "transcrever" | "passos", fn: () => Promise<void>) => { setOcupado(o); try { await fn(); } catch (e) { toast.error((e as Error).message); } finally { setOcupado(null); } };
  return (
    <div className="mt-1 space-y-1.5">
      <div className="flex flex-wrap items-center gap-1.5">
        <button type="button" disabled={!!ocupado} onClick={() => capa.current?.click()} className="inline-flex items-center gap-1 rounded-full bg-canvas px-2.5 py-1 text-[11px] font-semibold text-ink-muted hover:text-ink"><ImageIcon className="h-3.5 w-3.5" />{ocupado === "capa" ? "enviando…" : b.capa ? "Trocar capa" : "Colocar capa"}</button>
        {b.capa && <button type="button" onClick={() => mudar({ capa: null })} className="text-[11px] text-ink-soft underline">tirar capa</button>}
        <input ref={capa} type="file" accept="image/*" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void rodar("capa", async () => { const r = await subir(f); if (r.tipo !== "imagem") throw new Error("A capa precisa ser uma imagem."); mudar({ capa: r.url }); }); }} />
      </div>
      <details className="rounded-xl border border-line bg-canvas/60 px-3 py-2" open={!!b.transcricao}>
        <summary className="cursor-pointer text-xs font-semibold text-ink-muted"><Captions className="mr-1 inline h-3.5 w-3.5" />Transcrição e passo a passo{b.transcricao ? ` · ${b.transcricao.length.toLocaleString("pt-BR")} caracteres` : ""}</summary>
        <Textarea value={t} onChange={(e) => setTexto(e.target.value)} onBlur={() => { if (texto != null && texto !== (b.transcricao ?? "")) mudar({ transcricao: texto || null }); }} placeholder="Cole aqui a transcrição do vídeo (ou transcreva automaticamente)…" className="mt-2 min-h-[90px] text-xs" />
        <div className="mt-2 flex flex-wrap gap-1.5">
          {b.tipo === "video" && b.url?.startsWith("/files/") && <Button size="sm" variant="outline" className="h-8" loading={ocupado === "transcrever"} disabled={!!ocupado} onClick={() => rodar("transcrever", async () => { const r = await api.post<{ texto: string }>("/api/conteudo/transcrever", { url: b.url }); setTexto(r.texto); mudar({ transcricao: r.texto }); toast.success("Vídeo transcrito."); })}><Captions className="h-3.5 w-3.5" />Transcrever automaticamente</Button>}
          <Button size="sm" className="h-8" loading={ocupado === "passos"} disabled={!!ocupado || t.trim().length < 40} onClick={() => rodar("passos", async () => {
            if (texto != null && texto !== (b.transcricao ?? "")) mudar({ transcricao: texto });
            const r = await api.post<{ passos: string[]; checklist: string[]; origem: "ia" | "heuristica" }>("/api/conteudo/passos", { texto: t, titulo });
            inserirPassos(r.passos); if (r.checklist.length) onChecklist?.(r.checklist);
            toast.success(`${r.passos.length} passos e ${r.checklist.length} itens de checklist ${r.origem === "ia" ? "gerados pela IA" : "separados da transcrição (sem IA: revise)"}.`);
          })}><Wand2 className="h-3.5 w-3.5" />Gerar passo a passo e checklist</Button>
        </div>
      </details>
    </div>
  );
}

/** Trilha de provas da tarefa (o que foi orientado, enviado, visto, marcado e revisado — com data, quem e hash). */
export function HistoricoProvas({ registros }: { registros: Registro[] }) {
  if (!registros.length) return <p className="text-xs text-ink-soft">Nada registrado ainda.</p>;
  return (
    <ol className="relative space-y-2 border-l border-line pl-4">
      {registros.map((r) => {
        const res = r.tipo === "revisada" ? RESULTADO_TXT[r.dados.resultado] : null;
        return (
          <li key={r.seq} className="text-xs">
            <span className="absolute -left-[5px] mt-1 h-2.5 w-2.5 rounded-full bg-line" />
            <p className="flex flex-wrap items-center gap-1.5"><b className="text-ink">{ROTULO_REGISTRO[r.tipo] ?? r.tipo}</b>{res && <Badge tone={res.tone}>{res.ic} {res.t}</Badge>}{r.dados.simulado && <Badge>simulação</Badge>}<span className="text-ink-soft">{dataHora(r.em)} · {r.por_nome ?? r.por_tipo}</span></p>
            {r.tipo === "passo" && <p className="text-ink-muted">{r.dados.feito ? "✓" : "desmarcou"} passo {r.dados.passo}: {r.dados.texto}</p>}
            {(r.dados.mudou ?? []).map((m: historico.Mudanca, i: number) => <p key={i} className="break-words text-ink-muted">{historico.descreverMudanca(m)}</p>)}
            {r.dados.observacao && <p className="text-ink-muted">“{r.dados.observacao}”</p>}
            {r.tipo === "orientacao_enviada" && <details className="text-ink-muted"><summary className="cursor-pointer">ver mensagem enviada para {r.dados.destino}</summary><p className="mt-1 whitespace-pre-wrap rounded-xl bg-canvas p-2">{r.dados.texto}</p></details>}
            <p className="font-mono text-[10px] text-ink-soft" title="Elo da corrente de provas (SHA-256)">#{r.seq} · {r.hash.slice(0, 16)}…</p>
          </li>
        );
      })}
    </ol>
  );
}

/** Página da tarefa para a equipe (edita tudo). Usada na lateral e em /tarefas/:id. */
export function TarefaEditor({ tarefaId, podeEditar, telaCheia }: { tarefaId: string; podeEditar: boolean; telaCheia?: boolean }) {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["tarefa", tarefaId], queryFn: () => api.get<Tarefa & { blocos: Bloco[]; andamento: Andamento }>(`/api/tarefas/${tarefaId}`) });
  const regs = useQuery({ queryKey: ["tarefa-registros", tarefaId], queryFn: () => api.get<{ items: Registro[] }>(`/api/tarefas/${tarefaId}/registros`) });
  const t = q.data;
  const [titulo, setTitulo] = useState<string | null>(null);
  const [desc, setDesc] = useState<string | null>(null);
  const [novoPasso, setNovoPasso] = useState("");
  useEffect(() => { setTitulo(null); setDesc(null); setNovoPasso(""); }, [tarefaId]);
  const inval = () => { for (const k of [["tarefa", tarefaId], ["tarefa-registros", tarefaId], ["ficha-cliente"], ["pos"], ["guia"]]) qc.invalidateQueries({ queryKey: k }); };
  const erro = (e: unknown) => toast.error((e as Error).message);
  const mfit = useMutation({ mutationFn: (b: Record<string, unknown>) => api.patch(`/api/tarefas/${tarefaId}/mfit`, b), onSuccess: inval, onError: erro });
  const geral = useMutation({ mutationFn: (b: Record<string, unknown>) => api.patch(`/api/tarefas/${tarefaId}`, b), onSuccess: inval, onError: erro });
  const apagarMidia = useMutation({ mutationFn: (mid: string) => api.del(`/api/tarefas/${tarefaId}/midias/${mid}`), onSuccess: inval, onError: erro });
  const salvarTreino = useMutation({ mutationFn: () => api.post(`/api/tarefas/${tarefaId}/salvar-como-treino`), onSuccess: () => { toast.success("Salvo na biblioteca de treinos."); qc.invalidateQueries({ queryKey: ["treinos"] }); }, onError: erro });
  const subir = (f: File) => { const fd = new FormData(); fd.append("arquivo", f); return api.post<Subida>(`/api/tarefas/${tarefaId}/arquivo`, fd); };
  if (q.error) return <p className="text-sm text-coral-700">{(q.error as Error).message}</p>;
  if (!t) return <Spinner />;
  const setPassos = (passos: Passo[]) => mfit.mutate({ passos });
  const addPasso = () => { if (!novoPasso.trim()) return; setPassos([...t.passos, { texto: novoPasso.trim(), feito: false }]); setNovoPasso(""); };
  return (
    <div className={cn("space-y-5 text-sm", telaCheia && "mx-auto max-w-3xl")}>
      <div className="flex flex-wrap items-start gap-2">
        {podeEditar ? <Textarea value={titulo ?? t.titulo} onChange={(e) => setTitulo(e.target.value)} onBlur={() => { if (titulo != null && titulo.trim() && titulo !== t.titulo) geral.mutate({ titulo: titulo.trim() }); }} rows={1} className="min-h-0 flex-1 resize-none [field-sizing:content] border-transparent bg-transparent px-0 text-2xl font-bold tracking-tight hover:border-line focus:border-brand-300" />
          : <h1 className="flex-1 text-2xl font-bold tracking-tight">{t.titulo}</h1>}
        {!telaCheia && <Link to={`/tarefas/${t.id}`} className="inline-flex items-center gap-1 rounded-full px-2 py-1 text-xs font-semibold text-ink-muted hover:bg-canvas" title="Abrir como página"><Maximize2 className="h-3.5 w-3.5" />Abrir como página</Link>}
      </div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
        <Field label="Andamento"><Select value={t.status === "feita" ? "feito" : t.andamento} disabled={!podeEditar} onChange={(e) => (e.target.value === "feito" ? geral.mutate({ status: "feita" }) : (t.status === "feita" && geral.mutate({ status: "aberta" }), mfit.mutate({ andamento: e.target.value })))} className="h-9 text-xs">{(Object.keys(ANDAMENTO_TXT) as Andamento[]).map((a) => <option key={a} value={a}>{ANDAMENTO_TXT[a]}</option>)}<option value="feito">Feito</option></Select></Field>
        <Field label="Responsável"><Select value={t.responsavel} disabled={!podeEditar} onChange={(e) => geral.mutate({ responsavel: e.target.value })} className="h-9 text-xs">{(Object.keys(RESP_TXT) as Resp[]).map((r) => <option key={r} value={r}>{RESP_TXT[r]}</option>)}</Select></Field>
        <Field label="Prazo"><Input type="date" value={t.prazo ? String(t.prazo).slice(0, 10) : ""} disabled={!podeEditar} onChange={(e) => geral.mutate({ prazo: e.target.value || null })} className="h-9 text-xs" /></Field>
        <Field label="Frente"><Select value={t.frente ?? ""} disabled={!podeEditar} onChange={(e) => mfit.mutate({ frente: e.target.value || null })} className="h-9 text-xs"><option value="">Geral</option>{T.FRENTES.map((f) => <option key={f} value={f}>{f}</option>)}</Select></Field>
        <Field label="Prioridade"><Select value={t.prioridade} disabled={!podeEditar} onChange={(e) => mfit.mutate({ prioridade: Number(e.target.value) })} className="h-9 text-xs"><option value={1}>alta</option><option value={2}>normal</option><option value={3}>baixa</option></Select></Field>
      </div>
      <Field label="Objetivo e estratégia"><Textarea value={desc ?? t.descricao ?? ""} disabled={!podeEditar} onChange={(e) => setDesc(e.target.value)} onBlur={() => { if (desc != null && desc !== (t.descricao ?? "")) mfit.mutate({ descricao: desc }); }} className="min-h-[60px]" placeholder="Por que fazer isso agora e o que o cliente ganha com isso." /></Field>
      <section>
        <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-ink-soft">Passo a passo</p>
        {podeEditar ? <BlocosEditor chave={t.id} titulo={t.titulo} blocos={t.blocos ?? []} onSalvar={(b) => mfit.mutate({ blocos: b })} subir={subir} onChecklist={(itens) => setPassos([...t.passos, ...itens.map((texto) => ({ texto, feito: false }))].slice(0, 20))} /> : <BlocosView blocos={t.blocos ?? []} />}
      </section>
      <section>
        <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-ink-soft">Checklist · {t.passos.filter((p) => p.feito).length}/{t.passos.length}</p>
        <Checklist passos={t.passos} onToggle={podeEditar ? (i, feito) => setPassos(t.passos.map((p, j) => (j === i ? { ...p, feito } : p))) : undefined} />
        {podeEditar && <div className="mt-2 flex gap-2"><Input value={novoPasso} onChange={(e) => setNovoPasso(e.target.value)} onKeyDown={(e) => e.key === "Enter" && addPasso()} placeholder="Item do checklist (Enter adiciona)" className="h-9 text-sm" /><Button size="sm" variant="outline" className="h-9" disabled={!novoPasso.trim()} onClick={addPasso}><Plus className="h-4 w-4" /></Button></div>}
        {podeEditar && t.passos.length > 0 && <button type="button" className="mt-1 text-[11px] text-ink-muted underline" onClick={() => setPassos(t.passos.slice(0, -1))}>remover o último item</button>}
      </section>
      {t.midias?.length > 0 && (
        <section>
          <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-ink-soft">Anexos</p>
          <div className="grid grid-cols-2 gap-2">{t.midias.map((m) => <div key={m.id} className="relative"><MidiaView m={m} compacto />{podeEditar && <button type="button" aria-label="Remover" onClick={() => apagarMidia.mutate(m.id!)} className="absolute right-1 top-1 rounded-full bg-surface/90 p-1 text-coral-600 shadow"><Trash2 className="h-3.5 w-3.5" /></button>}</div>)}</div>
        </section>
      )}
      <section className="rounded-2xl bg-canvas p-3">
        <p className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-ink-soft"><ShieldCheck className="h-3.5 w-3.5" />Histórico e provas</p>
        {regs.data ? <HistoricoProvas registros={regs.data.items} /> : <Spinner />}
      </section>
      {podeEditar && (
        <div className="flex flex-wrap items-center gap-2 border-t border-line pt-3">
          <Button variant="ghost" className="mr-auto" loading={salvarTreino.isPending} onClick={() => salvarTreino.mutate()} title="Guardar como modelo reaproveitável"><BookmarkPlus className="h-4 w-4" />Salvar como treino</Button>
          {t.status === "cancelada" ? <Button loading={geral.isPending} onClick={() => geral.mutate({ status: "aberta" })}>Restaurar</Button> : <>
          <Button variant="ghost" className="text-coral-600" loading={geral.isPending} onClick={() => geral.mutate({ status: "cancelada" }, { onSuccess: () => toast.success("Tarefa excluída. O histórico continua guardado.") })}><Trash2 className="h-4 w-4" />Excluir</Button>
          <Button variant={t.status === "feita" ? "outline" : "primary"} loading={geral.isPending} onClick={() => geral.mutate({ status: t.status === "feita" ? "aberta" : "feita" })}><CheckCircle2 className="h-4 w-4" />{t.status === "feita" ? "Reabrir" : "Concluir"}</Button></>}
        </div>
      )}
      {t.prazo && <p className="text-[11px] text-ink-soft">{RESP_TXT[t.responsavel]} · até {dayMonth(String(t.prazo).slice(0, 10))}</p>}
    </div>
  );
}
