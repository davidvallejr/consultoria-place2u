/** No contrato (ficha do cliente): os produtos contratados e o direito de reuniões — por mês, total no contrato, feitas e marcadas. O admin edita ali mesmo. */
import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { toast } from "sonner";
import { reunioesDoContrato } from "@place2u/domain";
import { api } from "@/lib/api";
import { Button, Field, Input } from "@/components/ui";
import { ProdutosInput } from "@/components/ProdutosInput";

export interface ContratoProdutos { id: string; inicio: string; fim: string; reunioes_por_mes: number; reunioes_total?: number | null; produtos?: string[]; reunioes_feitas?: number; reunioes_marcadas?: number }
export function ContratoResumo({ k, podeEditar, onMudou }: { k: ContratoProdutos; podeEditar: boolean; onMudou: () => void }) {
  const r = reunioesDoContrato(k);
  const [f, setF] = useState<{ produtos: string[]; por_mes: number; total: string } | null>(null);
  const salvar = useMutation({ mutationFn: () => api.patch(`/api/contratos/${k.id}`, { produtos: f!.produtos, reunioes_por_mes: f!.por_mes, reunioes_total: f!.total ? Number(f!.total) : null }),
    onSuccess: () => { toast.success("Contrato atualizado."); setF(null); onMudou(); }, onError: (e) => toast.error((e as Error).message) });
  if (f) return (
    <div className="mt-2 space-y-2 rounded-xl bg-canvas p-3">
      <Field label="Produtos contratados"><ProdutosInput valor={f.produtos} onChange={(produtos) => setF({ ...f, produtos })} /></Field>
      <div className="grid grid-cols-2 gap-2">
        <Field label="Reuniões por mês"><Input type="number" min={0} max={31} value={f.por_mes} onChange={(e) => setF({ ...f, por_mes: Number(e.target.value) })} className="h-9" /></Field>
        <Field label="Total no contrato"><Input type="number" min={0} value={f.total} onChange={(e) => setF({ ...f, total: e.target.value })} placeholder={`automático (${k.reunioes_por_mes * r.meses})`} className="h-9" /></Field>
      </div>
      <div className="flex gap-2"><Button size="sm" loading={salvar.isPending} onClick={() => salvar.mutate()}>Salvar</Button><Button size="sm" variant="ghost" onClick={() => setF(null)}>Cancelar</Button></div>
    </div>
  );
  return (
    <div className="mt-2 space-y-1.5">
      {(k.produtos?.length ?? 0) > 0 ? <div className="flex flex-wrap gap-1">{k.produtos!.map((p) => <span key={p} className="rounded-full bg-brand-50 px-2 py-0.5 text-[11px] font-semibold text-brand-900">{p}</span>)}</div>
        : <p className="text-xs text-ink-muted">Sem produto cadastrado no contrato.</p>}
      <p className="text-xs text-ink-muted">Direito a <b className="text-ink">{r.por_mes} reunião(ões) por mês</b> e <b className="text-ink">{r.total} no contrato</b>{k.reunioes_feitas != null ? `: ${k.reunioes_feitas} feita(s), ${k.reunioes_marcadas ?? 0} marcada(s), ${Math.max(0, r.total - (k.reunioes_feitas ?? 0) - (k.reunioes_marcadas ?? 0))} a usar` : ""}.</p>
      {podeEditar && <button type="button" className="text-xs font-semibold text-brand-700 underline" onClick={() => setF({ produtos: k.produtos ?? [], por_mes: k.reunioes_por_mes, total: k.reunioes_total == null ? "" : String(k.reunioes_total) })}>Editar produtos e reuniões</button>}
    </div>
  );
}
