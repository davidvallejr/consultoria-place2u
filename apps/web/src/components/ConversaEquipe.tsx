/**
 * Conversa da equipe sobre um cliente ou assunto (o cliente nunca vê). Usada na tela Equipe e na ficha do cliente.
 * Mensagem = conversa; Pedido = tem dono e prazo; Decisão = fica no topo.
 */
import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Check, ListTodo, MessageSquare, Pin, Trash2 } from "lucide-react";
import { canais as C } from "@place2u/domain";
import { api } from "@/lib/api";
import { cn } from "@/lib/cn";
import { useMe } from "@/lib/session";
import { Badge, Button, Empty, LoadError, Select, Spinner, Textarea } from "@/components/ui";

export interface Msg {
  id: string; cliente_id: string | null; assunto: string | null; cliente?: string | null; autor_id: string | null; autor_nome: string; tipo: C.TipoMsg; texto: string;
  dono_id: string | null; dono_nome: string | null; prazo: string | null; resposta: string | null; resolvido_em: string | null; resolvido_por: string | null; criado_em: string;
}
interface Dados { nome: string; cliente_id: string | null; items: Msg[]; fixos: Msg[]; mais: boolean }
const quando = (iso: string) => new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
export const venceu = (m: Msg) => !m.resolvido_em && !!m.prazo && new Date(m.prazo) < new Date();
const TIPO: Record<C.TipoMsg, { label: string; icon: typeof Check; dica: string }> = {
  mensagem: { label: "Mensagem", icon: MessageSquare, dica: "Escreva para a equipe" },
  pedido: { label: "Pedido", icon: ListTodo, dica: "O que precisa ser feito?" },
  decisao: { label: "Decisão", icon: Pin, dica: "O que ficou combinado? Fica fixado no topo" },
};

/** atualiza a conversa e a lista da tela Equipe */
export function useAtualizarConversas() {
  const qc = useQueryClient();
  return () => { void qc.invalidateQueries({ queryKey: ["canais"] }); void qc.invalidateQueries({ queryKey: ["canal"] }); };
}

