/** Aulas e cursos › Trilha por perfil: para quem cada aula serve. A IA marca (barato), a equipe corrige; a trilha de cada cliente sai daí. */
import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { jogo as J, trilhaAulas as T } from "@place2u/domain";
import { api } from "@/lib/api";
import { Badge, Button, Dialog, Empty, Field, Input, LoadError, PageHeader, Select, Spinner } from "@/components/ui";

interface Aula { treino_id: string; titulo: string; curso: string; etapa: string; origem: "ia" | "equipe" | null; tags: T.TagsAula | null }
interface Painel { aulas: Aula[]; estimativa: { faltam: number; usd: number }; marcando: boolean; gasto_hoje: number; teto: number; tem_chave: boolean }
const usd = (n: number) => `US$ ${n.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 3 })}`;

function marcas(t: T.TagsAula | null) {
  if (!t) return "Sem marca: serve a todos";
  const p = [t.canais.length ? t.canais.map((c) => T.NOME_CANAL[c] ?? c).join(", ") : "Qualquer canal", t.bases.length ? t.bases.map((b) => J.BASES[b]).join(", ") : null,
    t.momentos.length ? t.momentos.map((m) => J.MOMENTOS_JOGO[m]).join(", ") : null, t.nivel ? T.NIVEIS[t.nivel] : null];
  return p.filter(Boolean).join(" · ");
}

export default function TrilhaAulasPage() {
  const qc = useQueryClient(), q = useQuery({ queryKey: ["trilha-aulas"], queryFn: () => api.get<Painel>("/api/trilha-aulas"), refetchInterval: (x) => (x.state.data?.marcando ? 5000 : false) });
  const [busca, setBusca] = useState(""), [curso, setCurso] = useState(""), [so, setSo] = useState<"" | "sem" | "ia" | "equipe">(""), [editar, setEditar] = useState<Aula | null>(null);
  const marcar = useMutation({ mutationFn: () => api.post("/api/trilha-aulas/marcar", {}), onSuccess: () => { toast.success("A IA começou a marcar as aulas"); qc.invalidateQueries({ queryKey: ["trilha-aulas"] }); }, onError: (e: Error) => toast.error(e.message) });
  const aulas = q.data?.aulas ?? [], cursos = useMemo(() => [...new Set(aulas.map((a) => a.curso))].sort(), [aulas]);
  const lista = aulas.filter((a) => (!curso || a.curso === curso) && (!so || (so === "sem" ? !a.origem : a.origem === so)) && (!busca || a.titulo.toLowerCase().includes(busca.toLowerCase())));
  if (q.error) return <LoadError error={q.error} retry={() => q.refetch()} />;
  if (!q.data) return <div className="flex h-40 items-center justify-center"><Spinner /></div>;
  const d = q.data, n = (o: Aula["origem"]) => aulas.filter((a) => a.origem === o).length;
  return (
    <div>
      <PageHeader title="Trilha por perfil" subtitle="Para quem cada aula serve. Cada cliente recebe, por etapa, as aulas que mais combinam com o negócio dele." />
      <div className="mb-5 rounded-2xl bg-surface p-4 ring-1 ring-line">
        <p className="text-sm">{aulas.length} aulas: <b>{n("equipe")}</b> conferidas pela equipe, <b>{n("ia")}</b> marcadas pela IA, <b>{n(null)}</b> sem marca.</p>
        {d.marcando ? <p className="mt-2 flex items-center gap-2 text-sm"><Spinner /> A IA está marcando. A lista se atualiza sozinha.</p>
          : d.estimativa.faltam > 0 && <div className="mt-3 flex flex-wrap items-center gap-3">
              <Button loading={marcar.isPending} disabled={!d.tem_chave} onClick={() => marcar.mutate()}>Marcar {d.estimativa.faltam} aulas com IA</Button>
              <span className="text-sm text-ink-muted">{d.tem_chave ? `Custo estimado ${usd(d.estimativa.usd)}. Hoje: ${usd(d.gasto_hoje)} de ${usd(d.teto)}.` : "Falta a chave da OpenAI em Integrações."}</span>
            </div>}
        <p className="mt-2 text-xs text-ink-muted">Aula nova é marcada sozinha a cada hora. A marca da equipe nunca é trocada pela IA.</p>
      </div>
      <div className="mb-4 flex flex-wrap gap-2">
        <Input aria-label="Buscar aula" placeholder="Buscar aula" value={busca} onChange={(e) => setBusca(e.target.value)} className="w-full sm:w-64" />
        <Select aria-label="Curso" value={curso} onChange={(e) => setCurso(e.target.value)} className="w-full sm:w-64"><option value="">Todos os cursos</option>{cursos.map((c) => <option key={c}>{c}</option>)}</Select>
        <Select aria-label="Situação" value={so} onChange={(e) => setSo(e.target.value as typeof so)} className="w-full sm:w-48"><option value="">Todas</option><option value="sem">Sem marca</option><option value="ia">Marcadas pela IA</option><option value="equipe">Conferidas</option></Select>
      </div>
      {!lista.length ? <Empty title="Nenhuma aula">Mude a busca ou os filtros.</Empty> : (
        <ul className="divide-y divide-line rounded-2xl bg-surface ring-1 ring-line">{lista.slice(0, 300).map((a) => (
          <li key={a.treino_id} className="flex flex-wrap items-center gap-3 px-4 py-3">
            <div className="min-w-0 flex-1"><p className="font-medium">{a.titulo}</p><p className="text-sm text-ink-muted">{a.curso}</p><p className="text-sm">{marcas(a.tags)}</p></div>
            {a.origem === "ia" && <Badge>IA</Badge>}{a.origem === "equipe" && <Badge>Conferida</Badge>}
            <Button size="sm" variant="outline" onClick={() => setEditar(a)}>{a.origem === "ia" ? "Conferir" : "Editar"}</Button>
          </li>))}
        </ul>)}
      {lista.length > 300 && <p className="mt-2 text-sm text-ink-muted">Mostrando 300 de {lista.length}. Filtre por curso para ver o resto.</p>}
      {editar && <EditarMarcas aula={editar} fechar={() => setEditar(null)} />}
    </div>
  );
}

