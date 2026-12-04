/**
 * Hoje (como o "Hoje" do painel do Airbnb): tudo que acontece no dia sem precisar do multicalendário.
 * Resumo em números → abas (Agora · Próximas · Já aconteceram · Sem confirmação · Amanhã) → cartões.
 * Filtros numa linha só: equipe inteira, consultores, especialistas, gestão, cada squad (canal) e uma pessoa.
 */
import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ChevronDown, ChevronRight, Sparkles, Video } from "lucide-react";
import { api } from "@/lib/api";
import { useMe } from "@/lib/session";
import { CANAIS, CATEGORIAS, categoriaDe, corDe, diaDe, hora, type Agenda, type Canal, type Evento } from "@/lib/agenda";
import { MESES_LONGOS, addDays, parseDate, todayISO } from "@/lib/format";
import { Avatar, Badge, LoadError, Menu, MenuContent, MenuItem, MenuLabel, MenuSeparator, MenuTrigger, Spinner } from "@/components/ui";
import { DetalheEvento, ehOcupado } from "@/components/EventoDialogs";
import { cn } from "@/lib/cn";

const SEM = ["domingo", "segunda-feira", "terça-feira", "quarta-feira", "quinta-feira", "sexta-feira", "sábado"];
type Aba = "agora" | "proximas" | "feitas" | "sem_confirmacao" | "amanha";
type Grupo = "todos" | "consultor" | "especialista" | "gestao" | `canal:${Canal}` | `pessoa:${string}`;

