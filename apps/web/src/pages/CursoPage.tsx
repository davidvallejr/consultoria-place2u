/**
 * Editor do curso (gestão): capa, descrição, publicar/incluso no contrato, módulos e aulas. Aula = treino da biblioteca;
 * o conteúdo (vídeo com capa, transcrição → passo a passo, checklist) se edita aqui mesmo, no editor de blocos.
 * Acesso avulso: libera o curso para um cliente (a "venda", sem gateway).
 */
import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ArrowDown, ArrowLeft, ArrowUp, Film, GraduationCap, ImagePlus, Plus, Trash2, X } from "lucide-react";
import { PUBLICOS, SETORES, conteudoServe, type FiltroConteudo } from "@place2u/domain";
import { api } from "@/lib/api";
import { podeTela, useMe } from "@/lib/session";
import { Dinheiro } from "@/components/proposta/Dinheiro";
import { liberado } from "@/components/panel/menu";
import { Badge, Button, Card, Dialog, Field, Input, LoadError, Select, Spinner, Switch, Textarea } from "@/components/ui";
import { BlocosEditor, type Bloco } from "@/components/TarefaPagina";
import { cn } from "@/lib/cn";
import { FiltrosConteudo } from "@/components/FiltrosConteudo";
import type { Treino } from "@/pages/TreinosPage";

interface Aula { id: string; treino_id: string; titulo: string; tipo: string | null; n_blocos: number; tem_video: boolean }
interface Curso { id: string; titulo: string; descricao: string | null; capa_url: string | null; capa_vertical_url?: string | null; secao?: string | null; publicos?: string[]; produtos?: string[]; pode_editar?: boolean; publicado: boolean; incluso_no_contrato: boolean; modulos: { id: string; titulo: string; aulas: Aula[] }[]; acessos: { cliente_id: string; nome: string; empresa: string | null; liberado_em: string }[] }

interface AulaVenda { id: string; liberacao: "livre" | "paga" | null; preco_centavos: number | null }
interface Portal { portal: boolean; preco_aula_centavos: number | null; preco_padrao_centavos: number; link: string | null; aulas: AulaVenda[] }
/** na linha da aula: como ela aparece no portal de cursos. Vazio = 1º módulo aberto, o resto pago */
function VendaDaAula({ a, aberta, preco }: { a: AulaVenda; aberta: boolean; preco: number }) {
  const qc = useQueryClient(), [valor, setValor] = useState(a.preco_centavos ?? preco);
  const m = useMutation({ mutationFn: (b: Partial<AulaVenda>) => api.patch(`/api/portal-cursos/aulas/${a.id}`, b), onSuccess: () => qc.invalidateQueries({ queryKey: ["portal-cursos"] }), onError: (e) => toast.error((e as Error).message) });
  const paga = a.liberacao ? a.liberacao === "paga" : !aberta;
  return <span className="flex items-center gap-1.5">
    {paga && <span className="flex items-center gap-1 text-xs text-ink-muted" onBlur={() => { const v = valor && valor !== preco ? valor : null; if (v !== a.preco_centavos) m.mutate({ preco_centavos: v }); }}>R$<Dinheiro valor={valor} onChange={setValor} className="h-8 w-20 px-3 text-xs" /></span>}
    <Select aria-label="No portal" value={paga ? "paga" : "livre"} onChange={(e) => m.mutate({ liberacao: e.target.value as "livre" | "paga" })} className="h-8 w-28 text-xs"><option value="livre">Aberta</option><option value="paga">Paga</option></Select>
  </span>;
}