function Marcar<K extends string>({ titulo, dica, opcoes, valor, mudar }: { titulo: string; dica: string; opcoes: Record<K, string>; valor: K[]; mudar: (v: K[]) => void }) {
  return (
    <fieldset className="mb-4"><legend className="text-sm font-semibold">{titulo}</legend><p className="mb-1 text-xs text-ink-muted">{dica}</p>
      <div className="flex flex-wrap gap-x-4 gap-y-1">{(Object.keys(opcoes) as K[]).map((k) => (
        <label key={k} className="flex items-center gap-2 text-sm"><input type="checkbox" checked={valor.includes(k)} onChange={(e) => mudar(e.target.checked ? [...valor, k] : valor.filter((x) => x !== k))} />{opcoes[k]}</label>))}
      </div>
    </fieldset>
  );
}
function EditarMarcas({ aula, fechar }: { aula: Aula; fechar: () => void }) {
  const qc = useQueryClient(), [t, setT] = useState<T.TagsAula>(aula.tags ?? { canais: [], bases: [], momentos: [], nivel: null });
  const salvar = useMutation({ mutationFn: () => api.patch(`/api/trilha-aulas/aula/${encodeURIComponent(aula.treino_id)}`, t), onSuccess: () => { toast.success("Marcas salvas"); qc.invalidateQueries({ queryKey: ["trilha-aulas"] }); fechar(); }, onError: (e: Error) => toast.error(e.message) });
  return (
    <Dialog open onOpenChange={(v) => !v && fechar()} title={aula.titulo} description={`${aula.curso}. Nada marcado num grupo = serve a todos.`}
      footer={<><Button variant="ghost" onClick={fechar}>Cancelar</Button><Button loading={salvar.isPending} onClick={() => salvar.mutate()}>Salvar marcas</Button></>}>
      <Marcar titulo="Canais" dica="Os marketplaces de que a aula trata." opcoes={T.NOME_CANAL as Record<string, string>} valor={t.canais} mudar={(canais) => setT({ ...t, canais })} />
      <Marcar titulo="Onde o negócio funciona" dica="Só quando a aula é mais útil para esse tipo." opcoes={J.BASES} valor={t.bases} mudar={(bases) => setT({ ...t, bases })} />
      <Marcar titulo="Momento" dica="Em que fase de vendas a aula ajuda." opcoes={J.MOMENTOS_JOGO} valor={t.momentos} mudar={(momentos) => setT({ ...t, momentos })} />
      <Field label="Nível"><Select value={t.nivel ?? ""} onChange={(e) => setT({ ...t, nivel: (e.target.value || null) as T.Nivel | null })}><option value="">Não sei</option>{Object.entries(T.NIVEIS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
    </Dialog>
  );
}
