/** Marketing › Produtividade: por pessoa, o que entregou, no prazo, o que está atrasado, quem está segurando o time e a rotina cumprida. */
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { dayMonth } from "@/lib/format";
import { cn } from "@/lib/cn";
import { Avatar, LoadError, PageHeader, Spinner, Tabs } from "@/components/ui";

interface Linha { id: string; nome: string; foto_url: string | null; tipo_txt: string; feitas: number; no_prazo_pct: number | null; abertas: number; atrasadas: number; segurando: number; dias_medio: number | null; rotinas: number; rotinas_pct: number | null; gravacoes_pedidas: number; gravacoes_aceitas: number }

export default function MktProdutividadePage() {
  const [dias, setDias] = useState<"7" | "30" | "90">("30");
  const q = useQuery({ queryKey: ["mkt", "produtividade", dias], queryFn: () => api.get<{ de: string; ate: string; items: Linha[] }>(`/api/marketing/produtividade?dias=${dias}`) });
  return (
    <div className="page py-6">
      <PageHeader title="Produtividade" subtitle="Entregas de cada pessoa no período. “Segurando” é tarefa aberta que outra pessoa está esperando." />
      <Tabs className="mb-5" value={dias} onChange={setDias} items={[{ value: "7", label: "7 dias" }, { value: "30", label: "30 dias" }, { value: "90", label: "90 dias" }]} />
      {q.error ? <LoadError error={q.error} retry={() => q.refetch()} /> : !q.data ? <Spinner className="h-7 w-7" /> : (
        <>
          <p className="mb-3 text-sm text-ink-muted">De {dayMonth(q.data.de)} a {dayMonth(q.data.ate)}.</p>
          <div className="card overflow-x-auto">
            <table className="w-full min-w-[46rem] text-sm">
              <thead><tr className="border-b border-line text-left text-xs text-ink-muted">
                <th className="px-4 py-3 font-semibold">Pessoa</th><th className="px-3 py-3 text-right font-semibold">Feitas</th><th className="px-3 py-3 text-right font-semibold">No prazo</th>
                <th className="px-3 py-3 text-right font-semibold">Dias por tarefa</th><th className="px-3 py-3 text-right font-semibold">Abertas</th><th className="px-3 py-3 text-right font-semibold">Atrasadas</th>
                <th className="px-3 py-3 text-right font-semibold">Segurando</th><th className="px-3 py-3 text-right font-semibold">Rotina</th><th className="px-4 py-3 text-right font-semibold">Gravações</th>
              </tr></thead>
              <tbody>{q.data.items.map((p) => (
                <tr key={p.id} className="border-b border-line/60 last:border-0">
                  <td className="px-4 py-3"><span className="flex items-center gap-2.5"><Avatar name={p.nome} src={p.foto_url} className="h-8 w-8 text-xs" /><span><span className="block font-medium">{p.nome}</span><span className="text-xs text-ink-muted">{p.tipo_txt}</span></span></span></td>
                  <td className="px-3 py-3 text-right tabular-nums font-semibold">{p.feitas}</td>
                  <td className={cn("px-3 py-3 text-right tabular-nums", p.no_prazo_pct != null && p.no_prazo_pct < 70 && "text-coral-600")}>{p.no_prazo_pct == null ? "—" : `${p.no_prazo_pct}%`}</td>
                  <td className="px-3 py-3 text-right tabular-nums">{p.dias_medio == null ? "—" : p.dias_medio.toLocaleString("pt-BR")}</td>
                  <td className="px-3 py-3 text-right tabular-nums">{p.abertas}</td>
                  <td className={cn("px-3 py-3 text-right tabular-nums", p.atrasadas > 0 && "font-semibold text-coral-600")}>{p.atrasadas}</td>
                  <td className={cn("px-3 py-3 text-right tabular-nums", p.segurando > 0 && "font-semibold text-amber-600")}>{p.segurando}</td>
                  <td className="px-3 py-3 text-right tabular-nums">{p.rotinas_pct == null ? "—" : `${p.rotinas_pct}%`}</td>
                  <td className="px-4 py-3 text-right tabular-nums">{p.gravacoes_pedidas ? `${p.gravacoes_aceitas} de ${p.gravacoes_pedidas}` : "—"}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
          <p className="mt-3 text-xs text-ink-muted">Rotina: quanto das rotinas do cargo foi marcado no período (dias úteis, semanas ou meses). Gravações: pedidas por ela e aceitas por quem grava.</p>
        </>
      )}
    </div>
  );
}