export default function HojePage() {
  const me = useMe();
  const today = todayISO();
  const q = useQuery({ queryKey: ["hoje", today], queryFn: () => api.get<Agenda>(`/api/agenda?de=${today}&dias=2`), refetchInterval: 60_000 });
  const [aba, setAba] = useState<Aba>("agora");
  const [grupo, setGrupo] = useState<Grupo>("todos");
  const [aberto, setAberto] = useState<Evento | null>(null);
  const agora = new Date().toISOString();
  const pessoas = q.data?.especialistas ?? [];
  const porId = useMemo(() => new Map(pessoas.map((p) => [p.id, p])), [pessoas]);
  const pessoaPassa = (pid: string) => {
    const p = porId.get(pid); if (!p) return false;
    if (grupo === "todos") return true;
    if (grupo === "consultor" || grupo === "especialista") return p.funcao === grupo;
    if (grupo === "gestao") return !!p.gestor;
    if (grupo.startsWith("canal:")) return (p.canais ?? []).includes(grupo.slice(6) as Canal);
    return pid === grupo.slice(7);
  };
  const eventos = useMemo(() => (q.data?.eventos ?? []).filter((e) => !ehOcupado(e) && [e.especialista_id, ...(e.participantes ?? [])].some(pessoaPassa)).sort((a, b) => a.inicio.localeCompare(b.inicio)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [q.data, grupo, porId]);
  const hoje = eventos.filter((e) => diaDe(e.inicio) === today);
  const listas: Record<Aba, Evento[]> = {
    agora: hoje.filter((e) => e.inicio <= agora && e.fim > agora && e.status === "marcado"),
    proximas: hoje.filter((e) => e.inicio > agora && e.status === "marcado"),
    feitas: hoje.filter((e) => e.fim <= agora || e.status !== "marcado"),
    sem_confirmacao: eventos.filter((e) => e.cliente_id && e.confirmacao === "pendente" && e.status === "marcado"),
    amanha: eventos.filter((e) => diaDe(e.inicio) === addDays(today, 1)),
  };
  // abre na primeira aba com conteúdo (de madrugada "Agora" está vazia)
  const [abaAuto, setAbaAuto] = useState(false);
  useEffect(() => { if (q.data && !abaAuto) { setAbaAuto(true); if (!listas.agora.length) setAba(listas.proximas.length ? "proximas" : listas.amanha.length ? "amanha" : "feitas"); } }, [q.data]); // eslint-disable-line react-hooks/exhaustive-deps
  const dt = parseDate(today);
  const saudacao = new Date().getHours() < 12 ? "Bom dia" : new Date().getHours() < 18 ? "Boa tarde" : "Boa noite";
  const ABAS: { k: Aba; label: string }[] = [{ k: "agora", label: "Agora" }, { k: "proximas", label: "Próximas" }, { k: "feitas", label: "Já aconteceram" }, { k: "sem_confirmacao", label: "Sem confirmação" }, { k: "amanha", label: "Amanhã" }];
  const GRUPOS: { k: Grupo; label: string }[] = [{ k: "todos", label: "Equipe inteira" }, { k: "consultor", label: "Consultores" }, { k: "especialista", label: "Especialistas" }, { k: "gestao", label: "Gestão" }, ...CANAIS.filter((c) => pessoas.some((p) => (p.canais ?? []).includes(c.value))).map((c) => ({ k: `canal:${c.value}` as Grupo, label: `Squad ${c.label}` }))];
  return (
    <div className="page py-6">
      <p className="text-sm text-ink-muted first-letter:uppercase">{SEM[dt.getDay()]}, {dt.getDate()} de {MESES_LONGOS[dt.getMonth()]}</p>
      <h1 className="mt-0.5 text-2xl font-bold tracking-tight sm:text-[28px]">{saudacao}, {me.data?.nome.split(" ")[0]}.</h1>
      {q.error ? <div className="mt-6"><LoadError error={q.error} retry={() => q.refetch()} /></div> : !q.data ? <div className="mt-10"><Spinner /></div> : (
        <>
          <div className="mt-8 flex items-end justify-between gap-3">
            <div>
              <h2 className="text-xl font-semibold tracking-tight">Seus compromissos</h2>
              <p className="text-sm text-ink-muted">{hoje.length ? `${hoje.length} hoje${listas.sem_confirmacao.length ? ` · ${listas.sem_confirmacao.length} sem confirmação do cliente` : ""}` : "Nada marcado para hoje."}</p>
            </div>
            <Menu>
              <MenuTrigger className="flex items-center gap-1.5 rounded-full border border-line px-3.5 py-2 text-sm font-semibold hover:shadow-card">{GRUPOS.find((g) => g.k === grupo)?.label ?? pessoas.find((p) => `pessoa:${p.id}` === grupo)?.nome ?? "Equipe inteira"}<ChevronDown className="h-4 w-4 text-ink-muted" /></MenuTrigger>
              <MenuContent className="max-h-[70dvh] w-64 overflow-y-auto">
                {GRUPOS.map((g) => <MenuItem key={g.k} onSelect={() => setGrupo(g.k)}>{g.label}</MenuItem>)}
                <MenuSeparator />
                <MenuLabel>Uma pessoa</MenuLabel>
                {pessoas.map((p) => <MenuItem key={p.id} onSelect={() => setGrupo(`pessoa:${p.id}`)}>{p.nome}</MenuItem>)}
              </MenuContent>
            </Menu>
          </div>
          {/* abas como no Hoje do Airbnb */}
          <div className="mt-4 flex gap-6 overflow-x-auto border-b border-line text-sm font-semibold">
            {ABAS.map((a) => <button key={a.k} type="button" onClick={() => setAba(a.k)} className={cn("-mb-px flex items-center gap-1.5 border-b-2 pb-3 pt-1", aba === a.k ? "border-ink text-ink" : "border-transparent text-ink-muted hover:text-ink")}>{a.label}<span className={cn("rounded-full px-1.5 text-[11px]", aba === a.k ? "bg-ink text-white" : "bg-canvas text-ink-muted")}>{listas[a.k].length}</span></button>)}
          </div>
          {/* cartões */}
          {!listas[aba].length ? (
            <div className="mt-10 flex flex-col items-center text-center text-ink-muted"><p className="font-semibold text-ink">{aba === "agora" ? "Ninguém em reunião agora." : aba === "proximas" ? "Nada mais marcado para hoje." : aba === "sem_confirmacao" ? "Tudo confirmado." : "Nada por aqui."}</p><Link to="/agenda" className="mt-2 text-sm underline">Abrir o multicalendário</Link></div>
          ) : (
            <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {listas[aba].map((e) => {
                const dono = porId.get(e.especialista_id); const parts = (e.participantes ?? []).map((id) => porId.get(id)).filter(Boolean);
                const cor = corDe(e), cat = CATEGORIAS.find((c) => c.value === categoriaDe(e));
                const emAndamento = e.inicio <= agora && e.fim > agora && e.status === "marcado";
                return (
                  <button key={e.id} type="button" onClick={() => setAberto(e)} className="card flex flex-col gap-3 p-4 text-left transition hover:shadow-soft">
                    <div className="flex items-center justify-between gap-2">
                      <span className="flex items-center gap-2 text-sm font-semibold tabular-nums"><span className="h-2.5 w-2.5 rounded-full" style={{ background: cor }} />{hora(e.inicio)}–{hora(e.fim)}{diaDe(e.inicio) !== today && <span className="text-xs font-normal text-ink-muted">amanhã</span>}</span>
                      {emAndamento ? <Badge tone="bg-emerald-50 text-emerald-800 ring-emerald-200">em andamento</Badge> : e.status !== "marcado" ? <Badge>{e.status}</Badge> : e.cliente_id ? <Badge tone={e.confirmacao === "confirmado" ? "bg-emerald-50 text-emerald-800 ring-emerald-200" : "bg-amber-50 text-amber-800 ring-amber-200"}>{e.confirmacao === "confirmado" ? "confirmada" : "sem confirmação"}</Badge> : null}
                    </div>
                    <div>
                      <p className="font-semibold leading-tight">{e.cliente_empresa || e.cliente_nome || e.titulo.replace(/^\[Place2u\]\s*/, "")}</p>
                      <p className="text-xs text-ink-muted">{cat?.label}{e.cliente_nome && e.cliente_empresa ? ` · ${e.cliente_nome}` : ""}</p>
                    </div>
                    <div className="mt-auto flex items-center gap-2">
                      <div className="flex -space-x-2">{[dono, ...parts].filter(Boolean).slice(0, 4).map((p) => <Avatar key={p!.id} name={p!.nome} src={p!.foto_url} className="h-7 w-7 border-2 border-white text-[10px]" />)}</div>
                      <span className="truncate text-xs text-ink-muted">{[dono, ...parts].filter(Boolean).map((p) => p!.nome.split(" ")[0]).join(", ")}</span>
                      <span className="ml-auto flex items-center gap-1 text-ink-soft">{e.sala && <Video className="h-4 w-4" />}{e.tipo === "reuniao_cliente" && <Sparkles className="h-4 w-4" />}<ChevronRight className="h-4 w-4" /></span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </>
      )}
      <DetalheEvento e={aberto} onClose={() => setAberto(null)} />
    </div>
  );
}