export function ConversaEquipe({ canal, className }: { canal: string; className?: string }) {
  const atualizar = useAtualizarConversas();
  const me = useMe().data;
  // ponytail: consulta a cada 15 s com a aba aberta; trocar por evento ao vivo se a equipe sentir atraso
  const q = useQuery({ queryKey: ["canal", canal], queryFn: () => api.get<Dados>(`/api/canais/${canal}/mensagens`), refetchInterval: 15_000 });
  const [antigas, setAntigas] = useState<Msg[]>([]);
  const [acabou, setAcabou] = useState(false);
  const [tipo, setTipo] = useState<C.TipoMsg>("mensagem");
  const [texto, setTexto] = useState("");
  const [dono, setDono] = useState("");
  const [horas, setHoras] = useState(9);
  const prontas = C.passagensDe(canal);
  const [pronta, setPronta] = useState("");
  const usarPronta = (id: string) => {
    setPronta(id);
    const p = prontas.find((x) => x.id === id);
    if (!p) return;
    setHoras(p.horas);
    // o que a pessoa já digitou não se perde: vai para o fim
    setTexto((t) => (!t.trim() || prontas.some((x) => x.texto === t) ? p.texto : `${p.texto}\n${t}`));
  };
  const pessoas = useQuery({ queryKey: ["canais-pessoas"], enabled: tipo === "pedido", staleTime: 300_000, queryFn: () => api.get<{ items: { id: string; nome: string; cargo: string | null }[] }>("/api/canais/pessoas") });
  const erro = (e: unknown) => toast.error((e as Error).message);
  const enviar = useMutation({
    mutationFn: () => api.post(`/api/canais/${canal}/mensagens`, tipo === "pedido" ? { tipo, texto, dono_id: dono, horas } : { tipo, texto }),
    onSuccess: () => { setTexto(""); setTipo("mensagem"); setDono(""); setPronta(""); setHoras(9); atualizar(); }, onError: erro,
  });
  const maisAntigas = useMutation({
    mutationFn: () => api.get<Dados>(`/api/canais/${canal}/mensagens?antes=${encodeURIComponent((antigas[0] ?? q.data!.items[0]!).criado_em)}`),
    onSuccess: (r) => { setAntigas((a) => [...r.items, ...a]); setAcabou(!r.mais); }, onError: erro,
  });

  const items = q.data?.items, ultima = items?.at(-1)?.id;
  const rolo = useRef<HTMLDivElement>(null);
  useEffect(() => { setAntigas([]); setAcabou(false); }, [canal]);
  // chegou mensagem nova com a conversa aberta: desce e marca como lida (quem está "vendo como" não marca)
  useEffect(() => {
    if (!ultima || !me) return;
    rolo.current?.scrollTo({ top: rolo.current.scrollHeight });
    if (!me.verComo) void api.post(`/api/canais/${canal}/lido`, {}).catch(() => undefined);
  }, [canal, ultima, me]);

  if (q.error) return <LoadError error={q.error} retry={() => q.refetch()} />;
  if (!q.data || !me) return <div className="flex h-60 items-center justify-center"><Spinner className="h-7 w-7" /></div>;
  const lista = [...antigas, ...q.data.items];
  return (
    <div className={cn("flex min-h-0 flex-col overflow-hidden rounded-xl bg-surface shadow-card", className)}>
      {q.data.fixos.length > 0 && (
        <details className="border-b border-line px-4 py-3">
          <summary className="cursor-pointer text-sm font-semibold">Em aberto e combinados ({q.data.fixos.length})</summary>
          <ul className="mt-2 max-h-56 space-y-2 overflow-y-auto">{q.data.fixos.map((m) => <li key={m.id}><Mensagem m={m} eu={me.id} gestao={me.isAdmin || me.papel === "head"} admin={me.isAdmin} /></li>)}</ul>
        </details>
      )}
      <div ref={rolo} className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4" aria-live="polite" aria-label={`Conversa: ${q.data.nome}`}>
        {(q.data.mais && !acabou) && <div className="text-center"><Button size="sm" variant="ghost" loading={maisAntigas.isPending} onClick={() => maisAntigas.mutate()}>Ver mais antigas</Button></div>}
        {lista.map((m) => <Mensagem key={m.id} m={m} eu={me.id} gestao={me.isAdmin || me.papel === "head"} admin={me.isAdmin} />)}
        {!lista.length && <Empty icon={MessageSquare} title="Nenhuma conversa ainda">Escreva aqui o que a equipe precisa saber. O cliente não vê.</Empty>}
      </div>
      <form className="space-y-2 border-t border-line p-3" onSubmit={(e) => { e.preventDefault(); if (texto.trim()) enviar.mutate(); }}>
        <div className="flex items-center gap-1 sm:gap-1.5" role="radiogroup" aria-label="Tipo">
          {C.TIPOS_MSG.map((t) => { const { icon: I, label } = TIPO[t]; return (
            <button key={t} type="button" role="radio" aria-checked={tipo === t} onClick={() => setTipo(t)} className={cn("inline-flex h-9 items-center gap-1 rounded-full px-2.5 text-sm font-medium sm:gap-1.5 sm:px-3", tipo === t ? "bg-canvas text-ink ring-1 ring-line" : "text-ink-muted hover:text-ink")}><I className="h-4 w-4" />{label}</button>); })}
        </div>
        {tipo === "pedido" && (
          <div className="grid grid-cols-2 gap-2">
            {prontas.length > 0 && <Select aria-label="Passagem pronta" className="col-span-2" value={pronta} onChange={(e) => usarPronta(e.target.value)}><option value="">Escrever do zero ou usar uma passagem pronta</option>{prontas.map((p) => <option key={p.id} value={p.id}>{p.label} ({p.quem})</option>)}</Select>}
            <Select aria-label="Quem faz" required value={dono} onChange={(e) => setDono(e.target.value)}><option value="">Quem faz?</option>{pessoas.data?.items.map((p) => <option key={p.id} value={p.id}>{p.nome}{p.cargo ? ` (${p.cargo})` : ""}</option>)}</Select>
            <Select aria-label="Prazo" value={horas} onChange={(e) => setHoras(Number(e.target.value))}>{C.PRAZOS.map((p) => <option key={p.horas} value={p.horas}>{p.label}</option>)}</Select>
          </div>
        )}
        <div className="flex items-end gap-2">
          <Textarea rows={texto.includes("\n") ? 5 : 2} aria-label={TIPO[tipo].dica} placeholder={TIPO[tipo].dica} value={texto} maxLength={4000} onChange={(e) => setTexto(e.target.value)} className="min-h-0 flex-1"
            onKeyDown={(e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) e.currentTarget.form?.requestSubmit(); }} />
          <Button type="submit" loading={enviar.isPending} disabled={!texto.trim() || !!me.verComo}>{tipo === "pedido" ? "Pedir" : "Enviar"}</Button>
        </div>
      </form>
    </div>
  );
}

