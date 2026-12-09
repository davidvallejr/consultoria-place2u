/**
 * Roteiro do item da fila (PR-06 crise de plataforma, PR-10 senha na conversa): passos, prazo e o primeiro texto
 * ao cliente, que o consultor ajusta e envia pelo sistema (conta como a resposta da equipe).
 */
import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { crise as C } from "@place2u/domain";
import { api } from "@/lib/api";
import { Button, Textarea } from "@/components/ui";

export function RoteiroCrise({ id, roteiro, senha, aberto }: { id: string; roteiro: string | null; senha: boolean; aberto: boolean }) {
  const r = C.roteiro(roteiro);
  const [texto, setTexto] = useState(r?.texto ?? C.TEXTO_SENHA);
  const qc = useQueryClient();
  const enviar = useMutation({
    mutationFn: () => api.post(`/api/atendimento/${id}/responder`, { texto }),
    onSuccess: () => { toast.success("Resposta enviada no WhatsApp do cliente."); void qc.invalidateQueries({ queryKey: ["atendimento"] }); },
    onError: (e) => toast.error((e as Error).message),
  });
  if (!r && !senha) return null;
  return (
    <details className="rounded-lg bg-canvas p-3 text-sm" open={aberto}>
      <summary className="cursor-pointer font-semibold">{r ? `Roteiro: ${r.titulo}` : "Roteiro: senha na conversa"}</summary>
      {r && (
        <>
          <p className="mt-2 text-xs text-ink-muted">Prazo: {r.prazo}</p>
          <ol className="mt-2 list-decimal space-y-1 pl-5">{r.passos.map((p) => <li key={p}>{p}</li>)}</ol>
        </>
      )}
      {senha && r && <p className="mt-2 text-xs text-amber-300">A mensagem também trazia uma senha: peça para trocar e guarde o acesso no cofre da ficha.</p>}
      {aberto && (
        <div className="mt-3 space-y-2">
          <Textarea value={texto} onChange={(e) => setTexto(e.target.value)} rows={4} aria-label="Primeira resposta ao cliente" />
          <Button size="sm" loading={enviar.isPending} onClick={() => enviar.mutate()}>Enviar no WhatsApp do cliente</Button>
        </div>
      )}
    </details>
  );
}
