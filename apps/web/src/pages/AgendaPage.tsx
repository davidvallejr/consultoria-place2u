/**
 * Multicalendário (base do CalendarPage do Litoral Reservas v2): pessoas da equipe nas linhas.
 *  - Visão DIA: colunas são as horas 07:00–20:00; cada compromisso é um bloco na posição do horário (dá para ver quem
 *    está livre e quem está ocupado em cada hora). Filtro "livre às HH:mm" destaca/esconde quem já tem compromisso.
 *  - Visões SEMANA (7 dias cabem na tela) e MÊS (rolagem infinita): colunas são dias, chips empilhados por compromisso.
 *  - Barra: período · Hoje · Marcar (menu) · Exibir. Cada um abre o próximo nível (pessoas, squad/canal, função,
 *    horário, dias da semana, tipos, disponibilidade). Título com ‹ › navega.
 *  - Clique no bloco/chip → painel lateral; clique no vazio → "Marcar" com as horas livres do motor de slots.
 */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useQueries, useQuery } from "@tanstack/react-query";
import { ChevronDown, ChevronLeft, ChevronRight, LayoutGrid, Plus, Search, SlidersHorizontal } from "lucide-react";
import { agendaDeTodos, useMe } from "@/lib/session";
import { AZUL, CANAIS, CATEGORIAS, LARANJA, agendaQuery, categoriaDe, corDe, diaDe, diasNoMes, hora, mesDe, mesesEntorno, somaMes, type Agenda, type Canal, type Categoria, type ContratoBarra, type Evento } from "@/lib/agenda";
import { MESES_LONGOS, addDays, diffDays, parseDate, plural, todayISO } from "@/lib/format";
import { Avatar, Button, Dialog, Input, LoadError, Menu, MenuContent, MenuItem, MenuTrigger, Popover, PopoverContent, PopoverTrigger, Spinner } from "@/components/ui";
import { Chip, DetalheEvento, MarcarDialog, ehOcupado, semEco, type MarcarInicial } from "@/components/EventoDialogs";
import { NovaReuniaoDialog } from "@/components/NovaReuniaoDialog";
import { cn } from "@/lib/cn";
import { permissoes } from "@place2u/domain";
import { useMarketplace } from "@/lib/consultoria";
import { BloquearDialog } from "@/components/agenda/BloquearDialog";
import { AgendasDoTimeDialog } from "@/components/agenda/AgendasDoTimeDialog";
import { CanceladasDialog } from "@/components/agenda/CanceladasDialog";
import { MarcarConsultoriaDialog } from "@/components/agenda/MarcarConsultoriaDialog";
import { ChipData } from "@/components/datas/IconeData";
import { AvisoPrevio, FaixaAvisos, ateComAvisos, avisosDe } from "@/components/datas/AvisosPrevios";
import { FaixaDatas, Marca } from "@/components/datas/FaixaDatas";
import { DataDialog } from "@/components/datas/DatasDialogs";
import { cobre, daPessoa, datasQuery, type DataImportante } from "@/lib/datas";

const WD = ["D", "S", "T", "Q", "Q", "S", "S"];
const SEM_LONGO = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];
const MAX_MESES = 24;
const OCULTOS = "agenda-especialistas-ocultos";
const H0 = 7, H1 = 21; // visão dia: colunas 07:00 … 20:00
type Visao = "dia" | "semana" | "mes";

/** Tamanho adaptável: quanto menos pessoas visíveis, maior a linha e mais chips cabem. */
function medidas(n: number, celular: boolean) {
  // foto grande como na coluna da pessoa do fork: 56 / 44 / 36 px
  const t = n <= 3 ? { linha: 118, foto: "h-14 w-14 text-lg", col: 240, nome: "text-[15px]", sub: "text-sm", chips: 4 } : n <= 6 ? { linha: 96, foto: "h-11 w-11 text-sm", col: 220, nome: "text-sm", sub: "text-xs", chips: 3 } : { linha: 78, foto: "h-9 w-9 text-xs", col: 200, nome: "text-[13px]", sub: "text-[11px]", chips: 2 };
  return celular ? { ...t, col: 72, foto: "", nome: "text-[11px]" } : t;
}
/** Pessoas escondidas (as novas aparecem sozinhas), lembradas no navegador. */
function useOcultos(): [Set<string>, (s: Set<string>) => void] {
  const [s, setS] = useState<Set<string>>(() => { try { return new Set(JSON.parse(localStorage.getItem(OCULTOS) ?? "[]")); } catch { return new Set(); } });
  return [s, (n) => { localStorage.setItem(OCULTOS, JSON.stringify([...n])); setS(new Set(n)); }];
}
/** Faixas (lanes) para contratos que se sobrepõem na mesma pessoa (do CalendarPage do fork). */
function faixas(cs: ContratoBarra[]): Map<string, number> {
  const out = new Map<string, number>(); const fim: string[] = [];
  for (const c of [...cs].sort((a, b) => a.inicio.localeCompare(b.inicio))) {
    let k = fim.findIndex((f) => f < c.inicio);
    if (k < 0) { k = fim.length; fim.push(c.fim); } else fim[k] = c.fim;
    out.set(c.id, k);
  }
  return out;
}
const MAX_FAIXAS = 3, ALTO_BARRA = 18; // ponytail: até 3 faixas de contrato por linha; o resto vira "+N contratos"
const minSP = (iso: string) => { const [h, m] = hora(iso).split(":").map(Number); return h * 60 + m; };

