/**
 * Faixa "Datas importantes" — fica acima do multicalendário (e da agenda simples de quem atende).
 * Mostra as datas de 3 meses a partir do mês em foco, em chips na cor de cada tipo ("25 nov · Black Friday · em 14 dias").
 * Filtro por tipo e "só as minhas"; recolhe numa linha (lembrado no navegador).
 * Clique na data → detalhes, quem está ligado e, para diretoria/heads/especialistas: Enviar para todos (Discord + sininho), Editar.
 */
import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ChevronDown, ChevronLeft, ChevronRight, Pencil, Plus, Send, SlidersHorizontal, Star } from "lucide-react";
import { useMe } from "@/lib/session";
import { TIPOS_DATA, datasQuery, faltam, periodoCurto, tipoTxt, type DataImportante, type TipoData } from "@/lib/datas";
import { MESES_LONGOS, todayISO } from "@/lib/format";
import { Avatar, Button, Popover, PopoverContent, PopoverTrigger } from "@/components/ui";
import { DataDialog, EnviarDialog } from "@/components/datas/DatasDialogs";
import { cn } from "@/lib/cn";

const CHAVE = "datas-importantes-faixa";
const lerPref = () => { try { return JSON.parse(localStorage.getItem(CHAVE) ?? "{}") as { fechada?: boolean; tipos?: TipoData[]; minhas?: boolean }; } catch { return {}; } };
const primeiroDia = (iso: string, somaMeses = 0) => { const [y, m] = iso.split("-").map(Number); const d = new Date(Date.UTC(y!, m! - 1 + somaMeses, 1)); return d.toISOString().slice(0, 10); };
const ultimoDia = (iso: string, somaMeses = 0) => { const [y, m] = iso.split("-").map(Number); return new Date(Date.UTC(y!, m! + somaMeses, 0)).toISOString().slice(0, 10); };

