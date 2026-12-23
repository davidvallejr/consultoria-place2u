/** Início: pergunta uma vez quando o contrato do parceiro começou. Só vale depois que a liderança confirma em Acompanhamento. */
import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { todayISO } from "@/lib/format";
import { usePrimeirosPassos } from "@/lib/primeiros-passos";
import { Button, Field, Input } from "@/components/ui";

export function InicioContrato() {
  const qc = useQueryClient(), q = usePrimeirosPassos();
  const [data, setData] = useState("");
  const enviar = useMutation({
    mutationFn: () => api.put("/api/primeiros-passos/inicio-contrato", { data }),
    onSuccess: () => { toast.success("Data enviada. A liderança vai confirmar."); void qc.invalidateQueries({ queryKey: ["primeiros-passos"] }); },
    onError: (e) => toast.error((e as Error).message),
  });
  if (!q.data?.falta_inicio) return null;
  return (
    <form className="mb-5 flex flex-wrap items-end gap-3 rounded-2xl border border-line bg-surface px-4 py-3 shadow-card" onSubmit={(e) => { e.preventDefault(); enviar.mutate(); }}>
      <div className="min-w-0 flex-1 basis-64"><div className="font-semibold">Quando começou o seu contrato?</div><p className="text-sm text-ink-muted">Informe o primeiro dia de prestação de serviço. A liderança confirma a data.</p></div>
      <Field label="Início do contrato"><Input type="date" required min="2005-01-01" max={todayISO()} value={data} onChange={(e) => setData(e.target.value)} /></Field>
      <Button type="submit" loading={enviar.isPending} disabled={!data}>Enviar</Button>
    </form>
  );
}
