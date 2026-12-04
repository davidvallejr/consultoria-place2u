/**
 * Multicalendário (adaptado do CalendarPage do Litoral Reservas v2): especialistas nas linhas, dias nas colunas,
 * rolagem horizontal infinita (um mês por vez para frente e para trás), rótulo do mês preso no alto.
 *  - Dentro da célula do dia: chips empilhados por evento (máx. 3 + "+n"). Pessoal/Google = chip cinza "Ocupado".
 *  - Clique no chip → painel lateral; clique na célula vazia → diálogo "Marcar" com as horas livres do motor de slots.
 *  - Caixas para esconder/mostrar especialistas (lembradas no navegador), filtro por tipo, "Hoje", ir para a data.
 *  - Tamanho adaptável por quantidade de linhas (medidas()). Celular: arrastar com o dedo; computador: roda/trackpad/arrastar.
 */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useQueries } from "@tanstack/react-query";
import { CalendarDays, CalendarRange, Plus, Settings2, Users } from "lucide-react";
import { useMe } from "@/lib/session";
import { CATEGORIAS, agendaQuery, categoriaDe, diaDe, diasNoMes, hora, mesDe, mesesEntorno, somaMes, type Agenda, type Categoria, type Evento } from "@/lib/agenda";
import { MESES_LONGOS, addDays, diffDays, parseDate, plural, todayISO } from "@/lib/format";
import { Avatar, Button, Dialog, Field, Input, LoadError, Popover, PopoverContent, PopoverTrigger, Spinner } from "@/components/ui";
import { Chip, DetalheEvento, MarcarDialog, type MarcarInicial } from "@/components/EventoDialogs";
import { cn } from "@/lib/cn";

const WD = ["D", "S", "T", "Q", "Q", "S", "S"];
const MAX_MESES = 24;
const OCULTOS = "agenda-especialistas-ocultos";

/** Tamanho adaptável: quanto menos especialistas visíveis, maior a linha e mais chips cabem. */
function medidas(n: number, celular: boolean) {
  const t = n <= 3 ? { linha: 118, foto: 44, col: 220, nome: "text-[15px]", chips: 4 } : n <= 6 ? { linha: 96, foto: 36, col: 200, nome: "text-sm", chips: 3 } : { linha: 78, foto: 28, col: 180, nome: "text-[13px]", chips: 2 };
  return celular ? { ...t, col: 72, foto: 0, nome: "text-[11px]" } : t;
}

/** Especialistas escondidos (os novos aparecem sozinhos), lembrados no navegador. */
function useOcultos(): [Set<string>, (s: Set<string>) => void] {
  const [s, setS] = useState<Set<string>>(() => { try { return new Set(JSON.parse(localStorage.getItem(OCULTOS) ?? "[]")); } catch { return new Set(); } });
  return [s, (n) => { localStorage.setItem(OCULTOS, JSON.stringify([...n])); setS(new Set(n)); }];
}

