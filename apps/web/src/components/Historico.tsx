/** Histórico de alterações: quem mudou, quando e o quê. O mesmo botão serve ao plano, às aulas, aos cursos e às vendas. */
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { History } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { Button, Dialog, LoadError, Spinner } from "@/components/ui";

export interface ItemHistorico { id: string; em: string; quem: string | null; acao: string; titulo?: string | null; mudou: string[]; tarefa_id?: string | null; entidade_id?: string; restaura?: boolean }
const quando = (iso: string) => new Date(iso).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "2-digit", hour: "2-digit", minute: "2-digit" });

/** tarefa excluída volta para o plano; aula editada volta a ser como era antes daquela alteração */
const voltar = (h: ItemHistorico) => h.tarefa_id ? { rotulo: "Restaurar", ir: () => api.patch(`/api/tarefas/${h.tarefa_id}`, { status: "aberta" }) }
  : h.restaura ? { rotulo: "Voltar ao que era antes", ir: () => api.post(`/api/treinos/${h.entidade_id}/restaurar`, { historico_id: h.id }) } : null;

export function BotaoHistorico({ url, onMudou, className }: { url: string; onMudou?: () => void; className?: string }) {
  const [aberto, setAberto] = useState(false);
  return <>
    <Button size="sm" variant="ghost" className={className} onClick={() => setAberto(true)}><History className="h-4 w-4" />Histórico</Button>
    {aberto && <Dialog open onOpenChange={setAberto} title="Histórico de alterações"><ListaHistorico url={url} onMudou={onMudou} /></Dialog>}
  </>;
}
function ListaHistorico({ url, onMudou }: { url: string; onMudou?: () => void }) {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["historico", url], queryFn: () => api.get<{ items: ItemHistorico[] }>(url), staleTime: 0 });
  const volta = useMutation({ mutationFn: (h: ItemHistorico) => voltar(h)!.ir(), onSuccess: () => { toast.success("Pronto, voltou."); void qc.invalidateQueries({ queryKey: ["historico", url] }); onMudou?.(); }, onError: (e) => toast.error((e as Error).message) });
  if (q.error) return <LoadError error={q.error} retry={() => q.refetch()} />;
  if (!q.data) return <Spinner />;
  if (!q.data.items.length) return <p className="text-sm text-ink-muted">Nenhuma alteração registrada ainda.</p>;
  return (
    <ol className="divide-y divide-line">{q.data.items.map((h) => { const v = voltar(h); return (
      <li key={h.id} className="flex items-start gap-3 py-3 text-sm">
        <div className="min-w-0 flex-1">
          <p><b>{h.acao}</b>{h.titulo && <> “{h.titulo}”</>}</p>
          {h.mudou.map((m, i) => <p key={i} className="break-words text-ink-muted">{m}</p>)}
          <p className="mt-0.5 text-xs text-ink-soft">{h.quem ?? "Sistema"}, {quando(h.em)}</p>
        </div>
        {v && <Button size="sm" variant="outline" disabled={volta.isPending} onClick={() => volta.mutate(h)}>{v.rotulo}</Button>}
      </li>); })}
    </ol>
  );
}
