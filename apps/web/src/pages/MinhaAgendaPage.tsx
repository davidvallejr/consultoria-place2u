/**
 * "Sua agenda" — a visão simples de quem atende (consultor, vendedor, Sucesso do Cliente); a liderança usa o multicalendário.
 *  - números: sellers na carteira · reuniões hoje · próximos 7 dias · lições de casa em aberto
 *  - abas: Próximas · Hoje · 7 dias · Anteriores
 *  - reunião com cliente (consultoria, assessoria, comercial, growth, fechamento) = cartão GRANDE;
 *    o resto (interna, capacitação, gravação, bloqueio, tarefa de construção) = linha PEQUENA, no horário, entre as reuniões.
 *  - FEITA (realizada / faltou) sai da lista e vai para "Anteriores";
 *    ATRASADA (passou do horário e ninguém registrou) continua no topo, em rosa avermelhado, até ser resolvida.
 *  - compromisso pequeno que já passou vai sozinho para "Anteriores".
 */
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { AlertTriangle, CalendarDays, Clock, Lock, NotebookPen, Plus, ShoppingBag, Video } from "lucide-react";
import { api } from "@/lib/api";
import { useMe, visaoEquipe } from "@/lib/session";
import { CANAIS, CANAL_TONE, categoriaDe, corDe, diaDe, hora, type Evento } from "@/lib/agenda";
import { addDays, parseDate, todayISO } from "@/lib/format";
import { Button, LoadError, Spinner, Tabs } from "@/components/ui";
import { DetalheEvento, MarcarDialog, ehOcupado, type MarcarInicial } from "@/components/EventoDialogs";
import { BloquearDialog } from "@/components/agenda/BloquearDialog";
import { CalendarioDatasImportantes } from "@/components/CalendarioDatasImportantes";
import { cn } from "@/lib/cn";

type Minha = { eventos: Evento[]; carteira: number; licoes: number; licoes_por_cliente: Record<string, number>; ultima_por_cliente: Record<string, string> };
type Aba = "proximas" | "hoje" | "semana" | "anteriores";

const PRINCIPAIS = new Set(["reuniao_cliente", "encontro_consultoria", "assessoria", "comercial", "growth", "fechamento"]);
export const ehPrincipal = (e: Evento) => PRINCIPAIS.has(e.tipo) && !ehOcupado(e);
const SEM = ["Domingo", "Segunda-feira", "Terça-feira", "Quarta-feira", "Quinta-feira", "Sexta-feira", "Sábado"];
const MES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
const MES3 = ["jan.", "fev.", "mar.", "abr.", "mai.", "jun.", "jul.", "ago.", "set.", "out.", "nov.", "dez."];
const SEM3 = ["dom.", "seg.", "ter.", "qua.", "qui.", "sex.", "sáb."];
const tituloDia = (d: string) => { const x = parseDate(d); return `${SEM[x.getDay()]}, ${x.getDate()} de ${MES[x.getMonth()]} de ${x.getFullYear()}`; };
const curta = (iso: string) => { const x = parseDate(diaDe(iso)); return `${SEM3[x.getDay()]}, ${String(x.getDate()).padStart(2, "0")} de ${MES3[x.getMonth()]}`; };

/** feita = registrada (realizada/faltou); atrasada = principal que passou do fim e continua "marcado" */
export function situacao(e: Evento, agora: string): "feita" | "faltou" | "atrasada" | "agora" | "agendada" | "passou" {
  if (e.status === "realizado") return "feita";
  if (e.status === "faltou") return "faltou";
  if (e.fim <= agora) return ehPrincipal(e) ? "atrasada" : "passou";
  if (e.inicio <= agora) return "agora";
  return "agendada";
}

