/**
 * Central de atendimento: quatro regiões.
 *  - lateral esquerda: os módulos (conversas, prazos da fila, agenda, casos S.E.L.O., automações);
 *  - parte de cima da lista: busca, filtro suspenso (situação) e responsável;
 *  - meio: a conversa, com os pedidos abertos como cartão; embaixo, as ações (responder, agendar, modelos, sugestão da IA, mais);
 *  - lateral direita, recolhida: o contexto do cliente (contrato, equipe, próxima reunião, plano, casos).
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams, useNavigate } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ArrowLeft, CalendarClock, CalendarDays, ClipboardList, FileText, Inbox, MessagesSquare, MoreHorizontal, PanelRightOpen, Search, Send, ShieldCheck, Sparkles, Workflow, X } from "lucide-react";
import { atendimento as A } from "@place2u/domain";
import { api } from "@/lib/api";
import { useMe } from "@/lib/session";
import { relative } from "@/lib/format";
import { cn } from "@/lib/cn";
import { Avatar, Badge, Button, Dialog, Field, Input, LoadError, Select, Skeleton, Spinner } from "@/components/ui";
import { ComunicacaoCliente } from "@/components/ComunicacaoCliente";
import AtendimentoPage from "@/pages/AtendimentoPage";

interface Item { id: string; origem: "grupo" | "conversa"; nome: string; tipo: string; cliente_id: string | null; cliente: string | null; ultima: string | null; ultima_em: string | null; pendentes: number; prazo: string | null; urgente: boolean; dono: string | null; contrato_tipo: string | null; falta_resolver: boolean }
interface Msg { id: string; conteudo: string; autor_nome: string | null; direcao: "entrada" | "saida" | "nota"; status?: string; criado_em: string }
interface Pedido { id: string; tipo: A.Tipo; tema: string; resumo: string; status: "aberto" | "respondido"; recebida_em: string; prazo_em: string | null }
interface Contexto {
  cliente: { id: string; nome: string; empresa: string | null; telefone: string | null; link_painel: string | null; onde_paramos: string | null };
  contratos: { id: string; tipo: string; inicio: string; fim: string; status: string; canais: string[]; consultor: string; reunioes_por_mes: number }[];
  ativo: string | null; equipe: { funcao: string; id: string; nome: string }[]; proxima: { inicio: string; com: string } | null;
  plano: { abertas: number; atrasadas: number; do_cliente: number; feitas: number } | null; casos: { id: string; titulo: string | null; estado: string; prazo: string | null; atrasado: boolean }[];
}
interface Detalhe { conversa: { id: string; origem: string; nome: string; tipo: string; cliente_id: string | null }; mensagens: Msg[]; pedidos: Pedido[]; contexto: Contexto | null; pode_vincular: boolean }

type Filtro = "aguardando" | "resolver" | "clientes" | "diretas" | "sem_cliente" | "todas";
const FILTROS: { id: Filtro; rotulo: string; casa: (c: Item) => boolean }[] = [
  { id: "aguardando", rotulo: "Aguardando atendimento", casa: (c) => c.pendentes > 0 },
  { id: "resolver", rotulo: "Respondidas, falta resolver", casa: (c) => c.falta_resolver },
  { id: "clientes", rotulo: "Grupos de clientes", casa: (c) => c.origem === "grupo" && !!c.cliente_id },
  { id: "diretas", rotulo: "Conversas diretas", casa: (c) => c.origem === "conversa" },
  { id: "sem_cliente", rotulo: "Grupos sem cliente", casa: (c) => c.origem === "grupo" && !c.cliente_id && c.tipo === "cliente" },
  { id: "todas", rotulo: "Todas", casa: () => true },
];
const FUNCAO: Record<string, string> = { consultor: "Consultor", cs: "Sucesso do cliente", atendimento: "Atendimento", suporte: "Suporte", analista: "Analista" };
const TIPO_GRUPO: Record<string, string> = { cliente: "Grupo de cliente", comunidade: "Comunidade", interno: "Interno", teste: "Teste" };
const SP = { timeZone: "America/Sao_Paulo" } as const;
const hora = (iso: string) => new Date(iso).toLocaleTimeString("pt-BR", { ...SP, hour: "2-digit", minute: "2-digit" });
const diaLongo = (iso: string) => new Date(iso).toLocaleDateString("pt-BR", { ...SP, day: "numeric", month: "long" });
const diaHora = (iso: string) => new Date(iso).toLocaleString("pt-BR", { ...SP, weekday: "short", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
const semAcento = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const erro = (e: unknown) => { toast.error((e as Error).message); };
const sub = (c: Item) => c.origem === "grupo" ? (c.cliente ? `${c.cliente}${c.contrato_tipo ? ` · ${c.contrato_tipo}` : ""}` : TIPO_GRUPO[c.tipo] ?? "Grupo") : c.cliente ?? (c.tipo === "interno" ? "Equipe" : "Sem cadastro");

type Modulo = "conversas" | "prazos";

export default function CentralPage() {
  const me = useMe();
  const [sp, setSp] = useSearchParams(), sel = sp.get("c"), modulo: Modulo = sp.get("ver") === "prazos" ? "prazos" : "conversas";
  const abrir = (id: string | null) => setSp(id ? { c: id } : {});
  const q = useQuery({ queryKey: ["central"], queryFn: () => api.get<{ items: Item[]; tudo: boolean }>("/api/central/conversas"), refetchInterval: 15_000 });
  const [busca, setBusca] = useState(""), [filtro, setFiltro] = useState<Filtro>("todas"), [dono, setDono] = useState("");
  const todas = q.data?.items ?? [], alvo = semAcento(busca.trim());
  // começa em "Aguardando atendimento" quando há alguém esperando
  const iniciou = useRef(false);
  useEffect(() => { if (q.data && !iniciou.current) { iniciou.current = true; if (q.data.items.some((c) => c.pendentes > 0)) setFiltro("aguardando"); } }, [q.data]);
  const donos = useMemo(() => [...new Set(todas.map((c) => c.dono).filter(Boolean) as string[])].sort(), [todas]);
  const lista = todas.filter((c) => FILTROS.find((f) => f.id === filtro)!.casa(c) && (!dono || c.dono === dono) && (!alvo || semAcento(`${c.nome} ${c.cliente ?? ""}`).includes(alvo)));
  const esperando = todas.filter((c) => c.pendentes > 0).length;

  const rail = [
    { id: "conversas", rot: "Conversas", icon: MessagesSquare, on: () => setSp({}) },
    { id: "prazos", rot: "Prazos, implantações e relatórios", icon: ClipboardList, on: () => setSp({ ver: "prazos" }) },
  ];
  const links = [
    { to: "/agenda", rot: "Agenda", icon: CalendarDays },
    { to: "/selo", rot: "Casos S.E.L.O.", icon: ShieldCheck },
    ...(me.data?.isAdmin ? [{ to: "/automacoes", rot: "Automações", icon: Workflow }] : []),
  ];

  return (
    <div className="flex h-[calc(100dvh-var(--topo)-var(--secao)-var(--rodape))]">
      <nav aria-label="Módulos do atendimento" className="hidden w-16 shrink-0 flex-col items-center gap-1.5 border-r border-line py-4 md:flex">
        {rail.map((x) => <button key={x.id} type="button" title={x.rot} aria-label={x.rot} aria-current={modulo === x.id ? "page" : undefined} onClick={x.on}
          className={cn("relative grid h-11 w-11 place-items-center rounded-2xl transition", modulo === x.id ? "bg-brand-950/40 text-brand-300" : "text-ink-muted hover:bg-surface hover:text-ink")}><x.icon className="h-5 w-5" />
          {x.id === "conversas" && esperando > 0 && <span className="absolute -right-0.5 -top-0.5 grid h-4 min-w-4 place-items-center rounded-full bg-coral-600 px-1 text-[10px] font-bold text-white">{esperando}</span>}</button>)}
        <span className="my-2 h-px w-8 bg-line" />
        {links.map((x) => <Link key={x.to} to={x.to} title={x.rot} aria-label={x.rot} className="grid h-11 w-11 place-items-center rounded-2xl text-ink-muted transition hover:bg-surface hover:text-ink"><x.icon className="h-5 w-5" /></Link>)}
      </nav>

      {modulo === "prazos" ? <div className="min-w-0 flex-1 overflow-y-auto"><AtendimentoPage /></div> : <>
        <aside className={cn("w-full shrink-0 flex-col border-r border-line md:flex md:w-[340px]", sel ? "hidden" : "flex")}>
          <div className="space-y-2.5 border-b border-line p-4">
            <div className="flex items-center justify-between gap-2"><h1 className="text-2xl font-semibold">Conversas</h1>
              <button type="button" className="text-sm font-semibold text-ink-muted underline md:hidden" onClick={() => setSp({ ver: "prazos" })}>Prazos</button></div>
            <div className="relative"><Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-soft" /><Input className="h-10 pl-10" value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar grupo, cliente ou contato" /></div>
            <Select aria-label="Situação" value={filtro} onChange={(e) => setFiltro(e.target.value as Filtro)} className="h-10 text-sm">
              {FILTROS.map((f) => <option key={f.id} value={f.id}>{f.rotulo} ({todas.filter(f.casa).length})</option>)}</Select>
            {donos.length > 1 && <Select aria-label="Responsável" value={dono} onChange={(e) => setDono(e.target.value)} className="h-10 text-sm"><option value="">Todos os responsáveis</option>{donos.map((d) => <option key={d} value={d}>{d}</option>)}</Select>}
          </div>
          <div className="flex-1 overflow-y-auto">
            {q.error ? <div className="p-4"><LoadError error={q.error} retry={() => q.refetch()} /></div> : !q.data ? <div className="space-y-2 p-4">{[1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-14" />)}</div>
              : !lista.length ? <p className="p-8 text-center text-sm text-ink-muted">{filtro === "aguardando" ? "Ninguém esperando resposta." : "Nenhuma conversa aqui."}{!todas.some((c) => c.origem === "grupo" && c.cliente_id) && <><br /><br />Os grupos aparecem quando o número da Place2u conectado ao sistema participa deles.</>}</p>
              : lista.map((c) => (
                <button key={c.id} type="button" onClick={() => abrir(c.id)} aria-current={sel === c.id ? "true" : undefined} className={cn("flex w-full items-center gap-3 px-4 py-3 text-left transition hover:bg-surface", sel === c.id && "bg-surface")}>
                  <Avatar name={c.nome} className="h-10 w-10 text-xs" />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-baseline gap-2"><span className={cn("min-w-0 flex-1 truncate", c.pendentes ? "font-bold" : "font-medium")}>{c.nome}</span><span className="shrink-0 text-xs text-ink-soft">{c.ultima_em ? relative(c.ultima_em) : ""}</span></span>
                    <span className="flex items-center gap-2"><span className="min-w-0 flex-1 truncate text-sm text-ink-muted">{c.ultima ?? "Sem mensagens guardadas"}</span>
                      {c.pendentes > 0 && <span className={cn("inline-flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 text-xs font-bold text-white", c.urgente ? "bg-coral-600" : "bg-brand-700")}>{c.pendentes}</span>}</span>
                    <span className="block truncate text-xs text-brand-300">{sub(c)}</span>
                  </span>
                </button>
              ))}
          </div>
        </aside>
        <section className={cn("relative min-w-0 flex-1 flex-col md:flex", sel ? "flex" : "hidden")}>
          {sel ? <Conversa key={sel} id={sel} voltar={() => abrir(null)} /> : <div className="m-auto p-8 text-center"><Inbox className="mx-auto mb-3 h-8 w-8 text-ink-soft" /><p className="font-semibold">Escolha uma conversa</p></div>}
        </section>
      </>}
    </div>
  );
}

function Conversa({ id, voltar }: { id: string; voltar: () => void }) {
  const qc = useQueryClient(), nav = useNavigate(), rolo = useRef<HTMLDivElement>(null);
  const [texto, setTexto] = useState(""), [lateral, setLateral] = useState(false), [painel, setPainel] = useState<null | "agenda" | "modelos" | "mais">(null), [vincular, setVincular] = useState(false);
  const q = useQuery({ queryKey: ["central", id], queryFn: () => api.get<Detalhe>(`/api/central/conversas/${encodeURIComponent(id)}`), refetchInterval: 10_000 });
  const ultima = q.data?.mensagens.at(-1)?.id;
  useEffect(() => { const r = rolo.current; if (r) r.scrollTop = r.scrollHeight; }, [ultima]);
  const recarregar = () => { void qc.invalidateQueries({ queryKey: ["central"] }); void qc.invalidateQueries({ queryKey: ["atendimento-sino"] }); };
  const enviar = useMutation({ mutationFn: () => api.post(`/api/central/conversas/${encodeURIComponent(id)}/mensagens`, { texto: texto.trim() }), onSuccess: () => { setTexto(""); recarregar(); }, onError: erro });
  const sugerir = useMutation({ mutationFn: () => api.post<{ resposta: string }>(`/api/central/conversas/${encodeURIComponent(id)}/sugerir`), onSuccess: (r) => setTexto(r.resposta), onError: erro });
  const pedido = useMutation({ mutationFn: (b: { id: string; status: string }) => api.patch(`/api/atendimento/${b.id}`, { status: b.status }), onSuccess: recarregar, onError: erro });
  const por = (t: string) => setTexto((x) => (x.trim() ? `${x.trimEnd()}\n${t}` : t));
  const d = q.data, c = d?.conversa, ctx = d?.contexto;
  if (q.error) return <div className="p-6"><LoadError error={q.error} retry={() => q.refetch()} /></div>;
  if (!d || !c) return <div className="p-6"><Spinner /></div>;
  const semCliente = c.origem === "grupo" && !c.cliente_id && c.tipo === "cliente";
  const subtitulo = ctx ? `${ctx.cliente.empresa || ctx.cliente.nome}${ctx.contratos[0] ? ` · ${ctx.contratos[0].tipo}${ctx.contratos[0].canais?.length ? ` ${ctx.contratos[0].canais.join(", ")}` : ""}` : ""}` : c.origem === "grupo" ? TIPO_GRUPO[c.tipo] ?? "Grupo" : "Conversa direta";
  const modelos = modelosDe(ctx ?? null);
  return <div className="flex h-full min-h-0">
    <div className="flex min-w-0 flex-1 flex-col">
      <header className="flex h-16 shrink-0 items-center gap-3 border-b border-line px-4">
        <button type="button" aria-label="Voltar para a lista" onClick={voltar} className="-ml-2 grid h-10 w-10 place-items-center rounded-full text-ink-muted md:hidden"><ArrowLeft className="h-5 w-5" /></button>
        <div className="min-w-0 flex-1"><div className="truncate font-semibold">{c.nome}</div><div className="truncate text-xs text-ink-muted">{subtitulo}</div></div>
        {ctx && <button type="button" aria-label="Dados do cliente" title="Dados do cliente" aria-expanded={lateral} onClick={() => setLateral(!lateral)} className="grid h-10 w-10 place-items-center rounded-full text-ink-muted hover:bg-surface hover:text-ink"><PanelRightOpen className="h-5 w-5" /></button>}
        <div className="relative">
          <button type="button" aria-label="Mais ações da conversa" aria-expanded={painel === "mais"} onClick={() => setPainel(painel === "mais" ? null : "mais")} className="grid h-10 w-10 place-items-center rounded-full text-ink-muted hover:bg-surface hover:text-ink"><MoreHorizontal className="h-5 w-5" /></button>
          {painel === "mais" && <div className="absolute right-0 top-11 z-30 w-60 rounded-2xl border border-line bg-surface p-1.5 text-sm shadow-lg">
            {ctx && <Link className="block rounded-xl px-3 py-2 hover:bg-canvas" to={`/clientes/${ctx.cliente.id}`}>Abrir ficha do cliente</Link>}
            {ctx && <button type="button" className="block w-full rounded-xl px-3 py-2 text-left hover:bg-canvas" onClick={() => nav(d.pedidos[0] ? `/selo?atendimento=${d.pedidos[0].id}` : "/selo")}>Abrir caso S.E.L.O.</button>}
            {d.pode_vincular && c.origem === "grupo" && <button type="button" className="block w-full rounded-xl px-3 py-2 text-left hover:bg-canvas" onClick={() => { setPainel(null); setVincular(true); }}>{c.cliente_id ? "Trocar cliente ou tipo do grupo" : "Vincular a um cliente"}</button>}
          </div>}
        </div>
      </header>

      <div ref={rolo} className="flex-1 space-y-1.5 overflow-y-auto p-4" onClick={() => painel === "mais" && setPainel(null)}>
        {semCliente && <div className="mx-auto mb-3 max-w-md rounded-2xl border border-dashed border-line p-4 text-center text-sm">
          <p className="font-medium">Grupo ainda sem cliente</p><p className="mt-1 text-ink-muted">Ligue a um cliente para as mensagens entrarem na fila com responsável e prazo.</p>
          {d.pode_vincular && <Button className="mt-3" variant="outline" onClick={() => setVincular(true)}>Vincular a um cliente</Button>}</div>}
        {!d.mensagens.length && !semCliente && <p className="py-10 text-center text-sm text-ink-muted">Nenhuma mensagem guardada ainda. As próximas aparecem aqui.</p>}
        {d.mensagens.map((m, i, l) => {
          const novoDia = !i || diaLongo(l[i - 1]!.criado_em) !== diaLongo(m.criado_em), meu = m.direcao !== "entrada";
          return <div key={m.id}>
            {novoDia && <p className="py-3 text-center text-xs text-ink-soft">{diaLongo(m.criado_em)}</p>}
            <div className={cn("flex", meu && "justify-end")}>
              <div className={cn("max-w-[82%] rounded-2xl px-3.5 py-2 text-sm sm:max-w-[68%]", m.direcao === "nota" ? "border border-dashed border-line text-ink-muted" : meu ? "bg-brand-950/50 text-ink" : "bg-surface")}>
                {c.origem === "grupo" && m.autor_nome && <p className={cn("mb-0.5 text-xs font-semibold", meu ? "text-brand-300" : "text-ink-muted")}>{m.autor_nome}</p>}
                <p className="whitespace-pre-wrap break-words">{m.conteudo}</p>
                <p className="mt-0.5 text-right text-[11px] text-ink-soft">{hora(m.criado_em)}{m.status === "erro" ? " · não enviada" : ""}</p>
              </div>
            </div>
          </div>;
        })}
        {d.pedidos.map((p) => (
          <div key={p.id} className="my-3 rounded-2xl border border-line bg-canvas p-4 text-sm" data-pedido>
            <p className="flex items-center gap-2 font-semibold"><ClipboardList className="h-4 w-4 text-brand-300" />{A.TIPO_TXT[p.tipo]}{p.tema ? `: ${p.tema}` : ""}</p>
            <p className="mt-1 text-ink-muted">{p.resumo || "(sem texto)"}</p>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <Badge tone={p.status === "aberto" ? "bg-coral-950/40 text-coral-300 ring-coral-900" : "bg-amber-950/40 text-amber-300 ring-amber-900"}>{p.status === "aberto" ? (p.prazo_em ? `Responder até ${diaHora(p.prazo_em)}` : "Esperando resposta") : "Respondido, falta resolver"}</Badge>
              <span className="ml-auto" />
              {p.status === "aberto" ? <Button variant="ghost" onClick={() => pedido.mutate({ id: p.id, status: "ignorado" })}>Não precisa</Button> : <Button variant="outline" onClick={() => pedido.mutate({ id: p.id, status: "resolvido" })}>Resolvido</Button>}
            </div>
          </div>))}
      </div>

      {painel === "agenda" && ctx && <AgendarAqui ctx={ctx} fechar={() => setPainel(null)} onMarcado={(t) => { por(t); setPainel(null); void qc.invalidateQueries({ queryKey: ["central", id] }); }} />}
      {painel === "modelos" && <div className="mx-3 mb-2 space-y-1 rounded-2xl border border-line bg-surface p-2 text-sm">
        {modelos.map((m) => <button key={m.rot} type="button" className="block w-full rounded-xl px-3 py-2 text-left hover:bg-canvas" onClick={() => { por(m.texto); setPainel(null); }}><b>{m.rot}</b><span className="block truncate text-xs text-ink-muted">{m.texto}</span></button>)}
      </div>}
      <form className="m-3 mt-0 rounded-2xl border border-line bg-surface p-2" onSubmit={(e) => { e.preventDefault(); if (texto.trim() && !enviar.isPending) enviar.mutate(); }}>
        <textarea aria-label="Mensagem" rows={Math.min(6, Math.max(2, texto.split("\n").length))} maxLength={4000} value={texto} onChange={(e) => setTexto(e.target.value)} placeholder={semCliente ? "Ligue o grupo a um cliente para responder por aqui" : "Escreva uma mensagem..."} disabled={semCliente}
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); if (texto.trim() && !enviar.isPending) enviar.mutate(); } }}
          className="w-full resize-none bg-transparent px-2 py-1.5 text-[15px] outline-none" />
        <div className="flex items-center gap-1">
          <Acao rot="Agendar reunião com o consultor ou o CS do cliente" on={() => setPainel(painel === "agenda" ? null : "agenda")} ativo={painel === "agenda"} desligado={!ctx}><CalendarClock className="h-[18px] w-[18px]" /></Acao>
          <Acao rot="Usar modelo de mensagem" on={() => setPainel(painel === "modelos" ? null : "modelos")} ativo={painel === "modelos"}><FileText className="h-[18px] w-[18px]" /></Acao>
          <Acao rot="Sugerir resposta com IA" on={() => sugerir.mutate()} desligado={sugerir.isPending || !d.mensagens.length}><Sparkles className={cn("h-[18px] w-[18px]", sugerir.isPending && "animate-pulse")} /></Acao>
          <span className="flex-1" />
          <Button type="submit" aria-label="Enviar" loading={enviar.isPending} disabled={!texto.trim() || semCliente} className="h-10 w-10 shrink-0 p-0"><Send className="h-4 w-4" /></Button>
        </div>
      </form>
    </div>

    {lateral && ctx && <Lateral ctx={ctx} fechar={() => setLateral(false)} />}
    {vincular && <Vincular jid={c.id.slice(2)} atual={c.cliente_id} tipo={c.tipo} fechar={() => setVincular(false)} pronto={() => { setVincular(false); recarregar(); }} />}
  </div>;
}

function Acao({ rot, on, children, ativo, desligado }: { rot: string; on: () => void; children: React.ReactNode; ativo?: boolean; desligado?: boolean }) {
  return <button type="button" title={rot} aria-label={rot} aria-pressed={ativo} disabled={desligado} onClick={on} className={cn("grid h-9 w-9 place-items-center rounded-full transition disabled:opacity-40", ativo ? "bg-brand-950/40 text-brand-300" : "text-ink-muted hover:bg-canvas hover:text-ink")}>{children}</button>;
}

function modelosDe(ctx: Contexto | null) {
  const nome = ctx?.cliente.nome.split(" ")[0] ?? "";
  const ola = nome ? `Olá, ${nome}!` : "Olá!";
  return [
    { rot: "Recebemos e já estamos vendo", texto: `${ola} Recebemos sua mensagem e já estamos vendo. Volto com a resposta ainda hoje.` },
    ...(ctx?.cliente.link_painel ? [{ rot: "Link do painel", texto: `${ola} Seu plano, as tarefas e o passo a passo ficam no seu painel: ${ctx.cliente.link_painel}` }] : []),
    ...(ctx?.proxima ? [{ rot: "Lembrar a próxima reunião", texto: `${ola} Nossa próxima reunião com ${ctx.proxima.com.split(" ")[0]} é ${diaHora(ctx.proxima.inicio)}. Até lá!` }] : []),
    { rot: "Pedir acesso", texto: `${ola} Para seguir, precisamos do acesso à conta. Consegue liberar hoje? Se travar em algum passo, me avise que te ajudo.` },
    { rot: "Problema resolvido", texto: `${ola} Resolvido. O que aconteceu, o que fizemos e o que impede de repetir ficam registrados com a gente. Qualquer coisa, estamos aqui.` },
  ];
}

/** agendar pela conversa: escolhe o dia, aparecem o consultor e o CS do cliente com os horários livres; tocar marca */
function AgendarAqui({ ctx, fechar, onMarcado }: { ctx: Contexto; fechar: () => void; onMarcado: (texto: string) => void }) {
  const hoje = new Date().toLocaleDateString("en-CA", SP);
  const [dia, setDia] = useState(hoje), [escolha, setEscolha] = useState<{ pessoa: { id: string; nome: string }; inicio: string } | null>(null);
  const q = useQuery({ queryKey: ["central-agenda", ctx.cliente.id, dia], queryFn: () => api.get<{ contrato: { id: string; duracao_min: number } | null; pessoas: { id: string; nome: string; funcao: string; slots: { inicio: string }[] }[] }>(`/api/central/agenda?cliente=${ctx.cliente.id}&dia=${dia}`) });
  const marcar = useMutation({
    mutationFn: () => api.post<{ aviso?: string | null }>("/api/eventos", { especialista_id: escolha!.pessoa.id, tipo: "encontro_consultoria", inicio: escolha!.inicio, duracao_min: q.data!.contrato!.duracao_min, contrato_id: q.data!.contrato!.id, objetivo: "consultoria" }),
    onSuccess: (r) => { toast.success(r.aviso ?? "Reunião marcada. Já está na agenda e o convite saiu."); onMarcado(`Reunião marcada com ${escolha!.pessoa.nome.split(" ")[0]}: ${diaHora(escolha!.inicio)}. O convite chega no seu e-mail.`); },
    onError: erro,
  });
  return <div className="mx-3 mb-2 rounded-2xl border border-line bg-surface p-3 text-sm" data-agendar>
    <div className="mb-2 flex items-center gap-2"><b className="flex-1">Agendar com a equipe do cliente</b><button type="button" aria-label="Fechar agenda" onClick={fechar}><X className="h-4 w-4" /></button></div>
    <Input type="date" aria-label="Dia" min={hoje} value={dia} onChange={(e) => { setDia(e.target.value); setEscolha(null); }} className="mb-2 h-10 w-auto" />
    {q.error ? <LoadError error={q.error} retry={() => q.refetch()} /> : !q.data ? <Spinner /> : !q.data.contrato ? <p className="text-ink-muted">Cliente sem contrato ativo.</p>
      : !q.data.pessoas.length ? <p className="text-ink-muted">Ninguém ligado a este cliente. Ligue o consultor e o CS na ficha do cliente.</p> : (
        <div className="space-y-2">{q.data.pessoas.map((p) => (
          <div key={p.id}><p className="text-xs font-semibold">{p.nome} <span className="font-normal text-ink-muted">· {FUNCAO[p.funcao] ?? p.funcao}</span></p>
            {!p.slots.length ? <p className="text-xs text-ink-muted">Sem horário livre neste dia.</p> : <div className="mt-1 flex flex-wrap gap-1">{p.slots.map((s) => (
              <button key={s.inicio} type="button" onClick={() => setEscolha({ pessoa: p, inicio: s.inicio })} className={cn("rounded-full px-2.5 py-1 text-xs ring-1", escolha?.inicio === s.inicio && escolha.pessoa.id === p.id ? "bg-brand-700 text-white ring-brand-700" : "ring-line hover:ring-ink-soft")}>{hora(s.inicio)}</button>))}</div>}
          </div>))}
          {escolha && <div className="flex flex-wrap items-center gap-2 border-t border-line pt-2"><span className="flex-1">{escolha.pessoa.nome.split(" ")[0]}, {diaHora(escolha.inicio)} ({q.data.contrato.duracao_min} min)</span><Button loading={marcar.isPending} onClick={() => marcar.mutate()}>Marcar reunião</Button></div>}
        </div>)}
  </div>;
}