export default function CursoPage() {
  const { id = "" } = useParams();
  const me = useMe();
  const nav = useNavigate();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["curso", id], queryFn: () => api.get<Curso>(`/api/cursos/${id}`) });
  // monta o curso: a gestão ou quem coordena o setor dele (o servidor diz em pode_editar)
  const gestao = !!q.data?.pode_editar;
  const ehGestao = !!me.data && (me.data.isAdmin || me.data.papel === "head");
  const produtos = useQuery({ queryKey: ["produtos-clientes"], enabled: gestao, queryFn: () => api.get<{ items: string[] }>("/api/cursos/produtos") });
  // portal: aula aberta ou paga, e o preço dela (só diretoria e heads)
  const portal = useQuery({ queryKey: ["portal-cursos", "curso", id], enabled: ehGestao && podeTela(me.data, "/portal-cursos"), queryFn: () => api.get<Portal>(`/api/portal-cursos/cursos/${id}`) });
  const noPortal = !!portal.data?.portal;
  const [desc, setDesc] = useState<string | null>(null);
  const [titulo, setTitulo] = useState<string | null>(null);
  const [addEm, setAddEm] = useState<string | null>(null); // módulo recebendo aula
  const [aulaAberta, setAulaAberta] = useState<string | null>(null); // treino_id
  const inval = () => { qc.invalidateQueries({ queryKey: ["curso", id] }); qc.invalidateQueries({ queryKey: ["cursos"] }); };
  const erro = (e: unknown) => toast.error((e as Error).message);
  const patch = useMutation({ mutationFn: (b: Record<string, unknown>) => api.patch(`/api/cursos/${id}`, b), onSuccess: inval, onError: erro });
  const capa = useMutation({ mutationFn: (f: File) => { const fd = new FormData(); fd.append("arquivo", f); return api.post(`/api/cursos/${id}/capa`, fd); }, onSuccess: inval, onError: erro });
  const poster = useMutation({ mutationFn: (f: File) => { const fd = new FormData(); fd.append("arquivo", f); return api.post(`/api/cursos/${id}/capa?vertical=1`, fd); }, onSuccess: inval, onError: erro });
  const novoModulo = useMutation({ mutationFn: () => api.post(`/api/cursos/${id}/modulos`, { titulo: `Módulo ${(q.data?.modulos.length ?? 0) + 1}` }), onSuccess: inval, onError: erro });
  const renomear = useMutation({ mutationFn: (x: { mid: string; titulo: string }) => api.patch(`/api/cursos/modulos/${x.mid}`, { titulo: x.titulo }), onSuccess: inval, onError: erro });
  const tirarModulo = useMutation({ mutationFn: (mid: string) => api.del(`/api/cursos/modulos/${mid}`), onSuccess: inval, onError: erro });
  const ordem = useMutation({ mutationFn: (b: { modulos?: string[]; aulas?: string[] }) => api.put(`/api/cursos/${id}/ordem`, b), onSuccess: inval, onError: erro });
  const tirarAula = useMutation({ mutationFn: (aid: string) => api.del(`/api/cursos/aulas/${aid}`), onSuccess: inval, onError: erro });
  const apagar = useMutation({ mutationFn: () => api.del(`/api/cursos/${id}`), onSuccess: () => { qc.invalidateQueries({ queryKey: ["cursos"] }); nav("/cursos"); }, onError: erro });
  if (q.error) return <div className="page py-6"><LoadError error={q.error} retry={() => q.refetch()} /></div>;
  if (!q.data) return <div className="flex h-[40vh] items-center justify-center"><Spinner className="h-7 w-7" /></div>;
  const k = q.data;
  const mover = <T extends { id: string }>(xs: T[], i: number, d: -1 | 1) => { const j = i + d; if (j < 0 || j >= xs.length) return null; const n = xs.map((x) => x.id); [n[i], n[j]] = [n[j]!, n[i]!]; return n; };
  return (
    <div className="page py-6">
      <Link to="/cursos" className="mb-3 inline-flex items-center gap-1.5 text-sm font-medium text-ink-muted hover:text-ink"><ArrowLeft className="h-4 w-4" />Aulas e cursos</Link>
      <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
        <div className="space-y-4">
          <Card className="overflow-hidden">
            <label className={gestao ? "group relative block cursor-pointer" : "block"}>
              {k.capa_url ? <img src={k.capa_url} alt="" className="aspect-[3/1] w-full object-cover" /> : <div className="flex aspect-[3/1] w-full items-center justify-center bg-canvas"><GraduationCap className="h-10 w-10 text-ink-soft" /></div>}
              {gestao && <span className="absolute bottom-2 right-2 inline-flex items-center gap-1 rounded-full bg-black/60 px-3 py-1 text-xs font-semibold text-white"><ImagePlus className="h-3.5 w-3.5" />{capa.isPending ? "enviando…" : k.capa_url ? "Trocar capa" : "Colocar capa"}</span>}
              {gestao && <input type="file" accept="image/*" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) capa.mutate(f); }} />}
            </label>
            <div className="space-y-3 p-5">
              {gestao ? <Input value={titulo ?? k.titulo} onChange={(e) => setTitulo(e.target.value)} onBlur={() => { if (titulo && titulo.trim() !== k.titulo) patch.mutate({ titulo: titulo.trim() }); }} className="h-11 border-transparent bg-transparent px-0 text-2xl font-bold hover:border-line" /> : <h1 className="text-2xl font-bold">{k.titulo}</h1>}
              {gestao ? <Textarea value={desc ?? k.descricao ?? ""} onChange={(e) => setDesc(e.target.value)} onBlur={() => { if (desc != null && desc !== (k.descricao ?? "")) patch.mutate({ descricao: desc || null }); }} placeholder="Para quem é o curso e o que a pessoa sai sabendo fazer." className="min-h-[60px]" /> : k.descricao && <p className="text-sm text-ink-muted">{k.descricao}</p>}
              {gestao && (
                <div className="flex flex-wrap items-end gap-3 border-t border-line pt-3">
                  <label className="relative block w-20 shrink-0 cursor-pointer overflow-hidden rounded-xl border border-line bg-canvas" title="Pôster vertical (2:3) da escola">
                    {k.capa_vertical_url ? <img src={k.capa_vertical_url} alt="" className="aspect-[2/3] w-full object-cover" /> : <span className="flex aspect-[2/3] items-center justify-center p-1 text-center text-[10px] text-ink-muted">{poster.isPending ? "enviando…" : "pôster 2:3"}</span>}
                    <input type="file" accept="image/*" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) poster.mutate(f); }} />
                  </label>
                  <Field label="Quem vê" hint="Setores da equipe (vazio = todo o time) e Cliente (vai para a área do cliente). Ex.: financeiro → Financeiro + Cliente.">
                    <div className="flex flex-wrap gap-1">{PUBLICOS.filter((x) => ehGestao || x.id === "cliente" || (me.data?.coordena ?? []).includes(x.id)).map((x) => { const on = (k.publicos ?? []).includes(x.id); return <button key={x.id} type="button" onClick={() => patch.mutate({ publicos: on ? (k.publicos ?? []).filter((y) => y !== x.id) : [...(k.publicos ?? []), x.id] })} className={cn("chip h-8 px-3 text-xs", on && "chip-on")}>{x.label}</button>; })}</div>
                  </Field>
                  {(!(k.publicos ?? []).length || (k.publicos ?? []).includes("cliente")) && <Field label="Só clientes com o produto" hint="Vazio = todo cliente com contrato. Ex.: só quem tem gestão empresarial.">
                    <div className="flex max-h-28 flex-wrap gap-1 overflow-y-auto">{(produtos.data?.items ?? []).map((x) => { const on = (k.produtos ?? []).includes(x); return <button key={x} type="button" onClick={() => patch.mutate({ produtos: on ? (k.produtos ?? []).filter((y) => y !== x) : [...(k.produtos ?? []), x] })} className={cn("chip h-7 px-2 text-[11px]", on && "chip-on")}>{x}</button>; })}</div>
                  </Field>}
                  <Field label="Seção na escola" hint="Vazio: agrupa pela plataforma do título (Mercado Livre, Shopee, ERP…). Escreva aqui para usar outro nome."><Input defaultValue={k.secao ?? ""} onBlur={(e) => { const v = e.target.value.trim(); if (v !== (k.secao ?? "")) patch.mutate({ secao: v || null }); }} className="h-9 w-72" /></Field>
                </div>
              )}
            </div>
          </Card>
          {k.modulos.map((m, mi) => (
            <Card key={m.id} className="p-4">
              <div className="mb-2 flex items-center gap-2">
                {gestao ? <Input defaultValue={m.titulo} onBlur={(e) => { const t = e.target.value.trim(); if (t && t !== m.titulo) renomear.mutate({ mid: m.id, titulo: t }); }} className="h-9 flex-1 border-transparent bg-transparent px-1 font-semibold hover:border-line" /> : <h2 className="flex-1 font-semibold">{m.titulo}</h2>}
                <span className="text-xs text-ink-soft">{m.aulas.length} aulas</span>
                {gestao && <>
                  <button type="button" aria-label="Subir módulo" onClick={() => { const n = mover(k.modulos, mi, -1); if (n) ordem.mutate({ modulos: n }); }} className="rounded p-1 hover:bg-canvas"><ArrowUp className="h-4 w-4" /></button>
                  <button type="button" aria-label="Descer módulo" onClick={() => { const n = mover(k.modulos, mi, 1); if (n) ordem.mutate({ modulos: n }); }} className="rounded p-1 hover:bg-canvas"><ArrowDown className="h-4 w-4" /></button>
                  <button type="button" aria-label="Apagar módulo" onClick={() => { if (confirm(`Apagar o módulo "${m.titulo}"? As aulas continuam na biblioteca.`)) tirarModulo.mutate(m.id); }} className="rounded p-1 text-ink-soft hover:bg-canvas hover:text-coral-600"><Trash2 className="h-4 w-4" /></button>
                </>}
              </div>
              <ol className="space-y-1">
                {m.aulas.map((a, ai) => (
                  <li key={a.id} className="group flex flex-wrap items-center gap-2 rounded-xl border border-line bg-surface px-3 py-2">
                    <span className="w-5 text-xs text-ink-soft">{ai + 1}</span>
                    <button type="button" onClick={() => setAulaAberta(a.treino_id)} className="min-w-40 flex-1 text-left text-sm font-medium hover:text-brand-800 hover:underline">{a.titulo}</button>
                    {a.tem_video && <Film className="h-3.5 w-3.5 text-ink-soft" />}
                    {!noPortal && <span className="text-[11px] text-ink-soft">{a.n_blocos} blocos</span>}
                    {noPortal && (() => { const v = portal.data!.aulas.find((x) => x.id === a.id); return v && <VendaDaAula a={v} aberta={m.id === k.modulos.find((x) => x.aulas.length)?.id} preco={portal.data!.preco_aula_centavos ?? portal.data!.preco_padrao_centavos} />; })()}
                    {gestao && <span className="flex opacity-40 transition group-hover:opacity-100">
                      <button type="button" aria-label="Subir aula" onClick={() => { const n = mover(m.aulas, ai, -1); if (n) ordem.mutate({ aulas: n }); }} className="rounded p-1 hover:bg-canvas"><ArrowUp className="h-3.5 w-3.5" /></button>
                      <button type="button" aria-label="Descer aula" onClick={() => { const n = mover(m.aulas, ai, 1); if (n) ordem.mutate({ aulas: n }); }} className="rounded p-1 hover:bg-canvas"><ArrowDown className="h-3.5 w-3.5" /></button>
                      <button type="button" aria-label="Tirar do curso" onClick={() => tirarAula.mutate(a.id)} className="rounded p-1 hover:bg-canvas hover:text-coral-600"><X className="h-3.5 w-3.5" /></button>
                    </span>}
                  </li>
                ))}
                {!m.aulas.length && <li className="text-sm text-ink-muted">Sem aulas ainda.</li>}
              </ol>
              {gestao && <Button size="sm" variant="outline" className="mt-2" onClick={() => setAddEm(m.id)}><Plus className="h-4 w-4" />Adicionar aula</Button>}
            </Card>
          ))}
          {gestao && <Button variant="outline" loading={novoModulo.isPending} onClick={() => novoModulo.mutate()}><Plus className="h-4 w-4" />Novo módulo</Button>}
        </div>
        <div className="space-y-4">
          <Card className="space-y-3 p-5">
            <h2 className="font-semibold">Publicação</h2>
            <Switch checked={k.publicado} disabled={!gestao} onChange={(v) => patch.mutate({ publicado: v })} label="Publicado" description="Rascunho não aparece para nenhum cliente." />
            <Switch checked={k.incluso_no_contrato} disabled={!gestao} onChange={(v) => patch.mutate({ incluso_no_contrato: v })} label="Incluso no contrato" description="Todo cliente com contrato ativo vê. Desligado, só quem for liberado avulso." />
            {gestao && <button type="button" onClick={() => { if (confirm(`Apagar o curso "${k.titulo}"? As aulas continuam na biblioteca.`)) apagar.mutate(); }} className="text-xs text-coral-600 underline">apagar curso</button>}
          </Card>
          {portal.data && <Card className="space-y-2 p-5"><h2 className="font-semibold">Portal de cursos</h2><p className="text-sm text-ink-muted">{noPortal ? "Na lista, escolha quais aulas são abertas e quais são pagas." : "Este curso está fora do portal."}</p><Link to={`/portal-cursos/${id}`} className="inline-block text-sm font-semibold underline">{noPortal ? "Preço e página de divulgação" : "Colocar no portal"}</Link></Card>}
          {ehGestao && me.data && liberado(me.data, "trilhas") && <AtribuirCard curso={k} />}
          <AcessosCard curso={k} podeTirar={gestao} onMudou={inval} />
        </div>
      </div>
      <AdicionarAula moduloId={addEm} onClose={() => setAddEm(null)} onFeito={(treinoId) => { setAddEm(null); inval(); if (treinoId) setAulaAberta(treinoId); }} />
      <AulaEditor treinoId={aulaAberta} onClose={() => { setAulaAberta(null); inval(); }} podeEditar={gestao} />
    </div>
  );
}

