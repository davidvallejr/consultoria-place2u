/** Curso para o cliente (/c/:token/curso/:id ou /meu/curso/:id) e para a equipe (/aprender/curso/:id, novatos): módulos e aulas à esquerda, aula com vídeo medido e passo a passo. */
import { Suspense, lazy, useEffect, useState } from "react";
import { Link, useLocation, useParams, useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ArrowLeft, Award, CheckCircle2, ChevronRight, Circle, PenLine } from "lucide-react";
import { api } from "@/lib/api";
import { Button, LoadError, Spinner } from "@/components/ui";
import { MidiaView, type Midia } from "@/components/PlanoAcao";
import { BlocosView, type Bloco } from "@/components/TarefaPagina";
import { cn } from "@/lib/cn";
import { ClienteShell } from "@/components/ClienteShell";
import { Estrela } from "@/components/Estante";
import { Avaliar } from "@/components/Avaliar";

/** só a equipe edita: o cliente nem baixa o editor */
const AulaEditor = lazy(() => import("@/components/AulaEditor"));

interface CursoCliente { id: string; titulo: string; descricao: string | null; capa_url: string | null; progresso: { feitas: number; total: number; pct: number; proxima: string | null }; certificado?: string | null; modulos: { id: string; titulo: string; aulas: { id: string; titulo: string; chave?: boolean; concluida: boolean }[] }[] }
interface AulaCliente { id: string; treino_id?: string; chave?: boolean; favorito?: boolean; pode_editar?: boolean; titulo: string; descricao: string | null; blocos: Bloco[]; passos: string[]; midias: Midia[]; concluida_em: string | null }