function Lateral({ ctx, fechar }: { ctx: Contexto; fechar: () => void }) {
  const k = ctx.contratos[0];
  return <aside aria-label="Dados do cliente" className="absolute inset-y-0 right-0 z-40 w-80 space-y-5 overflow-y-auto border-l border-line bg-canvas p-5 text-sm lg:static">
    <div className="flex items-start gap-2"><div className="min-w-0 flex-1"><p className="text-base font-semibold">{ctx.cliente.empresa || ctx.cliente.nome}</p>{ctx.cliente.empresa && <p className="text-ink-muted">{ctx.cliente.nome}</p>}</div>
      <button type="button" aria-label="Fechar" onClick={fechar}><X className="h-5 w-5" /></button></div>
    {k && <div><p className="label mb-1">Contrato</p><p className="capitalize">{k.tipo}{k.canais?.length ? ` · ${k.canais.join(", ")}` : ""}</p><p className="text-ink-muted">{new Date(k.inicio).toLocaleDateString("pt-BR", SP)} a {new Date(k.fim).toLocaleDateString("pt-BR", SP)} · {k.status}</p></div>}
    <div><p className="label mb-1">Quem cuida</p><ul className="space-y-0.5">{k && <li>{k.consultor} <span className="text-ink-muted">· Consultor</span></li>}{ctx.equipe.map((p) => <li key={p.funcao + p.id}>{p.nome} <span className="text-ink-muted">· {FUNCAO[p.funcao] ?? p.funcao}</span></li>)}</ul></div>
    <div><p className="label mb-1">Próxima reunião</p><p>{ctx.proxima ? `${diaHora(ctx.proxima.inicio)} com ${ctx.proxima.com.split(" ")[0]}` : <span className="text-ink-muted">Nenhuma marcada</span>}</p></div>
    {ctx.plano && <div><p className="label mb-1">Plano</p><p>{ctx.plano.abertas} abertas{ctx.plano.atrasadas ? <>, <b className="text-coral-500">{ctx.plano.atrasadas} atrasadas</b></> : ""} · {ctx.plano.do_cliente} com o cliente · {ctx.plano.feitas} feitas</p></div>}
    {ctx.cliente.onde_paramos && <div><p className="label mb-1">Onde paramos</p><p className="text-ink-muted">{ctx.cliente.onde_paramos}</p></div>}
    <ComunicacaoCliente clienteId={ctx.cliente.id} max={3} />
    <div><p className="label mb-1">Casos S.E.L.O. abertos</p>{!ctx.casos.length ? <p className="text-ink-muted">Nenhum.</p> : <ul className="space-y-1">{ctx.casos.map((x) => <li key={x.id}><Link className="underline" to={`/selo?caso=${x.id}`}>{x.titulo ?? "Caso"}</Link> <span className={cn("text-xs", x.atrasado ? "text-coral-500" : "text-ink-muted")}>· {x.estado}</span></li>)}</ul>}</div>
    <Link to={`/clientes/${ctx.cliente.id}`} className="block text-center font-semibold underline">Abrir ficha completa</Link>
  </aside>;
}

