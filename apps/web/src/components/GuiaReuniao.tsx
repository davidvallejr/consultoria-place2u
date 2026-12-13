/**
 * Guia da reunião (o "briefing" da agenda do Matheus): onde paramos, anotações do consultor, o que ficou da última reunião
 * (resumo, lição de casa a cobrar, próximos passos, pontos de atenção), quanto o cliente entregou, temas sugeridos para hoje
 * e último diagnóstico. Ao vivo (`texto` da transcrição) marca os temas já falados.
 */
import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { CheckCircle2, ClipboardList, Lightbulb, ListPlus, MapPin, Plus, StickyNote } from "lucide-react";
import { Button, Input } from "@/components/ui";
import { RESULTADO_TXT } from "@/components/TarefaPagina";
import { TarefaDialog } from "@/components/PlanoAcao";
import { usePersonalizar } from "@/components/PersonalizarTela";
import { temas as T } from "@place2u/domain";
import { DesenvolverNaReuniao } from "@/components/jogo/Desenvolver";
import { api } from "@/lib/api";
import { dayMonth } from "@/lib/format";
import { diaDe } from "@/lib/agenda";
import { Badge, Select, Spinner, Textarea } from "@/components/ui";
import { cn } from "@/lib/cn";
import { useMarketplace } from "@/lib/consultoria";

export interface Guia {
  evento: { id: string; titulo: string; inicio: string; anotacoes: string | null; contrato_id: string | null };
  cliente: { id: string; nome: string; empresa: string | null; nivel: T.Nivel | null; canais: string[]; onde_paramos: string | null; contrato_tipo: string } | null;
  anterior: { evento_id: string; inicio: string; resumo: string; termometro: { nota: number; leitura: string } | null; licao_de_casa: string[]; proximos_passos: { titulo: string; responsavel: string }[]; pontos_positivos: string[]; pontos_atencao: string[]; aprovado: boolean } | null;
  tarefas: GuiaTarefa[]; nesta_reuniao: GuiaTarefa[];
  entregou: { feitas: number; total: number; atrasadas: number };
  temas_sugeridos: { id: string; motivo: string; tema: T.Tema }[];
  temas_feitos: Record<string, string>; ultimo_diagnostico: { canal: string; vendas: number | null; reputacao: number | null; nota: number | null; registrado_em: string } | null;
}
export interface GuiaTarefa { id: string; titulo: string; responsavel: string; prazo: string | null; status: string; andamento: string; passos: { feito: boolean }[]; revisao: { resultado: string; observacao: string | null } | null }
export const guiaQuery = (eventoId: string) => ({ queryKey: ["guia", eventoId], queryFn: () => api.get<Guia>(`/api/eventos/${eventoId}/guia`) });

// fora do componente: definido dentro, virava um tipo novo a cada render e os campos perdiam o foco a cada tecla
function Bloco({ icon: I, titulo, children, cor }: { icon: typeof MapPin; titulo: React.ReactNode; children: React.ReactNode; cor?: string }) {
  return <section className={cn("rounded-2xl p-3", cor ?? "bg-canvas")}><p className="mb-1 flex items-center gap-1.5 text-xs font-semibold uppercase text-ink-soft"><I className="h-3.5 w-3.5" />{titulo}</p>{children}</section>;
}

