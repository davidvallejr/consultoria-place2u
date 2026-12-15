/** Mensagens: caixa do WhatsApp da Place2u no formato do Litoral: lista à esquerda, conversa no meio e os dados do contato só quando a pessoa pede. */
import { useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ArrowLeft, Inbox, MessageSquarePlus, PanelRightOpen, Search, Send, X } from "lucide-react";
import { api } from "@/lib/api";
import { phoneBR, relative } from "@/lib/format";
import { Avatar, Button, Dialog, Empty, Field, Input, LoadError, Skeleton, Spinner } from "@/components/ui";
import { cn } from "@/lib/cn";
import { HorariosLivres } from "@/components/HorariosLivres";

interface Conversa { id: string; telefone: string; nome: string; cliente_id: string | null; especialista_id: string | null; empresa: string | null; ultima_mensagem: string | null; ultima_em: string | null; nao_lidas: number }
interface Mensagem { id: string; direcao: "entrada" | "saida" | "nota"; conteudo: string; status: string; autor_nome: string | null; criado_em: string }
type Filtro = "todas" | "nao_lidas" | "clientes" | "equipe" | "outros";
const ABAS: { id: Filtro; rotulo: string; casa: (c: Conversa) => boolean }[] = [
  { id: "todas", rotulo: "Todas", casa: () => true }, { id: "nao_lidas", rotulo: "Não lidas", casa: (c) => c.nao_lidas > 0 },
  { id: "clientes", rotulo: "Clientes", casa: (c) => !!c.cliente_id }, { id: "equipe", rotulo: "Equipe", casa: (c) => !c.cliente_id && !!c.especialista_id }, { id: "outros", rotulo: "Outros", casa: (c) => !c.cliente_id && !c.especialista_id },
];
const semAcento = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const tipo = (c: Conversa) => (c.cliente_id ? c.empresa || "Cliente" : c.especialista_id ? "Equipe" : "");
const SP = { timeZone: "America/Sao_Paulo" } as const;
const hora = (iso: string) => new Date(iso).toLocaleTimeString("pt-BR", { ...SP, hour: "2-digit", minute: "2-digit" });
const diaDe = (iso: string) => new Date(iso).toLocaleDateString("pt-BR", { ...SP, day: "numeric", month: "long" });
const erro = (e: unknown) => { toast.error((e as Error).message); };

