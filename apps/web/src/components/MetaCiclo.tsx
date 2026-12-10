/**
 * PR-07: a meta combinada no kickoff (com a ressalva do mix por escrito, antes) e o realizado de cada canal.
 * PR-11: o relatório do ciclo para a conversa de renovação (D-30).
 */
import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { Button, Input, Textarea } from "@/components/ui";

interface Meta { meta_texto: string | null; meta_vendas: string | null; meta_ressalvas: string | null; realizado: { canal: string; vendas: string | null; registrado_em: string }[] }
const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });

export function MetaCiclo({ contratoId }: { contratoId: string }) {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["meta", contratoId], queryFn: () => api.get<Meta>(`/api/contratos/${contratoId}/meta`) });
  const [texto, setTexto] = useState(""), [valor, setValor] = useState(""), [ressalvas, setRessalvas] = useState(""), [ciclo, setCiclo] = useState<string | null>(null);
  useEffect(() => { if (q.data) { setTexto(q.data.meta_texto ?? ""); setValor(q.data.meta_vendas ? String(Number(q.data.meta_vendas)) : ""); setRessalvas(q.data.meta_ressalvas ?? ""); } }, [q.data]);
  const salvar = useMutation({
    mutationFn: () => api.patch(`/api/contratos/${contratoId}`, { meta_texto: texto.trim() || null, meta_vendas: valor ? Number(valor.replace(/\./g, "").replace(",", ".")) : null, meta_ressalvas: ressalvas.trim() || null }),
    onSuccess: () => { toast.success("Meta salva."); void qc.invalidateQueries({ queryKey: ["meta", contratoId] }); }, onError: (e) => toast.error((e as Error).message),
  });
  const gerarCiclo = useMutation({ mutationFn: () => api.get<{ texto: string }>(`/api/contratos/${contratoId}/ciclo`), onSuccess: (r) => setCiclo(r.texto), onError: (e) => toast.error((e as Error).message) });
  const meta = Number(q.data?.meta_vendas ?? 0);
  const total = (q.data?.realizado ?? []).reduce((s, r) => s + Number(r.vendas ?? 0), 0);

  return (
    <section className="mt-4 space-y-2 rounded-xl border border-line p-3">
      <h4 className="text-sm font-semibold">Meta combinada</h4>
      <div className="grid gap-2 sm:grid-cols-[1fr_10rem]">
        <Input placeholder="O que combinamos (ex.: dobrar as vendas da Shopee)" value={texto} onChange={(e) => setTexto(e.target.value)} />
        <Input inputMode="decimal" placeholder="R$ por mês" value={valor} onChange={(e) => setValor(e.target.value)} />
      </div>
      <Textarea rows={2} placeholder="Ressalvas ditas antes, por escrito: mix fraco, estoque curto, caixa de ADS…" value={ressalvas} onChange={(e) => setRessalvas(e.target.value)} />
      {meta > 0 && q.data?.realizado.length ? (
        <p className="text-xs text-ink-muted">Realizado (último diagnóstico de cada canal): <b className={total >= meta ? "text-emerald-300" : "text-amber-300"}>{brl(total)}</b> de {brl(meta)} · {Math.round((total / meta) * 100)}%</p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <Button size="sm" loading={salvar.isPending} onClick={() => salvar.mutate()}>Salvar meta</Button>
        <Button size="sm" variant="outline" loading={gerarCiclo.isPending} onClick={() => gerarCiclo.mutate()}>Relatório do ciclo (renovação)</Button>
      </div>
      {ciclo && (
        <div className="space-y-2">
          <Textarea rows={12} value={ciclo} onChange={(e) => setCiclo(e.target.value)} />
          <Button size="sm" variant="secondary" onClick={() => { void navigator.clipboard.writeText(ciclo); toast.success("Copiado."); }}>Copiar</Button>
        </div>
      )}
    </section>
  );
}
