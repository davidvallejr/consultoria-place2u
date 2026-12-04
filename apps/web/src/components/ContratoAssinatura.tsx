/** Painel: assinatura do contrato — versões, status, pedir assinatura pelo WhatsApp, link, verificação e trilha. */
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Copy, FileSignature, ShieldCheck } from "lucide-react";
import { api } from "@/lib/api";
import { useMe } from "@/lib/session";
import { dateTime } from "@/lib/format";
import { Badge, Button } from "@/components/ui";

interface Versao { id: string; codigo: string; versao: number; status: string; criado_em: string; assinado_em: string | null; signatario: { nome: string; whatsapp: string | null; metodo?: string }; verificacao: string | null; link_assinatura: string; link_verificacao: string | null; trilha_integra: boolean; eventos: { seq: number; rotulo: string; em: string }[] }
const ST: Record<string, { t: string; tone: string }> = {
  aguardando_assinatura: { t: "aguardando assinatura", tone: "bg-amber-50 text-amber-800 ring-amber-200" }, assinado: { t: "assinado", tone: "bg-emerald-50 text-emerald-800 ring-emerald-200" },
  desatualizado: { t: "assinado · substituído", tone: "bg-slate-100 text-slate-600 ring-slate-200" }, revogado: { t: "revogado", tone: "bg-slate-100 text-slate-500 ring-slate-200" },
};

export function ContratoAssinatura({ contratoId }: { contratoId: string }) {
  const me = useMe();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["assinatura", contratoId], queryFn: () => api.get<{ items: Versao[] }>(`/api/contratos/${contratoId}/assinatura`) });
  const [eventosDe, setEventosDe] = useState<string | null>(null);
  const inval = () => { qc.invalidateQueries({ queryKey: ["assinatura", contratoId] }); qc.invalidateQueries({ queryKey: ["ficha-cliente"] }); qc.invalidateQueries({ queryKey: ["contratos"] }); };
  const pedir = useMutation({ mutationFn: () => api.post<{ link: string; codigo: string }>(`/api/contratos/${contratoId}/assinatura/pedir`), onSuccess: (r) => { toast.success(`Contrato ${r.codigo} gerado e link mandado ao cliente (fila de automações).`); inval(); }, onError: (e) => toast.error((e as Error).message) });
  const nova = useMutation({ mutationFn: () => api.post<{ codigo: string }>(`/api/contratos/${contratoId}/assinatura/nova`), onSuccess: (r) => { toast.success(`Nova versão ${r.codigo}: peça a assinatura de novo.`); inval(); }, onError: (e) => toast.error((e as Error).message) });
  const itens = q.data?.items ?? [];
  const atual = itens[0];
  return (
    <div className="mt-2 rounded-xl bg-canvas p-2 text-xs">
      <div className="flex flex-wrap items-center gap-2">
        <FileSignature className="h-3.5 w-3.5 text-ink-muted" /><span className="font-semibold">Assinatura</span>
        {atual ? <Badge tone={ST[atual.status]?.tone}>{ST[atual.status]?.t ?? atual.status} · v{atual.versao}</Badge> : <Badge>sem contrato gerado</Badge>}
        {me.data?.papel !== "marketing" && (!atual || atual.status !== "assinado") && <Button size="sm" variant="outline" className="h-7 px-2 text-[11px]" loading={pedir.isPending} onClick={() => pedir.mutate()}>{atual ? "Mandar link de novo" : "Pedir assinatura"}</Button>}
        {me.data?.isAdmin && atual?.status === "assinado" && <Button size="sm" variant="ghost" className="h-7 px-2 text-[11px]" loading={nova.isPending} onClick={() => { if (confirm("Gerar nova versão? O cliente precisará assinar de novo.")) nova.mutate(); }}>Nova versão</Button>}
      </div>
      {atual && (
        <div className="mt-1.5 flex flex-wrap items-center gap-2 text-ink-muted">
          <span>{atual.codigo} · {atual.signatario.nome}{atual.signatario.whatsapp ? ` · ${atual.signatario.whatsapp}` : ""}{atual.assinado_em ? ` · assinado ${dateTime(atual.assinado_em)}` : ""}</span>
          <button type="button" className="inline-flex items-center gap-1 underline" onClick={() => navigator.clipboard.writeText(atual.link_assinatura).then(() => toast.success("Link copiado."))}><Copy className="h-3 w-3" />link</button>
          {atual.link_verificacao && <a href={atual.link_verificacao} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 underline"><ShieldCheck className="h-3 w-3" />verificar {atual.verificacao}</a>}
          <button type="button" className="underline" onClick={() => setEventosDe(eventosDe === atual.id ? null : atual.id)}>{atual.eventos.length} evento(s){atual.trilha_integra ? "" : " · trilha com quebra!"}</button>
        </div>
      )}
      {eventosDe && <ol className="mt-1.5 space-y-0.5 border-l border-line pl-2 text-[11px] text-ink-muted">{itens.find((x) => x.id === eventosDe)?.eventos.map((e) => <li key={e.seq}>{dateTime(e.em)} · {e.rotulo}</li>)}</ol>}
    </div>
  );
}
