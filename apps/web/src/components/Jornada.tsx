/**
 * Jornada do cliente (área de membros, inspirada na Kiwify): barra do mínimo necessário até o certificado, fileiras por
 * etapa com cartões verticais (o caminho que o consultor montou) e, para a equipe, o editor desse caminho.
 */
import { useState } from "react";
import { Link } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Award, CheckCircle2, GraduationCap, GripVertical, ListChecks, Lock, Medal, PlayCircle, Plus, Trash2 } from "lucide-react";
import { conteudoServe, type FiltroConteudo } from "@place2u/domain";
import { api } from "@/lib/api";
import { Badge, Button, Card, Dialog, Field, Input, Select } from "@/components/ui";
import { FiltrosConteudo } from "@/components/FiltrosConteudo";
import { cn } from "@/lib/cn";

export interface ItemJ { chave: string; tipo: "tarefa" | "aula"; ref_id: string; curso_id: string | null; titulo: string; capa: string | null; n_videos: number; fase: string; ordem: number; obrigatorio: boolean; cumprido: boolean; prazo: string | null; abordado_em: string | null; evento_id: string | null; motivo: string | null; pct_video: number | null }
export interface EtapaJ { id: string; label: string; curto: string; descricao: string; estado: "passada" | "atual" | "futura"; itens: ItemJ[] }
export interface JornadaJ { contrato: { id: string; inicio: string; fim: string; status: string; tipo: string; consultor: string }; fase_atual: string; etapas: EtapaJ[]; resumo: { obrigatorios: number; cumpridos: number; faltam: number; pct: number; proximo: string | null }; certificado: { codigo: string; emitido_em: string } | null; apto: { apto: boolean; motivo?: string | null } }
const ddmm = (iso: string) => new Date(iso).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit" });

/** barra da jornada (como a meta de faturamento da Kiwify): mínimo necessário → certificado */
export function BarraJornada({ j, linkCert }: { j: JornadaJ; linkCert?: string }) {
  const r = j.resumo;
  return (
    <div className="flex items-center gap-3">
      <span className={cn("flex h-10 w-10 shrink-0 items-center justify-center rounded-full", j.certificado ? "bg-amber-400 text-[#151b2b]" : r.faltam === 0 && r.obrigatorios ? "bg-emerald-500 text-white" : "bg-white/10 text-white")}>{j.certificado ? <Award className="h-5 w-5" /> : <Medal className="h-5 w-5" />}</span>
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline justify-between gap-2 text-sm"><b>Mínimo necessário: {r.cumpridos} de {r.obrigatorios}</b><span className="text-xs opacity-80">{j.certificado ? "certificado emitido" : r.faltam ? `faltam ${r.faltam} para o certificado` : "mínimo cumprido ✓"}</span></div>
        <div className="mt-1 h-2 overflow-hidden rounded-full bg-white/20"><div className="h-full rounded-full bg-[var(--escola,#ff6f21)] transition-all" style={{ width: `${r.pct}%` }} /></div>
        {j.certificado && linkCert && <Link to={linkCert} className="mt-1 inline-block text-xs font-semibold underline">Ver seu certificado</Link>}
      </div>
    </div>
  );
}