export default function MinhaAgendaPage() {
  const me = useMe();
  const q = useQuery({ queryKey: ["agenda-minha"], queryFn: () => api.get<Minha>("/api/agenda/minha"), refetchInterval: 60_000, staleTime: 30_000 });
  const [aba, setAba] = useState<Aba>("proximas");
  const [aberto, setAberto] = useState<Evento | null>(null);
  const [marcar, setMarcar] = useState<MarcarInicial | null>(null);
  const [bloquear, setBloquear] = useState(false);
  const hoje = todayISO();
  const agora = new Date().toISOString();

  const grupos = useMemo(() => {
    const evs = (q.data?.eventos ?? []).filter((e) => e.status !== "cancelado");
    const sit = new Map(evs.map((e) => [e.id, situacao(e, agora)]));
    const fechou = (e: Evento) => ["feita", "faltou", "passou"].includes(sit.get(e.id)!);
    // atrasadas dos últimos 30 dias continuam aparecendo até alguém registrar
    const atrasadas = evs.filter((e) => sit.get(e.id) === "atrasada" && diaDe(e.inicio) >= addDays(hoje, -30));
    const abertas = evs.filter((e) => !fechou(e) && sit.get(e.id) !== "atrasada");
    const ate7 = addDays(hoje, 7);
    return {
      sit, atrasadas,
      proximas: abertas,
      hoje: abertas.filter((e) => diaDe(e.inicio) === hoje),
      semana: abertas.filter((e) => diaDe(e.inicio) <= ate7),
      anteriores: evs.filter(fechou).sort((a, b) => b.inicio.localeCompare(a.inicio)),
    };
  }, [q.data, hoje, agora.slice(0, 16)]); // eslint-disable-line react-hooks/exhaustive-deps

  const reunioes = (l: Evento[]) => l.filter(ehPrincipal).length;
  const ate7 = addDays(hoje, 7);
  const n = {
    hoje: reunioes(grupos.hoje) + grupos.atrasadas.filter((e) => diaDe(e.inicio) === hoje).length,
    semana: reunioes(grupos.proximas.filter((e) => diaDe(e.inicio) <= ate7)),
  };
  const lista = aba === "anteriores" ? grupos.anteriores : grupos[aba];
  const mostrarAtrasadas = aba !== "anteriores" && grupos.atrasadas.length > 0;
  const eu = me.data;

  return (
    <div className="mx-auto max-w-5xl space-y-6 px-4 py-6 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">Sua <span className="text-brand-700">agenda</span></h1>
        <div className="flex flex-wrap gap-2">
          {visaoEquipe(eu) && <Link to="/agenda/equipe" className="flex h-10 items-center gap-1.5 rounded-full border border-line px-4 text-sm font-semibold hover:shadow-card"><CalendarDays className="h-4 w-4" />Multicalendário</Link>}
          {eu?.especialistaId && <Button variant="outline" onClick={() => setBloquear(true)}><Lock className="h-4 w-4" />Bloquear horário</Button>}
          {eu?.especialistaId && <Button onClick={() => setMarcar({ especialista_id: eu.especialistaId!, dia: hoje })}><Plus className="h-4 w-4" />Nova reunião</Button>}
        </div>
      </div>

      <div className="rounded-2xl border border-line bg-surface px-4 py-2"><CalendarioDatasImportantes /></div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Numero valor={q.data?.carteira} rotulo="sellers na carteira" icone={ShoppingBag} />
        <Numero valor={q.data ? n.hoje : undefined} rotulo="reuniões hoje" icone={Video} />
        <Numero valor={q.data ? n.semana : undefined} rotulo="nos próximos 7 dias" icone={Clock} />
        <Numero valor={q.data?.licoes} rotulo="lições de casa em aberto" icone={NotebookPen} />
      </div>

      <Tabs<Aba> value={aba} onChange={setAba} items={[
        { value: "proximas", label: "Próximas", count: grupos.atrasadas.length || undefined },
        { value: "hoje", label: "Hoje", count: reunioes(grupos.hoje) },
        { value: "semana", label: "7 dias" },
        { value: "anteriores", label: "Anteriores" },
      ]} />

      {q.error ? <LoadError error={q.error} retry={() => q.refetch()} /> : q.isLoading ? <div className="flex h-40 items-center justify-center"><Spinner className="h-7 w-7" /></div> : (
        <div className="space-y-7">
          {mostrarAtrasadas && (
            <section>
              <h2 className="mb-3 flex items-center gap-2 text-base font-semibold text-coral-700"><AlertTriangle className="h-4 w-4" />Atrasadas · registre o que aconteceu</h2>
              <div className="space-y-2">{grupos.atrasadas.map((e) => <Cartao key={e.id} e={e} sit="atrasada" dados={q.data!} mostrarDia onClick={() => setAberto(e)} />)}</div>
            </section>
          )}
          <section>
            <h2 className="mb-1 text-lg font-semibold">{aba === "anteriores" ? "Reuniões anteriores" : aba === "hoje" ? "Hoje" : aba === "semana" ? "Próximos 7 dias" : "Próximas reuniões"}</h2>
            {!lista.length ? <p className="py-10 text-center text-ink-muted">{aba === "anteriores" ? "Nada registrado ainda." : "Nada marcado por aqui."}</p> : <PorDia lista={lista} dados={q.data!} sit={grupos.sit} onAbrir={setAberto} />}
          </section>
        </div>
      )}

      <DetalheEvento e={aberto} onClose={() => { setAberto(null); q.refetch(); }} />
      {eu?.especialistaId && <MarcarDialog aberto={!!marcar} inicial={marcar ?? {}} especialistas={[{ id: eu.especialistaId, nome: eu.nome, funcao: "consultor" }]} onClose={() => { setMarcar(null); q.refetch(); }} />}
      {eu?.especialistaId && <BloquearDialog aberto={bloquear} especialistaId={eu.especialistaId} diaInicial={hoje} onClose={() => { setBloquear(false); q.refetch(); }} />}
    </div>
  );
}