export function GuiaReuniao({ eventoId, texto = "", compacto, podeEditar = true }: { eventoId: string; texto?: string; compacto?: boolean; podeEditar?: boolean }) {
  const qc = useQueryClient();
  const q = useQuery(guiaQuery(eventoId));
  const g = q.data;
  const [anot, setAnot] = useState<string | null>(null);
  const [onde, setOnde] = useState<string | null>(null);
  useEffect(() => { setAnot(null); setOnde(null); }, [eventoId]);
  const inval = () => { qc.invalidateQueries({ queryKey: ["guia", eventoId] }); qc.invalidateQueries({ queryKey: ["ficha-cliente"] }); };
  const salvar = useMutation({ mutationFn: (b: Record<string, unknown>) => api.patch(`/api/eventos/${eventoId}/guia`, b), onSuccess: () => { inval(); }, onError: (e) => toast.error((e as Error).message) });
  const revisar = useMutation({ mutationFn: (x: { id: string; resultado: string; observacao?: string | null }) => api.post(`/api/tarefas/${x.id}/revisao`, { evento_id: eventoId, resultado: x.resultado, observacao: x.observacao ?? null }), onSuccess: () => { inval(); qc.invalidateQueries({ queryKey: ["tarefa-registros"] }); }, onError: (e) => toast.error((e as Error).message) });
  const [obs, setObs] = useState<Record<string, string>>({});
  const [aberta, setAberta] = useState<string | null>(null);
  const mkt = useMarketplace(); // temas sugeridos são de marketplace
  const { ve, botao } = usePersonalizar("guia-reuniao", [{ id: "desenvolver", label: "Desenvolver neste cliente" }, { id: "onde", label: "Onde paramos" }, { id: "anotacoes", label: "Anotações" }, { id: "anterior", label: "O que ficou da última" }, { id: "revisao", label: "Revisão da lição de casa" }, { id: "pauta", label: "Pauta de hoje" }, { id: "temas", label: "Temas sugeridos" }, { id: "diag", label: "Último diagnóstico" }]);
  // ao vivo: temas detectados na fala
  const falados = useMemo(() => (texto.length > 40 && g?.cliente ? new Set(T.detectarTemas(texto, g.cliente.nivel, g.cliente.canais).map((t) => t.id)) : new Set<string>()), [texto, g?.cliente]);
  if (q.error) return null;
  if (!g) return <Spinner />;
  const hoje = new Date().toISOString().slice(0, 10);
  const licao = g.tarefas.filter((t) => t.responsavel === "cliente");
  return (
    <div className={cn("space-y-3 text-sm", compacto && "text-[13px]")}>
      <div className="flex justify-end">{botao}</div>
      {ve("desenvolver") && g.evento.contrato_id && <DesenvolverNaReuniao contratoId={g.evento.contrato_id} podeEditar={!!podeEditar} />}
      {ve("onde") && g.cliente && (
        <Bloco icon={MapPin} titulo={<>Onde paramos {podeEditar && <Select value={g.cliente.nivel ?? ""} onChange={(e) => salvar.mutate({ nivel: e.target.value || null })} className="ml-auto h-6 w-auto px-1 py-0 text-[11px] normal-case"><option value="">nível?</option>{T.NIVEIS.map((n) => <option key={n} value={n}>{T.NIVEL_TXT[n].split(" ·")[0]}</option>)}</Select>}</>} cor="bg-amber-950/50">
          {podeEditar ? <Textarea value={onde ?? g.cliente.onde_paramos ?? ""} onChange={(e) => setOnde(e.target.value)} onBlur={() => { if (onde != null && onde !== (g.cliente!.onde_paramos ?? "")) salvar.mutate({ onde_paramos: onde }); }} placeholder="Em que ponto da consultoria o cliente está. Ex.: anúncios revisados; falta Mercado Ads e precificação." className="min-h-[52px] bg-surface text-[13px]" />
            : <p>{g.cliente.onde_paramos || <span className="text-ink-soft">Ainda não anotado.</span>}</p>}
        </Bloco>
      )}
      {ve("anotacoes") && <Bloco icon={StickyNote} titulo="Anotações para esta reunião">
        {podeEditar ? <Textarea value={anot ?? g.evento.anotacoes ?? ""} onChange={(e) => setAnot(e.target.value)} onBlur={() => { if (anot != null && anot !== (g.evento.anotacoes ?? "")) salvar.mutate({ anotacoes: anot }); }} placeholder="Ex.: vi que ainda não usa a Central de Promoções — ensinar hoje." className="min-h-[44px] bg-surface text-[13px]" />
          : <p>{g.evento.anotacoes || <span className="text-ink-soft">—</span>}</p>}
      </Bloco>}
      {!ve("anterior") ? null : g.anterior ? (
        <Bloco icon={ClipboardList} titulo={<>📌 O que ficou da última reunião · {dayMonth(diaDe(g.anterior.inicio))}{g.anterior.termometro && <Badge tone={g.anterior.termometro.leitura === "vendendo" ? "bg-emerald-950/50 text-emerald-300 ring-emerald-900" : g.anterior.termometro.leitura === "perdendo" ? "bg-coral-950 text-coral-700 ring-coral-900" : undefined}>{g.anterior.termometro.leitura} {g.anterior.termometro.nota}</Badge>}</>}>
          {g.anterior.resumo && <p className="whitespace-pre-wrap text-ink">{g.anterior.resumo}</p>}
          {g.anterior.pontos_atencao.length > 0 && <ul className="mt-2 space-y-0.5">{g.anterior.pontos_atencao.map((x, i) => <li key={i} className="text-coral-700">⚠ {x}</li>)}</ul>}
          {g.anterior.pontos_positivos.length > 0 && <ul className="mt-1 space-y-0.5">{g.anterior.pontos_positivos.slice(0, 3).map((x, i) => <li key={i} className="text-emerald-300">👍 {x}</li>)}</ul>}
        </Bloco>
      ) : g.cliente && <p className="rounded-2xl border border-dashed border-line px-3 py-2 text-center text-ink-muted">Primeira reunião registrada com este cliente.</p>}
      {ve("revisao") && licao.length > 0 && (
        <Bloco icon={CheckCircle2} titulo={<>✅ Revisão da lição de casa <span className="ml-auto normal-case">{g.entregou.feitas} de {g.entregou.total} entregues{g.entregou.atrasadas ? ` · ${g.entregou.atrasadas} atrasada(s)` : ""}</span></>}>
          <p className="mb-2 text-[11px] text-ink-muted">Bata o checklist com o cliente: o que foi feito, parcial, não feito ou precisa ser revisitado. Fica registrado como prova.</p>
          <ul className="space-y-2">{licao.map((t) => { const atr = t.status === "aberta" && !!t.prazo && String(t.prazo).slice(0, 10) < hoje, rev = t.revisao ? RESULTADO_TXT[t.revisao.resultado] : null, pas = t.passos ?? []; return (
            <li key={t.id} className="rounded-xl border border-line bg-surface px-2.5 py-2">
              <div className="flex items-start gap-2">
                <button type="button" onClick={() => setAberta(t.id)} className={cn("flex-1 text-left font-medium hover:underline", t.status === "feita" && "text-ink-muted")}>{t.titulo}</button>
                {pas.length > 0 && <span className="text-[11px] text-ink-soft">{pas.filter((p) => p.feito).length}/{pas.length}</span>}
                {t.prazo && <span className={cn("text-[11px]", atr ? "font-semibold text-coral-700" : "text-ink-soft")}>{dayMonth(String(t.prazo).slice(0, 10))}</span>}
              </div>
              {podeEditar ? (
                <div className="mt-1.5 flex flex-wrap items-center gap-1">
                  {Object.entries(RESULTADO_TXT).map(([k, r]) => <button key={k} type="button" disabled={revisar.isPending} onClick={() => revisar.mutate({ id: t.id, resultado: k, observacao: obs[t.id] })} className={cn("rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1", t.revisao?.resultado === k ? r.tone : "text-ink-muted ring-line hover:bg-canvas")}>{r.ic} {r.t}</button>)}
                  <Input value={obs[t.id] ?? t.revisao?.observacao ?? ""} onChange={(e) => setObs({ ...obs, [t.id]: e.target.value })} onBlur={() => { if (t.revisao && (obs[t.id] ?? "") !== (t.revisao.observacao ?? "")) revisar.mutate({ id: t.id, resultado: t.revisao.resultado, observacao: obs[t.id] }); }} placeholder="observação (o que faltou, combinado…)" className="h-7 min-w-[140px] flex-1 text-[11px]" />
                </div>
              ) : rev && <Badge tone={rev.tone}>{rev.ic} {rev.t}</Badge>}
            </li>); })}</ul>
        </Bloco>
      )}
      {ve("pauta") && g.cliente && g.evento.contrato_id && <PautaDeHoje eventoId={eventoId} contratoId={g.evento.contrato_id} nesta={g.nesta_reuniao ?? []} podeEditar={podeEditar} onAbrir={setAberta} onMudou={inval} />}
      {ve("temas") && mkt && g.temas_sugeridos.length > 0 && (
        <Bloco icon={Lightbulb} titulo={<>💡 Temas sugeridos para hoje{falados.size > 0 && <span className="ml-auto normal-case text-emerald-400">{[...falados].filter((id) => g.temas_sugeridos.some((s) => s.id === id)).length} já falados</span>}</>}>
          <ul className="space-y-1.5">{g.temas_sugeridos.map((s) => <li key={s.id} className={cn("rounded-xl border px-2.5 py-1.5", falados.has(s.id) ? "border-emerald-900 bg-emerald-950/50" : "border-line bg-surface")}><span className="font-semibold">{falados.has(s.id) ? "✓ " : ""}{s.tema.titulo}</span><span className="text-ink-muted"> — {s.motivo}</span>{!compacto && <p className="mt-0.5 text-[12px] text-ink-muted">{s.tema.resumo}</p>}</li>)}</ul>
          {falados.size > 0 && [...falados].filter((id) => !g.temas_sugeridos.some((s) => s.id === id)).length > 0 && <p className="mt-1.5 text-[11px] text-ink-muted">Também falado: {[...falados].filter((id) => !g.temas_sugeridos.some((s) => s.id === id)).map((id) => T.temaPorId(id)?.titulo).filter(Boolean).join(" · ")}</p>}
        </Bloco>
      )}
      {ve("diag") && g.ultimo_diagnostico && <p className="text-[12px] text-ink-muted">📈 Último diagnóstico ({g.ultimo_diagnostico.canal}, {dayMonth(String(g.ultimo_diagnostico.registrado_em).slice(0, 10))}): vendas {g.ultimo_diagnostico.vendas != null ? `R$ ${Number(g.ultimo_diagnostico.vendas).toLocaleString("pt-BR")}` : "—"} · reputação {g.ultimo_diagnostico.reputacao ?? "—"} · nota {g.ultimo_diagnostico.nota ?? "—"}</p>}
      <TarefaDialog tarefaId={aberta} onClose={() => { setAberta(null); inval(); }} podeEditar={podeEditar} />
    </div>
  );
}