function Cartao({ i, href, apagado }: { i: ItemJ; href: string; apagado?: boolean }) {
  return (
    <Link to={href} className={cn("group relative w-40 shrink-0 snap-start overflow-hidden rounded-2xl border border-line bg-surface transition hover:-translate-y-0.5 hover:shadow-pop sm:w-44", apagado && "opacity-50")}>
      <div className="relative aspect-[3/4] bg-canvas">
        {i.capa ? <img src={i.capa} alt="" className="h-full w-full object-cover" loading="lazy" /> : <div className="flex h-full items-center justify-center text-white/90" style={{ background: "linear-gradient(150deg, var(--escola,#ff6f21) 0%, #151b2b 85%)" }}>{i.n_videos > 0 ? <PlayCircle className="h-12 w-12" /> : i.tipo === "aula" ? <GraduationCap className="h-12 w-12" /> : <ListChecks className="h-12 w-12" />}</div>}
        <span className="absolute left-2 top-2 flex flex-col gap-1">{i.obrigatorio ? <Badge tone="bg-[var(--escola,#ff6f21)] text-white ring-0">Obrigatório</Badge> : <Badge>Recomendado</Badge>}</span>
        {i.cumprido ? <CheckCircle2 className="absolute right-2 top-2 h-6 w-6 rounded-full bg-emerald-500 text-white" /> : i.n_videos > 0 && i.capa && <PlayCircle className="absolute bottom-2 right-2 h-8 w-8 text-white drop-shadow transition group-hover:scale-110" />}
        {i.pct_video != null && !i.cumprido && <div className="absolute inset-x-0 bottom-0 h-1 bg-black/40"><div className="h-full bg-[var(--escola,#ff6f21)]" style={{ width: `${i.pct_video}%` }} /></div>}
      </div>
      <div className="space-y-0.5 p-2.5">
        <p className="line-clamp-2 text-sm font-semibold leading-snug">{i.titulo}</p>
        <p className="text-[11px] text-ink-muted">{i.tipo === "aula" ? "Aula" : "Tarefa"}{i.abordado_em ? ` · abordado em ${ddmm(i.abordado_em)}` : ""}{i.prazo && !i.cumprido ? ` · até ${i.prazo.slice(8, 10)}/${i.prazo.slice(5, 7)}` : ""}</p>
      </div>
    </Link>
  );
}

/** "Sua jornada" do lado do cliente: fileiras por etapa, a atual em destaque, as futuras apagadas */
export function JornadaCliente({ j, linkItem }: { j: JornadaJ; linkItem: (i: ItemJ) => string }) {
  const etapas = j.etapas.filter((e) => e.itens.length || e.estado === "atual");
  return (
    <div className="space-y-6">
      {etapas.map((e) => (
        <section key={e.id}>
          <div className="mb-2 flex flex-wrap items-baseline gap-2">
            <h3 className={cn("text-base font-semibold tracking-tight", e.estado === "futura" && "text-ink-muted")}>{e.estado === "futura" && <Lock className="mr-1 inline h-4 w-4" />}{e.label}</h3>
            {e.estado === "atual" && <Badge tone="bg-[var(--escola,#ff6f21)] text-white ring-0">você está aqui</Badge>}
            {e.itens.length > 0 && <span className="text-xs text-ink-muted">{e.itens.filter((x) => x.cumprido).length}/{e.itens.length} feitos</span>}
          </div>
          {!e.itens.length ? <p className="rounded-2xl bg-canvas px-4 py-3 text-sm text-ink-muted">{e.descricao}</p> : (
            <div className="-mx-1 flex snap-x gap-3 overflow-x-auto px-1 pb-2">{e.itens.map((i) => <Cartao key={i.chave} i={i} href={linkItem(i)} apagado={e.estado === "futura" && !i.cumprido} />)}</div>
          )}
        </section>
      ))}
    </div>
  );
}

interface AulaLib { id: string; curso_id: string; curso: string; publicado: boolean; modulo: string; titulo: string; fase: string | null; publicos: string[] | null; canais: string[] | null; tipo: string | null; erros: string[] | null }
interface Reuniao { id: string; inicio: string; titulo: string }