function Numero({ valor, rotulo, icone: I }: { valor?: number; rotulo: string; icone: typeof Clock }) {
  return (
    <div className="rounded-2xl border border-line border-t-4 border-t-ink bg-surface px-5 py-4 shadow-card">
      <div className="text-3xl font-bold tabular-nums">{valor ?? "–"}</div>
      <div className="mt-0.5 flex items-center gap-1.5 text-sm text-ink-muted"><I className="h-3.5 w-3.5 shrink-0" />{rotulo}</div>
    </div>
  );
}

function PorDia({ lista, dados, sit, onAbrir }: { lista: Evento[]; dados: Minha; sit: Map<string, string>; onAbrir: (e: Evento) => void }) {
  const dias = useMemo(() => {
    const m = new Map<string, Evento[]>();
    for (const e of lista) { const d = diaDe(e.inicio); m.set(d, [...(m.get(d) ?? []), e]); }
    return [...m.entries()];
  }, [lista]);
  return (
    <div className="space-y-6">
      {dias.map(([d, evs]) => (
        <div key={d}>
          <h3 className="mb-2.5 mt-4 text-[15px] font-semibold text-ink-muted">{tituloDia(d)}</h3>
          <div className="space-y-2">
            {evs.map((e) => ehPrincipal(e)
              ? <Cartao key={e.id} e={e} sit={sit.get(e.id)!} dados={dados} onClick={() => onAbrir(e)} />
              : <Linha key={e.id} e={e} sit={sit.get(e.id)!} onClick={() => onAbrir(e)} />)}
          </div>
        </div>
      ))}
    </div>
  );
}

const SELO: Record<string, { txt: string; cls: string }> = {
  agendada: { txt: "Agendada", cls: "bg-brand-100 text-brand-800" },
  agora: { txt: "Agora", cls: "bg-emerald-600 text-white" },
  atrasada: { txt: "Atrasada", cls: "bg-coral-500 text-white" },
  feita: { txt: "Realizada", cls: "bg-emerald-950/40 text-emerald-500 ring-1 ring-emerald-600/30" },
  faltou: { txt: "Faltou", cls: "bg-canvas text-ink-muted" },
  passou: { txt: "Passou", cls: "bg-canvas text-ink-muted" },
};

