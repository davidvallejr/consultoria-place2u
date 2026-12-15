/** Página da tarefa para o cliente (link do WhatsApp: /c/:token/t/:id ou, logado, /meu/t/:id): passo a passo + checklist. */
import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ArrowLeft, CheckCircle2 } from "lucide-react";
import { api } from "@/lib/api";
import { dayMonth } from "@/lib/format";
import { Badge, Button, LoadError, Spinner } from "@/components/ui";
import { Checklist, MidiaView, RESP_TXT, type Tarefa } from "@/components/PlanoAcao";
import { ANDAMENTO_TXT, BlocosView, type Bloco } from "@/components/TarefaPagina";
import { ClienteShell } from "@/components/ClienteShell";
import { PerguntaEsforco } from "@/components/cliente/Medicao";

export default function ClienteTarefaPage() {
  const { token = "", id = "" } = useParams();
  const qc = useQueryClient();
  const [acabou, setAcabou] = useState(false); // concluiu agora: pergunta se foi fácil
  const base = token ? `/api/public/c/${token}` : "/api/cliente";
  const voltar = token ? `/c/${token}` : "/meu";
  const q = useQuery({ queryKey: ["cliente-tarefa", token, id], queryFn: () => api.get<Tarefa & { blocos: Bloco[]; so_leitura?: boolean }>(`${base}/tarefa/${id}`) });
  useEffect(() => { void api.post(`${base}/tarefa/${id}/vista`, {}).catch(() => undefined); }, [base, id]); // prova de que o cliente abriu a orientação
  const inval = () => { qc.invalidateQueries({ queryKey: ["cliente-tarefa", token, id] }); qc.invalidateQueries({ queryKey: ["cliente-publico", token] }); };
  const passo = useMutation({ mutationFn: (x: { i: number; feito: boolean }) => api.post<{ feita: boolean }>(`${base}/tarefa/${id}/passo`, x), onSuccess: (r) => { if (r.feita) setAcabou(true); if (r.feita) toast.success("Concluído! 🎉"); inval(); }, onError: (e) => toast.error((e as Error).message) });
  const concluir = useMutation({ mutationFn: (feita: boolean) => api.post(`${base}/tarefa/${id}/concluir`, { feita }), onSuccess: (_r, feita) => { if (feita) setAcabou(true); inval(); }, onError: (e) => toast.error((e as Error).message) });
  const t = q.data;
  const minha = t?.responsavel === "cliente", marca = minha && !t?.so_leitura; // contrato pausado/encerrado: só consulta
  return (
    <ClienteShell estreito base={base} acoes={<Link to={voltar} className=" inline-flex items-center gap-1.5 text-sm font-medium text-ink-muted hover:text-ink"><ArrowLeft className="h-4 w-4" />Meu plano</Link>}>
      <div className="space-y-5">
        {q.error ? <LoadError error={q.error} retry={() => q.refetch()} /> : !t ? <Spinner /> : (
          <article className="folha abrir space-y-8 p-5 sm:p-10">
            <div>
              <h1 className="text-[28px] font-semibold leading-tight sm:text-[42px]">{t.titulo}</h1>
              <div className="mt-4 flex flex-wrap items-center gap-2 text-sm text-ink-muted">
                <Badge>{minha ? "sua tarefa" : RESP_TXT[t.responsavel]}</Badge>
                <Badge tone={t.status === "feita" ? "bg-emerald-950/50 text-emerald-300 ring-emerald-900" : undefined}>{t.status === "feita" ? "feito" : ANDAMENTO_TXT[t.andamento ?? "a_fazer"]}</Badge>
                {t.prazo && <span>até {dayMonth(String(t.prazo).slice(0, 10))}</span>}{t.frente && <span>{t.frente}</span>}
              </div>
            </div>
            {t.descricao && <p className="max-w-2xl whitespace-pre-wrap text-lg leading-relaxed text-ink-muted">{t.descricao}</p>}
            <BlocosView blocos={t.blocos ?? []} medir={{ base, fonte: "tarefa", ref_id: t.id }} />
            {t.midias?.length > 0 && <div className="grid gap-2 sm:grid-cols-2">{t.midias.map((m, i) => <MidiaView key={i} m={m} />)}</div>}
            {t.passos?.length > 0 && (
              <section className="rounded-[22px] bg-canvas p-5 sm:p-6">
                <p className="mb-3 text-lg font-semibold">Checklist <span className="font-normal text-ink-soft">{t.passos.filter((p) => p.feito).length} de {t.passos.length}</span></p>
                <Checklist passos={t.passos} onToggle={marca && t.status !== "feita" ? (i, feito) => passo.mutate({ i, feito }) : undefined} />
              </section>
            )}
            {marca && <Button variant={t.status === "feita" ? "outline" : "primary"} loading={concluir.isPending} onClick={() => concluir.mutate(t.status !== "feita")}><CheckCircle2 className="h-4 w-4" />{t.status === "feita" ? "Reabrir" : "Concluí esta tarefa"}</Button>}
            {acabou && t.status === "feita" && <PerguntaEsforco base={base} momento="tarefa" />}
            <p className="text-xs text-ink-soft">{t.so_leitura ? "Esta tarefa é de um contrato que não está ativo. Ela fica aqui para você consultar." : "Seu consultor acompanha o que você marca aqui e revisa com você na próxima reunião."}</p>
          </article>
        )}
      </div>
    </ClienteShell>
  );
}
