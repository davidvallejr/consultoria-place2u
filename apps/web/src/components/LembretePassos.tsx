/** Início: lembrete dos primeiros passos, até a pessoa terminar ou dispensar (continua no menu da conta). */
import { Link } from "react-router-dom";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ListChecks, X } from "lucide-react";
import { api } from "@/lib/api";
import type { Me } from "@/lib/session";
import { passosDe, usePrimeirosPassos } from "@/lib/primeiros-passos";

export function LembretePassos({ me }: { me: Me }) {
  const qc = useQueryClient();
  const q = usePrimeirosPassos();
  const dispensar = useMutation({ mutationFn: () => api.put("/api/primeiros-passos", { id: "dispensado", feito: true }), onSuccess: () => qc.invalidateQueries({ queryKey: ["primeiros-passos"] }) });
  if (!q.data || q.data.feitos.includes("dispensado")) return null;
  const passos = passosDe(me), falta = passos.filter((p) => !q.data.feitos.includes(p.id));
  if (!falta.length) return null;
  return (
    <div className="mb-5 flex items-center gap-3 rounded-2xl border border-line bg-surface px-4 py-3 shadow-card">
      <ListChecks className="h-5 w-5 shrink-0 text-brand-700" />
      <Link to="/primeiros-passos" className="min-w-0 flex-1"><span className="block font-semibold">Aprenda a usar o painel: {passos.length - falta.length} de {passos.length} passos</span><span className="block truncate text-sm text-ink-muted">A seguir: {falta[0]!.titulo}</span></Link>
      <button type="button" aria-label="Dispensar o lembrete" title="Dispensar (continua no menu da sua foto)" disabled={dispensar.isPending} onClick={() => dispensar.mutate()} className="rounded-full p-2 text-ink-muted hover:bg-canvas"><X className="h-4 w-4" /></button>
    </div>
  );
}
