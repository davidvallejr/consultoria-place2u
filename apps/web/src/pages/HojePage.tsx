/**
 * Hoje (como o "Hoje" do painel do Airbnb): tudo que acontece no dia sem precisar do multicalendário.
 * Resumo em números → abas (Agora · Próximas · Já aconteceram · Sem confirmação · Amanhã) → cartões.
 * Filtros numa linha só: equipe inteira, consultores, especialistas, gestão, cada squad (canal) e uma pessoa.
 */
import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, ChevronDown, ChevronRight, Sparkles, Video } from "lucide-react";
import { api } from "@/lib/api";
import { useMe } from "@/lib/session";
import { CANAIS, CANAL_TONE, CATEGORIAS, categoriaDe, corDe, diaDe, hora, type Agenda, type Canal, type Evento } from "@/lib/agenda";
import { MESES_LONGOS, addDays, parseDate, todayISO } from "@/lib/format";
import { Avatar, Badge, LoadError, Menu, MenuContent, MenuItem, MenuLabel, MenuSeparator, MenuTrigger, Spinner } from "@/components/ui";
import { DetalheEvento, ehOcupado } from "@/components/EventoDialogs";
import { cn } from "@/lib/cn";
import { usePersonalizar } from "@/components/PersonalizarTela";
import { LembretePassos } from "@/components/LembretePassos";
import { PrimeiroAcesso } from "@/components/PrimeiroAcesso";
import { NovaReuniaoDialog } from "@/components/NovaReuniaoDialog";
import { useMarketplace } from "@/lib/consultoria";

const SEM = ["domingo", "segunda-feira", "terça-feira", "quarta-feira", "quinta-feira", "sexta-feira", "sábado"];
type Aba = "agora" | "proximas" | "feitas" | "sem_confirmacao" | "amanha";
type Grupo = "todos" | "consultor" | "especialista" | "gestao" | `canal:${Canal}` | `pessoa:${string}`;

