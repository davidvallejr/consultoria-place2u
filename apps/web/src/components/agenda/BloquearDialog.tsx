/** Bloquear horário: o próprio prestador fecha a agenda (médico, aula, viagem…) descrevendo o motivo. Vira compromisso "pessoal" na agenda dele. */
import { useEffect, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { isoSP } from "@/lib/agenda";
import { Button, Dialog, Field, Input } from "@/components/ui";

export function BloquearDialog({ aberto, especialistaId, onClose, diaInicial }: { aberto: boolean; especialistaId: string; onClose: () => void; diaInicial?: string }) {
  const qc = useQueryClient();
  const [dia, setDia] = useState(diaInicial ?? new Date().toISOString().slice(0, 10)), [de, setDe] = useState("12:00"), [ate, setAte] = useState("13:00"), [desc, setDesc] = useState("");
  useEffect(() => { if (aberto) { setDesc(""); if (diaInicial) setDia(diaInicial); } }, [aberto]); // eslint-disable-line react-hooks/exhaustive-deps
  const min = (() => { const [a, b] = de.split(":").map(Number), [c, d] = ate.split(":").map(Number); return c * 60 + d - (a * 60 + b); })();
  const ok = desc.trim().length >= 3 && min >= 15 && min <= 480;
  const salvar = useMutation({
    mutationFn: () => api.post("/api/eventos", { especialista_id: especialistaId, tipo: "pessoal", titulo: desc.trim(), inicio: isoSP(dia, de), duracao_min: min }),
    onSuccess: () => { toast.success("Horário bloqueado na sua agenda."); qc.invalidateQueries({ queryKey: ["agenda"] }); onClose(); },
    onError: (e) => toast.error((e as Error).message),
  });
  return (
    <Dialog open={aberto} onOpenChange={(v) => !v && onClose()} size="sm" title="Bloquear horário" description="Ninguém marca nada com você nesse período. A gestão vê o motivo."
      footer={<><Button variant="ghost" onClick={onClose}>Cancelar</Button><Button loading={salvar.isPending} disabled={!ok} onClick={() => salvar.mutate()}>Bloquear</Button></>}>
      <div className="space-y-3">
        <Field label="Motivo" hint="Obrigatório. Ex.: consulta médica, aula da faculdade, viagem."><Input value={desc} maxLength={200} onChange={(e) => setDesc(e.target.value)} autoFocus /></Field>
        <div className="grid grid-cols-3 gap-2">
          <Field label="Dia"><Input type="date" value={dia} onChange={(e) => setDia(e.target.value)} /></Field>
          <Field label="De"><Input type="time" value={de} onChange={(e) => setDe(e.target.value)} /></Field>
          <Field label="Até"><Input type="time" value={ate} onChange={(e) => setAte(e.target.value)} /></Field>
        </div>
        {min < 15 && <p className="text-xs text-coral-600">O fim precisa ser pelo menos 15 min depois do início.</p>}
      </div>
    </Dialog>
  );
}
