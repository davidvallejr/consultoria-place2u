/**
 * Jornada do cliente (área de membros, inspirada na Kiwify): barra do mínimo necessário até o certificado, fileiras por
 * etapa com cartões verticais (o caminho que o consultor montou) e, para a equipe, o editor desse caminho.
 */
import { useState } from "react";
import { Link } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Award, CheckCircle2, GraduationCap, GripVertical, ListChecks, Lock, Medal, PlayCircle, Plus, Trash2 } from "lucide-react";
import { conteudoServe, jornada as JD, type FiltroConteudo } from "@place2u/domain";
const J_ETAPAS = JD.ETAPAS;
import { api } from "@/lib/api";
import { Button, Card, Dialog, Field, Input, Select } from "@/components/ui";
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
    <Link to={href} className={cn("objeto group relative w-[200px] shrink-0 snap-start sm:w-[224px]", apagado && "opacity-45")}>
      <div className="relative aspect-[4/3] overflow-hidden bg-canvas">
        {i.capa ? <img src={i.capa} alt="" className="h-full w-full object-cover transition duration-500 group-hover:scale-[1.03]" loading="lazy" />
          : <div className="flex h-full items-center justify-center text-[var(--escola,#ff6f21)]" style={{ background: "color-mix(in srgb, var(--escola, #ff6f21) 9%, rgb(var(--c-surface)))" }}>{i.n_videos > 0 ? <PlayCircle className="h-10 w-10" strokeWidth={1.5} /> : i.tipo === "aula" ? <GraduationCap className="h-10 w-10" strokeWidth={1.5} /> : <ListChecks className="h-10 w-10" strokeWidth={1.5} />}</div>}
        {i.cumprido && <span className="absolute inset-0 flex items-center justify-center bg-black/35"><CheckCircle2 className="h-11 w-11 text-white" /></span>}
        {i.pct_video != null && !i.cumprido && <div className="absolute inset-x-3 bottom-3 h-1 overflow-hidden rounded-full bg-white/35"><div className="h-full rounded-full bg-white" style={{ width: `${i.pct_video}%` }} /></div>}
      </div>
      <div className="p-3.5">
        <p className="flex items-center gap-1.5 text-xs text-ink-muted">{i.obrigatorio && <span className="h-1.5 w-1.5 rounded-full bg-[var(--escola,#ff6f21)]" aria-hidden />}{i.obrigatorio ? "Essencial" : "Recomendado"}</p>
        <p className="mt-1 line-clamp-2 text-[15px] font-semibold leading-snug">{i.titulo}</p>
        {i.cumprido ? <p className="mt-1.5 text-xs text-ink-muted">Feito</p> : i.prazo ? <p className="mt-1.5 text-xs text-ink-muted">Até {i.prazo.slice(8, 10)}/{i.prazo.slice(5, 7)}</p> : i.abordado_em ? <p className="mt-1.5 text-xs text-ink-muted">Combinado em {ddmm(i.abordado_em)}</p> : null}
      </div>
    </Link>
  );
}

