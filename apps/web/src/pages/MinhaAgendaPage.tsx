/**
 * "Sua agenda" — a visão simples de quem atende (consultor, vendedor, Sucesso do Cliente); a liderança usa o multicalendário.
 * Uma tabela com busca: compromissos e datas importantes (da empresa e as próprias), em ordem.
 *  - ATRASADA (reunião que passou e ninguém registrou) fica no topo, em vermelho, até ser resolvida.
 *  - FEITA (realizada / faltou) e compromisso pequeno que já passou vão para "Anteriores".
 */
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { CalendarDays, Lock, Plus } from "lucide-react";
import { api } from "@/lib/api";
import { useMe, visaoEquipe } from "@/lib/session";
import { CANAIS, diaDe, hora, type Evento } from "@/lib/agenda";
import { addDays, dayMonth, parseDate, todayISO } from "@/lib/format";
import { Button, Tabs } from "@/components/ui";
import { DetalheEvento, MarcarDialog, ehOcupado, type MarcarInicial } from "@/components/EventoDialogs";
import { BloquearDialog } from "@/components/agenda/BloquearDialog";
import { Tabela } from "@/components/Tabela";
import { DatasProximas } from "@/components/datas/DatasProximas";
import { DataDetalhe, NomeData } from "@/components/datas/IconeData";
import { datasQuery, fimDe, rotuloFalta, type DataImportante } from "@/lib/datas";
import { cn } from "@/lib/cn";

type Minha = { eventos: Evento[]; carteira: number; licoes: number; licoes_por_cliente: Record<string, number>; ultima_por_cliente: Record<string, string> };
interface Item { id: string; nome: string; dia: string; hora: string; e?: Evento; d?: DataImportante }
const canaisDe = (l: Item) => (l.e?.contrato_canais ?? []).map((c) => CANAIS.find((x) => x.value === c)?.label ?? c).join(", ");
type Aba = "proximas" | "hoje" | "semana" | "anteriores";

const PRINCIPAIS = new Set(["reuniao_cliente", "encontro_consultoria", "assessoria", "comercial", "growth", "fechamento"]);
export const ehPrincipal = (e: Evento) => PRINCIPAIS.has(e.tipo) && !ehOcupado(e);
const SEM3 = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
const curta = (dia: string) => `${SEM3[parseDate(dia).getDay()]}, ${dayMonth(dia)}`;