/** Escolher um treino da biblioteca (com os filtros de público, canal, tipo e erro) ou criar uma aula nova. */
function AdicionarAula({ moduloId, onClose, onFeito }: { moduloId: string | null; onClose: () => void; onFeito: (treinoId: string | null) => void }) {
  const [filtro, setFiltro] = useState<FiltroConteudo>({});
  const [nova, setNova] = useState("");
  const qc = useQueryClient();
  const treinos = useQuery({ queryKey: ["treinos"], enabled: !!moduloId, queryFn: () => api.get<{ items: Treino[] }>("/api/treinos") });
  const add = useMutation({ mutationFn: (b: { treino_id?: string; titulo?: string }) => api.post<{ treino_id: string }>(`/api/cursos/modulos/${moduloId}/aulas`, b), onSuccess: async (r, b) => { toast.success("Aula adicionada."); setNova(""); if (b.titulo) await qc.invalidateQueries({ queryKey: ["treinos"] }); onFeito(b.titulo ? r.treino_id : null); }, onError: (e) => toast.error((e as Error).message) });
  const itens = (treinos.data?.items ?? []).filter((t) => conteudoServe(t, filtro)).slice(0, 60);
  const erros = [...new Set((treinos.data?.items ?? []).flatMap((t) => t.erros ?? []))].sort();
  return (
    <Dialog open={!!moduloId} onOpenChange={(v) => !v && onClose()} size="lg" title="Adicionar aula" description="Crie uma aula nova (o conteúdo você monta em seguida) ou escolha um treino da biblioteca.">
      <div className="space-y-3">
        <div className="flex gap-2"><Input value={nova} onChange={(e) => setNova(e.target.value)} onKeyDown={(e) => e.key === "Enter" && nova.trim().length > 1 && add.mutate({ titulo: nova.trim() })} placeholder="Título da aula nova" className="h-10" /><Button loading={add.isPending} disabled={nova.trim().length < 2} onClick={() => add.mutate({ titulo: nova.trim() })}><Plus className="h-4 w-4" />Criar e montar</Button></div>
        <Input value={filtro.busca ?? ""} onChange={(e) => setFiltro({ ...filtro, busca: e.target.value })} placeholder="Buscar na biblioteca…" className="h-10" />
        <FiltrosConteudo f={filtro} onChange={(f) => setFiltro({ ...f, busca: filtro.busca })} erros={erros} />
        {treinos.isLoading ? <Spinner /> : <ul className="max-h-[40vh] space-y-1 overflow-y-auto">{itens.map((t) => <li key={t.id}><button type="button" disabled={add.isPending} onClick={() => add.mutate({ treino_id: t.id })} className="flex w-full items-center gap-2 rounded-xl border border-line bg-surface px-3 py-2 text-left text-sm hover:border-brand-300"><span className="flex-1">{t.titulo}</span><span className="text-[11px] text-ink-soft">{t.frente ?? "Geral"}{t.blocos?.length ? ` · ${t.blocos.length} blocos` : ""}</span></button></li>)}{!itens.length && <li className="text-sm text-ink-muted">Nada com esses filtros.</li>}</ul>}
      </div>
    </Dialog>
  );
}

