/** Página da tarefa para o cliente (link do WhatsApp: /c/:token/t/:id ou, logado, /meu/t/:id): passo a passo + checklist. */
import { useEffect } from "react";
import { Link, useParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ArrowLeft, CheckCircle2 } from "lucide-react";
import { api } from "@/lib/api";
import { dayMonth } from "@/lib/format";
import { Badge, Button, LoadError, Spinner } from "@/components/ui";
import { Logo } from "@/components/Logo";
import { TemaBotao } from "@/components/TemaBotao";
import { Checklist, MidiaView, RESP_TXT, type Tarefa } from "@/components/PlanoAcao";
import { ANDAMENTO_TXT, BlocosView, type Bloco } from "@/components/TarefaPagina";

export default function ClienteTarefaPage() {
  const { token = "", id = "" } = useParams();
  const qc = useQueryClient();
  const base = token ? `/api/public/c/${token}` : "/api/cliente";
  const voltar = token ? `/c/${token}` : "/meu";
  const q = useQuery({ queryKey: ["cliente-tarefa", token, id], queryFn: () => api.get<Tarefa & { blocos: Bloco[] }>(`${base}/tarefa/${id}`) });
  useEffect(() => { void api.post(`${base}/tarefa/${id}/vista`, {}).catch(() => undefined); }, [base, id]); // prova de que o cliente abriu a orientação
  const inval = () => { qc.invalidateQueries({ queryKey: ["cliente-tarefa", token, id] }); qc.invalidateQueries({ queryKey: ["cliente-publico", token] }); };
  const passo = useMutation({ mutationFn: (x: { i: number; feito: boolean }) => api.post<{ feita: boolean }>(`${base}/tarefa/${id}/passo`, x), onSuccess: (r) => { if (r.feita) toast.success("Concluído! 🎉"); inval(); }, onError: (e) => toast.error((e as Error).message) });
  const concluir = useMutation({ mutationFn: (feita: boolean) => api.post(`${base}/tarefa/${id}/concluir`, { feita }), onSuccess: inval, onError: (e) => toast.error((e as Error).message) });
  const t = q.data;
  const minha = t?.responsavel === "cliente";
  return (
    <div className="min-h-dvh bg-canvas">
      <header className="border-b border-line bg-surface"><div className="mx-auto flex max-w-3xl items-center gap-3 px-4 py-3"><Logo /><TemaBotao className="ml-auto" /><Link to={voltar} className=" inline-flex items-center gap-1.5 text-sm font-medium text-ink-muted hover:text-ink"><ArrowLeft className="h-4 w-4" />Meu plano</Link></div></header>
      <main className="mx-auto max-w-3xl space-y-5 px-4 py-6">
        {q.error ? <LoadError error={q.error} retry={() => q.refetch()} /> : !t ? <Spinner /> : (
          <article className="card space-y-5 p-6">
            <div>
              <h1 className="text-2xl font-bold tracking-tight">{t.titulo}</h1>
              <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-ink-muted">
                <Badge>{minha ? "sua tarefa" : RESP_TXT[t.responsavel]}</Badge>
                <Badge tone={t.status === "feita" ? "bg-emerald-950/50 text-emerald-300 ring-emerald-900" : undefined}>{t.status === "feita" ? "feito" : ANDAMENTO_TXT[t.andamento ?? "a_fazer"]}</Badge>
                {t.prazo && <span>até {dayMonth(String(t.prazo).slice(0, 10))}</span>}{t.frente && <span>· {t.frente}</span>}
              </div>
            </div>
            {t.descricao && <p className="whitespace-pre-wrap rounded-2xl bg-canvas p-3 text-sm">{t.descricao}</p>}
            <BlocosView blocos={t.blocos ?? []} medir={{ base, fonte: "tarefa", ref_id: t.id }} />
            {t.midias?.length > 0 && <div className="grid gap-2 sm:grid-cols-2">{t.midias.map((m, i) => <MidiaView key={i} m={m} />)}</div>}
            {t.passos?.length > 0 && (
              <section className="rounded-2xl border border-line p-4">
                <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-ink-soft">Checklist · {t.passos.filter((p) => p.feito).length}/{t.passos.length}</p>
                <Checklist passos={t.passos} onToggle={minha && t.status !== "feita" ? (i, feito) => passo.mutate({ i, feito }) : undefined} />
              </section>
            )}
            {minha && <Button variant={t.status === "feita" ? "outline" : "primary"} loading={concluir.isPending} onClick={() => concluir.mutate(t.status !== "feita")}><CheckCircle2 className="h-4 w-4" />{t.status === "feita" ? "Reabrir" : "Concluí esta tarefa"}</Button>}
            <p className="text-xs text-ink-soft">Seu consultor acompanha o que você marca aqui e revisa com você na próxima reunião.</p>
          </article>
        )}
      </main>
    </div>
  );
}