export default function ClienteCursoPage() {
  const { token = "", id = "" } = useParams();
  const [sp, setSp] = useSearchParams();
  const [editando, setEditando] = useState(false);
  const qc = useQueryClient();
  const equipe = useLocation().pathname.startsWith("/aprender");
  const base = equipe ? "/api/aprender" : token ? `/api/public/c/${token}` : "/api/cliente";
  const voltar = equipe ? "/aprender" : token ? `/c/${token}` : "/meu";
  const q = useQuery({ queryKey: ["cliente-curso", base, id], queryFn: () => api.get<CursoCliente>(`${base}/cursos/${id}`) });
  const ordem = (q.data?.modulos ?? []).flatMap((m) => m.aulas);
  const aulaId = sp.get("aula") ?? q.data?.progresso.proxima ?? ordem[0]?.id ?? null;
  const aula = useQuery({ queryKey: ["cliente-aula", base, aulaId], enabled: !!aulaId, queryFn: () => api.get<AulaCliente>(`${base}/aulas/${aulaId}`) });
  useEffect(() => { window.scrollTo({ top: 0 }); }, [aulaId]);
  const i = ordem.findIndex((a) => a.id === aulaId), proxima = ordem[i + 1];
  const concluir = useMutation({
    mutationFn: (feita: boolean) => api.post<{ certificado?: string | null }>(`${base}/aulas/${aulaId}/concluir`, { feita }),
    onSuccess: (r, feita) => { if (feita && r?.certificado && !k?.certificado) toast.success("Curso concluído! Seu certificado está pronto."); qc.invalidateQueries({ queryKey: ["cliente-curso", base, id] }); qc.invalidateQueries({ queryKey: ["cliente-aula", base, aulaId] }); qc.invalidateQueries({ queryKey: ["cliente-cursos", base] }); qc.invalidateQueries({ queryKey: ["aprender"] }); if (feita && aulaId) setSp({ aula: aulaId }, { replace: true }); if (feita) toast.success(proxima ? `Aula concluída. A próxima é “${proxima.titulo}”.` : "Aula concluída."); },
    onError: (e) => toast.error((e as Error).message),
  });
  const a = aula.data, k = q.data;
  return (
    // a equipe vê dentro do painel; o cliente, na moldura da área do cliente
    equipe ? <div><div className="mx-auto max-w-6xl px-4 pt-4"><Link to={voltar} className="inline-flex items-center gap-1.5 text-sm font-medium text-ink-muted hover:text-ink"><ArrowLeft className="h-4 w-4" />Minhas aulas</Link></div>{conteudo()}</div>
      : <ClienteShell base={base} acoes={<Link to={voltar} className=" inline-flex items-center gap-1.5 text-sm font-medium text-ink-muted hover:text-ink"><ArrowLeft className="h-4 w-4" />Meu painel</Link>}>{conteudo()}</ClienteShell>
  );
  function conteudo() {
    return (<>{q.error ? <div className="mx-auto max-w-3xl p-6"><LoadError error={q.error} retry={() => q.refetch()} /></div> : !k ? <Spinner /> : (
        <div className={equipe ? "mx-auto grid max-w-6xl gap-5 px-4 py-6 lg:grid-cols-[300px_1fr]" : "grid gap-6 lg:grid-cols-[300px_1fr]"}>
          <aside className="space-y-3 max-lg:order-last lg:sticky lg:top-24 lg:self-start">
            <div className="card p-4">
              <p className="font-semibold">{k.titulo}</p>
              <div className="mt-2 flex items-center gap-2 text-xs text-ink-muted"><div className="h-1.5 flex-1 overflow-hidden rounded-full bg-canvas"><div className="h-full rounded-full bg-emerald-500" style={{ width: `${k.progresso.pct}%` }} /></div>{k.progresso.feitas}/{k.progresso.total}</div>
              {k.certificado && <Link to={`/certificado/${k.certificado}`} target="_blank" className="mt-3 inline-flex items-center gap-1.5 text-sm font-semibold text-brand-300 underline"><Award className="h-4 w-4" />Ver certificado</Link>}
            </div>
            <nav className="card max-h-[70vh] space-y-3 overflow-y-auto p-3">
              {k.modulos.map((m) => (
                <div key={m.id}>
                  <p className="mb-1 px-1 text-[11px] font-semibold uppercase tracking-wide text-ink-soft">{m.titulo}</p>
                  {m.aulas.map((x) => <button key={x.id} type="button" onClick={() => setSp({ aula: x.id })} className={cn("flex w-full items-center gap-2 rounded-xl px-2 py-2.5 text-left text-sm lg:py-1.5 hover:bg-canvas", x.id === aulaId && "bg-canvas font-semibold")}>{x.concluida ? <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" /> : <Circle className="h-4 w-4 shrink-0 text-ink-soft" />}<span className="flex-1">{x.titulo}</span></button>)}
                </div>
              ))}
            </nav>
          </aside>
          <article className={equipe ? "card min-w-0 space-y-5 p-6" : "folha abrir min-w-0 space-y-6 p-5 sm:p-10"}>
            {!aulaId ? <p className="text-sm text-ink-muted">Este curso ainda não tem aulas.</p> : !a ? <Spinner /> : <>
              <div><p className="text-xs text-ink-soft">Aula {i + 1} de {ordem.length}</p><div className="flex items-start gap-1"><h1 className={equipe ? "min-w-0 flex-1 text-2xl font-bold tracking-tight" : "text-[26px] font-semibold leading-tight sm:text-[38px]"}>{a.titulo}</h1>{equipe && a.treino_id && <Estrela treinoId={a.treino_id} titulo={a.titulo} favorito={!!a.favorito} />}</div>{equipe && a.pode_editar && <Button size="sm" variant="ghost" className="-ml-3 mt-1" onClick={() => setEditando(true)}><PenLine className="h-4 w-4" />Editar a aula</Button>}</div>
              {a.descricao && <p className="whitespace-pre-wrap rounded-2xl bg-canvas p-3 text-sm">{a.descricao}</p>}
              <BlocosView blocos={a.blocos ?? []} medir={{ base, fonte: "aula", ref_id: a.id }} />
              {a.midias?.length > 0 && <div className="grid gap-2 sm:grid-cols-2">{a.midias.map((m, j) => <MidiaView key={j} m={m} />)}</div>}
              {a.passos?.length > 0 && <section className="rounded-2xl border border-line p-4"><p className="mb-2 text-xs font-semibold uppercase tracking-wide text-ink-soft">Ao final, confira</p><ul className="space-y-1 text-sm">{a.passos.map((p, j) => <li key={j} className="flex gap-2"><span className="text-ink-soft">{j + 1}.</span>{p}</li>)}</ul></section>}
              <div className="flex flex-col gap-2 border-t border-line pt-4 sm:flex-row sm:flex-wrap sm:items-center">
                <Button variant={a.concluida_em ? "outline" : "primary"} loading={concluir.isPending} onClick={() => concluir.mutate(!a.concluida_em)}><CheckCircle2 className="h-4 w-4" />{a.concluida_em ? "Marcar como não vista" : "Concluí esta aula"}</Button>
                {proxima && <Button variant="ghost" className="h-auto min-h-11 whitespace-normal text-left sm:ml-auto" onClick={() => setSp({ aula: proxima.id })}>Próxima: {proxima.titulo}<ChevronRight className="h-4 w-4" /></Button>}
              </div>
              {a.concluida_em && <Avaliar key={a.id} base={base} fonte="aula" refId={a.id} pergunta="Esta aula ajudou você?" className="border-t border-line pt-4" />}
            </>}
            {editando && a?.treino_id && <Suspense fallback={<Spinner />}><AulaEditor treinoId={a.treino_id} podeEditar onClose={() => { setEditando(false); for (const x of ["cliente-aula", "cliente-curso", "aprender"]) void qc.invalidateQueries({ queryKey: [x] }); }} /></Suspense>}
          </article>
        </div>
      )}
    </>);
  }
}