/** reunião com cliente: o cartão grande do print (hora · cliente · última reunião e lições · canal · situação) */
function Cartao({ e, sit, dados, onClick, mostrarDia }: { e: Evento; sit: string; dados: Minha; onClick: () => void; mostrarDia?: boolean }) {
  const atrasada = sit === "atrasada";
  const ultima = e.cliente_id ? dados.ultima_por_cliente[e.cliente_id] : undefined;
  const licoes = e.cliente_id ? dados.licoes_por_cliente[e.cliente_id] ?? 0 : 0;
  const nome = e.cliente_empresa || e.cliente_nome || e.titulo;
  const sub = e.cliente_id ? (ultima && ultima < e.inicio ? `Última reunião: ${curta(ultima)} · ${licoes} lição(ões) em aberto` : `Primeira reunião registrada${licoes ? ` · ${licoes} lição(ões) em aberto` : ""}`) : e.titulo !== nome ? e.titulo : categoriaDe(e) === "comercial" ? "Reunião comercial" : "";
  const selo = SELO[sit] ?? SELO.agendada!;
  return (
    <button type="button" onClick={onClick}
      className={cn("flex w-full items-center gap-4 rounded-2xl border bg-surface px-5 py-5 text-left shadow-card transition hover:shadow-pop sm:gap-8 sm:px-6",
        atrasada ? "border-coral-500/40 bg-coral-50" : "border-line", sit === "agora" && "ring-2 ring-emerald-500")}
      style={{ boxShadow: atrasada ? undefined : `inset 4px 0 0 ${corDe(e)}` }}>
      <div className={cn("w-16 shrink-0 sm:w-24", atrasada && "text-coral-700")}>
        <div className="text-2xl font-bold tabular-nums sm:text-[28px]">{hora(e.inicio)}</div>
        {mostrarDia && <div className="text-[11px] font-semibold">{curta(e.inicio)}</div>}
      </div>
      <div className="min-w-0 flex-1">
        <div className={cn("truncate text-[17px] font-semibold", atrasada && "text-coral-700")}>{nome}</div>
        {sub && <div className={cn("truncate text-sm", atrasada ? "text-coral-700/80" : "text-ink-muted")}>{sub}</div>}
      </div>
      <div className="hidden shrink-0 flex-wrap items-center justify-end gap-2 sm:flex">
        {(e.contrato_canais ?? []).slice(0, 2).map((c) => <span key={c} className={cn("rounded-full px-3 py-1 text-xs font-semibold ring-1", CANAL_TONE[c])}>{CANAIS.find((x) => x.value === c)?.label ?? c}</span>)}
        <span className={cn("rounded-full px-3 py-1 text-xs font-semibold", selo.cls)}>{selo.txt}</span>
      </div>
      <span className={cn("shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold sm:hidden", selo.cls)}>{selo.txt}</span>
    </button>
  );
}

/** compromisso de construção (interna, capacitação, gravação, bloqueio): linha pequena entre as reuniões */
function Linha({ e, sit, onClick }: { e: Evento; sit: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className={cn("ml-6 flex w-[calc(100%-1.5rem)] items-center gap-3 rounded-xl border border-dashed border-line px-4 py-2 text-left text-sm hover:bg-canvas sm:ml-16 sm:w-[calc(100%-4rem)]", sit === "passou" && "opacity-60")}>
      <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: corDe(e) }} />
      <span className="w-24 shrink-0 tabular-nums text-ink-muted">{hora(e.inicio)}–{hora(e.fim)}</span>
      <span className="min-w-0 flex-1 truncate">{ehOcupado(e) ? (e.titulo === "Ocupado" ? "Bloqueado" : e.titulo) : e.titulo}</span>
      {sit === "agora" && <span className="rounded-full bg-emerald-600 px-2 py-0.5 text-[10px] font-bold text-white">agora</span>}
    </button>
  );
}