function Vincular({ jid, atual, tipo, fechar, pronto }: { jid: string; atual: string | null; tipo: string; fechar: () => void; pronto: () => void }) {
  const clientes = useQuery({ queryKey: ["clientes"], queryFn: () => api.get<{ items: { id: string; nome: string; empresa: string | null }[] }>("/api/clientes") });
  const [f, setF] = useState({ tipo, cliente_id: atual ?? "" });
  const salvar = useMutation({ mutationFn: () => api.patch(`/api/central/grupos/${encodeURIComponent(jid)}`, { tipo: f.tipo, cliente_id: f.tipo === "cliente" ? f.cliente_id || null : null }), onSuccess: () => { toast.success("Grupo salvo. Vale também na ficha do cliente."); pronto(); }, onError: erro });
  return <Dialog open onOpenChange={(v) => !v && fechar()} title="Grupo do WhatsApp" description="Comunidade e grupo interno não se ligam a um cliente só."
    footer={<><Button variant="ghost" onClick={fechar}>Cancelar</Button><Button loading={salvar.isPending} disabled={f.tipo === "cliente" && !f.cliente_id} onClick={() => salvar.mutate()}>Salvar</Button></>}>
    <div className="space-y-3">
      <Field label="Tipo do grupo"><Select value={f.tipo} onChange={(e) => setF({ ...f, tipo: e.target.value })}>{Object.entries(TIPO_GRUPO).map(([v, t]) => <option key={v} value={v}>{t}</option>)}</Select></Field>
      {f.tipo === "cliente" && <Field label="Cliente"><Select value={f.cliente_id} onChange={(e) => setF({ ...f, cliente_id: e.target.value })}><option value="">Escolha o cliente…</option>{(clientes.data?.items ?? []).map((c) => <option key={c.id} value={c.id}>{c.empresa ? `${c.empresa} (${c.nome})` : c.nome}</option>)}</Select></Field>}
    </div>
  </Dialog>;
}