/** feita = registrada (realizada/faltou); atrasada = principal que passou do fim e continua "marcado" */
export function situacao(e: Evento, agora: string): "feita" | "faltou" | "atrasada" | "agora" | "agendada" | "passou" {
  if (e.status === "realizado") return "feita";
  if (e.status === "faltou") return "faltou";
  if (e.fim <= agora) return ehPrincipal(e) && e.origem !== "google_sync" ? "atrasada" : "passou";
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
  const n = { hoje: reunioes(grupos.hoje) };
  // numa lista só: o que falta registrar primeiro, depois compromissos e datas importantes em ordem
  const ateDatas = aba === "hoje" ? hoje : aba === "semana" ? ate7 : addDays(hoje, 60);
  const qDatas = useQuery(datasQuery(hoje, addDays(hoje, 60)));
  const [data, setData] = useState<DataImportante | null>(null);
  const deEvento = (e: Evento): Item => ({ id: e.id, e, nome: e.cliente_empresa || e.cliente_nome || e.titulo.replace(/^\[Place2u\]\s*/, ""), dia: diaDe(e.inicio), hora: hora(e.inicio) });
  const linhas: Item[] = aba === "anteriores" ? grupos.anteriores.map(deEvento) : [...grupos.atrasadas.map(deEvento),
    ...[...grupos[aba].map(deEvento), ...(qDatas.data?.datas ?? []).filter((d) => (d.relacao === "empresa" || d.relacao === "eu") && fimDe(d) >= hoje && d.data <= ateDatas).map((d): Item => ({ id: `${d.id}-${d.data}`, d, nome: d.titulo, dia: d.data < hoje ? hoje : d.data, hora: d.hora ?? "" }))]
      .sort((a, b) => `${a.dia} ${a.hora}`.localeCompare(`${b.dia} ${b.hora}`))];
  const eu = me.data;

  return (
    <div className="page space-y-4 py-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold tracking-tight sm:text-[28px]">Sua agenda</h1>
        <div className="flex flex-wrap gap-2">
          {visaoEquipe(eu) && <Link to="/agenda/equipe" className="flex h-10 items-center gap-1.5 rounded-full border border-line px-4 text-sm font-semibold hover:shadow-card"><CalendarDays className="h-4 w-4" />Multicalendário</Link>}
          {eu?.especialistaId && <Button variant="outline" onClick={() => setBloquear(true)}><Lock className="h-4 w-4" />Bloquear horário</Button>}
          {eu?.especialistaId && <Button onClick={() => setMarcar({ especialista_id: eu.especialistaId!, dia: hoje })}><Plus className="h-4 w-4" />Nova reunião</Button>}
        </div>
      </div>

      <DatasProximas />

      <Tabs<Aba> value={aba} onChange={setAba} items={[
        { value: "proximas", label: "Próximas", count: grupos.atrasadas.length || undefined },
        { value: "hoje", label: "Hoje", count: n.hoje },
        { value: "semana", label: "7 dias" },
        { value: "anteriores", label: "Anteriores" },
      ]} />

      <Tabela key={aba} nome="Compromissos" itens={q.data && linhas} chave={(l) => l.id} texto={(l) => `${l.nome} ${l.d ? "data importante" : l.e!.titulo} ${canaisDe(l)}`} placeholder="Buscar cliente ou compromisso" erro={q.error} tentar={() => q.refetch()} vazio={aba === "anteriores" ? "Nada registrado ainda." : "Nada marcado por aqui."}
        aoAbrir={(l) => (l.d ? setData(l.d) : setAberto(l.e!))} apagado={(l) => !!l.e && grupos.sit.get(l.e.id) === "passou"}
        colunas={[
          { t: "Compromisso", v: (l) => (l.d ? <NomeData d={l.d} /> : l.nome), ord: (l) => l.nome },
          { t: "Quando", v: (l) => <><span className="whitespace-nowrap">{curta(l.dia)}</span>{l.hora && <span className="block text-ink-muted sm:ml-2 sm:inline">{l.hora}</span>}</>, ord: (l) => `${l.dia} ${l.hora}`, className: "tabular-nums" },
          { t: "Última reunião", v: (l) => { const u = l.e?.cliente_id ? q.data!.ultima_por_cliente[l.e.cliente_id] : null; return u ? curta(diaDe(u)) : "—"; }, a: "lg" },
          { t: "Canal", v: (l) => canaisDe(l) || "—", ord: canaisDe, a: "md" },
          { t: "Situação", v: (l) => (l.d ? rotuloFalta(l.d, hoje) : <span className={cn(grupos.sit.get(l.e!.id) === "atrasada" && "font-semibold text-coral-700", grupos.sit.get(l.e!.id) === "agora" && "font-semibold")}>{SITUACAO[grupos.sit.get(l.e!.id)!]}</span>), a: "sm" },
        ]} />
      <DataDetalhe d={data} onClose={() => setData(null)} />

      <DetalheEvento e={aberto} onClose={() => { setAberto(null); q.refetch(); }} />
      {eu?.especialistaId && <MarcarDialog aberto={!!marcar} inicial={marcar ?? {}} especialistas={[{ id: eu.especialistaId, nome: eu.nome, funcao: "consultor" }]} onClose={() => { setMarcar(null); q.refetch(); }} />}
      {eu?.especialistaId && <BloquearDialog aberto={bloquear} especialistaId={eu.especialistaId} diaInicial={hoje} onClose={() => { setBloquear(false); q.refetch(); }} />}
    </div>
  );
}

const SITUACAO: Record<string, string> = { agendada: "marcada", agora: "agora", atrasada: "registrar", feita: "realizada", faltou: "faltou", passou: "passou" };