export default function AgendaPage() {
  const mkt = useMarketplace(); // canais (squads) são de marketplace
  const me = useMe();
  const [sp, setSp] = useSearchParams();
  const today = todayISO();
  const [celular, setCelular] = useState(() => window.innerWidth < 640);
  const [largura, setLargura] = useState(() => window.innerWidth);
  useEffect(() => { const f = () => { setCelular(window.innerWidth < 640); setLargura(window.innerWidth); }; window.addEventListener("resize", f); return () => window.removeEventListener("resize", f); }, []);

  // ── visão, dia selecionado e filtros
  const [visao, setVisaoRaw] = useState<Visao>(() => (localStorage.getItem("agenda-visao") as Visao) || "dia");
  const setVisao = (v: Visao) => { localStorage.setItem("agenda-visao", v); setVisaoRaw(v); };
  const alvoInicial = sp.get("de") ?? today;
  const [dia, setDia] = useState(alvoInicial);
  const [ocultos, setOcultos] = useOcultos();
  const [funcao, setFuncao] = useState<"" | "consultor" | "especialista">("");
  const [canais, setCanais] = useState<Set<Canal>>(new Set());
  const [tipos, setTipos] = useState<Set<Categoria>>(new Set());
  const [horario, setHorario] = useState<{ de: string; ate: string }>({ de: "", ate: "" });
  const [diasSemana, setDiasSemana] = useState<Set<number>>(new Set());
  const [busca, setBusca] = useState("");
  const [livreAs, setLivreAs] = useState("");       // "14:00" → marca quem está livre/ocupado nesse horário do dia escolhido
  const [soLivres, setSoLivres] = useState(false);
  const [soGravam, setSoGravam] = useState(false);
  const [google, setGoogle] = useState<"" | "sim" | "nao">(""); // agenda do Google conectada (tem e-mail e o Google respondeu) ou não // só quem tem horário de gravação (o marketing usa para marcar gravação)
  const [mostrarContratos, setMostrarContratosRaw] = useState(() => localStorage.getItem("agenda-contratos") !== "0");
  const setMostrarContratos = (v: boolean) => { localStorage.setItem("agenda-contratos", v ? "1" : "0"); setMostrarContratosRaw(v); };
  const [contrato, setContrato] = useState<ContratoBarra | null>(null);
  const [listaContratos, setListaContratos] = useState<string | null>(null); // id da pessoa

  // ── meses carregados (um por chamada; a visão dia usa os mesmos dados)
  const [meses, setMeses] = useState<string[]>(() => mesesEntorno(alvoInicial));
  const inicio = meses[0];
  const totalDias = useMemo(() => meses.reduce((s, m) => s + diasNoMes(m), 0), [meses]);
  const days = useMemo(() => Array.from({ length: totalDias }, (_, i) => addDays(inicio, i)), [inicio, totalDias]);
  const fim = addDays(inicio, totalDias);
  useEffect(() => { if (!meses.includes(mesDe(dia))) setMeses(mesesEntorno(dia)); }, [dia]); // eslint-disable-line react-hooks/exhaustive-deps
  const cal = useQueries({ queries: meses.map((m) => agendaQuery(m)) });
  const primeiro = cal.find((x) => x.data)?.data;
  const erro = cal.find((x) => x.error)?.error;
  const semGoogle = [...new Set(cal.flatMap((x) => x.data?.sem_google ?? []))];
  const conectada = useCallback((p: { email_google: string | null; nome: string }) => !!p.email_google && !semGoogle.includes(p.nome), [semGoogle.join("|")]); // eslint-disable-line react-hooks/exhaustive-deps
  const carregando = cal.some((x) => x.isFetching);
  const dados = useMemo(() => {
    const prontos = cal.map((x) => x.data).filter(Boolean) as Agenda[];
    return { especialistas: primeiro?.especialistas ?? [], eventos: [...new Map(prontos.flatMap((d) => d.eventos).map((x) => [x.id, x])).values()], contratos: [...new Map(prontos.flatMap((d) => d.contratos ?? []).map((x) => [x.id, x])).values()] };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cal.map((x) => x.dataUpdatedAt).join(",")]);

  // ── pessoas visíveis e compromissos filtrados
  const eventosFiltrados = useMemo(() => dados.eventos.filter((e) => {
    if (tipos.size && !tipos.has(categoriaDe(e))) return false;
    const hh = hora(e.inicio);
    if (horario.de && hh < horario.de) return false;
    if (horario.ate && hh >= horario.ate) return false;
    if (diasSemana.size && !diasSemana.has(new Date(`${diaDe(e.inicio)}T12:00:00Z`).getUTCDay())) return false;
    return true;
  }), [dados.eventos, tipos, horario, diasSemana]);
  const contratosDe = useMemo(() => { const m = new Map<string, ContratoBarra[]>(); for (const k of dados.contratos) m.set(k.especialista_id, [...(m.get(k.especialista_id) ?? []), k]); return m; }, [dados.contratos]);
  const porCelula = useMemo(() => {
    const m = new Map<string, Evento[]>();
    for (const e of eventosFiltrados) for (const pid of [e.especialista_id, ...(e.participantes ?? [])]) { const k = `${pid}|${diaDe(e.inicio)}`; m.set(k, [...(m.get(k) ?? []), e]); }
    for (const l of m.values()) l.sort((a, b) => a.inicio.localeCompare(b.inicio));
    return m;
  }, [eventosFiltrados]);
  /** ocupado(a) no dia escolhido às `livreAs`? (qualquer compromisso marcado, inclusive pessoal/Google) */
  const ocupadoAs = useCallback((pid: string) => {
    if (!livreAs) return null;
    const [h, m] = livreAs.split(":").map(Number); const t = h * 60 + m;
    return (porCelula.get(`${pid}|${dia}`) ?? []).some((e) => e.status === "marcado" && minSP(e.inicio) <= t && minSP(e.fim) > t);
  }, [porCelula, dia, livreAs]);
  const pessoas = useMemo(() => dados.especialistas.filter((p) => !ocultos.has(p.id) && (!funcao || p.funcao === funcao) && (!soGravam || p.pode_gravar) && (!google || (google === "sim") === conectada(p)) && (!canais.size || (p.canais ?? []).some((c) => canais.has(c))) && (!soLivres || !livreAs || !ocupadoAs(p.id))
    && (!busca || p.nome.toLowerCase().includes(busca.toLowerCase()))),
    [dados.especialistas, ocultos, funcao, soGravam, google, conectada, canais, soLivres, livreAs, ocupadoAs, busca]);
  const M = medidas(pessoas.length, celular);
  const colW = M.col;
  const cellW = visao === "semana" ? Math.max(celular ? 44 : 96, Math.floor((largura - colW - 8) / 7)) : celular ? 104 : 128;
  const hw = Math.max(celular ? 40 : 56, Math.floor((largura - colW - 8) / (H1 - H0))); // largura de 1 h na visão dia

  // ── datas importantes: as da empresa numa faixa no alto; as da equipe e as pessoais na linha de cada pessoa
  const [mostrarDatas, setMostrarDatasRaw] = useState(() => localStorage.getItem("agenda-datas") !== "0");
  const setMostrarDatas = (v: boolean) => { localStorage.setItem("agenda-datas", v ? "1" : "0"); setMostrarDatasRaw(v); };
  const [novaData, setNovaData] = useState(false);
  const [agendasTime, setAgendasTime] = useState(false);
  const [canceladas, setCanceladas] = useState(false);
  const qDatas = useQuery({ ...datasQuery(inicio, ateComAvisos(addDays(fim, -1))), enabled: mostrarDatas });
  const { datasEmpresa, datasDe, avisos } = useMemo(() => {
    const ds = mostrarDatas ? qDatas.data?.datas ?? [] : [], empresa = ds.filter((d) => d.alcance === "empresa"), m = new Map<string, DataImportante[]>();
    for (const d of ds) if (d.alcance !== "empresa") for (const pid of new Set([d.dono_id, ...d.pessoas.map((p) => p.id)])) if (pid && daPessoa(d, pid)) m.set(pid, [...(m.get(pid) ?? []), d]);
    return { datasEmpresa: empresa, avisos: avisosDe(empresa, inicio, addDays(fim, -1)), datasDe: (pid: string, dd: string) => (m.get(pid) ?? []).filter((d) => cobre(d, dd)) };
  }, [qDatas.data, mostrarDatas, inicio, fim]);


  // ── painel lateral, lista do dia e "Marcar"
  const [aberto, setAberto] = useState<Evento | null>(null);
  const [lista, setLista] = useState<{ eid: string; d: string } | null>(null);
  const [marcar, setMarcar] = useState<MarcarInicial | null>(null);
  const [bloquear, setBloquear] = useState(false), [consultoria, setConsultoria] = useState(false);
  const podeMarcar = !!me.data;
  const [novaReuniao, setNovaReuniao] = useState(false);

  // ── rolagem (semana/mês): infinita nos dois sentidos, ir para a data, arrastar com o mouse
  const scroller = useRef<HTMLDivElement>(null);
  const ajuste = useRef(0), crescendo = useRef(false);
  const irPara = useRef<string | null>(alvoInicial);
  const [mesVisivel, setMesVisivel] = useState(mesDe(alvoInicial));
  const posicionar = useCallback((d: string, suave = false) => { const el = scroller.current; if (el) el.scrollTo({ left: Math.max(0, (diffDays(inicio, d) - (celular ? 0 : 1)) * cellW), behavior: suave ? "smooth" : "auto" }); }, [inicio, cellW, celular]);
  useLayoutEffect(() => {
    const el = scroller.current; if (!el) return;
    if (ajuste.current) { el.scrollLeft += ajuste.current; ajuste.current = 0; }
    crescendo.current = false;
    if (irPara.current && irPara.current >= inicio && irPara.current < fim) { posicionar(irPara.current); irPara.current = null; }
  });
  const irParaData = (d: string) => {
    setDia(d);
    if (visao === "dia") return;
    if (d >= addDays(inicio, 7) && d < addDays(fim, -21)) { posicionar(d, true); return; }
    irPara.current = d; crescendo.current = true; setMeses(mesesEntorno(d));
  };
  const goToday = () => { const p = new URLSearchParams(sp); p.delete("de"); setSp(p, { replace: true }); irParaData(today); };
  const passo = (n: number) => irParaData(visao === "dia" ? addDays(dia, n) : visao === "semana" ? addDays(dia, 7 * n) : somaMes(mesDe(dia), n));
  const onScroll = () => {
    const el = scroller.current; if (!el) return;
    const i = Math.max(0, Math.floor(el.scrollLeft / cellW) + 1);
    const m = mesDe(addDays(inicio, Math.min(i, totalDias - 1)));
    if (m !== mesVisivel) setMesVisivel(m);
    if (crescendo.current || meses.length >= MAX_MESES) return;
    const margem = cellW * 10;
    if (el.scrollLeft < margem) { const novo = somaMes(inicio, -1); crescendo.current = true; ajuste.current = diasNoMes(novo) * cellW; setMeses([novo, ...meses]); }
    else if (el.scrollLeft + el.clientWidth > el.scrollWidth - margem) { crescendo.current = true; setMeses([...meses, somaMes(meses[meses.length - 1], 1)]); }
  };
  const arrasto = useRef<{ x: number; y: number; l: number; t: number; ativo: boolean; id: number } | null>(null);
  const arrastou = useRef(false);
  const onPointerDown = (e: React.PointerEvent) => { if (e.pointerType !== "mouse" || e.button !== 0 || !scroller.current) return; arrasto.current = { x: e.clientX, y: e.clientY, l: scroller.current.scrollLeft, t: scroller.current.scrollTop, ativo: false, id: e.pointerId }; };
  const onPointerMove = (e: React.PointerEvent) => { const a = arrasto.current, el = scroller.current; if (!a || !el) return; const dx = e.clientX - a.x, dy = e.clientY - a.y; if (!a.ativo && Math.hypot(dx, dy) < 6) return; if (!a.ativo) { a.ativo = true; el.setPointerCapture(a.id); el.style.cursor = "grabbing"; } el.scrollLeft = a.l - dx; el.scrollTop = a.t - dy; };
  const onPointerUp = () => { const a = arrasto.current, el = scroller.current; arrasto.current = null; if (!a || !el) return; if (a.ativo) { arrastou.current = true; setTimeout(() => { arrastou.current = false; }, 0); try { el.releasePointerCapture(a.id); } catch { /* já solto */ } } el.style.cursor = ""; };

  // ── títulos e contadores
  const dt = parseDate(visao === "dia" ? dia : mesVisivel);
  const titulo = visao === "dia" ? `${SEM_LONGO[dt.getDay()]}, ${dt.getDate()} de ${MESES_LONGOS[dt.getMonth()]}` : `${MESES_LONGOS[dt.getMonth()]} ${dt.getFullYear()}`;
  const pronto = !!primeiro;
  const filtrosAtivos = (ocultos.size ? 1 : 0) + (funcao ? 1 : 0) + (canais.size ? 1 : 0) + (tipos.size ? 1 : 0) + (horario.de || horario.ate ? 1 : 0) + (diasSemana.size ? 1 : 0) + (livreAs ? 1 : 0);
  const limpar = () => { setOcultos(new Set()); setFuncao(""); setCanais(new Set()); setTipos(new Set()); setHorario({ de: "", ate: "" }); setDiasSemana(new Set()); setLivreAs(""); setSoLivres(false); };
  const livres = livreAs ? pessoas.filter((p) => !ocupadoAs(p.id)).length : null;

  // ── barra (como o multicalendário do Airbnb): [período ⌄] [Hoje] … [Marcar ⌄] [Exibir ⌄]. Filtros ficam na lupa da coluna das pessoas.
  const barra = (
    <div className="flex items-center gap-2 border-b border-line bg-surface px-3 py-2 sm:px-5">
      <Popover>
        <PopoverTrigger asChild><button type="button" className="flex min-w-0 items-center gap-1 rounded-full border border-line px-3 py-1.5 text-sm font-semibold hover:shadow-card"><span className="truncate first-letter:uppercase">{titulo}</span><ChevronDown className="h-4 w-4 shrink-0 text-ink-muted" /></button></PopoverTrigger>
        <PopoverContent className="w-72 space-y-3 p-4 text-sm" align="start">
          <div className="flex items-center justify-between">
            <button type="button" onClick={() => passo(-1)} className="rounded-full border border-line p-2 hover:bg-canvas" aria-label="Anterior"><ChevronLeft className="h-4 w-4" /></button>
            <span className="font-semibold first-letter:uppercase">{titulo}</span>
            <button type="button" onClick={() => passo(1)} className="rounded-full border border-line p-2 hover:bg-canvas" aria-label="Próximo"><ChevronRight className="h-4 w-4" /></button>
          </div>
          <label className="block"><span className="label">Ir para a data</span><Input type="date" value={dia} onChange={(e) => e.target.value && irParaData(e.target.value)} className="h-10" /></label>
        </PopoverContent>
      </Popover>
      <Button variant="outline" size="sm" className="h-9" onClick={goToday}>Hoje</Button>
      {carregando && <Spinner className="h-4 w-4" />}
      {livres != null && <span className="hidden rounded-full bg-emerald-950/50 px-2.5 py-1 text-xs font-semibold text-emerald-300 sm:inline">{livres} livre(s) às {livreAs}</span>}
      <div className="ml-auto flex items-center gap-2">
        {me.data?.especialistaId && <Link to="/agenda/minha" className="hidden h-9 items-center rounded-full border border-line px-3 text-sm font-semibold hover:shadow-card md:flex">Sua agenda</Link>}
        {podeMarcar && <Menu>
          <MenuTrigger asChild><Button size="sm" className="h-9">Marcar<ChevronDown className="h-3.5 w-3.5" /></Button></MenuTrigger>
          <MenuContent align="end" className="w-56">
            <MenuItem onSelect={() => setMarcar({ dia })}>Compromisso</MenuItem>
            {me.data?.lider && <MenuItem onSelect={() => setNovaReuniao(true)}>Nova reunião</MenuItem>}
            {(agendaDeTodos(me.data) || me.data?.cargo === "Atendimento") && <MenuItem onSelect={() => setConsultoria(true)}>Consultoria</MenuItem>}
            {(qDatas.data?.pode_criar || qDatas.data?.pode_gerir) && <MenuItem onSelect={() => setNovaData(true)}>Data importante</MenuItem>}
            {me.data?.especialistaId && <MenuItem onSelect={() => setBloquear(true)}>Bloquear horário</MenuItem>}
          </MenuContent>
        </Menu>}
        <Popover>
          <PopoverTrigger asChild><Button variant="outline" size="sm" className="h-9">Exibir<ChevronDown className="h-3.5 w-3.5 text-ink-muted" /></Button></PopoverTrigger>
          <PopoverContent className="w-80 space-y-4 p-4 text-sm" align="end">
            <Secao titulo="Visão">
              <div className="flex rounded-xl border border-line p-0.5 text-xs font-semibold">{(["dia", "semana", "mes"] as const).map((v) => <button key={v} type="button" onClick={() => setVisao(v)} className={cn("min-h-9 flex-1 rounded-lg", visao === v ? "bg-ink text-canvas" : "text-ink-muted")}>{v === "dia" ? "Dia · horas" : v === "semana" ? "Semana" : "Mês"}</button>)}</div>
              <Link to="/agenda/mes" className="mt-1 flex items-center gap-2 rounded-xl px-1 py-1.5 text-xs text-ink-muted hover:text-ink"><LayoutGrid className="h-3.5 w-3.5" />Grade mensal de uma pessoa</Link>
            </Secao>
            <Secao titulo="Disponibilidade" dica={visao === "dia" ? "no dia da tela" : `em ${dia.slice(8, 10)}/${dia.slice(5, 7)}`}>
              <div className="flex items-center gap-2"><span className="text-xs text-ink-muted">Livre às</span><Input type="time" step={1800} value={livreAs} onChange={(e) => setLivreAs(e.target.value)} className="h-9 w-28 px-2 text-xs" />
                {livreAs && <button type="button" onClick={() => setSoLivres(!soLivres)} className={cn("chip h-8 px-3 text-xs", soLivres && "chip-on")}>só livres</button>}</div>
            </Secao>
            <Secao titulo="O que mostrar">
              <div className="flex flex-wrap gap-1">{CATEGORIAS.map((t) => { const on = tipos.has(t.value); return <button key={t.value} type="button" onClick={() => { const n = new Set(tipos); on ? n.delete(t.value) : n.add(t.value); setTipos(n); }} className={cn("flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-semibold", on ? "text-white" : "border-line bg-surface text-ink-muted")} style={on ? { background: t.cor, borderColor: t.cor } : undefined}><span className="h-2 w-2 rounded-full" style={{ background: on ? "#fff" : t.cor }} />{t.label}</button>; })}</div>
              <p className="mt-1 text-[11px] text-ink-soft">Nada marcado = tudo.</p>
              {visao !== "dia" && <button type="button" onClick={() => setMostrarContratos(!mostrarContratos)} className={cn("mt-2 chip h-8 px-3 text-xs", mostrarContratos && "chip-on")}>Contratos como barras</button>}
              <button type="button" onClick={() => setMostrarDatas(!mostrarDatas)} className={cn("ml-1 mt-2 chip h-8 px-3 text-xs", mostrarDatas && "chip-on")}>Datas importantes</button>
            </Secao>
            <button type="button" className="w-full border-t border-line pt-3 text-left text-sm font-semibold text-brand-700 hover:underline" onClick={() => setCanceladas(true)}>Canceladas e excluídas</button>
            {me.data && permissoes.gere(me.data.papel, "equipe") && <button type="button" className="w-full border-t border-line pt-3 text-left text-sm font-semibold text-brand-700 hover:underline" onClick={() => setAgendasTime(true)}>Agendas do time: quem falta conectar</button>}
          </PopoverContent>
        </Popover>
      </div>
    </div>
  );
  // lupa + filtros da coluna das pessoas (squad, função, pessoas, horário, dias)
  const filtrosPessoas = (
    <Popover>
      <PopoverTrigger asChild><button type="button" className={cn("rounded-full p-1.5 hover:bg-canvas", filtrosAtivos && "text-brand-700")} aria-label="Filtros"><SlidersHorizontal className="h-4 w-4" /></button></PopoverTrigger>
      <PopoverContent className="max-h-[75dvh] w-[22rem] space-y-4 overflow-y-auto p-4 text-sm" align="start">
        {mkt && (
        <Secao titulo="Squad (canal)">
          <div className="flex flex-wrap gap-1.5">{CANAIS.map((c) => { const on = canais.has(c.value); return <button key={c.value} type="button" onClick={() => { const n = new Set(canais); on ? n.delete(c.value) : n.add(c.value); setCanais(n); }} className={cn("chip h-8 px-3 text-xs", on && "chip-on")}>{c.label}</button>; })}</div>
        </Secao>
        )}
        <Secao titulo="Função">
          <div className="flex rounded-xl border border-line p-0.5 text-xs font-semibold">{([["", "Todos"], ["consultor", "Consultores"], ["especialista", "Outros cargos"]] as const).map(([v, t]) => <button key={v} type="button" onClick={() => setFuncao(v)} className={cn("min-h-8 flex-1 rounded-lg", funcao === v ? "bg-ink text-canvas" : "text-ink-muted")}>{t}</button>)}</div>
        </Secao>
        <Secao titulo="Agenda do Google" dica={`${dados.especialistas.filter(conectada).length} conectadas`}>
          <div className="flex rounded-xl border border-line p-0.5 text-xs font-semibold">{([["", "Todos"], ["sim", "Conectada"], ["nao", "Sem agenda"]] as const).map(([v, t]) => <button key={v} type="button" onClick={() => setGoogle(v)} className={cn("min-h-8 flex-1 rounded-lg", google === v ? "bg-ink text-canvas" : "text-ink-muted")}>{t}</button>)}</div>
          <p className="mt-1 text-xs text-ink-muted">Sem agenda: a pessoa não conectou o Google ou ele não respondeu agora. O que está vazio pode estar ocupado.</p>
        </Secao>
        <Secao titulo="Gravação de conteúdo">
          <label className="flex cursor-pointer items-center gap-2"><input type="checkbox" checked={soGravam} onChange={(e) => setSoGravam(e.target.checked)} />Só quem pode gravar ({dados.especialistas.filter((p) => p.pode_gravar).length})</label>
          <p className="mt-1 text-xs text-ink-muted">Pode gravar quem tem horário de gravação nos horários de trabalho. Para marcar, use Gravar conteúdo.</p>
        </Secao>
        <Secao titulo="Pessoas" dica={`${pessoas.length} de ${dados.especialistas.length}`}>
          <div className="mb-1 flex gap-2 text-xs"><button type="button" className="underline" onClick={() => setOcultos(new Set())}>todas</button><button type="button" className="underline" onClick={() => setOcultos(new Set(dados.especialistas.map((p) => p.id)))}>nenhuma</button></div>
          <div className="max-h-40 space-y-0.5 overflow-y-auto">{dados.especialistas.map((p) => (
            <label key={p.id} className="flex cursor-pointer items-center gap-2 rounded-lg px-1 py-1 hover:bg-canvas"><input type="checkbox" checked={!ocultos.has(p.id)} onChange={(e) => { const n = new Set(ocultos); e.target.checked ? n.delete(p.id) : n.add(p.id); setOcultos(n); }} /><span className="h-2.5 w-2.5 rounded-full" style={{ background: p.cor }} /><span className="truncate">{p.nome}</span><span className="ml-auto text-[10px] text-ink-soft">{(p.canais ?? []).join(" ")}</span></label>))}</div>
        </Secao>
        <Secao titulo="Horário do compromisso">
          <div className="flex flex-wrap gap-1">{([["", "", "Todos"], ["06:00", "12:00", "Manhã"], ["12:00", "18:00", "Tarde"], ["18:00", "23:59", "Noite"]] as const).map(([de, ate, t]) => <button key={t} type="button" onClick={() => setHorario({ de, ate })} className={cn("chip h-8 px-3 text-xs", horario.de === de && horario.ate === ate && "chip-on")}>{t}</button>)}</div>
          <div className="mt-2 flex items-center gap-2"><Input type="time" value={horario.de} onChange={(e) => setHorario({ ...horario, de: e.target.value })} className="h-9 px-2 text-xs" aria-label="De" /><span>–</span><Input type="time" value={horario.ate} onChange={(e) => setHorario({ ...horario, ate: e.target.value })} className="h-9 px-2 text-xs" aria-label="Até" /></div>
        </Secao>
        <Secao titulo="Dias da semana">
          <div className="flex gap-1">{WD.map((l, i) => { const on = diasSemana.has(i); return <button key={i} type="button" onClick={() => { const n = new Set(diasSemana); on ? n.delete(i) : n.add(i); setDiasSemana(n); }} className={cn("flex h-8 w-8 items-center justify-center rounded-full border text-xs font-semibold", on ? "border-ink bg-ink text-canvas" : "border-line text-ink-muted")}>{l}</button>; })}</div>
        </Secao>
        {filtrosAtivos > 0 && <button type="button" className="text-xs font-semibold text-coral-700 underline" onClick={limpar}>Limpar filtros</button>}
      </PopoverContent>
    </Popover>
  );
  /** canto superior esquerdo (preso): quantas pessoas + busca + lupa de filtros, como a coluna de anúncios do Airbnb */
  const cantoPessoas = (
    <div className="sticky left-0 z-10 flex shrink-0 flex-col justify-end gap-1.5 border-r border-line bg-surface px-3 pb-2 pt-1" style={{ width: colW }}>
      <span className="text-sm font-bold">{pessoas.length === dados.especialistas.length ? plural(pessoas.length, "pessoa", "pessoas") : `${pessoas.length} de ${dados.especialistas.length}`}</span>
      {!celular && <div className="flex items-center gap-1 rounded-full border border-line pl-2 pr-0.5"><Search className="h-3.5 w-3.5 text-ink-soft" /><input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar pessoas…" className="h-8 min-w-0 flex-1 bg-transparent text-xs outline-none" />{filtrosPessoas}</div>}
      {celular && <div className="flex justify-end">{filtrosPessoas}</div>}
    </div>
  );

  const cantoDatas = (
    <div className="sticky left-0 z-10 flex min-h-8 shrink-0 items-center justify-between border-r border-line bg-surface px-3 text-xs font-semibold text-ink-muted" style={{ width: colW }}>
      <Link to="/datas-importantes" className="truncate hover:text-ink hover:underline">{celular ? "Eventos" : "Eventos e datas"}</Link>
      {!celular && (qDatas.data?.pode_criar || qDatas.data?.pode_gerir) && <button type="button" onClick={() => setNovaData(true)} className="rounded-full p-1 hover:bg-canvas hover:text-ink" aria-label="Nova data importante"><Plus className="h-4 w-4" /></button>}
    </div>
  );

  const cantoAvisos = <div className="sticky left-0 z-10 flex shrink-0 items-center border-r border-line bg-surface px-3 text-xs font-semibold text-ink-muted" style={{ width: colW }}><span className="truncate">{celular ? "Planejar" : "Para planejar"}</span></div>;

  const colunaPessoa = (p: Agenda["especialistas"][number]) => {
    const oc = ocupadoAs(p.id);
    return (
      <Link to={agendaDeTodos(me.data) || me.data?.especialistaId === p.id ? `/agenda/pessoa/${p.id}` : "#"} title="Abrir a agenda da semana" className="sticky left-0 z-10 flex shrink-0 items-center gap-2.5 border-r border-line bg-surface px-3 hover:bg-canvas" style={{ width: colW, boxShadow: `inset 4px 0 0 ${p.cor}` }}>
        {!celular && <Avatar name={p.nome} src={p.foto_url} className={cn("shrink-0", M.foto)} />}
        <div className="min-w-0">
          <div className={cn("truncate font-semibold", M.nome)}>{celular ? p.nome.split(" ")[0] : p.nome}</div>
          {!celular && <div className={cn("truncate text-ink-muted", M.sub)}>{p.cargo ?? (p.funcao === "especialista" ? "Especialista" : "Consultor")}{(p.canais ?? []).length ? ` · ${(p.canais ?? []).join(" ")}` : ""}{p.pode_gravar && <span className="ml-1 rounded-full bg-sky-500/15 px-1.5 text-[10px] font-semibold text-sky-700" title="Tem horário de gravação">grava</span>}{!celular && (contratosDe.get(p.id)?.length ?? 0) > 0 && <span className="ml-1 text-ink-soft">· {contratosDe.get(p.id)!.length} contrato(s)</span>}</div>}
          {oc != null && <span className={cn("mt-0.5 inline-block rounded-full px-1.5 py-0.5 text-[10px] font-semibold", oc ? "bg-coral-950 text-coral-700" : "bg-emerald-950/50 text-emerald-300")}>{oc ? `ocupado às ${livreAs}` : `livre às ${livreAs}`}</span>}
        </div>
      </Link>
    );
  };
  const vazio = dados.especialistas.length === 0 ? <p className="sticky left-0 p-8 text-ink-muted" style={{ width: "min(100vw, 640px)" }}>Ninguém da equipe ativo. {me.data?.isAdmin && <Link to="/especialistas" className="underline">Cadastre o primeiro</Link>}.</p>
    : pessoas.length === 0 ? <p className="sticky left-0 p-8 text-ink-muted" style={{ width: "min(100vw, 640px)" }}>Ninguém passa nos filtros. <button type="button" className="underline" onClick={limpar}>Limpar filtros</button>.</p> : null;

  // ── visão DIA: horas nas colunas, blocos na posição do horário
  const agoraMin = (() => { const [h, m] = new Date().toLocaleTimeString("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" }).split(":").map(Number); return h * 60 + m; })();
  const visaoDia = (
    <div className="relative flex-1 overflow-auto bg-surface">
      <div style={{ width: colW + (H1 - H0) * hw }}>
        <div className="sticky top-0 z-20 flex border-b border-line bg-surface">
          {cantoPessoas}
          {Array.from({ length: H1 - H0 }, (_, i) => H0 + i).map((h) => <div key={h} className="flex shrink-0 items-end justify-center border-r border-line/60 pb-2 text-xs font-semibold tabular-nums text-ink-muted" style={{ width: hw }}>{String(h).padStart(2, "0")}:00</div>)}
        </div>
        {mostrarDatas && datasEmpresa.some((d) => cobre(d, dia)) && <div className="flex border-b border-line">
          {cantoDatas}
          <div className="flex flex-1 flex-wrap gap-1.5 p-1.5">{datasEmpresa.filter((d) => cobre(d, dia)).map((d) => <Marca key={d.id} d={d} legenda className="h-12 max-w-xs pr-4" />)}</div>
        </div>}
        {!!avisos.get(dia)?.length && <div className="flex border-b border-line">
          {cantoAvisos}
          <div className="flex flex-1 flex-wrap gap-x-4 p-1">{avisos.get(dia)!.map((a) => <AvisoPrevio key={`${a.d.id}-${a.faltam}`} a={a} className="w-auto max-w-xs" />)}</div>
        </div>}
        {pessoas.map((p) => {
          const evs = semEco(porCelula.get(`${p.id}|${dia}`) ?? [], datasDe(p.id, dia)).filter((e) => minSP(e.fim) > H0 * 60 && minSP(e.inicio) < (H1 + 1) * 60);
          // faixas: compromissos que se cruzam descem uma linha
          const faixas: number[] = [], fimFaixa: number[] = [];
          // data da pessoa: com hora fica no horário; sem hora ocupa a linha toda
          const ds = datasDe(p.id, dia).map((d) => { const m = (t: string) => { const [h, mi] = t.split(":").map(Number); return h! * 60 + mi!; }; const a = d.hora ? Math.min(Math.max(m(d.hora), H0 * 60), H1 * 60 - 60) : H0 * 60; return { d, a, b: d.hora ? Math.min(H1 * 60, Math.max(a + 60, d.hora_fim ? m(d.hora_fim) : 0)) : H1 * 60 }; }).sort((x, y) => x.a - y.a);
          const faixasD = ds.map((x) => { let f = fimFaixa.findIndex((y) => y <= x.a); if (f < 0) { f = fimFaixa.length; fimFaixa.push(0); } fimFaixa[f] = x.b; return f; });
          for (const e of evs) { let f = fimFaixa.findIndex((x) => x <= minSP(e.inicio)); if (f < 0) { f = fimFaixa.length; fimFaixa.push(0); } fimFaixa[f] = minSP(e.fim); faixas.push(f); }
          const nFaixas = Math.max(1, fimFaixa.length), alt = Math.max(celular ? 48 : 60, nFaixas * 26 + 10);
          const x = (min: number) => colW + ((Math.max(min, H0 * 60) - H0 * 60) / 60) * hw;
          return (
            <div key={p.id} className="relative flex border-b border-line" style={{ height: alt }}>
              {colunaPessoa(p)}
              {Array.from({ length: H1 - H0 }, (_, i) => H0 + i).map((h) => (
                <div key={h} role={podeMarcar && dia >= today ? "button" : undefined} onClick={() => podeMarcar && dia >= today && setMarcar({ especialista_id: p.id, dia })}
                  className={cn("shrink-0 border-r border-line/60", podeMarcar && dia >= today && "cursor-pointer hover:bg-brand-50", h % 2 === 0 && "bg-canvas/40")} style={{ width: hw }} />
              ))}
              {ds.map(({ d, a, b }, i) => <ChipData key={d.id} d={d} className="absolute h-6 w-auto text-[11px]" style={{ left: x(a) + 1, width: x(b) - x(a) - 3, top: 5 + faixasD[i]! * 26 }} />)}
              {evs.map((e, i) => {
                const a = minSP(e.inicio), b = Math.min(minSP(e.fim), (H1 + 1) * 60);
                const left = x(a), width = Math.max(26, x(b) - left - 2);
                const oc = ehOcupado(e), cor = corDe(e), pend = !oc && e.confirmacao === "pendente" && !!e.cliente_id && e.status === "marcado";
                const txt = oc ? "Ocupado" : e.cliente_nome && e.tipo === "reuniao_cliente" ? (e.cliente_empresa ?? e.cliente_nome) : e.titulo.replace(/^\[Place2u\]\s*/, "").replace(/^(Reunião|Gravação|Encontro|Assessoria|Interno|Escalação|Treinamento) [—·] /, "");
                return (
                  <button key={e.id} type="button" onClick={() => setAberto(e)} title={`${hora(e.inicio)}–${hora(e.fim)} · ${e.titulo}`}
                    className={cn("absolute flex h-6 items-center gap-1 overflow-hidden rounded-md border px-1.5 text-left text-[11px] font-semibold leading-none", oc ? "border-line bg-surface text-ink-muted" : pend ? "border-dashed bg-surface opacity-70" : "text-white", e.status === "realizado" && "opacity-60", (e.status === "faltou" || e.confirmacao === "recusado") && "line-through opacity-60")}
                    style={{ left, width, top: 5 + faixas[i] * 26, ...(oc ? {} : pend ? { borderColor: cor, color: cor } : { background: cor, borderColor: cor }) }}>
                    <span className="shrink-0 tabular-nums">{hora(e.inicio)}</span>{width > 70 && <span className="truncate font-medium">{txt}</span>}
                  </button>
                );
              })}
              {livreAs && (() => { const [h, m] = livreAs.split(":").map(Number); const t = h * 60 + m; return t >= H0 * 60 && t <= H1 * 60 ? <div className="pointer-events-none absolute inset-y-0 z-[5] w-0.5 bg-emerald-500/70" style={{ left: x(t) }} /> : null; })()}
              {dia === today && agoraMin >= H0 * 60 && agoraMin <= (H1 + 1) * 60 && <div className="pointer-events-none absolute inset-y-0 z-[5] w-px bg-coral-500" style={{ left: x(agoraMin) }} />}
            </div>
          );
        })}
        {vazio}
      </div>
    </div>
  );

  // ── visões SEMANA/MÊS: dias nas colunas, chips empilhados
  const visaoColunas = (
    <div ref={scroller} onScroll={onScroll} onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp}
      onClickCapture={(e) => { if (arrastou.current) { e.stopPropagation(); e.preventDefault(); } }} className="relative flex-1 overflow-auto overscroll-x-contain bg-surface" data-testid="multicalendario">
      <div style={{ width: colW + totalDias * cellW }}>
        <div className="sticky top-0 z-20 border-b border-line bg-surface">
          <div className="flex h-7 border-b border-line/60">
            <div className="sticky left-0 z-10 shrink-0 border-r border-line bg-surface" style={{ width: colW }} />
            {meses.map((m) => { const d = parseDate(m); return (
              <div key={m} className="shrink-0 border-l border-line/80" style={{ width: diasNoMes(m) * cellW }}>
                <span className="sticky inline-flex h-7 items-center whitespace-nowrap px-2 text-sm font-bold capitalize text-ink" style={{ left: colW }}>{MESES_LONGOS[d.getMonth()]} <span className="ml-1 font-semibold text-ink-soft">{d.getFullYear()}</span></span>
              </div>); })}
          </div>
          <div className="flex">
            {cantoPessoas}
            {days.map((d) => { const x = parseDate(d), wk = x.getDay() === 0 || x.getDay() === 6, um = x.getDate() === 1; return (
              <button key={d} type="button" onClick={() => { setDia(d); setVisao("dia"); }} title="Abrir o dia por horas" className={cn("flex shrink-0 items-end justify-center gap-1.5 border-r border-line/60 pb-2 pt-1.5 hover:bg-brand-50", wk && "bg-canvas/70", um && "border-l-2 border-l-line")} style={{ width: cellW }}>
                <span className="text-[10px] font-medium uppercase text-ink-soft">{WD[x.getDay()]}</span>
                <span className={cn("flex h-7 w-7 items-center justify-center rounded-full text-sm font-semibold", d === today && "bg-ink text-canvas", um && d !== today && "text-brand-700")}>{x.getDate()}</span>
              </button>); })}
          </div>
          {mostrarDatas && <div className="border-t border-line/60" data-linha-datas><FaixaDatas datas={datasEmpresa} inicio={inicio} dias={days.length} cellW={cellW} celular={celular} canto={cantoDatas} /></div>}
          {mostrarDatas && <FaixaAvisos avisos={avisos} dias={days} cellW={cellW} canto={cantoAvisos} />}
        </div>
        {pessoas.map((p) => {
          const cs = mostrarContratos ? (contratosDe.get(p.id) ?? []) : [], lanes = faixas(cs);
          const nLanes = Math.min(MAX_FAIXAS, Math.max(0, ...[...lanes.values()].map((x) => x + 1)));
          const escondidos = cs.filter((c) => (lanes.get(c.id) ?? 0) >= MAX_FAIXAS).length;
          const topoBarras = 3, altoBarras = nLanes ? nLanes * ALTO_BARRA + 2 : 0;
          return (
          <div key={p.id} className="relative flex border-b border-line" style={{ height: M.linha + altoBarras }}>
            {colunaPessoa(p)}
            {/* contratos como barras (CalendarPage do fork): o nome fica grudado na borda visível enquanto a barra passa por baixo da coluna da pessoa */}
            {cs.map((c) => {
              const lane = lanes.get(c.id) ?? 0; if (lane >= MAX_FAIXAS) return null;
              const i0 = c.inicio < inicio ? 0 : diffDays(inicio, c.inicio), iFim = c.fim >= fim ? days.length : diffDays(inicio, c.fim) + 1;
              if (iFim <= 0 || i0 >= days.length) return null;
              const cor = c.tipo === "consultoria" ? AZUL : LARANJA, pend = c.status !== "ativo";
              return <button key={c.id} type="button" onClick={() => setContrato(c)} title={`${c.cliente_empresa ?? c.cliente_nome} · ${c.tipo} · ${c.inicio.slice(8, 10)}/${c.inicio.slice(5, 7)} → ${c.fim.slice(8, 10)}/${c.fim.slice(5, 7)} · ${c.reunioes_por_mes}/mês`}
                className={cn("absolute z-[3] flex items-center rounded-md text-left text-white shadow-sm hover:brightness-110", pend && "border border-dashed border-surface/70 opacity-70")}
                style={{ left: colW + i0 * cellW + 2, width: (iFim - i0) * cellW - 4, top: topoBarras + lane * ALTO_BARRA, height: ALTO_BARRA - 2, background: cor }}>
                <span className="sticky flex min-w-0 max-w-full items-center overflow-hidden px-2" style={{ left: colW }}>
                  <span className="truncate text-[11px] font-semibold leading-tight">{c.cliente_empresa ?? c.cliente_nome}</span><span className="ml-2 hidden truncate text-[10px] opacity-80 sm:inline">{c.tipo} · {c.reunioes_por_mes}/mês</span>
                </span>
              </button>;
            })}
            {escondidos > 0 && <button type="button" onClick={() => setListaContratos(p.id)} className="absolute z-[4] rounded-md bg-ink/80 px-1.5 text-[10px] font-bold text-white" style={{ left: colW + 4, top: topoBarras + MAX_FAIXAS * ALTO_BARRA - ALTO_BARRA + 2, height: ALTO_BARRA - 4, lineHeight: `${ALTO_BARRA - 4}px` }}>+{escondidos} contratos</button>}
            {days.map((d) => {
              const wk = [0, 6].includes(parseDate(d).getDay());
              const todas = datasDe(p.id, d), evs = semEco(porCelula.get(`${p.id}|${d}`) ?? [], todas);
              const ds = todas.slice(0, M.chips - 1), cabem = M.chips - ds.length, extra = evs.length - cabem;
              return (
                <div key={d} role={podeMarcar && d >= today ? "button" : undefined} onClick={() => podeMarcar && d >= today && setMarcar({ especialista_id: p.id, dia: d })}
                  className={cn("flex shrink-0 flex-col gap-[3px] border-r border-line/60 p-1 transition", wk && "bg-canvas/70", d < today && "bg-surface", podeMarcar && d >= today && "cursor-pointer hover:bg-brand-50", parseDate(d).getDate() === 1 && "border-l-2 border-l-line", d === today && "bg-brand-50/40")} style={{ width: cellW, paddingTop: altoBarras + 4 }}>
                  {ds.map((x) => <ChipData key={x.id} d={x} compacto={cellW < 70} />)}
                  {evs.slice(0, extra > 0 ? cabem - 1 : cabem).map((e) => <Chip key={e.id} e={e} onClick={() => setAberto(e)} compacto={cellW < 90} />)}
                  {extra > 0 && <button type="button" onClick={(ev) => { ev.stopPropagation(); setLista({ eid: p.id, d }); }} className="h-[18px] rounded-md bg-canvas px-1 text-left text-[10px] font-semibold text-ink-muted hover:bg-surface">+{extra + 1} mais</button>}
                </div>
              );
            })}
          </div>
          );
        })}
        {vazio}
      </div>
    </div>
  );

  return (
    <div className="flex h-[calc(100dvh-112px)] flex-col md:h-[calc(100dvh-var(--topo))]">
      {barra}
      {semGoogle.length > 0 && <p role="status" className="bg-amber-950/50 px-4 py-2 text-sm text-amber-300">O Google não respondeu sobre a agenda de {semGoogle.join(", ")}. O que aparece vazio pode estar ocupado: confira antes de marcar.</p>}
      {erro && !pronto ? <div className="p-6"><LoadError error={erro} retry={() => cal.forEach((x) => x.refetch())} /></div> : !pronto ? <div className="flex flex-1 items-center justify-center"><Spinner className="h-7 w-7" /></div> : visao === "dia" ? visaoDia : visaoColunas}
      <DetalheEvento e={aberto} onClose={() => setAberto(null)} />
      <Dialog open={!!lista} onOpenChange={(v) => !v && setLista(null)} size="sm" title={lista ? `${dados.especialistas.find((p) => p.id === lista.eid)?.nome} · ${parseDate(lista.d).toLocaleDateString("pt-BR", { weekday: "long", day: "2-digit", month: "long" })}` : ""}>
        <div className="space-y-1.5">{lista && (porCelula.get(`${lista.eid}|${lista.d}`) ?? []).map((e) => <div key={e.id} className="[&>button]:h-9 [&>button]:text-sm"><Chip e={e} onClick={() => { setLista(null); setAberto(e); }} /></div>)}</div>
      </Dialog>
      {novaData && <DataDialog aberto inicial={{ dia }} onClose={() => setNovaData(false)} />}
      <AgendasDoTimeDialog aberto={agendasTime} onClose={() => setAgendasTime(false)} />
      <CanceladasDialog aberto={canceladas} onClose={() => setCanceladas(false)} />
      <NovaReuniaoDialog aberto={novaReuniao} onClose={() => setNovaReuniao(false)} />
      {me.data?.especialistaId && <BloquearDialog aberto={bloquear} especialistaId={me.data.especialistaId} diaInicial={dia} onClose={() => setBloquear(false)} />}
      <MarcarConsultoriaDialog aberto={consultoria} diaInicial={dia} soEquipe={!agendaDeTodos(me.data)} onClose={() => setConsultoria(false)} />
      <MarcarDialog aberto={!!marcar} inicial={marcar ?? {}} especialistas={dados.especialistas} onClose={() => setMarcar(null)} />
      <Dialog open={!!contrato} onOpenChange={(v) => !v && setContrato(null)} size="sm" title={contrato ? (contrato.cliente_empresa ?? contrato.cliente_nome) : ""} description={contrato ? `${contrato.tipo === "consultoria" ? "Consultoria" : "Assessoria"} · ${contrato.inicio.slice(8, 10)}/${contrato.inicio.slice(5, 7)}/${contrato.inicio.slice(0, 4)} → ${contrato.fim.slice(8, 10)}/${contrato.fim.slice(5, 7)}/${contrato.fim.slice(0, 4)} · ${contrato.reunioes_por_mes} reunião(ões)/mês · ${contrato.status}` : undefined}>
        {contrato && <div className="flex flex-wrap gap-2 text-sm"><Link to={`/clientes/${contrato.cliente_id}`} className="rounded-full bg-ink px-3 py-1.5 font-semibold text-canvas">Ficha do cliente</Link><Link to="/contratos" className="rounded-full border border-line px-3 py-1.5 font-semibold">Contratos</Link></div>}
      </Dialog>
      <Dialog open={!!listaContratos} onOpenChange={(v) => !v && setListaContratos(null)} size="sm" title={listaContratos ? `Contratos · ${dados.especialistas.find((p) => p.id === listaContratos)?.nome}` : ""}>
        <ul className="divide-y divide-line text-sm">{listaContratos && (contratosDe.get(listaContratos) ?? []).map((c) => <li key={c.id}><button type="button" onClick={() => { setListaContratos(null); setContrato(c); }} className="flex w-full items-center gap-2 py-2 text-left hover:underline"><span className="h-2.5 w-2.5 rounded-full" style={{ background: c.tipo === "consultoria" ? AZUL : LARANJA }} /><span className="min-w-0 flex-1 truncate font-semibold">{c.cliente_empresa ?? c.cliente_nome}</span><span className="text-xs text-ink-muted">até {c.fim.slice(8, 10)}/{c.fim.slice(5, 7)}</span></button></li>)}</ul>
      </Dialog>
    </div>
  );
}

function Secao({ titulo, dica, children }: { titulo: string; dica?: string; children: React.ReactNode }) {
  return <div><p className="mb-1 flex items-baseline justify-between text-xs font-semibold uppercase text-ink-soft">{titulo}{dica && <span className="font-normal normal-case">{dica}</span>}</p>{children}</div>;
}
