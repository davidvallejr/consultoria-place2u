/** /primeiros-passos — como usar o painel, passo a passo, só com o que a pessoa tem. Abre no primeiro que falta. */
import { useState } from "react";
import { Link } from "react-router-dom";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { AlertTriangle, Check, ChevronDown } from "lucide-react";
import { api } from "@/lib/api";
import { useMe } from "@/lib/session";
import { passosDe, usePrimeirosPassos } from "@/lib/primeiros-passos";
import { LoadError, Spinner } from "@/components/ui";
import { cn } from "@/lib/cn";

export default function PrimeirosPassosPage() {
  const me = useMe().data;
  const qc = useQueryClient();
  const q = usePrimeirosPassos();
  const [aberto, setAberto] = useState<string | null | undefined>(undefined); // undefined = ainda não mexeu
  const marcar = useMutation({ mutationFn: (b: { id: string; feito: boolean }) => api.put("/api/primeiros-passos", b), onSuccess: () => qc.invalidateQueries({ queryKey: ["primeiros-passos"] }), onError: (e) => toast.error((e as Error).message) });
  if (q.error) return <div className="page py-6"><LoadError error={q.error} retry={() => q.refetch()} /></div>;
  if (!q.data || !me) return <div className="flex h-[40vh] items-center justify-center"><Spinner className="h-7 w-7" /></div>;
  const passos = passosDe(me), feitos = new Set(q.data.feitos);
  const n = passos.filter((p) => feitos.has(p.id)).length;
  const atual = aberto === undefined ? passos.find((p) => !feitos.has(p.id))?.id ?? null : aberto;
  return (
    <div className="mx-auto max-w-3xl px-4 py-6 sm:px-6">
      <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">Primeiros <span className="text-brand-700">passos</span></h1>
      <p className="mt-2 text-ink-muted">{n === passos.length ? "Você fez tudo. Volte aqui quando quiser rever." : `${n} de ${passos.length} feitos. Marque cada um conforme terminar.`}</p>
      <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-surface" role="progressbar" aria-label="Passos feitos" aria-valuenow={n} aria-valuemin={0} aria-valuemax={passos.length}><div className="h-full rounded-full bg-brand-600 transition-all" style={{ width: `${passos.length ? (100 * n) / passos.length : 0}%` }} /></div>
      <Link to="/hoje?passeio=1" className="chip mt-5 min-h-11">Fazer o passeio guiado pelo painel</Link>
      <ul className="mt-4 space-y-2">
        {passos.map((p) => {
          const feito = feitos.has(p.id), esta = atual === p.id;
          return (
            <li key={p.id} className="rounded-2xl border border-line bg-surface shadow-card">
              <div className="flex items-center gap-3 px-4 py-3">
                <button type="button" role="checkbox" aria-checked={feito} aria-label={`${p.titulo}: feito`} disabled={marcar.isPending} onClick={() => { setAberto(feito ? p.id : undefined); marcar.mutate({ id: p.id, feito: !feito }); }} className={cn("grid h-7 w-7 shrink-0 place-items-center rounded-full border-2 border-line transition hover:border-brand-600", feito && "border-brand-600 bg-brand-600 text-white")}>{feito && <Check className="h-4 w-4" />}</button>
                <button type="button" aria-expanded={esta} onClick={() => setAberto(esta ? null : p.id)} className="flex min-w-0 flex-1 items-center gap-2 py-1 text-left"><span className={cn("min-w-0 flex-1 font-semibold", feito && "text-ink-muted")}>{p.titulo}</span><ChevronDown className={cn("h-4 w-4 shrink-0 text-ink-muted transition", esta && "rotate-180")} /></button>
              </div>
              {esta && (
                <div className="px-4 pb-5 pl-14">
                  <p className="text-sm text-ink-muted">{p.porque}</p>
                  <ol className="mt-3 list-decimal space-y-2 pl-5 text-[15px]">{p.como.map((x) => <li key={x} className="pl-1">{x}</li>)}</ol>
                  {p.aviso && <p className="mt-3 flex gap-2 text-sm text-ink-muted"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />{p.aviso}</p>}
                  <Link to={p.to(me)} className="mt-4 inline-flex h-10 items-center rounded-full bg-brand-600 px-5 text-sm font-semibold text-white hover:bg-brand-700">{p.botao}</Link>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
