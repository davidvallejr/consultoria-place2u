/** Mensagens: caixa do WhatsApp da Place2u (conversas pelo número de cadastro) com resposta pelo painel, como no Litoral. */
import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { MessageCircle, Plus, Send } from "lucide-react";
import { api } from "@/lib/api";
import { relative, dateTime } from "@/lib/format";
import { Avatar, Badge, Button, Input, LoadError, Spinner } from "@/components/ui";
import { cn } from "@/lib/cn";

interface Conversa { id: string; telefone: string; nome: string; cliente_id: string | null; especialista_id: string | null; empresa: string | null; ultima_mensagem: string | null; ultima_em: string | null; nao_lidas: number }
interface Mensagem { id: string; direcao: "entrada" | "saida" | "nota"; conteudo: string; status: string; autor_nome: string | null; criado_em: string }

export default function MensagensPage() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["conversas"], queryFn: () => api.get<{ items: Conversa[] }>("/api/conversas"), refetchInterval: 15_000 });
  const [sel, setSel] = useState<string | null>(null);
  const [busca, setBusca] = useState("");
  const [texto, setTexto] = useState("");
  const [novoFone, setNovoFone] = useState("");
  const thread = useQuery({ queryKey: ["conversa", sel], queryFn: () => api.get<{ conversa: Conversa; items: Mensagem[] }>(`/api/conversas/${sel}/mensagens`), enabled: !!sel, refetchInterval: 10_000 });
  const fim = useRef<HTMLDivElement>(null);
  useEffect(() => { fim.current?.scrollIntoView({ block: "end" }); }, [thread.data]);
  const enviar = useMutation({
    mutationFn: () => api.post(`/api/conversas/${sel}/mensagens`, { texto: texto.trim() }),
    onSuccess: () => { setTexto(""); qc.invalidateQueries({ queryKey: ["conversa", sel] }); qc.invalidateQueries({ queryKey: ["conversas"] }); }, onError: (e) => toast.error((e as Error).message),
  });
  const nova = useMutation({ mutationFn: () => api.post<Conversa>("/api/conversas", { telefone: novoFone }), onSuccess: (c) => { setNovoFone(""); qc.invalidateQueries({ queryKey: ["conversas"] }); setSel(c.id); }, onError: (e) => toast.error((e as Error).message) });
  const lista = (q.data?.items ?? []).filter((c) => !busca || `${c.nome} ${c.empresa ?? ""} ${c.telefone}`.toLowerCase().includes(busca.toLowerCase()));
  const atual = thread.data?.conversa;
  return (
    <div className="mx-auto grid h-[calc(100dvh-112px)] w-full max-w-7xl grid-cols-1 md:grid-cols-[340px_1fr]">
      <aside className={cn("flex flex-col border-r border-line", sel && "hidden md:flex")}>
        <div className="space-y-2 border-b border-line p-3">
          <Input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar conversa…" className="h-10" />
          <div className="flex gap-2"><Input value={novoFone} onChange={(e) => setNovoFone(e.target.value)} placeholder="Novo: telefone" className="h-9 text-sm" /><Button size="sm" variant="outline" className="h-9" disabled={!novoFone.trim()} loading={nova.isPending} onClick={() => nova.mutate()}><Plus className="h-4 w-4" /></Button></div>
        </div>
        {q.error ? <div className="p-3"><LoadError error={q.error} retry={() => q.refetch()} /></div> : !q.data ? <div className="p-6"><Spinner /></div> : !lista.length ? <p className="p-6 text-center text-sm text-ink-muted">Nenhuma conversa ainda. Quando alguém responder no WhatsApp da Place2u (ou uma automação sair), aparece aqui.</p> : (
          <ul className="flex-1 overflow-y-auto">
            {lista.map((c) => (
              <li key={c.id}>
                <button type="button" onClick={() => setSel(c.id)} className={cn("flex w-full items-center gap-3 px-3 py-3 text-left hover:bg-canvas", sel === c.id && "bg-canvas")}>
                  <Avatar name={c.nome} className="h-9 w-9 text-xs" />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-2"><span className="truncate font-semibold">{c.nome}</span>{c.nao_lidas > 0 && <span className="rounded-full bg-brand-700 px-1.5 text-[11px] font-bold text-white">{c.nao_lidas}</span>}<span className="ml-auto shrink-0 text-[11px] text-ink-soft">{c.ultima_em ? relative(c.ultima_em) : ""}</span></span>
                    <span className="block truncate text-xs text-ink-muted">{c.ultima_mensagem ?? `+${c.telefone}`}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </aside>
      <section className={cn("flex min-h-0 flex-col", !sel && "hidden md:flex")}>
        {!sel ? <div className="flex flex-1 flex-col items-center justify-center text-ink-muted"><MessageCircle className="mb-2 h-8 w-8 text-ink-soft" />Escolha uma conversa.</div> : (
          <>
            <div className="flex items-center gap-3 border-b border-line px-4 py-3">
              <button type="button" className="text-sm underline md:hidden" onClick={() => setSel(null)}>‹ voltar</button>
              <Avatar name={atual?.nome ?? "?"} className="h-9 w-9 text-xs" />
              <div className="min-w-0"><div className="truncate font-semibold">{atual?.nome}</div><div className="text-xs text-ink-muted">+{atual?.telefone}{atual?.cliente_id ? " · cliente" : atual?.especialista_id ? " · equipe" : ""}</div></div>
              {atual?.cliente_id && <Badge>SIM confirma · REMARCAR manda o link · CANCELAR cancela</Badge>}
            </div>
            <div className="flex-1 space-y-2 overflow-y-auto bg-canvas/50 p-4">
              {(thread.data?.items ?? []).map((m) => (
                <div key={m.id} className={cn("flex", m.direcao === "entrada" ? "justify-start" : "justify-end")}>
                  <div className={cn("max-w-[78%] rounded-2xl px-3.5 py-2 text-sm shadow-card", m.direcao === "entrada" ? "bg-surface" : m.direcao === "nota" ? "bg-amber-950/50" : "bg-brand-700 text-white")}>
                    <p className="whitespace-pre-wrap">{m.conteudo}</p>
                    <p className={cn("mt-1 text-[10px]", m.direcao === "saida" ? "text-white/70" : "text-ink-soft")}>{m.autor_nome ? `${m.autor_nome} · ` : ""}{dateTime(m.criado_em)}{m.status === "erro" ? " · falhou" : ""}</p>
                  </div>
                </div>
              ))}
              <div ref={fim} />
            </div>
            <form className="flex gap-2 border-t border-line p-3" onSubmit={(e) => { e.preventDefault(); if (texto.trim()) enviar.mutate(); }}>
              <Input value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Escreva pelo WhatsApp da Place2u…" className="h-11" />
              <Button type="submit" loading={enviar.isPending} disabled={!texto.trim()}><Send className="h-4 w-4" /></Button>
            </form>
          </>
        )}
      </section>
    </div>
  );
}