/** Conteúdo da aula (o treino): título, objetivo, blocos (vídeo com capa e transcrição → passo a passo) e checklist. */
function AulaEditor({ treinoId, onClose, podeEditar }: { treinoId: string | null; onClose: () => void; podeEditar: boolean }) {
  const qc = useQueryClient();
  const treinos = useQuery({ queryKey: ["treinos"], enabled: !!treinoId, queryFn: () => api.get<{ items: Treino[] }>("/api/treinos") });
  const t = treinos.data?.items.find((x) => x.id === treinoId);
  const salvar = useMutation({ mutationFn: (b: Partial<Treino>) => api.patch(`/api/treinos/${treinoId}`, b), onSuccess: () => qc.invalidateQueries({ queryKey: ["treinos"] }), onError: (e) => toast.error((e as Error).message) });
  const subir = (f: File) => { const fd = new FormData(); fd.append("arquivo", f); return api.post<{ tipo: "imagem" | "video"; url: string }>(`/api/treinos/${treinoId}/arquivo`, fd); };
  return (
    <Dialog open={!!treinoId} onOpenChange={(v) => !v && onClose()} side size="lg" title={t?.titulo ?? "Aula"} description="Vídeo (envie o arquivo ou cole o link do player), capa, transcrição → passo a passo e checklist. A mesma aula fica na biblioteca de treinos.">
      {!t ? <Spinner /> : (
        <div className="space-y-4 text-sm">
          <Field label="Título"><Input defaultValue={t.titulo} disabled={!podeEditar} onBlur={(e) => { const v = e.target.value.trim(); if (v.length > 2 && v !== t.titulo) salvar.mutate({ titulo: v }); }} /></Field>
          <Field label="Objetivo da aula"><Textarea defaultValue={t.descricao ?? ""} disabled={!podeEditar} onBlur={(e) => { if (e.target.value !== (t.descricao ?? "")) salvar.mutate({ descricao: e.target.value || null }); }} className="min-h-[56px]" /></Field>
          <section><p className="mb-2 text-xs font-semibold uppercase tracking-wide text-ink-soft">Conteúdo</p>
            <BlocosEditor chave={t.id} titulo={t.titulo} blocos={(t.blocos ?? []) as Bloco[]} subir={subir} onSalvar={(b) => salvar.mutate({ blocos: b })} onChecklist={(itens) => salvar.mutate({ passos: [...t.passos, ...itens].slice(0, 20) })} /></section>
          <section><p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-ink-soft">Checklist · {t.passos.length}</p>
            <ol className="space-y-1">{t.passos.map((p, i) => <li key={i} className="flex items-center gap-2"><span className="w-5 text-ink-soft">{i + 1}.</span><span className="flex-1">{p}</span>{podeEditar && <button type="button" aria-label="Remover" onClick={() => salvar.mutate({ passos: t.passos.filter((_, j) => j !== i) })} className="text-ink-soft hover:text-coral-600"><Trash2 className="h-3.5 w-3.5" /></button>}</li>)}</ol>
            {podeEditar && <Input placeholder="Novo item (Enter adiciona)" className="mt-2 h-9" onKeyDown={(e) => { const v = (e.target as HTMLInputElement).value.trim(); if (e.key === "Enter" && v) { salvar.mutate({ passos: [...t.passos, v].slice(0, 20) }); (e.target as HTMLInputElement).value = ""; } }} />}
          </section>
          <p className="text-xs text-ink-muted">Para classificar (público, canais, tipo, erros), edite na <Link to="/treinos" className="underline">Biblioteca de treinos</Link>.</p>
        </div>
      )}
    </Dialog>
  );
}