/** "Sua jornada" do lado do cliente: fileiras por etapa, a atual em destaque, as futuras apagadas */
export function JornadaCliente({ j, linkItem }: { j: JornadaJ; linkItem: (i: ItemJ) => string }) {
  const etapas = j.etapas.filter((e) => e.itens.length || e.estado === "atual");
  return (
    <div className="space-y-10">
      {etapas.map((e) => (
        <section key={e.id}>
          <div className="mb-4 flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <h3 className={cn("text-xl font-semibold", e.estado === "futura" && "text-ink-muted")}>{e.estado === "futura" && <Lock className="mr-1.5 inline h-4 w-4 align-[-2px]" />}{e.label.replace(/ \(.*\)$/, "")}</h3>
            {e.estado === "atual" && <span className="text-sm font-medium text-[var(--escola,#ff6f21)]">Você está aqui</span>}
            {e.itens.length > 0 && <span className="text-sm text-ink-soft">{e.itens.filter((x) => x.cumprido).length} de {e.itens.length} feitos</span>}
          </div>
          {!e.itens.length ? <p className="max-w-xl text-ink-muted">{e.descricao}</p> : (
            <div className="-mx-4 flex scroll-px-4 snap-x gap-4 overflow-x-auto px-4 pb-6 pt-1 sm:-mx-1 sm:px-1">{e.itens.map((i) => <Cartao key={i.chave} i={i} href={linkItem(i)} apagado={e.estado === "futura" && !i.cumprido} />)}</div>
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

/**
 * "Criar o plano para o cliente" a partir dos conteúdos selecionados na biblioteca: escolhe o cliente, se é obrigatório,
 * a etapa, o prazo e a reunião em que foi combinado; opcionalmente avisa o cliente no WhatsApp. Depois leva à ficha dele.
 */
export function CriarPlanoDialog({ selecionados, contratos, aberto, onClose, onCriado }: { selecionados: { id: string; titulo: string }[]; contratos: { id: string; label: string; cliente_id?: string }[]; aberto: boolean; onClose: () => void; onCriado: () => void }) {
  const [o, setO] = useState({ contrato: "", obrigatorio: true, fase: "", prazo: "", evento_id: "", avisar: false });
  const [busca, setBusca] = useState("");
  const norm = (x: string) => x.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const lista = contratos.filter((x) => !busca || norm(x.label).includes(norm(busca)) || x.id === o.contrato);
  const contrato = o.contrato || lista[0]?.id || "";
  const reunioes = useQuery({ queryKey: ["jornada-reunioes", contrato], enabled: aberto && !!contrato, queryFn: () => api.get<{ items: Reuniao[] }>(`/api/jornada/contrato/${contrato}/reunioes`) });
  const [feito, setFeito] = useState<{ criadas: number; ja_estavam: number; sem_acesso: number; avisados: number } | null>(null);
  const criar = useMutation({
    mutationFn: () => api.post<{ criadas: number; ja_estavam: number; sem_acesso: number; avisados: number }>(`/api/jornada/contrato/${contrato}/plano`, { treinos: selecionados.map((s) => s.id), obrigatorio: o.obrigatorio, fase: o.fase || null, prazo: o.prazo || null, evento_id: o.evento_id || null, avisar: o.avisar }),
    onSuccess: (r) => { setFeito(r); onCriado(); }, onError: (e) => toast.error((e as Error).message),
  });
  const k = contratos.find((x) => x.id === contrato);
  const fechar = () => { setFeito(null); onClose(); };
  return (
    <Dialog open={aberto} onOpenChange={(v) => !v && fechar()} size="md" title={feito ? "Plano criado" : "Criar o plano para o cliente"} description={feito ? undefined : `${selecionados.length} conteúdo(s) viram deveres de casa com passo a passo e vídeo medido, na jornada do cliente.`}
      footer={feito ? <><Button variant="ghost" onClick={fechar}>Fechar</Button>{k?.cliente_id && <Link to={`/clientes/${k.cliente_id}`} onClick={fechar} className="inline-flex h-10 items-center rounded-full bg-brand-600 px-4 text-sm font-semibold text-white">Abrir a ficha e o relatório</Link>}</>
        : <><Button variant="ghost" onClick={fechar}>Cancelar</Button><Button loading={criar.isPending} disabled={!contrato} onClick={() => criar.mutate()}>Criar o plano{o.avisar ? " e avisar" : ""}</Button></>}>
      {feito ? (
        <div className="space-y-1 text-sm">
          <p><b>{feito.criadas}</b> conteúdo(s) entraram no plano de {k?.label.split(" · ")[0]}.</p>
          {feito.ja_estavam > 0 && <p className="text-ink-muted">{feito.ja_estavam} já estavam no plano dele (não repeti).</p>}
          {feito.sem_acesso > 0 && <p className="text-ink-muted">{feito.sem_acesso} são de outro setor e ficaram de fora.</p>}
          {o.avisar && <p className="text-ink-muted">{feito.avisados ? "Aviso no WhatsApp na fila (sai pela automação de deveres de casa)." : "Sem aviso: cliente sem WhatsApp ou automação desligada."}</p>}
          <p className="pt-2 text-ink-muted">Na ficha do cliente, o "Relatório do cliente" mostra o que ele abriu, quanto assistiu e o que concluiu.</p>
        </div>
      ) : (
        <div className="space-y-3">
          <ul className="max-h-32 space-y-0.5 overflow-y-auto rounded-xl bg-canvas p-2 text-xs">{selecionados.map((s) => <li key={s.id}>• {s.titulo}</li>)}</ul>
          <Field label="Cliente"><div className="space-y-1.5"><Input value={busca} onChange={(e) => { setBusca(e.target.value); setO({ ...o, contrato: "", evento_id: "" }); }} placeholder="Buscar cliente…" className="h-9" /><Select value={contrato} onChange={(e) => setO({ ...o, contrato: e.target.value, evento_id: "" })}>{lista.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}</Select></div></Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Peso na jornada"><Select value={o.obrigatorio ? "1" : ""} onChange={(e) => setO({ ...o, obrigatorio: !!e.target.value })}><option value="1">Obrigatório (mínimo necessário)</option><option value="">Recomendado</option></Select></Field>
            <Field label="Etapa"><Select value={o.fase} onChange={(e) => setO({ ...o, fase: e.target.value })}><option value="">A fase de cada conteúdo</option>{J_ETAPAS.map((e) => <option key={e.id} value={e.id}>{e.curto}</option>)}</Select></Field>
            <Field label="Prazo (opcional)" hint="Vazio: o prazo padrão de cada conteúdo."><Input type="date" value={o.prazo} onChange={(e) => setO({ ...o, prazo: e.target.value })} /></Field>
            <Field label="Combinado na reunião"><Select value={o.evento_id} onChange={(e) => setO({ ...o, evento_id: e.target.value })}><option value="">—</option>{(reunioes.data?.items ?? []).map((r) => <option key={r.id} value={r.id}>{ddmm(r.inicio)}</option>)}</Select></Field>
          </div>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="h-4 w-4 accent-emerald-600" checked={o.avisar} onChange={(e) => setO({ ...o, avisar: e.target.checked })} />Avisar o cliente no WhatsApp com a lista e o link</label>
        </div>
      )}
    </Dialog>
  );
}

interface LinhaConsumo { chave: string; tipo: "tarefa" | "aula"; ref_id: string; titulo: string; etapa: string; obrigatorio: boolean; n_videos: number; prazo: string | null; enviado_em: string | null; aberto_em: string | null; aberturas: number; pessoas: number; ultimo_em: string | null; pct: number | null; sem_ver: number; status: keyof typeof STATUS_CONSUMO }
const STATUS_CONSUMO = { nao_abriu: "Não abriu", abriu: "Abriu, não assistiu", assistindo: "Começou e parou", concluido: "Concluído" } as const;
const COR_STATUS: Record<keyof typeof STATUS_CONSUMO, string> = { nao_abriu: "text-coral-700", abriu: "text-amber-300", assistindo: "text-amber-300", concluido: "text-emerald-400" };
/** Relatório do cliente: o que foi enviado, aberto, assistido (de verdade) e concluído — para cobrar com dado na reunião. */
export function RelatorioConsumo({ contratoId }: { contratoId: string }) {
  const q = useQuery({ queryKey: ["consumo", contratoId], queryFn: () => api.get<{ resumo: { total: number } & Record<keyof typeof STATUS_CONSUMO, number>; linhas: LinhaConsumo[]; minimo: JornadaJ["resumo"] }>(`/api/jornada/contrato/${contratoId}/consumo`) });
  const [filtro, setFiltro] = useState<"" | keyof typeof STATUS_CONSUMO>("");
  const d = q.data;
  if (!d || !d.linhas.length) return null;
  const quando = (iso: string | null) => (iso ? new Date(iso).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "—");
  const linhas = d.linhas.filter((l) => !filtro || l.status === filtro);
  return (
    <Card className="p-5">
      <div className="mb-1 flex flex-wrap items-center gap-2"><h2 className="font-semibold">Relatório do cliente: o que foi visto</h2><span className="text-xs text-ink-muted">mínimo necessário {d.minimo.cumpridos}/{d.minimo.obrigatorios}</span></div>
      <p className="mb-3 text-xs text-ink-muted">Cada conteúdo do plano e da jornada: quando foi enviado, quando o cliente abriu, quanto do vídeo foi assistido de verdade (sem pular) e se concluiu.</p>
      <div className="mb-3 grid grid-cols-2 gap-2 sm:grid-cols-4">{(Object.keys(STATUS_CONSUMO) as (keyof typeof STATUS_CONSUMO)[]).map((s) => (
        <button key={s} type="button" onClick={() => setFiltro(filtro === s ? "" : s)} className={cn("rounded-2xl border p-3 text-left transition", filtro === s ? "border-brand-500 bg-brand-50" : "border-line bg-canvas hover:border-brand-300")}>
          <p className={cn("text-2xl font-bold tabular-nums", COR_STATUS[s])}>{d.resumo[s]}</p><p className="text-xs text-ink-muted">{STATUS_CONSUMO[s]}</p>
        </button>))}
      </div>
      <div className="overflow-x-auto"><table className="w-full min-w-[640px] text-sm">
        <thead><tr className="text-left text-xs text-ink-muted"><th className="py-1 pr-2 font-medium">Conteúdo</th><th className="pr-2 font-medium">Enviado</th><th className="pr-2 font-medium">Abriu</th><th className="pr-2 font-medium">Vídeo</th><th className="font-medium">Situação</th></tr></thead>
        <tbody>{linhas.map((l) => (
          <tr key={l.chave} className="border-t border-line align-top">
            <td className="py-2 pr-2"><b>{l.titulo}</b><span className="block text-[11px] text-ink-muted">{l.tipo === "aula" ? "Aula" : "Tarefa"} · {l.etapa} · {l.obrigatorio ? "obrigatório" : "recomendado"}{l.prazo ? ` · até ${l.prazo.slice(8, 10)}/${l.prazo.slice(5, 7)}` : ""}</span></td>
            <td className="pr-2 text-xs">{quando(l.enviado_em)}</td>
            <td className="pr-2 text-xs">{quando(l.aberto_em)}{l.aberturas > 1 ? ` · ${l.aberturas} dias` : ""}{l.pessoas > 1 ? ` · ${l.pessoas} pessoas` : ""}</td>
            <td className="pr-2 text-xs tabular-nums">{l.n_videos ? (l.pct != null ? `${l.pct}%` : "0%") : "sem vídeo"}{l.sem_ver ? <span className="block text-coral-700">clicou "concluí" sem ver</span> : null}</td>
            <td className={cn("text-xs font-semibold", COR_STATUS[l.status])}>{STATUS_CONSUMO[l.status]}</td>
          </tr>))}
        </tbody>
      </table></div>
    </Card>
  );
}