interface TreinoLista { id: string; titulo: string; frente: string | null; responsavel: string; passos: string[]; usos: number }
/** "+" da pauta: puxa um treino da biblioteca ou cria um novo — nasce no plano do cliente, ligado a esta reunião. */
function PautaDeHoje({ eventoId, contratoId, nesta, podeEditar, onAbrir, onMudou }: { eventoId: string; contratoId: string; nesta: GuiaTarefa[]; podeEditar: boolean; onAbrir: (id: string) => void; onMudou: () => void }) {
  const [modo, setModo] = useState<null | "biblioteca" | "novo" | "aula">(null);
  // aula para assistir: fixa na jornada do cliente como obrigatória, "abordada nesta reunião" — vira mínimo necessário
  const aulas = useQuery({ queryKey: ["jornada-aulas"], enabled: modo === "aula", queryFn: () => api.get<{ items: { id: string; curso: string; modulo: string; titulo: string }[] }>("/api/jornada/aulas") });
  const fixar = useMutation({
    mutationFn: (aula: string) => api.put(`/api/jornada/contrato/${contratoId}/item`, { tipo: "aula", ref_id: aula, obrigatorio: true, evento_id: eventoId }),
    onSuccess: () => { toast.success("Aula na jornada do cliente: obrigatória, abordada nesta reunião."); setModo(null); setBusca(""); },
    onError: (e) => toast.error((e as Error).message),
  });
  const [busca, setBusca] = useState("");
  const [novo, setNovo] = useState({ titulo: "", responsavel: "cliente" });
  const treinos = useQuery({ queryKey: ["treinos"], enabled: modo === "biblioteca", queryFn: () => api.get<{ items: TreinoLista[] }>("/api/treinos") });
  const add = useMutation({
    mutationFn: (b: Record<string, unknown>) => api.post<{ id: string }>(`/api/eventos/${eventoId}/pauta`, b),
    onSuccess: (r) => { toast.success("Adicionado ao plano do cliente."); setModo(null); setBusca(""); setNovo({ titulo: "", responsavel: "cliente" }); onMudou(); onAbrir(r.id); },
    onError: (e) => toast.error((e as Error).message),
  });
  const norm = (x: string) => x.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const lista = (treinos.data?.items ?? []).filter((t) => !busca || norm(`${t.titulo} ${t.frente ?? ""}`).includes(norm(busca))).slice(0, 30);
  return (
    <section className="rounded-2xl bg-canvas p-3">
      <p className="mb-1 flex items-center gap-1.5 text-xs font-semibold uppercase text-ink-soft"><ListPlus className="h-3.5 w-3.5" />Pauta de hoje · plano novo</p>
      {nesta.length > 0 ? <ul className="mb-2 space-y-1">{nesta.map((t) => <li key={t.id}><button type="button" onClick={() => onAbrir(t.id)} className="flex w-full items-center gap-2 rounded-xl border border-line bg-surface px-2.5 py-1.5 text-left hover:border-brand-300"><span className="flex-1 font-medium">{t.titulo}</span><Badge>{t.responsavel === "cliente" ? "cliente" : t.responsavel === "especialista" ? "consultor" : t.responsavel}</Badge>{t.passos?.length > 0 && <span className="text-[11px] text-ink-soft">{t.passos.length} itens</span>}</button></li>)}</ul>
        : <p className="mb-2 text-[12px] text-ink-muted">O que for combinado hoje vira tarefa com passo a passo e checklist — o cliente já vê no painel dele.</p>}
      {podeEditar && !modo && <div className="flex gap-2"><Button size="sm" variant="outline" onClick={() => setModo("biblioteca")}><Plus className="h-4 w-4" />Da biblioteca</Button><Button size="sm" variant="outline" onClick={() => setModo("novo")}><Plus className="h-4 w-4" />Criar novo</Button><Button size="sm" variant="outline" onClick={() => setModo("aula")}><Plus className="h-4 w-4" />Aula para assistir</Button></div>}
      {modo === "aula" && (
        <div className="space-y-2">
          <div className="flex gap-2"><Input autoFocus value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar aula (título ou curso)" className="h-8 text-xs" /><Button size="sm" variant="ghost" onClick={() => setModo(null)}>Cancelar</Button></div>
          {aulas.isLoading ? <Spinner /> : <ul className="max-h-64 space-y-1 overflow-y-auto">{(aulas.data?.items ?? []).filter((a) => !busca || norm(`${a.titulo} ${a.curso} ${a.modulo}`).includes(norm(busca))).slice(0, 30).map((a) => (
            <li key={a.id}><button type="button" disabled={fixar.isPending} onClick={() => fixar.mutate(a.id)} className="w-full rounded-xl border border-line bg-surface px-2.5 py-1.5 text-left text-xs hover:border-brand-300"><b>{a.titulo}</b><span className="block text-ink-muted">{a.curso} · {a.modulo}</span></button></li>))}
          </ul>}
        </div>
      )}
      {modo === "biblioteca" && (
        <div className="space-y-2">
          <div className="flex gap-2"><Input autoFocus value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar treino (título ou frente)" className="h-8 text-xs" /><Button size="sm" variant="ghost" onClick={() => setModo(null)}>Fechar</Button></div>
          {treinos.isLoading ? <Spinner /> : <ul className="max-h-64 space-y-1 overflow-y-auto">{lista.map((t) => <li key={t.id}><button type="button" disabled={add.isPending} onClick={() => add.mutate({ treino_id: t.id, responsavel: t.responsavel })} className="flex w-full items-center gap-2 rounded-xl border border-line bg-surface px-2.5 py-1.5 text-left text-[12px] hover:border-brand-300"><span className="flex-1">{t.titulo}</span><span className="text-ink-soft">{t.frente ?? "Geral"} · {t.passos.length} passos</span></button></li>)}</ul>}
        </div>
      )}
      {modo === "novo" && (
        <div className="flex flex-wrap gap-2">
          <Input autoFocus value={novo.titulo} onChange={(e) => setNovo({ ...novo, titulo: e.target.value })} onKeyDown={(e) => e.key === "Enter" && novo.titulo.trim().length > 1 && add.mutate(novo)} placeholder="Ex.: Ajustar títulos dos 10 anúncios curva A" className="h-8 min-w-[200px] flex-1 text-xs" />
          <Select value={novo.responsavel} onChange={(e) => setNovo({ ...novo, responsavel: e.target.value })} className="h-8 w-auto text-xs"><option value="cliente">cliente</option><option value="especialista">consultor</option><option value="equipe">equipe Place2u</option></Select>
          <Button size="sm" loading={add.isPending} disabled={novo.titulo.trim().length < 2} onClick={() => add.mutate(novo)}>Criar e abrir</Button>
          <Button size="sm" variant="ghost" onClick={() => setModo(null)}>Cancelar</Button>
        </div>
      )}
    </section>
  );
}
