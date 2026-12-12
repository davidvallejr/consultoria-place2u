/**
 * Biblioteca de treinos (MFIT): modelos de tarefa com frente, checklist e passo a passo em imagens/vídeos, reaproveitáveis
 * entre clientes. 20 vêm com o sistema; a equipe edita, cria e aplica a um contrato.
 */
import { useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Dumbbell, Link2, Plus, Search, SlidersHorizontal, Trash2, Upload } from "lucide-react";
import { ETAPAS_DO_MOMENTO, SETORES, FAIXAS, FAIXA_TXT, FASES, FASE_TXT, MOMENTOS, NICHOS, PUBLICOS, TIPOS_CONTEUDO, conteudoServe, serveMomento, temas as T, type Fase, type FaixaFaturamento, type FiltroConteudo, type Momento } from "@place2u/domain";
import { Classificacao, FiltrosConteudo } from "@/components/FiltrosConteudo";
import { CriarPlanoDialog } from "@/components/Jornada";
import { MontarPlano } from "@/components/MontarPlano";
import { api } from "@/lib/api";
import { useMe } from "@/lib/session";
import { BlocosEditor, type Bloco } from "@/components/TarefaPagina";
import { Badge, Button, Dialog, Field, Input, LoadError, PageHeader, Select, Spinner, Textarea } from "@/components/ui";
import { MidiaView, RESP_TXT, type Midia, type Resp } from "@/components/PlanoAcao";
import { cn } from "@/lib/cn";

export interface Treino { id: string; titulo: string; frente: string | null; descricao: string | null; passos: string[]; responsavel: Resp; prazo_dias: number; tema_id: string | null; canal: string | null; nivel: string | null; midias: Midia[]; padrao: boolean; ativo: boolean; usos: number; fase: Fase | null; semana: number | null; nichos: string[] | null; ufs: string[] | null; faixas: FaixaFaturamento[] | null; fonte: string | null; blocos: Bloco[]; publicos: string[]; canais: string[]; tipo: string | null; erros: string[]; pode_editar?: boolean }
const VAZIO: Omit<Treino, "id" | "padrao" | "ativo" | "usos"> = { titulo: "", frente: null, descricao: "", passos: [], responsavel: "cliente", prazo_dias: 7, tema_id: null, canal: null, nivel: null, midias: [], fase: null, semana: null, nichos: null, ufs: null, faixas: null, fonte: null, blocos: [], publicos: [], canais: [], tipo: null, erros: [] };

/** Seletor "aplicar a um cliente" (usado aqui e na ficha do cliente) */
export function AplicarTreinoDialog({ treino, contratos, onClose, onFeito }: { treino: Treino | null; contratos: { id: string; label: string }[]; onClose: () => void; onFeito?: () => void }) {
  const [contrato, setContrato] = useState("");
  const aplicar = useMutation({ mutationFn: () => api.post(`/api/treinos/${treino!.id}/aplicar`, { contrato_id: contrato || contratos[0]?.id }), onSuccess: () => { toast.success(`“${treino!.titulo}” entrou no plano do cliente.`); onFeito?.(); onClose(); }, onError: (e) => toast.error((e as Error).message) });
  return (
    <Dialog open={!!treino} onOpenChange={(v) => !v && onClose()} size="sm" title="Aplicar treino" description={treino?.titulo} footer={<><Button variant="ghost" onClick={onClose}>Cancelar</Button><Button loading={aplicar.isPending} disabled={!contratos.length} onClick={() => aplicar.mutate()}>Aplicar</Button></>}>
      {!contratos.length ? <p className="text-sm text-ink-muted">Nenhum contrato ativo.</p> : <Field label="Contrato do cliente"><Select value={contrato || contratos[0]?.id} onChange={(e) => setContrato(e.target.value)}>{contratos.map((k) => <option key={k.id} value={k.id}>{k.label}</option>)}</Select></Field>}
      {treino && <p className="mt-2 text-xs text-ink-muted">Vira uma tarefa com {treino.passos.length} passo(s), {treino.midias.length} mídia(s), responsável {RESP_TXT[treino.responsavel]}, prazo de {treino.prazo_dias} dias.</p>}
    </Dialog>
  );
}