export default function HojePage() {
  const me = useMe();
  const mkt = useMarketplace();
  const { ve, botao } = usePersonalizar("inicio", [{ id: "canais", label: "Canais (gestão)" }, { id: "numeros", label: "Números do dia" }, { id: "pendencias", label: "Pendências" }, { id: "compromissos", label: "Compromissos" }]);
  const today = todayISO();
  const q = useQuery({ queryKey: ["hoje", today], queryFn: () => api.get<Agenda>(`/api/agenda?de=${today}&dias=2`), refetchInterval: 60_000 });
  const [aba, setAba] = useState<Aba>("agora");
  const [grupo, setGrupo] = useState<Grupo>("todos");
  const [aberto, setAberto] = useState<Evento | null>(null);
  // pendências do dia (o que o assistente da agenda do Matheus apontava)
  const pend = useQuery({ queryKey: ["hoje", "pendencias"], enabled: me.data?.papel !== "marketing", refetchInterval: 60_000, queryFn: () => api.get<{ sem_transcricao: { id: string; titulo: string; inicio: string; empresa: string | null; cliente_nome: string }[]; sem_contato: { contrato_id: string; cliente_id: string; empresa: string | null; cliente_nome: string; consultor: string; ultima: string | null }[]; licao_atrasada: { id: string; titulo: string; prazo: string; cliente_id: string; empresa: string | null; cliente_nome: string }[]; diagnostico_velho: { contrato_id: string; cliente_id: string; empresa: string | null; cliente_nome: string; ultimo: string | null }[]; reuniao_perdendo?: { id: string; sala: string | null; titulo: string; empresa: string | null; cliente_nome: string | null; consultor: string; leitura_ao_vivo: { nota: number; leitura: string; riscos?: string[] } | null }[] }>("/api/hoje/pendencias") });
  const [verPend, setVerPend] = useState(false);
  const totalPend = pend.data ? pend.data.sem_transcricao.length + pend.data.sem_contato.length + pend.data.licao_atrasada.length + pend.data.diagnostico_velho.length + (pend.data.reuniao_perdendo?.length ?? 0) : 0;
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
  const [novaReuniao, setNovaReuniao] = useState(false);
  const saudacao = new Date().getHours() < 12 ? "Bom dia" : new Date().getHours() < 18 ? "Boa tarde" : "Boa noite";
  const ABAS: { k: Aba; label: string }[] = [{ k: "agora", label: "Agora" }, { k: "proximas", label: "Próximas" }, { k: "feitas", label: "Já aconteceram" }, { k: "sem_confirmacao", label: "Sem confirmação" }, { k: "amanha", label: "Amanhã" }];
  const GRUPOS: { k: Grupo; label: string }[] = [{ k: "todos", label: "Equipe inteira" }, { k: "consultor", label: "Consultores" }, { k: "especialista", label: "Especialistas" }, { k: "gestao", label: "Gestão" }, ...CANAIS.filter((c) => pessoas.some((p) => (p.canais ?? []).includes(c.value))).map((c) => ({ k: `canal:${c.value}` as Grupo, label: `Squad ${c.label}` }))];
  return (
    <div className="page py-6">
      {me.data?.isAdmin && <PrimeiroAcesso />}
      {me.data && !me.data.isAdmin && <LembretePassos me={me.data} />}
      <p className="text-sm text-ink-muted first-letter:uppercase">{SEM[dt.getDay()]}, {dt.getDate()} de {MESES_LONGOS[dt.getMonth()]}</p>
      <div className="float-right mt-1 flex items-center gap-2">{me.data?.lider && <button type="button" onClick={() => setNovaReuniao(true)} className="chip h-9 px-3 text-sm font-semibold"><Video className="h-4 w-4" />Nova reunião</button>}{botao}</div>
      <NovaReuniaoDialog aberto={novaReuniao} onClose={() => setNovaReuniao(false)} />
      <h1 className="mt-0.5 text-2xl font-bold tracking-tight sm:text-[28px]">{saudacao}, {me.data?.nome.split(" ")[0]}.</h1>
      {/* white label só para a equipe: o Início abre nos treinamentos de cada pessoa */}
      {me.data && !!me.data.usos?.length && !me.data.usos.includes("clientes") && (me.data.isAdmin || me.data.papel === "head") && <TreinamentosDaEquipe />}
      {q.error ? <div className="mt-6"><LoadError error={q.error} retry={() => q.refetch()} /></div> : !q.data ? <div className="mt-10"><Spinner /></div> : (
        <>
          {me.data?.isAdmin && mkt && ve("canais") && <CanaisResumo />}
          {/* números do dia, como os "stat" da agenda do Matheus */}
          {ve("numeros") && <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[[hoje.length, "reuniões hoje"], [listas.agora.length, "em andamento"], [listas.sem_confirmacao.length, "sem confirmação"], [totalPend, "pendências"]].map(([n, l]) => <div key={String(l)} className="card px-4 py-3"><b className="block text-[28px] font-bold leading-tight">{n}</b><small className="text-[13px] font-semibold text-ink-muted">{l}</small></div>)}
          </div>}
          {ve("compromissos") && <>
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
          {ve("pendencias") && totalPend > 0 && (
            <div className="mt-4 rounded-2xl border border-amber-900 bg-amber-950/50">
              <button type="button" onClick={() => setVerPend(!verPend)} className="flex w-full items-center gap-2 px-4 py-3 text-left text-sm font-semibold"><AlertTriangle className="h-4 w-4 text-amber-300" />{totalPend} pendência(s) que pedem sua atenção<ChevronDown className={cn("ml-auto h-4 w-4 text-ink-muted transition", verPend && "rotate-180")} /></button>
              {verPend && pend.data && (
                <div className="grid gap-3 px-4 pb-4 text-sm sm:grid-cols-2">
                  {(pend.data.reuniao_perdendo?.length ?? 0) > 0 && <div><p className="mb-1 text-xs font-semibold uppercase text-coral-700">🚨 Reunião esfriando agora</p><ul className="space-y-1 text-sm">{pend.data.reuniao_perdendo!.map((x) => <li key={x.id}><b>{x.empresa || x.cliente_nome || x.titulo}</b> com {x.consultor.split(" ")[0]} · termômetro {x.leitura_ao_vivo?.nota}/100{x.leitura_ao_vivo?.riscos?.[0] ? ` · ${x.leitura_ao_vivo.riscos[0]}` : ""} {x.sala && <Link to={`/sala/${x.sala}`} className="font-semibold text-brand-700 underline">entrar na sala</Link>}</li>)}</ul></div>}
                  {pend.data.sem_transcricao.length > 0 && <div><p className="mb-1 text-xs font-semibold uppercase text-ink-soft">📝 Reunião sem transcrição/plano</p><ul className="space-y-1">{pend.data.sem_transcricao.map((x) => <li key={x.id}><Link to={`/copiloto/${x.id}`} className="underline">{x.empresa || x.cliente_nome}</Link> <span className="text-ink-muted">· {new Date(x.inicio).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" })}</span></li>)}</ul></div>}
                  {pend.data.sem_contato.length > 0 && <div><p className="mb-1 text-xs font-semibold uppercase text-ink-soft">🗓️ Sem reunião há 10+ dias e nada marcado</p><ul className="space-y-1">{pend.data.sem_contato.slice(0, 8).map((x) => <li key={x.contrato_id}><Link to={`/clientes/${x.cliente_id}`} className="underline">{x.empresa || x.cliente_nome}</Link> <span className="text-ink-muted">· {x.consultor.split(" ")[0]}{x.ultima ? ` · última ${new Date(x.ultima).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" })}` : " · nunca"}</span></li>)}{pend.data.sem_contato.length > 8 && <li className="text-ink-muted">+{pend.data.sem_contato.length - 8}</li>}</ul></div>}
                  {pend.data.licao_atrasada.length > 0 && <div><p className="mb-1 text-xs font-semibold uppercase text-ink-soft">⚠ Lição de casa do cliente atrasada</p><ul className="space-y-1">{pend.data.licao_atrasada.slice(0, 8).map((x) => <li key={x.id}><Link to={`/clientes/${x.cliente_id}`} className="underline">{x.empresa || x.cliente_nome}</Link> <span className="text-ink-muted">· {x.titulo}</span></li>)}</ul></div>}
                  {pend.data.diagnostico_velho.length > 0 && <div><p className="mb-1 text-xs font-semibold uppercase text-ink-soft">📈 Sem diagnóstico há 30+ dias</p><ul className="space-y-1">{pend.data.diagnostico_velho.slice(0, 8).map((x) => <li key={x.contrato_id}><Link to={`/clientes/${x.cliente_id}`} className="underline">{x.empresa || x.cliente_nome}</Link></li>)}{pend.data.diagnostico_velho.length > 8 && <li className="text-ink-muted">+{pend.data.diagnostico_velho.length - 8}</li>}</ul></div>}
                </div>
              )}
            </div>
          )}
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
                      {emAndamento ? (e.leitura_ao_vivo ? <Badge tone={e.leitura_ao_vivo.leitura === "perdendo" ? "bg-coral-950 text-coral-700 ring-coral-900" : e.leitura_ao_vivo.leitura === "vendendo" ? "bg-emerald-950/50 text-emerald-300 ring-emerald-900" : "bg-amber-950/50 text-amber-300 ring-amber-900"}>🌡 {e.leitura_ao_vivo.nota} · {e.leitura_ao_vivo.leitura}</Badge> : <Badge tone="bg-emerald-950/50 text-emerald-300 ring-emerald-900">em andamento</Badge>) : e.status !== "marcado" ? <Badge>{e.status}</Badge> : e.cliente_id ? <Badge tone={e.confirmacao === "confirmado" ? "bg-emerald-950/50 text-emerald-300 ring-emerald-900" : "bg-amber-950/50 text-amber-300 ring-amber-900"}>{e.confirmacao === "confirmado" ? "confirmada" : "sem confirmação"}</Badge> : null}
                    </div>
                    <div>
                      <p className="font-semibold leading-tight">{e.cliente_empresa || e.cliente_nome || e.titulo.replace(/^\[Place2u\]\s*/, "")}</p>
                      <p className="flex flex-wrap items-center gap-1 text-xs text-ink-muted">{cat?.label}{e.cliente_nome && e.cliente_empresa ? ` · ${e.cliente_nome}` : ""}{(e.contrato_canais ?? []).map((c) => <Badge key={c} tone={CANAL_TONE[c as Canal]} className="ml-1">{CANAIS.find((x) => x.value === c)?.label ?? c}</Badge>)}</p>
                    </div>
                    <div className="mt-auto flex items-center gap-2">
                      <div className="flex -space-x-2">{[dono, ...parts].filter(Boolean).slice(0, 4).map((p) => <Avatar key={p!.id} name={p!.nome} src={p!.foto_url} className="h-7 w-7 border-2 border-surface text-[10px]" />)}</div>
                      <span className="truncate text-xs text-ink-muted">{[dono, ...parts].filter(Boolean).map((p) => p!.nome.split(" ")[0]).join(", ")}</span>
                      <span className="ml-auto flex items-center gap-1 text-ink-soft">{e.sala && <Video className="h-4 w-4" />}{e.tipo === "reuniao_cliente" && <Sparkles className="h-4 w-4" />}<ChevronRight className="h-4 w-4" /></span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
          </>}
        </>
      )}
      <DetalheEvento e={aberto} onClose={() => setAberto(null)} />
    </div>
  );
}

/** Canais (como o Início do app.place2u.com.br): clientes e consultores por canal, capacidade operacional por tipo. */
function CanaisResumo() {
  const q = useQuery({ queryKey: ["hoje", "canais"], staleTime: 300_000, queryFn: () => api.get<{ items: { canal: Canal; clientes: number; consultores: number; assessoria: number; consultoria: number; capacidade: number }[]; clientes: number; sem_contrato: number }>("/api/hoje/canais") });
  if (!q.data?.items.length) return null;
  const NOME: Record<string, string> = { ML: "Mercado Livre", SHO: "Shopee", AMZ: "Amazon", TTK: "TikTok", Legacy: "Legacy" };
  return (
    <section className="mt-6">
      <div className="mb-2 flex items-baseline justify-between"><h2 className="text-lg font-bold tracking-tight">Canais</h2><span className="text-xs text-ink-muted">{q.data.clientes} clientes · {q.data.sem_contrato} sem contrato ativo · capacidade por assessoria e consultoria</span></div>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {q.data.items.map((c) => { const usado = c.assessoria + c.consultoria, cap = c.capacidade || 0; return (
          <Link key={c.canal} to={`/contratos`} className="card p-4 transition hover:border-ink-soft">
            <div className="flex items-center gap-3"><span className={cn("inline-flex h-9 w-9 items-center justify-center rounded-xl text-xs font-bold ring-1", CANAL_TONE[c.canal] ?? "bg-surface text-ink")}>{c.canal}</span><div><div className="font-semibold">{NOME[c.canal] ?? c.canal}</div><div className="text-xs text-ink-muted">{c.clientes} cliente(s) · {c.consultores} consultor(es)</div></div></div>
            <div className="mt-3 text-xs">
              <div className="flex justify-between text-ink-muted"><span>Capacidade operacional</span><b className="text-ink">{usado}{cap ? `/${cap}` : ""}</b></div>
              <div className="mt-1 flex h-1.5 overflow-hidden rounded-full bg-canvas">{([[c.assessoria, "#ea580c"], [c.consultoria, "#22b3cf"]] as const).map(([v, cor], i) => <div key={i} className="h-full" style={{ width: `${cap ? Math.min(100, (100 * v) / cap) : usado ? (100 * v) / usado : 0}%`, background: cor }} />)}</div>
              <div className="mt-1.5 flex gap-3 text-ink-muted"><span><span className="mr-1 inline-block h-2 w-2 rounded-full bg-[#ea580c]" />Assessoria <b className="text-ink">{c.assessoria}</b></span><span><span className="mr-1 inline-block h-2 w-2 rounded-full bg-[#22b3cf]" />Consultoria <b className="text-ink">{c.consultoria}</b></span>{cap > 0 && <span className="ml-auto text-ink-soft">{Math.max(0, cap - usado)} vaga(s)</span>}</div>
            </div>
            {cap > 0 && <p className="mt-2 text-[11px] text-ink-soft">capacidade = soma das carteiras dos consultores que atendem o canal</p>}
          </Link>
        ); })}
      </div>
    </section>
  );
}

interface PessoaTreino { id: string; nome: string; cargo: string | null; aulas_feitas: number; ultimo_acesso: string | null; trilhas?: { total: number; concluidas: number; atrasadas: number; status: string } }
const TOM_TRILHA: Record<string, string> = { concluido: "bg-emerald-950/50 text-emerald-300 ring-emerald-900", atrasado: "bg-coral-950 text-coral-700 ring-coral-900", em_dia: "bg-amber-950/50 text-amber-300 ring-amber-900" };
function TreinamentosDaEquipe() {
  const q = useQuery({ queryKey: ["aprender-equipe"], queryFn: () => api.get<{ pessoas: PessoaTreino[] }>("/api/aprender/equipe") });
  const ps = q.data?.pessoas ?? [];
  const n = (s: string) => ps.filter((p) => p.trilhas?.status === s).length;
  return (
    <section className="mt-6">
      <div className="mb-2 flex items-baseline justify-between"><h2 className="text-lg font-semibold">Treinamentos da equipe</h2><Link to="/aprender" className="text-sm font-semibold text-brand-700 underline">Ver tudo</Link></div>
      {q.error ? <LoadError error={q.error} retry={() => q.refetch()} /> : !q.data ? <Spinner /> : <>
        <div className="grid grid-cols-3 gap-3">{[[n("em_dia"), "em dia"], [n("atrasado"), "atrasados"], [n("concluido"), "concluíram"]].map(([v, l]) => <div key={String(l)} className="card px-4 py-3"><b className="block text-[28px] font-bold leading-tight">{v}</b><small className="text-[13px] font-semibold text-ink-muted">{l}</small></div>)}</div>
        <ul className="card mt-3 divide-y divide-line">{ps.length ? ps.map((p) => (
          <li key={p.id} className="flex items-center gap-3 px-4 py-2.5 text-sm">
            <span className="min-w-0 flex-1 truncate font-medium">{p.nome}{p.cargo && <span className="text-ink-muted"> · {p.cargo}</span>}</span>
            <span className="text-ink-muted">{p.aulas_feitas} aula(s)</span>
            {p.trilhas?.total ? <Badge tone={TOM_TRILHA[p.trilhas.status]}>{p.trilhas.concluidas}/{p.trilhas.total} trilhas{p.trilhas.atrasadas ? ` · ${p.trilhas.atrasadas} atrasada(s)` : ""}</Badge> : null}
          </li>)) : <li className="px-4 py-3 text-sm text-ink-muted">Cadastre a equipe em Pessoas para acompanhar os treinamentos.</li>}</ul>
      </>}
    </section>
  );
}