/** Equipe: o consultor monta o caminho do cliente — etapa, ordem (arrastar), obrigatório × recomendado, reunião em que abordou. */
export function JornadaEditor({ contratoId, linkCliente, gestao }: { contratoId: string; linkCliente: string | null; gestao: boolean }) {
  const qc = useQueryClient();
  const chave = ["jornada", contratoId];
  const q = useQuery({ queryKey: chave, queryFn: () => api.get<JornadaJ>(`/api/jornada/contrato/${contratoId}`) });
  const reunioes = useQuery({ queryKey: ["jornada-reunioes", contratoId], queryFn: () => api.get<{ items: Reuniao[] }>(`/api/jornada/contrato/${contratoId}/reunioes`) });
  const setar = (j: JornadaJ) => qc.setQueryData(chave, j);
  const salvar = useMutation({ mutationFn: (b: Record<string, unknown>) => api.put<JornadaJ>(`/api/jornada/contrato/${contratoId}/item`, b), onSuccess: setar, onError: (e) => toast.error((e as Error).message) });
  const ordem = useMutation({ mutationFn: (itens: { tipo: string; ref_id: string; fase: string }[]) => api.put<JornadaJ>(`/api/jornada/contrato/${contratoId}/ordem`, { itens }), onSuccess: setar, onError: (e) => toast.error((e as Error).message) });
  const tirar = useMutation({ mutationFn: (aula: string) => api.del<JornadaJ>(`/api/jornada/contrato/${contratoId}/aula/${aula}`), onSuccess: setar, onError: (e) => toast.error((e as Error).message) });
  const [cert, setCert] = useState<{ excecao: string } | null>(null);
  const emitir = useMutation({ mutationFn: (excecao?: string) => api.post<{ codigo: string }>(`/api/jornada/contrato/${contratoId}/certificado`, excecao ? { excecao } : {}), onSuccess: (r) => { toast.success(`Certificado ${r.codigo} emitido.`); setCert(null); void qc.invalidateQueries({ queryKey: chave }); }, onError: (e) => toast.error((e as Error).message) });
  const [add, setAdd] = useState(false);
  const [arrastando, setArrastando] = useState<ItemJ | null>(null);
  const j = q.data;
  if (!j) return <Card className="p-5"><p className="text-sm text-ink-muted">Carregando a jornada…</p></Card>;
  function soltar(fase: string, antes: ItemJ | null) {
    const x = arrastando; setArrastando(null);
    if (!x || x.chave === antes?.chave) return;
    const lista = j!.etapas.flatMap((e) => e.itens).filter((i) => i.chave !== x.chave);
    const novo = { ...x, fase };
    const pos = antes ? lista.findIndex((i) => i.chave === antes.chave) : lista.map((i) => i.fase).lastIndexOf(fase) + 1;
    lista.splice(pos < 0 ? lista.length : pos, 0, novo);
    ordem.mutate(lista.map((i) => ({ tipo: i.tipo, ref_id: i.ref_id, fase: i.fase })));
  }
  return (
    <Card className="p-5">
      <div className="mb-1 flex flex-wrap items-center gap-2">
        <h2 className="font-semibold">Jornada do cliente</h2>
        <span className="text-xs text-ink-muted">mínimo necessário {j.resumo.cumpridos}/{j.resumo.obrigatorios}</span>
        <div className="ml-auto flex gap-2">
          {linkCliente && <a href={linkCliente} target="_blank" rel="noreferrer" className="chip h-8 px-3 text-xs">Ver como o cliente</a>}
          <Button size="sm" variant="outline" onClick={() => setAdd(true)}><Plus className="h-3.5 w-3.5" />Aula da biblioteca</Button>
        </div>
      </div>
      <p className="mb-3 text-xs text-ink-muted">O caminho que este cliente vê no painel dele. As tarefas do plano entram sozinhas; fixe as aulas que fazem sentido para ele. Arraste para mudar de etapa ou de ordem. Obrigatórios = mínimo necessário para o certificado.</p>
      <div className="space-y-3">
        {j.etapas.map((e) => (
          <div key={e.id} onDragOver={(ev) => ev.preventDefault()} onDrop={() => soltar(e.id, null)} className={cn("rounded-2xl border border-dashed p-3", e.estado === "atual" ? "border-brand-500/60 bg-brand-50/40" : "border-line")}>
            <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-ink-soft">{e.label}{e.estado === "atual" ? " · agora" : ""}</p>
            {!e.itens.length ? <p className="text-xs text-ink-soft">Solte aqui.</p> : (
              <ul className="space-y-1.5">{e.itens.map((i) => (
                <li key={i.chave} draggable onDragStart={() => setArrastando(i)} onDragOver={(ev) => ev.preventDefault()} onDrop={(ev) => { ev.stopPropagation(); soltar(e.id, i); }}
                  className={cn("flex flex-wrap items-center gap-2 rounded-xl bg-surface px-2 py-1.5 text-sm ring-1 ring-line", arrastando?.chave === i.chave && "opacity-40")}>
                  <GripVertical className="h-4 w-4 cursor-grab text-ink-soft" />
                  {i.cumprido ? <CheckCircle2 className="h-4 w-4 text-emerald-400" /> : <span className="h-4 w-4 rounded-full border border-line" />}
                  <span className="min-w-0 flex-1 truncate">{i.titulo}<span className="ml-1 text-[11px] text-ink-muted">{i.tipo === "aula" ? "aula" : "tarefa"}{i.pct_video != null ? ` · ${i.pct_video}% visto` : ""}</span></span>
                  <button type="button" onClick={() => salvar.mutate({ tipo: i.tipo, ref_id: i.ref_id, obrigatorio: !i.obrigatorio })} className={cn("rounded-full px-2 py-0.5 text-[11px] font-semibold", i.obrigatorio ? "bg-brand-600 text-white" : "bg-canvas text-ink-muted")}>{i.obrigatorio ? "obrigatório" : "recomendado"}</button>
                  <Select value={i.evento_id ?? ""} onChange={(ev) => salvar.mutate({ tipo: i.tipo, ref_id: i.ref_id, evento_id: ev.target.value || null })} className="h-7 w-auto max-w-[150px] text-[11px]">
                    <option value="">abordado em…</option>{(reunioes.data?.items ?? []).map((r) => <option key={r.id} value={r.id}>reunião {ddmm(r.inicio)}</option>)}
                  </Select>
                  {i.tipo === "aula" && <button type="button" aria-label="Tirar da jornada" onClick={() => tirar.mutate(i.ref_id)} className="text-coral-600"><Trash2 className="h-3.5 w-3.5" /></button>}
                </li>))}
              </ul>
            )}
          </div>
        ))}
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-line pt-3 text-sm">
        <Award className="h-4 w-4 text-amber-400" />
        {j.certificado ? <span>Certificado emitido · <a href={`/certificado/${j.certificado.codigo}`} target="_blank" rel="noreferrer" className="font-mono underline">{j.certificado.codigo}</a></span>
          : <span className="text-ink-muted">{j.apto.apto ? "Pronto para o certificado." : j.apto.motivo}</span>}
        {(j.apto.apto || gestao) && <Button size="sm" className="ml-auto" variant={j.apto.apto ? "primary" : "outline"} loading={emitir.isPending} onClick={() => (j.apto.apto ? emitir.mutate(undefined) : setCert({ excecao: "" }))}>{j.certificado ? "Reemitir certificado" : j.apto.apto ? "Emitir certificado" : "Emitir com exceção"}</Button>}
      </div>
      <Dialog open={!!cert} onOpenChange={(v) => !v && setCert(null)} size="sm" title="Emitir com exceção" description="O mínimo necessário ou o prazo ainda não fecharam. O motivo fica registrado." footer={<><Button variant="ghost" onClick={() => setCert(null)}>Voltar</Button><Button loading={emitir.isPending} onClick={() => emitir.mutate(cert!.excecao)}>Emitir</Button></>}>
        {cert && <Field label="Motivo"><Input value={cert.excecao} onChange={(e) => setCert({ excecao: e.target.value })} placeholder="Ex.: encerramento antecipado combinado com o cliente" /></Field>}
      </Dialog>
      <AdicionarAula aberto={add} onClose={() => setAdd(false)} reunioes={reunioes.data?.items ?? []} faseAtual={j.fase_atual} etapas={j.etapas}
        jaTem={new Set(j.etapas.flatMap((e) => e.itens).filter((i) => i.tipo === "aula").map((i) => i.ref_id))} onAdd={(b) => salvar.mutate({ tipo: "aula", ...b })} />
    </Card>
  );
}