/** Duas formas de usar: buscar e montar o plano do cliente (a do dia a dia) ou cuidar da biblioteca. */
export default function TreinosPage() {
  const loc = useLocation();
  const [gerenciar, setGerenciar] = useState(() => !!(loc.state as { novo?: unknown } | null)?.novo);
  return gerenciar ? <Biblioteca onBuscar={() => setGerenciar(false)} /> : <MontarPlano onGerenciar={() => setGerenciar(true)} />;
}

function Biblioteca({ onBuscar }: { onBuscar: () => void }) {
  const me = useMe();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["treinos"], queryFn: () => api.get<{ items: Treino[] }>("/api/treinos") });
  const contratos = useQuery({ queryKey: ["contratos"], queryFn: () => api.get<{ items: { id: string; status: string; cliente_id: string; cliente_empresa: string | null; cliente_nome: string; especialista_nome: string; tipo: string }[] }>("/api/contratos") });
  const [busca, setBusca] = useState("");
  const [frente, setFrente] = useState("");
  const [fase, setFase] = useState<"" | Fase | "sem">("");
  const [quem, setQuem] = useState<"" | "cliente" | "equipe">("");
  const [filtro, setFiltro] = useState<FiltroConteudo>({});
  const [momento, setMomento] = useState<"" | Momento>("");
  const [playbook, setPlaybook] = useState("");
  // selecionar conteúdos → "Criar o plano para o cliente"
  const [sel, setSel] = useState<Map<string, string>>(new Map());
  const [criarPlano, setCriarPlano] = useState(false);
  const marcar = (t: { id: string; titulo: string }) => setSel((m) => { const n = new Map(m); if (n.has(t.id)) n.delete(t.id); else n.set(t.id, t.titulo); return n; });
  const [avancado, setAvancado] = useState(false);
  const [edit, setEdit] = useState<(typeof VAZIO & { id?: string }) | null>(null);
  const [aplicar, setAplicar] = useState<Treino | null>(null);
  // vindo de Dúvidas frequentes → "Criar treino/aula": abre o formulário já preenchido (tipo, erro, canal, exemplos)
  const loc = useLocation(); const nav = useNavigate();
  useEffect(() => { const novo = (loc.state as { novo?: Partial<typeof VAZIO> } | null)?.novo; if (novo) { setEdit({ ...VAZIO, ...novo }); nav(".", { replace: true, state: null }); } }, [loc.state, nav]);
  const [novoPasso, setNovoPasso] = useState("");
  const [link, setLink] = useState("");
  const inval = () => qc.invalidateQueries({ queryKey: ["treinos"] });
  const salvar = useMutation({
    mutationFn: (f: typeof VAZIO & { id?: string }) => { const b = { ...f, descricao: f.descricao || null }; return f.id ? api.patch(`/api/treinos/${f.id}`, b) : api.post("/api/treinos", b); },
    onSuccess: () => { toast.success("Treino salvo."); setEdit(null); inval(); }, onError: (e) => toast.error((e as Error).message),
  });
  const desativar = useMutation({ mutationFn: (id: string) => api.patch(`/api/treinos/${id}`, { ativo: false }), onSuccess: () => { setEdit(null); inval(); }, onError: (e) => toast.error((e as Error).message) });
  const subir = useMutation({ mutationFn: (f: File) => { const fd = new FormData(); fd.append("arquivo", f); return api.post<Midia>(`/api/treinos/${edit!.id}/midias`, fd); }, onSuccess: (m) => { setEdit((e) => e && { ...e, midias: [...e.midias, m] }); inval(); }, onError: (e) => toast.error((e as Error).message) });
  const colar = useMutation({ mutationFn: () => api.post<Midia>(`/api/treinos/${edit!.id}/midias`, { url: link.trim() }), onSuccess: (m) => { setEdit((e) => e && { ...e, midias: [...e.midias, m] }); setLink(""); inval(); }, onError: (e) => toast.error((e as Error).message) });
  const errosUsados = [...new Set((q.data?.items ?? []).flatMap((t) => t.erros ?? []))].sort();
  const itens = (q.data?.items ?? []).filter((t) => conteudoServe(t, filtro)).filter((t) => (!momento || serveMomento(t, momento)) && (!playbook || (t.publicos ?? []).includes(playbook)) && (!frente || t.frente === frente) && (!fase || (fase === "sem" ? !t.fase : t.fase === fase)) && (!quem || (quem === "cliente" ? t.responsavel === "cliente" : t.responsavel !== "cliente")) && (!busca || `${t.titulo} ${t.descricao ?? ""} ${t.frente ?? ""} ${(t.nichos ?? []).join(" ")} ${(t.ufs ?? []).join(" ")} ${t.fonte ?? ""}`.toLowerCase().includes(busca.toLowerCase())));
  const frentes = [...new Set((q.data?.items ?? []).map((t) => t.frente ?? "Geral"))];
  const contratosAtivos = (contratos.data?.items ?? []).filter((k) => k.status === "ativo").map((k) => ({ id: k.id, cliente_id: k.cliente_id, label: `${k.cliente_empresa || k.cliente_nome} · ${k.tipo} · ${k.especialista_nome.split(" ")[0]}` }));
  return (
    <div className="page py-6">
      <PageHeader title="Biblioteca de treinos" subtitle="O processo de treinamento da Place2u em treinos: deveres de casa do cliente e rotina da equipe, por fase da jornada e segmentados por nicho, região e faixa de faturamento. Vieram dos playbooks e das vitórias; edite e crie os seus." actions={me.data?.papel !== "marketing" && <><Button variant="outline" onClick={onBuscar}><Search className="h-4 w-4" />Buscar e montar plano</Button><Button onClick={() => setEdit({ ...VAZIO })}><Plus className="h-4 w-4" />Novo treino</Button></>} />
      {/* simples por padrão: o momento do seller + busca; o resto mora em "Filtros avançados" */}
      <div className="mb-4 space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-full bg-surface p-1 ring-1 ring-line">{([["", "Todos"], ...MOMENTOS.map((m) => [m.id, m.label])] as [string, string][]).map(([v, n]) => (
            <button key={v} type="button" onClick={() => { setMomento(v as typeof momento); setFase(""); }} className={cn("h-10 rounded-full px-5 text-sm font-semibold transition", momento === v ? "bg-brand-600 text-white shadow-soft" : "text-ink-muted hover:text-ink")}>{n}</button>))}
          </div>
          <Input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar treino…" className="h-11 min-w-[200px] flex-1" />
          {/* playbook do setor: o conteúdo de cada área (a gestão vê todos; cada pessoa, os setores dela) */}
          {(() => { const meus = me.data?.isAdmin || me.data?.papel === "head" ? SETORES : SETORES.filter((s) => (me.data?.setores ?? []).includes(s.id) || (me.data?.coordena ?? []).includes(s.id));
            return meus.length > 0 && <Select value={playbook} onChange={(e) => setPlaybook(e.target.value)} className="h-11 w-auto"><option value="">Todos os playbooks</option>{meus.map((s) => <option key={s.id} value={s.id}>Playbook · {s.label}</option>)}</Select>; })()}
          {(() => { const n = (frente ? 1 : 0) + (fase && !(momento && ETAPAS_DO_MOMENTO[momento].includes(fase as Fase)) ? 1 : 0) + (quem ? 1 : 0) + (filtro.publicos?.length ?? 0) + (filtro.canais?.length ?? 0) + (filtro.tipo ? 1 : 0) + (filtro.erro ? 1 : 0);
            return <Button variant={avancado || n ? "primary" : "outline"} onClick={() => setAvancado(!avancado)}><SlidersHorizontal className="h-4 w-4" />Filtros avançados{n ? ` (${n})` : ""}</Button>; })()}
        </div>
        {momento && (
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="mr-1 text-sm text-ink-muted">{MOMENTOS.find((m) => m.id === momento)?.dica}</span>
            {ETAPAS_DO_MOMENTO[momento].map((f) => <button key={f} type="button" onClick={() => setFase(fase === f ? "" : f)} className={cn("chip h-8 px-3 text-xs", fase === f && "chip-on")}>{FASES.find((x) => x.id === f)?.curto}</button>)}
          </div>
        )}
        {avancado && (
          <div className="card space-y-3 p-4">
            <div className="flex flex-wrap items-center gap-1"><span className="mr-1 w-16 text-[11px] font-semibold uppercase text-ink-soft">Frente</span>{["", ...frentes].map((f) => <button key={f} type="button" onClick={() => setFrente(f)} className={cn("chip h-8 px-3 text-xs", frente === f && "chip-on")}>{f || "Todas"}</button>)}</div>
            <div className="flex flex-wrap items-center gap-1"><span className="mr-1 w-16 text-[11px] font-semibold uppercase text-ink-soft">Etapa</span>{([["", "Todas"], ...FASES.map((f) => [f.id, f.curto] as [string, string]), ["sem", "Sem fase"]] as [string, string][]).map(([v, n]) => <button key={v} type="button" onClick={() => setFase(v as typeof fase)} className={cn("chip h-8 px-3 text-xs", fase === v && "chip-on")}>{n}{v && v !== "sem" && <span className="text-ink-soft">{(q.data?.items ?? []).filter((t) => t.fase === v).length}</span>}</button>)}</div>
            <div className="flex flex-wrap items-center gap-1"><span className="mr-1 w-16 text-[11px] font-semibold uppercase text-ink-soft">De quem</span>{([["", "Todos"], ["cliente", "Deveres de casa"], ["equipe", "Rotina da equipe"]] as const).map(([v, n]) => <button key={v} type="button" onClick={() => setQuem(v)} className={cn("chip h-8 px-3 text-xs", quem === v && "chip-on")}>{n}</button>)}</div>
            <FiltrosConteudo f={filtro} onChange={setFiltro} erros={errosUsados} />
            <button type="button" className="text-xs text-ink-muted underline" onClick={() => { setFrente(""); setFase(""); setQuem(""); setFiltro({}); }}>limpar os filtros avançados</button>
          </div>
        )}
        <p className="text-xs text-ink-soft">{itens.length} treino(s)</p>
      </div>
      {fase && fase !== "sem" && <p className="mb-3 text-sm text-ink-muted">{FASES.find((f) => f.id === fase)?.descricao}</p>}
      {q.error ? <LoadError error={q.error} retry={() => q.refetch()} /> : !q.data ? <Spinner /> : (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {itens.map((t) => (
            <article key={t.id} className={cn("card relative flex flex-col gap-2 p-4", sel.has(t.id) && "ring-2 ring-brand-500")}>
              {t.midias.find((m) => m.tipo === "imagem") && <img src={t.midias.find((m) => m.tipo === "imagem")!.url} alt="" className="h-28 w-full rounded-xl object-cover" loading="lazy" />}
              <div className="flex items-start gap-2"><Dumbbell className="mt-0.5 h-4 w-4 shrink-0 text-brand-700" /><h3 className="flex-1 font-semibold leading-tight">{t.titulo}</h3></div>
              <p className="line-clamp-2 text-xs text-ink-muted">{t.descricao}</p>
              <div className="flex flex-wrap gap-1 text-[11px]"><Badge>{t.frente ?? "Geral"}</Badge><Badge>{RESP_TXT[t.responsavel]}</Badge>{t.fase && <Badge tone="bg-brand-50 text-brand-900 ring-brand-300">{FASES.find((f) => f.id === t.fase)?.curto}{t.semana ? ` · sem. ${t.semana}` : ""}</Badge>}{t.tipo && <Badge tone="bg-violet-950/50 text-violet-300 ring-violet-900">{TIPOS_CONTEUDO.find((x) => x.id === t.tipo)?.label ?? t.tipo}</Badge>}{t.publicos?.map((p) => <Badge key={p}>{PUBLICOS.find((x) => x.id === p)?.label ?? p}</Badge>)}{t.nivel && <Badge>{t.nivel}</Badge>}{(t.canais?.length ? t.canais : t.canal ? [t.canal] : []).map((c) => <Badge key={c}>{c}</Badge>)}{t.erros?.map((x) => <Badge key={x} tone="bg-coral-950 text-coral-700 ring-coral-900">⚠ {x}</Badge>)}{t.nichos?.map((n) => <Badge key={n} tone="bg-sky-950/50 text-sky-300 ring-sky-900">{n}</Badge>)}{t.ufs?.map((u) => <Badge key={u} tone="bg-emerald-950/50 text-emerald-300 ring-emerald-900">{u}</Badge>)}{t.faixas?.map((x) => <Badge key={x} tone="bg-amber-950/50 text-amber-300 ring-amber-900">{FAIXA_TXT[x].replace("/mês", "")}</Badge>)}<span className="ml-auto text-ink-soft">{t.passos.length} passos · {t.midias.length} mídias{t.usos ? ` · usado ${t.usos}×` : ""}</span></div>
              <div className="mt-auto flex gap-2 pt-1">{me.data?.papel !== "marketing" && <label className={cn("flex h-8 cursor-pointer items-center gap-1.5 rounded-full border px-2.5 text-xs font-semibold", sel.has(t.id) ? "border-brand-500 bg-brand-50 text-brand-800" : "border-line")} title="Selecionar para criar o plano do cliente"><input type="checkbox" className="h-4 w-4 accent-brand-600" checked={sel.has(t.id)} onChange={() => marcar(t)} />{sel.has(t.id) ? "✓" : "Selecionar"}</label>}<Button size="sm" className="h-8 flex-1" onClick={() => setAplicar(t)}>Aplicar</Button>{me.data?.papel !== "marketing" && t.pode_editar !== false && <Button size="sm" variant="outline" className="h-8" onClick={() => setEdit({ ...t })}>Editar</Button>}</div>
            </article>
          ))}
          {!itens.length && <p className="col-span-full p-8 text-center text-sm text-ink-muted">Nenhum treino aqui.</p>}
        </div>
      )}
      {sel.size > 0 && (
        <div className="fixed inset-x-0 bottom-24 z-40 flex justify-center px-4">
          <div className="flex flex-wrap items-center gap-2 rounded-full bg-ink px-4 py-2 text-sm text-canvas shadow-pop">
            <b>{sel.size} selecionado(s)</b>
            <button type="button" className="text-xs underline opacity-80" onClick={() => setSel(new Map())}>limpar</button>
            <Button size="sm" onClick={() => setCriarPlano(true)}>Criar o plano para o cliente</Button>
          </div>
        </div>
      )}
      <CriarPlanoDialog aberto={criarPlano} onClose={() => setCriarPlano(false)} onCriado={() => setSel(new Map())} contratos={contratosAtivos} selecionados={[...sel].map(([id, titulo]) => ({ id, titulo }))} />
      <AplicarTreinoDialog treino={aplicar} contratos={contratosAtivos} onClose={() => setAplicar(null)} />
      <Dialog open={!!edit} onOpenChange={(v) => !v && setEdit(null)} size="lg" title={edit?.id ? "Editar treino" : "Novo treino"} description="Título, frente, como fazer, checklist de passos e o passo a passo em imagens/vídeos."
        footer={edit && <>{edit.id && !(q.data?.items.find((t) => t.id === edit.id)?.padrao) && <Button variant="ghost" className="mr-auto text-coral-600" onClick={() => { if (confirm("Tirar este treino da biblioteca?")) desativar.mutate(edit.id!); }}><Trash2 className="h-4 w-4" />Remover</Button>}<Button variant="ghost" onClick={() => setEdit(null)}>Cancelar</Button><Button loading={salvar.isPending} disabled={edit.titulo.trim().length < 3} onClick={() => salvar.mutate(edit)}>Salvar</Button></>}>
        {edit && (
          <div className="space-y-3">
            <Field label="Título"><Input value={edit.titulo} onChange={(e) => setEdit({ ...edit, titulo: e.target.value })} autoFocus /></Field>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <Field label="Frente"><Select value={edit.frente ?? ""} onChange={(e) => setEdit({ ...edit, frente: e.target.value || null })}><option value="">Geral</option>{T.FRENTES.map((f) => <option key={f} value={f}>{f}</option>)}</Select></Field>
              <Field label="Responsável"><Select value={edit.responsavel} onChange={(e) => setEdit({ ...edit, responsavel: e.target.value as Resp })}>{(Object.keys(RESP_TXT) as Resp[]).map((r) => <option key={r} value={r}>{RESP_TXT[r]}</option>)}</Select></Field>
              <Field label="Prazo (dias)"><Input type="number" min={1} max={90} value={edit.prazo_dias} onChange={(e) => setEdit({ ...edit, prazo_dias: Number(e.target.value) || 7 })} /></Field>
              <Field label="Nível"><Select value={edit.nivel ?? ""} onChange={(e) => setEdit({ ...edit, nivel: e.target.value || null })}><option value="">Todos</option>{T.NIVEIS.map((n) => <option key={n} value={n}>{n}</option>)}</Select></Field>
            </div>
            <Field label="Como fazer (descrição)"><Textarea value={edit.descricao ?? ""} onChange={(e) => setEdit({ ...edit, descricao: e.target.value })} className="min-h-[56px]" /></Field>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <Field label="Fase do processo"><Select value={edit.fase ?? ""} onChange={(e) => setEdit({ ...edit, fase: (e.target.value || null) as Fase | null })}><option value="">Sem fase</option>{FASES.map((f) => <option key={f.id} value={f.id}>{FASE_TXT[f.id]}</option>)}</Select></Field>
              <Field label="Semana (do início)"><Input type="number" min={1} max={52} value={edit.semana ?? ""} onChange={(e) => setEdit({ ...edit, semana: e.target.value ? Number(e.target.value) : null })} /></Field>
              <Field label="Fonte"><Input value={edit.fonte ?? ""} onChange={(e) => setEdit({ ...edit, fonte: e.target.value || null })} placeholder="Playbook · vitória" /></Field>
            </div>
            <Classificacao v={{ publicos: edit.publicos ?? [], canais: edit.canais ?? [], tipo: edit.tipo ?? null, erros: edit.erros ?? [] }} onChange={(c) => setEdit({ ...edit, ...c })} sugestoes={errosUsados} />
            <Field label="Só para estes perfis (vazio = todos)" hint="Nichos, UFs ou regiões (SUL, SUDESTE, NORDESTE, NORTE, CENTRO-OESTE) e faixas de faturamento. Clique para marcar.">
              <div className="flex flex-wrap gap-1">{NICHOS.map((n) => { const on = edit.nichos?.includes(n); return <button key={n} type="button" onClick={() => setEdit({ ...edit, nichos: on ? (edit.nichos ?? []).filter((x) => x !== n) : [...(edit.nichos ?? []), n] })} className={cn("chip h-7 px-2 text-[11px]", on && "chip-on")}>{n}</button>; })}</div>
              <div className="mt-2 flex flex-wrap gap-1">{FAIXAS.map((f) => { const on = edit.faixas?.includes(f.id); return <button key={f.id} type="button" onClick={() => setEdit({ ...edit, faixas: on ? (edit.faixas ?? []).filter((x) => x !== f.id) : [...(edit.faixas ?? []), f.id] })} className={cn("chip h-7 px-2 text-[11px]", on && "chip-on")}>{f.label}</button>; })}</div>
              <Input value={(edit.ufs ?? []).join(", ")} onChange={(e) => setEdit({ ...edit, ufs: e.target.value.split(",").map((x) => x.trim().toUpperCase()).filter(Boolean) })} placeholder="UFs ou regiões: SP, RJ, SUL, NORDESTE" className="mt-2 h-9 text-xs" />
            </Field>
            <Field label={`Checklist · ${edit.passos.length} passos`}>
              <ol className="space-y-1">{edit.passos.map((p, i) => <li key={i} className="flex items-center gap-2 text-sm"><span className="w-5 text-ink-soft">{i + 1}.</span><Input value={p} onChange={(e) => setEdit({ ...edit, passos: edit.passos.map((x, j) => (j === i ? e.target.value : x)) })} className="h-8 flex-1 text-sm" /><button type="button" aria-label="Remover passo" onClick={() => setEdit({ ...edit, passos: edit.passos.filter((_, j) => j !== i) })} className="text-ink-soft hover:text-coral-600"><Trash2 className="h-3.5 w-3.5" /></button></li>)}</ol>
              <div className="mt-2 flex gap-2"><Input value={novoPasso} onChange={(e) => setNovoPasso(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && novoPasso.trim()) { e.preventDefault(); setEdit({ ...edit, passos: [...edit.passos, novoPasso.trim()] }); setNovoPasso(""); } }} placeholder="Novo passo (Enter adiciona)" className="h-9 text-sm" /><Button size="sm" variant="outline" className="h-9" disabled={!novoPasso.trim()} onClick={() => { setEdit({ ...edit, passos: [...edit.passos, novoPasso.trim()] }); setNovoPasso(""); }}><Plus className="h-4 w-4" /></Button></div>
            </Field>
            <Field label="Conteúdo (passo a passo como no Notion)" hint={edit.id ? "Texto, títulos, passos numerados, imagens, vídeos e links. Vai junto quando o treino é aplicado ao cliente." : "Salve o treino primeiro para subir imagens e vídeos."}>
              <BlocosEditor chave={edit.id ?? "novo"} titulo={edit.titulo} onChecklist={(itens) => setEdit((e) => e && { ...e, passos: [...e.passos, ...itens].slice(0, 20) })} blocos={edit.blocos ?? []} onSalvar={(b) => setEdit((e) => e && { ...e, blocos: b })} subir={(f) => { if (!edit.id) return Promise.reject(new Error("Salve o treino primeiro.")); const fd = new FormData(); fd.append("arquivo", f); return api.post<{ tipo: "imagem" | "video"; url: string }>(`/api/treinos/${edit.id}/arquivo`, fd); }} />
            </Field>
            <Field label={`Anexos (imagens e vídeos soltos) · ${edit.midias.length}`} hint={edit.id ? undefined : "Salve o treino primeiro para subir arquivos; links podem ser colados depois."}>
              {edit.midias.length > 0 && <div className="grid grid-cols-3 gap-2">{edit.midias.map((m, i) => <div key={i} className="relative"><MidiaView m={m} compacto /><button type="button" aria-label="Remover" onClick={() => setEdit({ ...edit, midias: edit.midias.filter((_, j) => j !== i) })} className="absolute right-1 top-1 rounded-full bg-surface/90 p-1 text-coral-600 shadow"><Trash2 className="h-3.5 w-3.5" /></button></div>)}</div>}
              {edit.id && <div className="mt-2 flex flex-wrap gap-2">
                <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-dashed border-line bg-surface px-3 py-2 text-xs font-semibold hover:border-brand-300"><Upload className="h-4 w-4" />{subir.isPending ? "Enviando…" : "Subir imagem ou vídeo"}<input type="file" accept="image/*,video/*" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) subir.mutate(f); e.target.value = ""; }} /></label>
                <Input value={link} onChange={(e) => setLink(e.target.value)} placeholder="Link de vídeo (YouTube, Loom, Drive)" className="h-9 w-72 text-xs" /><Button size="sm" variant="outline" className="h-9" disabled={!/^https?:\/\//.test(link.trim())} loading={colar.isPending} onClick={() => colar.mutate()}><Link2 className="h-3.5 w-3.5" /></Button>
              </div>}
            </Field>
          </div>
        )}
      </Dialog>
    </div>
  );
}
