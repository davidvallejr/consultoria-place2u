/** Integrações › CRM: reuniões comerciais. O que o CRM mandou (webhook) e o que saiu daqui (gravação, copiloto, proposta). */
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { dateTime } from "@/lib/format";
import { Badge, Button, Empty, LoadError, PageHeader, Spinner } from "@/components/ui";

interface Painel {
  ligado: { saida: boolean; entrada: boolean };
  chegou: { id: number; recebido_em: string; evento: string | null; deal_id: string | null; status: string; detalhe: string | null; titulo: string | null }[];
  saiu: { id: string; acao: string; status: string; tentativas: number; ultimo_erro: string | null; criado_em: string; feito_em: string | null; proxima_em: string; titulo: string | null }[];
}
const ACAO: Record<string, string> = { reunioes_gravacao: "Gravação", reunioes_copiloto: "Copiloto", reunioes_proposta: "Proposta em PDF" };
const SITUACAO: Record<string, string> = { feito: "Enviado", pendente: "Na fila", processando: "Enviando", erro: "Erro, tenta de novo", aguardando_config: "Esperando a chave", cancelado: "Cancelado",
  ok: "Aplicado", ignorado: "Ignorado", recusado: "Recusado" };
const EVENTO: Record<string, string> = { "reuniao.agendada": "Agendada", "reuniao.alterada": "Alterada", "reuniao.concluida": "Concluída", "reuniao.cancelada": "Cancelada" };

export default function CrmReunioesPage() {
  const qc = useQueryClient(), q = useQuery({ queryKey: ["crm-reunioes"], queryFn: () => api.get<Painel>("/api/crm-reunioes"), refetchInterval: 30_000 });
  const de = useMutation({ mutationFn: (id: string) => api.post(`/api/crm-reunioes/fila/${id}/reprocessar`, {}), onSuccess: () => { toast.success("Vai de novo no próximo minuto"); qc.invalidateQueries({ queryKey: ["crm-reunioes"] }); }, onError: (e: Error) => toast.error(e.message) });
  if (q.error) return <LoadError error={q.error} retry={() => q.refetch()} />;
  if (!q.data) return <div className="flex h-40 items-center justify-center"><Spinner /></div>;
  const d = q.data;
  return (
    <div>
      <PageHeader title="Reuniões com o CRM" subtitle="Só reuniões de venda de closer e SDR. O CRM só preenche os campos vazios do negócio." />
      <p className="mb-5 rounded-2xl bg-surface p-4 text-sm ring-1 ring-line">
        CRM → aqui: <b>{d.ligado.entrada ? "ligado" : "desligado (falta o segredo do webhook)"}</b>. Aqui → CRM: <b>{d.ligado.saida ? "ligado" : "desligado (falta a chave \"Reuniões comerciais\")"}</b>. As chaves ficam em Integrações › CRM: reuniões comerciais.
      </p>
      <h2 className="mb-2 text-lg font-semibold">Saiu para o CRM</h2>
      {!d.saiu.length ? <Empty title="Nada enviado ainda">Gravação, copiloto e proposta de reuniões de venda aparecem aqui.</Empty> : (
        <ul className="mb-8 divide-y divide-line rounded-2xl bg-surface ring-1 ring-line">{d.saiu.map((s) => (
          <li key={s.id} className="flex flex-wrap items-center gap-3 px-4 py-3 text-sm">
            <div className="min-w-0 flex-1"><p className="font-medium">{ACAO[s.acao] ?? s.acao} · {s.titulo ?? "reunião"}</p>
              <p className="text-ink-muted">{dateTime(s.criado_em)}{s.feito_em ? ` · enviado ${dateTime(s.feito_em)}` : s.tentativas ? ` · ${s.tentativas} tentativa(s), próxima ${dateTime(s.proxima_em)}` : ""}</p>
              {s.ultimo_erro && s.status !== "feito" && <p className="text-coral-700">{s.ultimo_erro}</p>}</div>
            <Badge>{SITUACAO[s.status] ?? s.status}</Badge>
            {["erro", "aguardando_config", "feito"].includes(s.status) && <Button size="sm" variant="outline" loading={de.isPending} onClick={() => de.mutate(s.id)}>{s.status === "feito" ? "Mandar de novo" : "Tentar agora"}</Button>}
          </li>))}
        </ul>)}
      <h2 className="mb-2 text-lg font-semibold">Chegou do CRM</h2>
      {!d.chegou.length ? <Empty title="Nenhum aviso do CRM ainda">Quando o webhook estiver cadastrado no CRM, cada reunião agendada, alterada, concluída ou cancelada aparece aqui.</Empty> : (
        <ul className="divide-y divide-line rounded-2xl bg-surface ring-1 ring-line">{d.chegou.map((w) => (
          <li key={w.id} className="flex flex-wrap items-center gap-3 px-4 py-3 text-sm">
            <div className="min-w-0 flex-1"><p className="font-medium">{(w.evento && EVENTO[w.evento]) ?? w.evento ?? "aviso"} · {w.titulo ?? (w.deal_id ? `negócio ${w.deal_id.slice(0, 8)}` : "sem negócio")}</p>
              <p className="text-ink-muted">{dateTime(w.recebido_em)}{w.detalhe ? ` · ${w.detalhe}` : ""}</p></div>
            <Badge>{SITUACAO[w.status] ?? w.status}</Badge>
          </li>))}
        </ul>)}
    </div>
  );
}