function AdicionarAula({ aberto, onClose, reunioes, faseAtual, etapas, jaTem, onAdd }: { aberto: boolean; onClose: () => void; reunioes: Reuniao[]; faseAtual: string; etapas: EtapaJ[]; jaTem: Set<string>; onAdd: (b: { ref_id: string; fase: string; obrigatorio: boolean; evento_id: string | null; motivo: string | null }) => void }) {
  const aulas = useQuery({ queryKey: ["jornada-aulas"], enabled: aberto, queryFn: () => api.get<{ items: AulaLib[] }>("/api/jornada/aulas") });
  const [f, setF] = useState<FiltroConteudo>({});
  const [o, setO] = useState({ fase: "", obrigatorio: true, evento_id: "", motivo: "" });
  const lista = (aulas.data?.items ?? []).filter((a) => !jaTem.has(a.id) && conteudoServe({ ...a, descricao: `${a.curso} ${a.modulo}` }, f));
  const erros = [...new Set((aulas.data?.items ?? []).flatMap((a) => a.erros ?? []))];
  return (
    <Dialog open={aberto} onOpenChange={(v) => !v && onClose()} size="lg" title="Fixar aula na jornada" description="Escolha o que este cliente precisa ver. Ele continua podendo assistir a biblioteca toda.">
      <div className="space-y-3">
        <div className="grid gap-2 sm:grid-cols-4">
          <Field label="Etapa"><Select value={o.fase || faseAtual} onChange={(e) => setO({ ...o, fase: e.target.value })}>{etapas.map((e) => <option key={e.id} value={e.id}>{e.curto}</option>)}</Select></Field>
          <Field label="Peso"><Select value={o.obrigatorio ? "1" : ""} onChange={(e) => setO({ ...o, obrigatorio: !!e.target.value })}><option value="1">Obrigatório</option><option value="">Recomendado</option></Select></Field>
          <Field label="Abordado na reunião"><Select value={o.evento_id} onChange={(e) => setO({ ...o, evento_id: e.target.value })}><option value="">—</option>{reunioes.map((r) => <option key={r.id} value={r.id}>{ddmm(r.inicio)}</option>)}</Select></Field>
          <Field label="Por quê (opcional)"><Input value={o.motivo} onChange={(e) => setO({ ...o, motivo: e.target.value })} /></Field>
        </div>
        <FiltrosConteudo f={f} onChange={setF} erros={erros} />
        <ul className="max-h-[45vh] divide-y divide-line overflow-y-auto rounded-2xl border border-line">
          {lista.map((a) => (
            <li key={a.id} className="flex items-center gap-2 px-3 py-2 text-sm">
              <span className="min-w-0 flex-1"><b>{a.titulo}</b><span className="block text-[11px] text-ink-muted">{a.curso} · {a.modulo}{!a.publicado ? " · curso em rascunho" : ""}</span></span>
              <Button size="sm" onClick={() => { onAdd({ ref_id: a.id, fase: o.fase || faseAtual, obrigatorio: o.obrigatorio, evento_id: o.evento_id || null, motivo: o.motivo.trim() || null }); toast.success("Fixada na jornada."); }}>Fixar</Button>
            </li>))}
          {!lista.length && <li className="px-3 py-4 text-sm text-ink-muted">{aulas.isLoading ? "…" : "Nenhuma aula com esses filtros. Monte aulas em Aulas e cursos."}</li>}
        </ul>
      </div>
    </Dialog>
  );
}