export function CalendarioDatasImportantes({ foco }: { foco?: string }) {
  const me = useMe();
  const hoje = todayISO();
  const [desloc, setDesloc] = useState(0);
  const base = primeiroDia(foco ?? hoje, desloc);
  const de = base, ate = ultimoDia(base, 2);
  const q = useQuery(datasQuery(de, ate));
  const [pref, setPrefRaw] = useState(lerPref);
  const setPref = (p: Partial<typeof pref>) => { const n = { ...pref, ...p }; localStorage.setItem(CHAVE, JSON.stringify(n)); setPrefRaw(n); };
  const tipos = new Set(pref.tipos ?? []);
  const [editar, setEditar] = useState<DataImportante | null>(null), [nova, setNova] = useState(false), [enviar, setEnviar] = useState<DataImportante | null>(null);
  const pode = !!q.data?.pode_gerir;

  const datas = useMemo(() => (q.data?.datas ?? []).filter((d) => (!tipos.size || tipos.has(d.tipo)) && (!pref.minhas || d.pessoas.some((p) => p.id === me.data?.especialistaId))),
    [q.data, pref.tipos, pref.minhas, me.data?.especialistaId]); // eslint-disable-line react-hooks/exhaustive-deps
  const [y0, m0] = base.split("-").map(Number);
  const rotulo = `${MESES_LONGOS[m0! - 1]} – ${MESES_LONGOS[(m0! + 1) % 12]} ${y0 !== Number(ate.slice(0, 4)) ? ate.slice(0, 4) : y0}`;
  const proxima = datas.find((d) => (d.data_fim ?? d.data) >= hoje);

  return (
    <div className="flex min-w-0 items-center gap-2">
      <button type="button" onClick={() => setPref({ fechada: !pref.fechada })} className="flex shrink-0 items-center gap-1.5 text-sm font-semibold" aria-expanded={!pref.fechada}>
        <Star className="h-4 w-4 fill-amber-400 text-amber-400" />Datas importantes
        <ChevronDown className={cn("h-4 w-4 text-ink-muted transition", pref.fechada && "-rotate-90")} />
      </button>
      {pref.fechada ? (
        proxima ? <button type="button" onClick={() => setPref({ fechada: false })} className="min-w-0 truncate text-xs text-ink-muted">próxima: <b style={{ color: proxima.cor }}>{proxima.titulo}</b> · {periodoCurto(proxima)} · {rotuloFalta(proxima, hoje)}</button> : null
      ) : (
        <>
          <div className="flex shrink-0 items-center">
            <button type="button" onClick={() => setDesloc(desloc - 1)} className="rounded-full p-1 hover:bg-canvas" aria-label="Mês anterior"><ChevronLeft className="h-4 w-4" /></button>
            <span className="hidden min-w-[9rem] text-center text-xs text-ink-muted first-letter:uppercase md:inline">{rotulo}</span>
            <button type="button" onClick={() => setDesloc(desloc + 1)} className="rounded-full p-1 hover:bg-canvas" aria-label="Próximo mês"><ChevronRight className="h-4 w-4" /></button>
          </div>
          <div className="scroll-x flex min-w-0 flex-1 gap-1.5 py-0.5">
            {q.isLoading && <span className="text-xs text-ink-soft">carregando…</span>}
            {!q.isLoading && !datas.length && <span className="whitespace-nowrap text-xs text-ink-soft">Nenhuma data nesses meses.{pode && <> <button type="button" className="underline" onClick={() => setNova(true)}>Adicionar</button></>}</span>}
            {datas.map((d) => {
              const passou = (d.data_fim ?? d.data) < hoje, agora = d.data <= hoje && (d.data_fim ?? d.data) >= hoje;
              return (
                <Popover key={`${d.id}-${d.data}`}>
                  <PopoverTrigger asChild>
                    <button type="button" className={cn("flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-1 text-xs font-semibold transition hover:brightness-110", passou && "opacity-50", agora && "ring-2 ring-offset-1 ring-offset-surface")}
                      style={{ borderColor: d.cor, background: `${d.cor}22`, ...(agora ? { ["--tw-ring-color" as string]: d.cor } : {}) }}>
                      <span className="h-2 w-2 rounded-full" style={{ background: d.cor }} />
                      <span className="text-ink-muted">{periodoCurto(d)}</span>
                      <span>{d.titulo}</span>
                      {!passou && <span className="font-normal text-ink-soft">· {rotuloFalta(d, hoje)}</span>}
                    </button>
                  </PopoverTrigger>
                  <PopoverContent className="w-80 space-y-3 p-4 text-sm" align="start">
                    <div>
                      <span className="rounded-full px-2 py-0.5 text-[11px] font-bold text-white" style={{ background: d.cor }}>{tipoTxt(d.tipo)}</span>
                      {d.recorrente && <span className="ml-1.5 text-[11px] text-ink-soft">repete {d.recorrente === "anual" ? "todo ano" : "todo mês"}</span>}
                      <h4 className="mt-1.5 text-base font-semibold">{d.titulo}</h4>
                      <p className="text-xs text-ink-muted">{periodoCurto(d)} · {rotuloFalta(d, hoje)}</p>
                    </div>
                    {d.descricao && <p className="whitespace-pre-line text-ink-muted">{d.descricao}</p>}
                    {d.pessoas.length > 0 && (
                      <div>
                        <p className="mb-1 text-[11px] font-semibold uppercase text-ink-soft">{d.pessoas.length} pessoa(s) ligada(s)</p>
                        <div className="flex flex-wrap gap-1">{d.pessoas.slice(0, 18).map((p) => <span key={p.id} title={p.nome + (p.papel === "responsavel" ? " · responsável" : "")} className={cn("flex items-center gap-1 rounded-full bg-canvas py-0.5 pl-0.5 pr-2 text-[11px]", p.papel === "responsavel" && "ring-1 ring-amber-400")}><Avatar name={p.nome} src={p.foto_url} className="h-5 w-5 text-[8px]" />{p.nome.split(" ")[0]}{p.papel === "responsavel" && "⭐"}</span>)}{d.pessoas.length > 18 && <span className="text-[11px] text-ink-soft">+{d.pessoas.length - 18}</span>}</div>
                      </div>
                    )}
                    {pode && (
                      <div className="flex flex-wrap gap-2 border-t border-line pt-3">
                        <Button size="sm" onClick={() => setEnviar(d)}><Send className="h-4 w-4" />Enviar para todos</Button>
                        <Button size="sm" variant="outline" onClick={() => setEditar(d)}><Pencil className="h-4 w-4" />{d.origem === "ical" ? "Pessoas" : "Editar"}</Button>
                      </div>
                    )}
                    {d.avisado_em && <p className="text-[11px] text-ink-soft">Avisado em {new Date(d.avisado_em).toLocaleDateString("pt-BR")}</p>}
                  </PopoverContent>
                </Popover>
              );
            })}
          </div>
          <Popover>
            <PopoverTrigger asChild><button type="button" className={cn("shrink-0 rounded-full p-1.5 hover:bg-canvas", (tipos.size || pref.minhas) && "text-brand-700")} aria-label="Filtrar datas"><SlidersHorizontal className="h-4 w-4" /></button></PopoverTrigger>
            <PopoverContent className="w-72 space-y-3 p-4 text-sm" align="end">
              <p className="text-xs font-semibold uppercase text-ink-soft">Mostrar</p>
              <div className="flex flex-wrap gap-1">{TIPOS_DATA.map((t) => { const on = tipos.has(t.value); return <button key={t.value} type="button" onClick={() => { const n = new Set(tipos); on ? n.delete(t.value) : n.add(t.value); setPref({ tipos: [...n] }); }} className={cn("flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-semibold", on ? "text-white" : "border-line text-ink-muted")} style={on ? { background: t.cor, borderColor: t.cor } : undefined}><span className="h-2 w-2 rounded-full" style={{ background: on ? "#fff" : t.cor }} />{t.label}</button>; })}</div>
              <p className="text-[11px] text-ink-soft">Nada marcado = tudo.</p>
              <button type="button" onClick={() => setPref({ minhas: !pref.minhas })} className={cn("chip h-8 px-3 text-xs", pref.minhas && "chip-on")}>Só as que eu estou ligado</button>
              <Link to="/datas-importantes" className="block text-xs underline">Ver todas · link para o iPhone/Outlook</Link>
            </PopoverContent>
          </Popover>
          {pode && <button type="button" onClick={() => setNova(true)} className="shrink-0 rounded-full p-1.5 hover:bg-canvas" aria-label="Nova data"><Plus className="h-4 w-4" /></button>}
        </>
      )}
      <DataDialog aberto={nova || !!editar} data={editar} onClose={() => { setNova(false); setEditar(null); }} />
      <EnviarDialog data={enviar} onClose={() => setEnviar(null)} />
    </div>
  );
}

function rotuloFalta(d: DataImportante, hoje: string) {
  const n = faltam(d.data, hoje);
  if (n > 1) return `em ${n} dias`;
  if (n === 1) return "amanhã";
  if (n === 0 || (d.data_fim ?? d.data) >= hoje) return "acontecendo";
  return "passou";
}