/** Liberar o curso para um cliente (avulso): quem comprou ou precisa sem estar no contrato. */
function AcessosCard({ curso, podeTirar, onMudou }: { curso: Curso; podeTirar: boolean; onMudou: () => void }) {
  const [busca, setBusca] = useState("");
  const clientes = useQuery({ queryKey: ["clientes-busca"], enabled: busca.trim().length > 1, queryFn: () => api.get<{ items: { id: string; nome: string; empresa: string | null }[] }>("/api/clientes") });
  const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  const achados = busca.trim().length > 1 ? (clientes.data?.items ?? []).filter((c) => norm(`${c.nome} ${c.empresa ?? ""}`).includes(norm(busca))).slice(0, 8) : [];
  const liberar = useMutation({ mutationFn: (cliente_id: string) => api.post(`/api/cursos/${curso.id}/acessos`, { cliente_id }), onSuccess: () => { setBusca(""); toast.success("Curso liberado."); onMudou(); }, onError: (e) => toast.error((e as Error).message) });
  const tirar = useMutation({ mutationFn: (cliente_id: string) => api.del(`/api/cursos/${curso.id}/acessos/${cliente_id}`), onSuccess: onMudou, onError: (e) => toast.error((e as Error).message) });
  return (
    <Card className="space-y-3 p-5">
      <h2 className="font-semibold">Acesso avulso <span className="text-sm font-normal text-ink-muted">· {curso.acessos.length}</span></h2>
      <p className="text-xs text-ink-muted">Para vender ou liberar o curso fora do contrato. {curso.publicado ? "" : "Lembre de publicar."}</p>
      <Input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar cliente para liberar…" className="h-9" />
      {achados.length > 0 && <ul className="space-y-1">{achados.map((c) => <li key={c.id}><button type="button" onClick={() => liberar.mutate(c.id)} className="w-full rounded-xl border border-line px-3 py-1.5 text-left text-sm hover:border-brand-300">{c.empresa || c.nome}</button></li>)}</ul>}
      <ul className="space-y-1">{curso.acessos.map((a) => <li key={a.cliente_id} className="flex items-center gap-2 text-sm"><span className="flex-1">{a.empresa || a.nome}</span><Badge>{new Date(a.liberado_em).toLocaleDateString("pt-BR")}</Badge>{podeTirar && <button type="button" aria-label="Tirar acesso" onClick={() => tirar.mutate(a.cliente_id)} className="text-ink-soft hover:text-coral-600"><X className="h-3.5 w-3.5" /></button>}</li>)}</ul>
    </Card>
  );
}