export default function MensagensPage() {
  const [sp, setSp] = useSearchParams(), sel = sp.get("c");
  const abrir = (id: string | null) => setSp(id ? { c: id } : {});
  const q = useQuery({ queryKey: ["conversas"], queryFn: () => api.get<{ items: Conversa[] }>("/api/conversas"), refetchInterval: 15_000 });
  const [busca, setBusca] = useState(""), [filtro, setFiltro] = useState<Filtro>("todas"), [novo, setNovo] = useState(false);
  const todas = q.data?.items ?? [], alvo = semAcento(busca.trim());
  const lista = todas.filter((c) => ABAS.find((a) => a.id === filtro)!.casa(c) && (!alvo || semAcento(`${c.nome} ${c.empresa ?? ""} ${c.telefone}`).includes(alvo)));
  const naoLidas = todas.filter((c) => c.nao_lidas > 0).length;
  return (
    <div className="flex h-[calc(100dvh-var(--topo)-var(--secao)-var(--rodape))]">
      <aside className={cn("w-full shrink-0 flex-col border-r border-line md:flex md:w-[340px]", sel ? "hidden" : "flex")}>
        <div className="space-y-3 border-b border-line p-4">
          <div className="flex items-center justify-between"><h1 className="text-2xl font-semibold">Mensagens</h1><button type="button" onClick={() => setNovo(true)} aria-label="Nova conversa" title="Nova conversa" className="grid h-10 w-10 place-items-center rounded-full text-ink-muted transition hover:bg-surface hover:text-ink"><MessageSquarePlus className="h-5 w-5" /></button></div>
          <div className="relative"><Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-soft" /><Input className="h-10 pl-10" value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar nome ou número" /></div>
          <div role="tablist" aria-label="Filtrar conversas" className="-mx-1 flex gap-1 overflow-x-auto px-1 [scrollbar-width:none]">
            {ABAS.map((a) => <button key={a.id} type="button" role="tab" aria-selected={filtro === a.id} onClick={() => setFiltro(a.id)} className={cn("shrink-0 rounded-full px-3 py-1.5 text-xs font-semibold transition", filtro === a.id ? "bg-ink text-canvas" : "text-ink-muted hover:text-ink")}>{a.rotulo}{a.id === "nao_lidas" && naoLidas > 0 && ` ${naoLidas}`}</button>)}
          </div>
        </div>
        <div className="flex-1 overflow-y-auto">
          {q.error ? <div className="p-4"><LoadError error={q.error} retry={() => q.refetch()} /></div> : !q.data ? <div className="space-y-2 p-4">{[1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-14" />)}</div>
            : !lista.length ? <p className="p-8 text-center text-sm text-ink-muted">Nenhuma conversa aqui.</p>
            : lista.map((c) => (
              <button key={c.id} type="button" onClick={() => abrir(c.id)} aria-current={sel === c.id ? "true" : undefined} className={cn("flex w-full items-center gap-3 border-b border-line/60 px-4 py-3 text-left transition hover:bg-surface", sel === c.id && "bg-surface")}>
                <Avatar name={c.nome} className="h-10 w-10 text-xs" />
                <span className="min-w-0 flex-1">
                  <span className="flex items-baseline gap-2"><span className={cn("min-w-0 flex-1 truncate", c.nao_lidas ? "font-bold" : "font-medium")}>{c.nome}</span><span className="shrink-0 text-xs text-ink-soft">{c.ultima_em ? relative(c.ultima_em) : ""}</span></span>
                  <span className="flex items-center gap-2"><span className="min-w-0 flex-1 truncate text-sm text-ink-muted">{c.ultima_mensagem ?? phoneBR(c.telefone)}</span>{c.nao_lidas > 0 && <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-coral-600 px-1.5 text-xs font-semibold text-white">{c.nao_lidas}</span>}</span>
                </span>
              </button>
            ))}
        </div>
      </aside>
      <section className={cn("min-w-0 flex-1", sel ? "flex" : "hidden md:flex")}>
        {sel ? <Conversa key={sel} id={sel} item={todas.find((c) => c.id === sel)} voltar={() => abrir(null)} /> : <div className="m-auto"><Empty icon={Inbox} title="Escolha uma conversa" /></div>}
      </section>
      <NovaConversa aberto={novo} onClose={() => setNovo(false)} onPronta={(id) => { setNovo(false); abrir(id); }} />
    </div>
  );
}

function Conversa({ id, item, voltar }: { id: string; item?: Conversa; voltar: () => void }) {
  const qc = useQueryClient(), [texto, setTexto] = useState(""), [dados, setDados] = useState(false), rolo = useRef<HTMLDivElement>(null);
  const q = useQuery({ queryKey: ["conversa", id], queryFn: () => api.get<{ conversa: Conversa; items: Mensagem[]; consultor?: { id: string; nome: string; duracao_min: number } | null }>(`/api/conversas/${id}/mensagens`), refetchInterval: 10_000 });
  const ultima = q.data?.items.at(-1)?.id, c = q.data ? { ...q.data.conversa, empresa: item?.empresa ?? null } : item;
  useEffect(() => { const r = rolo.current; if (r) r.scrollTop = r.scrollHeight; if (ultima) void qc.invalidateQueries({ queryKey: ["conversas"] }); }, [ultima, qc]);
  const enviar = useMutation({ mutationFn: () => api.post(`/api/conversas/${id}/mensagens`, { texto: texto.trim() }), onSuccess: () => { setTexto(""); void qc.invalidateQueries({ queryKey: ["conversa", id] }); }, onError: erro });
  const consultor = q.data?.consultor ?? null, porData = (t: string) => setTexto((x) => (x.trim() ? `${x.trimEnd()} ${t}` : t));
  const mandar = () => { if (texto.trim() && !enviar.isPending) enviar.mutate(); };
  return <>
    <div className="flex min-w-0 flex-1 flex-col">
      <div className="flex h-16 shrink-0 items-center gap-3 border-b border-line px-4">
        <button type="button" aria-label="Voltar para a lista" onClick={voltar} className="-ml-2 grid h-10 w-10 place-items-center rounded-full text-ink-muted md:hidden"><ArrowLeft className="h-5 w-5" /></button>
        {c && <><Avatar name={c.nome} className="h-9 w-9 text-xs" /><div className="min-w-0 flex-1"><div className="truncate font-semibold">{c.nome}</div>{tipo(c) && <div className="truncate text-xs text-ink-muted">{tipo(c)}</div>}</div></>}
        <button type="button" aria-label="Dados do contato" title="Dados do contato" aria-expanded={dados} onClick={() => setDados(!dados)} className="ml-auto grid h-10 w-10 place-items-center rounded-full text-ink-muted transition hover:bg-surface hover:text-ink"><PanelRightOpen className="h-5 w-5" /></button>
      </div>
      <div ref={rolo} className="flex-1 space-y-1.5 overflow-y-auto p-4">
        {q.error ? <LoadError error={q.error} retry={() => q.refetch()} /> : !q.data ? <Spinner /> : q.data.items.map((m, i, l) => {
          const novoDia = !i || diaDe(l[i - 1]!.criado_em) !== diaDe(m.criado_em), meu = m.direcao !== "entrada";
          return <div key={m.id}>
            {novoDia && <p className="py-3 text-center text-xs text-ink-soft">{diaDe(m.criado_em)}</p>}
            <div className={cn("flex", meu && "justify-end")}>
              <div className={cn("max-w-[82%] rounded-2xl px-3.5 py-2 text-sm sm:max-w-[68%]", m.direcao === "nota" ? "border border-dashed border-line text-ink-muted" : meu ? "bg-brand-700 text-white" : "bg-surface")}>
                <p className="whitespace-pre-wrap break-words">{m.conteudo}</p>
                <p className={cn("mt-0.5 text-right text-[11px]", m.direcao === "saida" ? "text-white/75" : "text-ink-soft")}>{m.direcao === "nota" ? "Nota · " : ""}{meu && m.autor_nome ? `${m.autor_nome} · ` : ""}{hora(m.criado_em)}{m.status === "erro" ? " · não enviada" : ""}</p>
              </div>
            </div>
          </div>;
        })}
      </div>
      <form className="flex items-end gap-2 border-t border-line p-3" onSubmit={(e) => { e.preventDefault(); mandar(); }}>
        <textarea aria-label="Mensagem" rows={Math.min(5, texto.split("\n").length)} maxLength={4000} value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Mensagem" onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); mandar(); } }}
          className="min-h-11 flex-1 resize-none rounded-3xl border border-line bg-surface px-4 py-2.5 text-[15px] outline-none focus:border-ink-soft" />
        <Button type="submit" aria-label="Enviar" loading={enviar.isPending} disabled={!texto.trim()} className="h-11 w-11 shrink-0 p-0"><Send className="h-4 w-4" /></Button>
      </form>
    </div>
    {dados && c && (
      <aside aria-label="Dados do contato" className="absolute inset-y-0 right-0 z-40 w-72 space-y-5 overflow-y-auto border-l border-line bg-canvas p-5 lg:static">
        <div className="flex justify-end lg:hidden"><button type="button" aria-label="Fechar" onClick={() => setDados(false)}><X className="h-5 w-5" /></button></div>
        <div className="text-center"><Avatar name={c.nome} className="mx-auto h-16 w-16 text-lg" /><p className="mt-3 font-semibold">{c.nome}</p><p className="text-sm text-ink-muted">{phoneBR(c.telefone)}</p></div>
        {c.cliente_id && <><Link to={`/clientes/${c.cliente_id}`} className="block text-center text-sm font-semibold underline">Abrir ficha do cliente</Link><p className="text-sm text-ink-muted">Quando o cliente responde SIM, a reunião é confirmada. REMARCAR manda o link e CANCELAR cancela.</p></>}
        {!c.cliente_id && c.especialista_id && <Link to={`/especialistas/${c.especialista_id}`} className="block text-center text-sm font-semibold underline">Abrir agenda da pessoa</Link>}
        <div className="xl:hidden"><HorariosLivres key={id} inicial={consultor} duracao={consultor?.duracao_min} onEscolher={porData} /></div>
      </aside>
    )}
    {!dados && c && q.data && ( // tela larga: os horários livres ficam sempre à direita, como no Litoral
      <aside aria-label="Horários livres do consultor" className="hidden w-72 shrink-0 overflow-y-auto border-l border-line bg-canvas p-5 xl:block">
        <HorariosLivres key={id} inicial={consultor} duracao={consultor?.duracao_min} onEscolher={porData} />
      </aside>
    )}
  </>;
}

function NovaConversa({ aberto, onClose, onPronta }: { aberto: boolean; onClose: () => void; onPronta: (id: string) => void }) {
  const qc = useQueryClient(), [fone, setFone] = useState("");
  const m = useMutation({ mutationFn: () => api.post<Conversa>("/api/conversas", { telefone: fone }), onSuccess: (c) => { setFone(""); void qc.invalidateQueries({ queryKey: ["conversas"] }); onPronta(c.id); }, onError: erro });
  return (
    <Dialog open={aberto} onOpenChange={(o) => !o && onClose()} title="Nova conversa" footer={<><Button variant="ghost" onClick={onClose}>Cancelar</Button><Button loading={m.isPending} disabled={fone.replace(/\D/g, "").length < 10} onClick={() => m.mutate()}>Abrir conversa</Button></>}>
      <Field label="WhatsApp com DDD"><Input inputMode="tel" autoFocus value={fone} onChange={(e) => setFone(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") m.mutate(); }} /></Field>
    </Dialog>
  );
}
