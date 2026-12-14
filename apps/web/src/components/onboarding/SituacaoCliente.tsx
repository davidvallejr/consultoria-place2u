/** Na ficha do cliente: em que ponto do onboarding ele está e o que a equipe pode abrir. */
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { dateTime } from "@/lib/format";
import { Button } from "@/components/ui";

interface Resumo { resumo: [string, string][]; etapa: "perfil" | "encontro" | "livre"; aplica: boolean; feitos: number; total: number; passo: string | null; encontros: number; concluido_em: string | null; liberado_em: string | null }
export function OnboardingDoCliente({ clienteId }: { clienteId: string }) {
  const qc = useQueryClient(), chave = ["onboarding-cliente", clienteId], url = `/api/onboarding/cliente/${clienteId}`;
  const s = useQuery({ queryKey: chave, queryFn: () => api.get<Resumo>(url), retry: false }).data;
  const agir = useMutation({ mutationFn: (a: "liberar" | "recomecar") => api.post<Resumo>(`${url}/${a}`, {}), onSuccess: (r, a) => { qc.setQueryData(chave, r); void qc.invalidateQueries({ queryKey: ["onboarding-clientes"] }); toast.success(a === "liberar" ? "Plano, aulas e biblioteca abertos para ele." : "Onboarding reiniciado. Ele vê a entrada no próximo acesso."); }, onError: (e) => toast.error((e as Error).message) });
  if (!s?.aplica) return null;
  return (
    <section className="card p-5" data-onboarding-cliente><div className="flex flex-wrap items-center gap-4">
      <div className="min-w-0 flex-1 basis-60"><h2 className="text-lg font-semibold">Onboarding</h2>
        <p className="text-sm text-ink-muted">{s.etapa === "perfil" ? `Na entrada, ${s.feitos} de ${s.total} passos${s.passo ? `. Agora em "${s.passo}"` : ""}. O painel dele abre quando terminar.` : s.etapa === "encontro" ? "Entrada concluída. Plano, aulas e biblioteca abrem no primeiro encontro." : `Tudo aberto${s.liberado_em ? `, liberado pela equipe em ${dateTime(s.liberado_em)}` : ""}.`}</p></div>
      <div className="flex flex-wrap gap-2">{s.etapa === "encontro" && <Button variant="secondary" loading={agir.isPending} onClick={() => { if (confirm("Abrir plano, aulas e biblioteca antes do primeiro encontro?")) agir.mutate("liberar"); }}>Liberar agora</Button>}
        {s.etapa !== "perfil" && <Button variant="ghost" loading={agir.isPending} onClick={() => { if (confirm("Começar o onboarding de novo? O painel dele fecha até responder tudo. A trilha e o que já fez continuam guardados.")) agir.mutate("recomecar"); }}>Recomeçar</Button>}</div></div>
      {s.resumo.length > 0 && <dl className="mt-4 grid gap-x-6 gap-y-3 border-t border-line pt-4 sm:grid-cols-[9rem_1fr]" data-resumo>{s.resumo.map(([t, x]) => <div key={t} className="contents"><dt className="text-sm font-semibold">{t}</dt><dd className="text-sm leading-relaxed text-ink-muted">{x}</dd></div>)}</dl>}
    </section>
  );
}