/** Trilha de integração: atribui o curso a uma pessoa, a um setor ou a todo novato (quem ganhar login daqui em diante), com prazo. */
interface Atrib { id: string; usuario_id: string | null; pessoa: string | null; setor: string | null; todo_novato: boolean; obrigatorio: boolean; prazo_dias: number | null }
function AtribuirCard({ curso }: { curso: Curso }) {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["atribuicoes", curso.id], queryFn: () => api.get<{ items: Atrib[]; pessoas: { id: string; nome: string }[] }>(`/api/aprender/atribuicoes?curso_id=${curso.id}`) });
  const [para, setPara] = useState<"pessoa" | "setor" | "novato">("novato");
  const [alvo, setAlvo] = useState("");
  const [prazo, setPrazo] = useState("7");
  const [obrigatorio, setObrigatorio] = useState(true);
  const ok = () => { qc.invalidateQueries({ queryKey: ["atribuicoes", curso.id] }); qc.invalidateQueries({ queryKey: ["aprender-equipe"] }); };
  const atribuir = useMutation({
    mutationFn: () => api.post("/api/aprender/atribuicoes", { curso_id: curso.id, obrigatorio, prazo_dias: prazo ? Number(prazo) : null, ...(para === "pessoa" ? { usuario_id: alvo } : para === "setor" ? { setor: alvo } : { todo_novato: true }) }),
    onSuccess: () => { setAlvo(""); toast.success("Curso atribuído."); ok(); }, onError: (e) => toast.error((e as Error).message),
  });
  const tirar = useMutation({ mutationFn: (aid: string) => api.del(`/api/aprender/atribuicoes/${aid}`), onSuccess: ok, onError: (e) => toast.error((e as Error).message) });
  const destino = (a: Atrib) => a.pessoa ?? (a.setor ? `Setor ${SETORES.find((x) => x.id === a.setor)?.label ?? a.setor}` : "Todo novato");
  return (
    <Card className="space-y-3 p-5">
      <h2 className="font-semibold">Atribuir à equipe</h2>
      <p className="text-xs text-ink-muted">Vira trilha em "Para você fazer", com prazo contado da atribuição (ou da chegada do novato). {curso.publicado ? "" : "Publique para a equipe ver."}</p>
      <ul className="space-y-1">{(q.data?.items ?? []).map((a) => <li key={a.id} className="flex items-center gap-2 text-sm"><span className="flex-1">{destino(a)}{!a.obrigatorio && <span className="text-xs text-ink-muted"> · recomendado</span>}</span><Badge>{a.prazo_dias ? `${a.prazo_dias} dias` : "sem prazo"}</Badge><button type="button" aria-label="Tirar atribuição" onClick={() => tirar.mutate(a.id)} className="text-ink-soft hover:text-coral-600"><X className="h-3.5 w-3.5" /></button></li>)}</ul>
      <div className="flex flex-wrap gap-1">{(["novato", "setor", "pessoa"] as const).map((x) => <button key={x} type="button" onClick={() => { setPara(x); setAlvo(""); }} className={cn("chip h-8 px-3 text-xs", para === x && "chip-on")}>{x === "novato" ? "Todo novato" : x === "setor" ? "Setor" : "Pessoa"}</button>)}</div>
      {para === "setor" && <Select aria-label="Setor" value={alvo} onChange={(e) => setAlvo(e.target.value)}><option value="">Escolha o setor…</option>{SETORES.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}</Select>}
      {para === "pessoa" && <Select aria-label="Pessoa" value={alvo} onChange={(e) => setAlvo(e.target.value)}><option value="">Escolha a pessoa…</option>{(q.data?.pessoas ?? []).map((x) => <option key={x.id} value={x.id}>{x.nome}</option>)}</Select>}
      <Field label="Prazo em dias" hint="Vazio = sem prazo"><Input type="number" min={1} max={365} value={prazo} onChange={(e) => setPrazo(e.target.value)} className="h-9" /></Field>
      <Switch checked={obrigatorio} onChange={setObrigatorio} label="Obrigatório" description="Conta no andamento da equipe (em dia, atrasado, concluído)." />
      <Button size="sm" loading={atribuir.isPending} disabled={para !== "novato" && !alvo} onClick={() => atribuir.mutate()}>Atribuir</Button>
    </Card>
  );
}