export default function AgendaPage() {
  const me = useMe();
  const [sp, setSp] = useSearchParams();
  const today = todayISO();
  const [celular, setCelular] = useState(() => window.innerWidth < 640);
  useEffect(() => { const f = () => setCelular(window.innerWidth < 640); window.addEventListener("resize", f); return () => window.removeEventListener("resize", f); }, []);
  // ── visão e filtros: Semana (7 dias cabem na tela) × Mês (rolagem livre); horário; dias da semana; função
  const [visao, setVisao] = useState<"semana" | "mes">(() => (localStorage.getItem("agenda-visao") as "semana" | "mes") || "mes");
  useEffect(() => { localStorage.setItem("agenda-visao", visao); }, [visao]);
  const [largura, setLargura] = useState(() => window.innerWidth);
  useEffect(() => { const f = () => setLargura(window.innerWidth); window.addEventListener("resize", f); return () => window.removeEventListener("resize", f); }, []);
  const [horario, setHorario] = useState<{ de: string; ate: string }>({ de: "", ate: "" });
  const [diasSemana, setDiasSemana] = useState<Set<number>>(new Set());
  const [funcao, setFuncao] = useState<"" | "consultor" | "especialista">("");
  const cellW = visao === "semana" ? Math.max(celular ? 44 : 96, Math.floor((largura - (celular ? 72 : 200) - 8) / 7)) : celular ? 104 : 128;

  // ── meses carregados (rolagem infinita)
  const alvoInicial = sp.get("de") ?? today;
  const [meses, setMeses] = useState<string[]>(() => mesesEntorno(alvoInicial));
  const inicio = meses[0];
  const totalDias = useMemo(() => meses.reduce((s, m) => s + diasNoMes(m), 0), [meses]);
  const days = useMemo(() => Array.from({ length: totalDias }, (_, i) => addDays(inicio, i)), [inicio, totalDias]);
  const fim = addDays(inicio, totalDias);

  const cal = useQueries({ queries: meses.map((m) => agendaQuery(m)) });
  const primeiro = cal.find((x) => x.data)?.data;
  const erro = cal.find((x) => x.error)?.error;
  const carregando = cal.some((x) => x.isFetching);
  const dados = useMemo(() => {
    const prontos = cal.map((x) => x.data).filter(Boolean) as Agenda[];
    const eventos = [...new Map(prontos.flatMap((d) => d.eventos).map((x) => [x.id, x])).values()];
    return { especialistas: primeiro?.especialistas ?? [], eventos };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cal.map((x) => x.dataUpdatedAt).join(",")]);

  // ── visíveis: especialistas (caixas) e tipos (chips)
  const [ocultos, setOcultos] = useOcultos();
  const [tipos, setTipos] = useState<Set<Categoria>>(new Set());
  const [ajustes, setAjustes] = useState(false);
  const especialistas = useMemo(() => dados.especialistas.filter((p) => !ocultos.has(p.id) && (!funcao || (p as { funcao?: string }).funcao === funcao)), [dados.especialistas, ocultos, funcao]);
  const M = medidas(especialistas.length, celular);
  const colW = M.col;
  const porCelula = useMemo(() => {
    const m = new Map<string, Evento[]>();
    for (const e of dados.eventos) {
      if (tipos.size && !tipos.has(categoriaDe(e))) continue;
      const hh = hora(e.inicio);
      if (horario.de && hh < horario.de) continue;
      if (horario.ate && hh >= horario.ate) continue;
      if (diasSemana.size && !diasSemana.has(new Date(`${diaDe(e.inicio)}T12:00:00Z`).getUTCDay())) continue;
      for (const pid of [e.especialista_id, ...(e.participantes ?? [])]) { const k = `${pid}|${diaDe(e.inicio)}`; m.set(k, [...(m.get(k) ?? []), e]); }
    }
    for (const l of m.values()) l.sort((a, b) => a.inicio.localeCompare(b.inicio));
    return m;
  }, [dados.eventos, tipos, horario, diasSemana]);

  // ── painel lateral, lista do dia e "Marcar"
  const [aberto, setAberto] = useState<Evento | null>(null);
  const [lista, setLista] = useState<{ eid: string; d: string } | null>(null);
  const [marcar, setMarcar] = useState<MarcarInicial | null>(null);
  const podeMarcar = !!me.data; // o servidor decide o que cada papel pode (marketing: só gravação)

  // ── rolagem: infinita nos dois sentidos, "Hoje", ir para a data, arrastar com o mouse
  const scroller = useRef<HTMLDivElement>(null);
  const ajuste = useRef(0);                       // largura acrescentada à esquerda (mantém a vista parada)
  const crescendo = useRef(false);                // um mês por vez, até o próximo desenho
  const irPara = useRef<string | null>(alvoInicial); // data para posicionar depois do próximo desenho
  const [mesVisivel, setMesVisivel] = useState(mesDe(alvoInicial));
  const posicionar = useCallback((d: string, suave = false) => {
    const el = scroller.current;
    if (!el) return;
    el.scrollTo({ left: Math.max(0, (diffDays(inicio, d) - (celular ? 0 : 1)) * cellW), behavior: suave ? "smooth" : "auto" });
  }, [inicio, cellW, celular]);
  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el) return;
    if (ajuste.current) { el.scrollLeft += ajuste.current; ajuste.current = 0; }
    crescendo.current = false;
    if (irPara.current && irPara.current >= inicio && irPara.current < fim) { posicionar(irPara.current); irPara.current = null; }
  });
  const irParaData = (d: string) => {
    if (d >= addDays(inicio, 7) && d < addDays(fim, -21)) { posicionar(d, true); return; }
    irPara.current = d; crescendo.current = true; setMeses(mesesEntorno(d));
  };
  const goToday = () => { const p = new URLSearchParams(sp); p.delete("de"); setSp(p, { replace: true }); irParaData(today); };
  const onScroll = () => {
    const el = scroller.current;
    if (!el) return;
    const margem = cellW * 10;
    const i = Math.max(0, Math.floor(el.scrollLeft / cellW) + 1);
    const m = mesDe(addDays(inicio, Math.min(i, totalDias - 1)));
    if (m !== mesVisivel) setMesVisivel(m);
    if (crescendo.current || meses.length >= MAX_MESES) return;
    if (el.scrollLeft < margem) {
      const novo = somaMes(inicio, -1);
      crescendo.current = true; ajuste.current = diasNoMes(novo) * cellW;
      setMeses([novo, ...meses]);
    } else if (el.scrollLeft + el.clientWidth > el.scrollWidth - margem) {
      crescendo.current = true;
      setMeses([...meses, somaMes(meses[meses.length - 1], 1)]);
    }
  };
  // arrastar com o mouse (no celular o dedo já rola sozinho); um arrasto não vira clique
  const arrasto = useRef<{ x: number; y: number; l: number; t: number; ativo: boolean; id: number } | null>(null);
  const arrastou = useRef(false);
  const onPointerDown = (e: React.PointerEvent) => {
    if (e.pointerType !== "mouse" || e.button !== 0 || !scroller.current) return;
    arrasto.current = { x: e.clientX, y: e.clientY, l: scroller.current.scrollLeft, t: scroller.current.scrollTop, ativo: false, id: e.pointerId };
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const a = arrasto.current, el = scroller.current;
    if (!a || !el) return;
    const dx = e.clientX - a.x, dy = e.clientY - a.y;
    if (!a.ativo && Math.hypot(dx, dy) < 6) return;
    if (!a.ativo) { a.ativo = true; el.setPointerCapture(a.id); el.style.cursor = "grabbing"; }
    el.scrollLeft = a.l - dx; el.scrollTop = a.t - dy;
  };
  const onPointerUp = () => {
    const a = arrasto.current, el = scroller.current;
    arrasto.current = null;
    if (!a || !el) return;
    if (a.ativo) { arrastou.current = true; setTimeout(() => { arrastou.current = false; }, 0); try { el.releasePointerCapture(a.id); } catch { /* já solto */ } }
    el.style.cursor = "";
  };

  const tituloMes = (() => { const a = parseDate(mesVisivel); return `${MESES_LONGOS[a.getMonth()]} ${a.getFullYear()}`; })();
  const pronto = !!primeiro;
  const filtroTipos = (
    <div className="flex flex-wrap gap-1">
      {CATEGORIAS.map((t) => { const on = tipos.has(t.value); return (
        <button key={t.value} type="button" onClick={() => { const n = new Set(tipos); on ? n.delete(t.value) : n.add(t.value); setTipos(n); }}
          className={cn("flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-semibold", on ? "text-white" : "border-line bg-white text-ink-muted hover:border-ink-soft")} style={on ? { background: t.cor, borderColor: t.cor } : undefined}>
          <span className="h-2 w-2 rounded-full" style={{ background: on ? "#fff" : t.cor }} />{t.label}
        </button>); })}
      {tipos.size > 0 && <button type="button" className="px-2 text-xs underline" onClick={() => setTipos(new Set())}>limpar</button>}
    </div>
  );
  const PRESETS = [["", "", "Todos"], ["06:00", "12:00", "Manhã"], ["12:00", "18:00", "Tarde"], ["18:00", "23:59", "Noite"]] as const;
  const filtrosAtivos = (horario.de || horario.ate ? 1 : 0) + (diasSemana.size ? 1 : 0) + (funcao ? 1 : 0) + (tipos.size ? 1 : 0);
  const filtros = (
    <Popover>
      <PopoverTrigger asChild><Button variant="outline" size="sm" className={cn("h-9", filtrosAtivos && "border-brand-600 text-brand-800")}><Settings2 className="h-4 w-4" />Filtros{filtrosAtivos ? ` (${filtrosAtivos})` : ""}</Button></PopoverTrigger>
      <PopoverContent className="w-80 space-y-3 p-4 text-sm">
        <div><p className="mb-1 text-xs font-semibold text-ink-muted">Função</p>
          <div className="flex rounded-xl border border-line p-0.5 text-xs font-semibold">{([["", "Todos"], ["consultor", "Consultores"], ["especialista", "Especialistas"]] as const).map(([v, t]) => <button key={v} type="button" onClick={() => setFuncao(v)} className={cn("min-h-8 flex-1 rounded-lg", funcao === v ? "bg-ink text-white" : "text-ink-muted")}>{t}</button>)}</div></div>
        <div><p className="mb-1 text-xs font-semibold text-ink-muted">Horário</p>
          <div className="flex flex-wrap gap-1">{PRESETS.map(([de, ate, t]) => <button key={t} type="button" onClick={() => setHorario({ de, ate })} className={cn("chip h-8 px-3 text-xs", horario.de === de && horario.ate === ate && "chip-on")}>{t}</button>)}</div>
          <div className="mt-2 flex items-center gap-2"><Input type="time" value={horario.de} onChange={(e) => setHorario({ ...horario, de: e.target.value })} className="h-9 px-2 text-xs" aria-label="De" /><span>–</span><Input type="time" value={horario.ate} onChange={(e) => setHorario({ ...horario, ate: e.target.value })} className="h-9 px-2 text-xs" aria-label="Até" /></div></div>
        <div><p className="mb-1 text-xs font-semibold text-ink-muted">Dias da semana</p>
          <div className="flex gap-1">{["D", "S", "T", "Q", "Q", "S", "S"].map((l, i) => { const on = diasSemana.has(i); return <button key={i} type="button" onClick={() => { const n = new Set(diasSemana); on ? n.delete(i) : n.add(i); setDiasSemana(n); }} className={cn("flex h-8 w-8 items-center justify-center rounded-full border text-xs font-semibold", on ? "border-ink bg-ink text-white" : "border-line text-ink-muted")}>{l}</button>; })}</div></div>
        <div><p className="mb-1 text-xs font-semibold text-ink-muted">Tipos</p>{filtroTipos}</div>
        {filtrosAtivos > 0 && <button type="button" className="text-xs underline" onClick={() => { setHorario({ de: "", ate: "" }); setDiasSemana(new Set()); setFuncao(""); setTipos(new Set()); }}>limpar filtros</button>}
      </PopoverContent>
    </Popover>
  );
  const seletor = dados.especialistas.length > 1 && (
    <Popover>
      <PopoverTrigger asChild><Button variant="outline" size="sm" className="h-9"><Users className="h-4 w-4" />{especialistas.length === dados.especialistas.length ? "Todos" : `${especialistas.length} de ${dados.especialistas.length}`}</Button></PopoverTrigger>
      <PopoverContent className="w-64 space-y-1 p-3">
        <div className="mb-2 flex gap-2 text-xs"><button type="button" className="underline" onClick={() => setOcultos(new Set())}>todos</button><button type="button" className="underline" onClick={() => setOcultos(new Set(dados.especialistas.map((p) => p.id)))}>nenhum</button></div>
        {dados.especialistas.map((p) => (
          <label key={p.id} className="flex cursor-pointer items-center gap-2 rounded-xl px-2 py-1.5 text-sm hover:bg-canvas">
            <input type="checkbox" checked={!ocultos.has(p.id)} onChange={(e) => { const n = new Set(ocultos); e.target.checked ? n.delete(p.id) : n.add(p.id); setOcultos(n); }} />
            <span className="h-2.5 w-2.5 rounded-full" style={{ background: p.cor }} />{p.nome}
          </label>
        ))}
      </PopoverContent>
    </Popover>
  );

  return (
    <div className="flex h-[calc(100dvh-64px)] flex-col">
      {/* barra: celular mínima (mês, Hoje, Ajustes) · computador completa */}
      <div className="flex items-center gap-2 border-b border-line bg-white px-3 py-2 sm:hidden">
        <h1 className="flex-1 truncate text-base font-bold first-letter:uppercase">{tituloMes}</h1>
        {carregando && <Spinner className="h-4 w-4" />}
        <Button variant="outline" size="sm" className="h-8 px-2.5" onClick={goToday}>Hoje</Button>
        {podeMarcar && <Button size="sm" className="h-8 px-2.5" onClick={() => setMarcar({})}><Plus className="h-4 w-4" /></Button>}
        <Button variant="outline" size="sm" className="h-8 px-2.5" onClick={() => setAjustes(true)}><Settings2 className="h-4 w-4" /></Button>
      </div>
      <Dialog open={ajustes} onOpenChange={setAjustes} title="Ajustes da agenda" side>
        <div className="space-y-4 text-sm">
          <Field label="Ir para a data"><Input type="date" value="" onChange={(e) => { if (e.target.value) { irParaData(e.target.value); setAjustes(false); } }} /></Field>
          <div className="flex flex-wrap gap-2">{seletor}{filtros}</div>
          <div className="flex rounded-full bg-canvas p-1 text-xs font-semibold">{(["semana", "mes"] as const).map((v) => <button key={v} type="button" onClick={() => setVisao(v)} className={cn("flex-1 rounded-full px-3 py-1.5", visao === v ? "bg-white shadow-card" : "text-ink-muted")}>{v === "semana" ? "Semana" : "Mês"}</button>)}</div>
          <Link to="/agenda/mes" className="block text-center font-semibold text-brand-700 underline">Visão mensal</Link>
        </div>
      </Dialog>
      <div className="hidden flex-wrap items-center gap-2 border-b border-line bg-white px-4 py-3 sm:flex sm:px-6">
        <h1 className="mr-2 min-w-[9.5rem] text-xl font-bold tracking-tight first-letter:uppercase">{tituloMes}</h1>
        <Button variant="outline" size="sm" className="h-9" onClick={goToday}><CalendarDays className="h-4 w-4" />Hoje</Button>
        <Input type="date" value="" onChange={(e) => e.target.value && irParaData(e.target.value)} className="h-9 w-40" aria-label="Ir para a data" />
        {seletor}
        {filtros}
        <div className="flex rounded-full bg-canvas p-1 text-xs font-semibold" role="group" aria-label="Visão">
          {(["semana", "mes"] as const).map((v) => <button key={v} type="button" onClick={() => setVisao(v)} className={cn("rounded-full px-3 py-1.5", visao === v ? "bg-white shadow-card" : "text-ink-muted hover:text-ink")}>{v === "semana" ? "Semana" : "Mês"}</button>)}
          <Link to="/agenda/mes" className="flex items-center gap-1 rounded-full px-3 py-1.5 text-ink-muted hover:text-ink" title="Grade mensal de uma pessoa"><CalendarRange className="h-3.5 w-3.5" />Grade</Link>
        </div>
        {carregando && <Spinner className="h-4 w-4" />}
        <div className="ml-auto flex items-center gap-2">
          {podeMarcar && <Button size="sm" className="h-9" onClick={() => setMarcar({})}><Plus className="h-4 w-4" />Marcar</Button>}
        </div>
      </div>

      {erro && !pronto ? <div className="p-6"><LoadError error={erro} retry={() => cal.forEach((x) => x.refetch())} /></div> : !pronto ? <div className="flex flex-1 items-center justify-center"><Spinner className="h-7 w-7" /></div> : (
        <div ref={scroller} onScroll={onScroll} onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp}
          onClickCapture={(e) => { if (arrastou.current) { e.stopPropagation(); e.preventDefault(); } }}
          className="relative flex-1 overflow-auto overscroll-x-contain bg-white" data-testid="multicalendario">
          <div style={{ width: colW + totalDias * cellW }}>
            {/* cabeçalho: mês (preso e empurrado pelo dia 01 do mês seguinte) + dias */}
            <div className="sticky top-0 z-20 border-b border-line bg-white">
              <div className="flex h-7 border-b border-line/60">
                <div className="sticky left-0 z-10 shrink-0 border-r border-line bg-white" style={{ width: colW }} />
                {meses.map((m) => {
                  const dt = parseDate(m);
                  return (
                    <div key={m} className="shrink-0 border-l border-line/80" style={{ width: diasNoMes(m) * cellW }} data-mes={m}>
                      <span className="sticky inline-flex h-7 items-center whitespace-nowrap px-2 text-sm font-bold capitalize text-ink" style={{ left: colW }}>
                        {MESES_LONGOS[dt.getMonth()]} <span className="ml-1 font-semibold text-ink-soft">{dt.getFullYear()}</span>
                      </span>
                    </div>
                  );
                })}
              </div>
              <div className="flex">
                <div className="sticky left-0 z-10 flex shrink-0 items-end border-r border-line bg-white px-3 pb-2 text-xs font-semibold text-ink-muted" style={{ width: colW }}>
                  {especialistas.length === dados.especialistas.length ? plural(especialistas.length, "pessoa", "pessoas") : `${especialistas.length} de ${dados.especialistas.length}`}
                </div>
                {days.map((d) => {
                  const dt = parseDate(d), wk = dt.getDay() === 0 || dt.getDay() === 6, um = dt.getDate() === 1;
                  return (
                    <div key={d} className={cn("flex shrink-0 items-center justify-center gap-1.5 border-r border-line/60 py-1.5", wk && "bg-canvas/70", um && "border-l-2 border-l-line")} style={{ width: cellW }}>
                      <span className="text-[10px] font-medium uppercase text-ink-soft">{WD[dt.getDay()]}</span>
                      <span className={cn("flex h-7 w-7 items-center justify-center rounded-full text-sm font-semibold", d === today && "bg-ink text-white", um && d !== today && "text-brand-700")}>{dt.getDate()}</span>
                    </div>
                  );
                })}
              </div>
            </div>
            {/* linhas */}
            {especialistas.map((p) => (
              <div key={p.id} className="relative flex border-b border-line" style={{ height: M.linha }}>
                <Link to={me.data?.isAdmin || me.data?.especialistaId === p.id ? `/especialistas/${p.id}` : "#"} className="sticky left-0 z-10 flex shrink-0 items-center gap-2.5 border-r border-line bg-white px-3 hover:bg-canvas" style={{ width: colW, boxShadow: `inset 4px 0 0 ${p.cor}` }}>
                  {!celular && <Avatar name={p.nome} src={p.foto_url} className="shrink-0" />}
                  <div className="min-w-0">
                    <div className={cn("truncate font-semibold", M.nome)}>{celular ? p.nome.split(" ")[0] : p.nome}</div>
                    {!celular && <div className="truncate text-xs text-ink-muted">{p.funcao === "especialista" ? "Especialista" : "Consultor"}{p.email_google ? ` · ${p.email_google}` : ""}</div>}
                  </div>
                </Link>
                {days.map((d) => {
                  const wk = [0, 6].includes(parseDate(d).getDay());
                  const evs = porCelula.get(`${p.id}|${d}`) ?? [];
                  const extra = evs.length - M.chips;
                  return (
                    <div key={d} role={podeMarcar && d >= today ? "button" : undefined} onClick={() => { if (podeMarcar && d >= today) setMarcar({ especialista_id: p.id, dia: d }); }}
                      className={cn("flex shrink-0 flex-col gap-[3px] border-r border-line/60 p-1 transition", wk && "bg-canvas/70", d < today && "bg-slate-50/80", podeMarcar && d >= today && "cursor-pointer hover:bg-brand-50", parseDate(d).getDate() === 1 && "border-l-2 border-l-line", d === today && "bg-brand-50/40")}
                      style={{ width: cellW }}>
                      {evs.slice(0, extra > 0 ? M.chips - 1 : M.chips).map((e) => <Chip key={e.id} e={e} onClick={() => setAberto(e)} />)}
                      {extra > 0 && <button type="button" onClick={(ev) => { ev.stopPropagation(); setLista({ eid: p.id, d }); }} className="h-[18px] rounded-md bg-canvas text-left px-1 text-[10px] font-semibold text-ink-muted hover:bg-slate-200">+{extra + 1} mais</button>}
                    </div>
                  );
                })}
              </div>
            ))}
            {dados.especialistas.length === 0 && <p className="sticky left-0 p-8 text-ink-muted" style={{ width: "min(100vw, 640px)" }}>Ninguém da equipe ativo. {me.data?.isAdmin && <Link to="/especialistas" className="underline">Cadastre o primeiro</Link>}.</p>}
            {dados.especialistas.length > 0 && especialistas.length === 0 && <p className="sticky left-0 p-8 text-ink-muted" style={{ width: "min(100vw, 640px)" }}>Ninguém marcado. Use o seletor para escolher quem aparece.</p>}
          </div>
        </div>
      )}

      <DetalheEvento e={aberto} onClose={() => setAberto(null)} />
      <Dialog open={!!lista} onOpenChange={(v) => !v && setLista(null)} size="sm" title={lista ? `${dados.especialistas.find((p) => p.id === lista.eid)?.nome} · ${parseDate(lista.d).toLocaleDateString("pt-BR", { weekday: "long", day: "2-digit", month: "long" })}` : ""}>
        <div className="space-y-1.5">{lista && (porCelula.get(`${lista.eid}|${lista.d}`) ?? []).map((e) => <div key={e.id} className="[&>button]:h-9 [&>button]:text-sm"><Chip e={e} onClick={() => { setLista(null); setAberto(e); }} /></div>)}</div>
      </Dialog>
      <MarcarDialog aberto={!!marcar} inicial={marcar ?? {}} especialistas={dados.especialistas} onClose={() => setMarcar(null)} />
    </div>
  );
}