export function Mensagem({ m, eu, gestao, admin, comCanal }: { m: Msg; eu: string; gestao: boolean; admin: boolean; comCanal?: boolean }) {
  const atualizar = useAtualizarConversas();
  const [resolvendo, setResolvendo] = useState(false);
  const [resposta, setResposta] = useState("");
  const erro = (e: unknown) => toast.error((e as Error).message);
  const mudar = useMutation({ mutationFn: (b: { resolvido: boolean; resposta?: string }) => api.patch(`/api/canais/mensagens/${m.id}`, b), onSuccess: () => { setResolvendo(false); setResposta(""); atualizar(); }, onError: erro });
  const apagar = useMutation({ mutationFn: () => api.del(`/api/canais/mensagens/${m.id}`), onSuccess: atualizar, onError: erro });
  const mexe = m.tipo === "pedido" && (gestao || m.dono_id === eu || m.autor_id === eu), tarde = venceu(m);
  return (
    <article className={cn("group text-[15px]", m.tipo !== "mensagem" && "rounded-xl border p-3", m.tipo === "pedido" && (m.resolvido_em ? "border-line" : tarde ? "border-coral-900" : "border-sky-900"), m.tipo === "decisao" && "border-line bg-canvas")}>
      <header className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-ink-muted">
        {comCanal && <span className="font-semibold text-ink">{m.cliente ?? C.ASSUNTOS.find((a) => a.id === m.assunto)?.label}</span>}
        <span className={cn(!comCanal && "text-sm font-semibold text-ink")}>{m.autor_nome}</span><time dateTime={m.criado_em}>{quando(m.criado_em)}</time>
        {m.tipo === "decisao" && <Badge>Decisão</Badge>}
        {m.tipo === "pedido" && <Badge tone={m.resolvido_em ? "bg-emerald-950/50 text-emerald-300 ring-emerald-900" : tarde ? "bg-coral-950 text-coral-700 ring-coral-900" : "bg-sky-950/50 text-sky-300 ring-sky-900"}>
          {m.resolvido_em ? `Resolvido por ${m.resolvido_por?.split(" ")[0]}` : `${m.dono_nome ?? "Sem dono"} · ${tarde ? "venceu" : "até"} ${quando(m.prazo!)}`}</Badge>}
        {(admin || m.autor_id === eu) && <button type="button" aria-label="Apagar mensagem" className="ml-auto p-1 opacity-0 hover:text-coral-600 focus:opacity-100 group-hover:opacity-100" onClick={() => { if (confirm("Apagar esta mensagem para todos?")) apagar.mutate(); }}><Trash2 className="h-3.5 w-3.5" /></button>}
      </header>
      <p className="mt-1 whitespace-pre-wrap break-words">{m.texto}</p>
      {m.resposta && <p className="mt-2 whitespace-pre-wrap break-words border-l-2 border-emerald-900 pl-3 text-ink-muted">{m.resposta}</p>}
      {mexe && (m.resolvido_em ? <button type="button" className="mt-2 text-xs text-ink-muted hover:underline" onClick={() => mudar.mutate({ resolvido: false })}>Reabrir</button>
        : resolvendo ? (
          <form className="mt-2 flex items-end gap-2" onSubmit={(e) => { e.preventDefault(); mudar.mutate({ resolvido: true, resposta }); }}>
            <Textarea rows={2} autoFocus aria-label="Resposta" placeholder="O que foi feito? (opcional)" value={resposta} onChange={(e) => setResposta(e.target.value)} className="min-h-0 flex-1" />
            <Button type="submit" size="sm" loading={mudar.isPending}>Resolver</Button>
          </form>
        ) : <Button size="sm" variant="secondary" className="mt-2" onClick={() => setResolvendo(true)}><Check className="h-4 w-4" />Resolver</Button>)}
    </article>
  );
}
