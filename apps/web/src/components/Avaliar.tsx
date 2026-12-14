/** Nota de 1 a 5 estrelas para uma reunião ou aula. Até 4 estrelas pede uma frase; 5 envia sem comentário. */
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Star } from "lucide-react";
import { avaliacao as A } from "@place2u/domain";
import { api } from "@/lib/api";
import { Button, Textarea } from "@/components/ui";
import { cn } from "@/lib/cn";

const NOME = ["", "Muito ruim", "Ruim", "Regular", "Boa", "Ótima"];
export function Estrelas({ nota, tamanho = 14 }: { nota: number; tamanho?: number }) {
  return <span role="img" aria-label={`${nota} de 5`} className="inline-flex gap-0.5">{[1, 2, 3, 4, 5].map((n) => <Star key={n} aria-hidden style={{ width: tamanho, height: tamanho }} className={n <= nota ? "fill-amber-400 text-amber-400" : "text-ink-soft"} />)}</span>;
}

/** a pergunta com as cinco estrelas para tocar */
export function EscolhaNota({ pergunta, nota, onChange }: { pergunta: string; nota: number; onChange: (n: number) => void }) {
  return (
    <fieldset>
      <legend className="sr-only">{pergunta}</legend>
      <div className="flex flex-col gap-x-6 gap-y-1 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
      <p className="font-semibold" aria-hidden>{pergunta}</p>
      <div className="-ml-1.5 flex items-center" role="radiogroup" aria-label="Nota de 1 a 5">
        {[1, 2, 3, 4, 5].map((n) => <button key={n} type="button" role="radio" aria-checked={nota === n} aria-label={`${n}: ${NOME[n]}`} onClick={() => onChange(n)} className="grid h-11 w-11 place-items-center rounded-full hover:bg-ink/5"><Star className={cn("h-7 w-7", n <= nota ? "fill-amber-400 text-amber-400" : "text-ink-soft")} strokeWidth={1.5} /></button>)}
        <span className="ml-2 text-sm text-ink-muted" aria-live="polite">{NOME[nota]}</span>
      </div></div>
    </fieldset>
  );
}

export function Avaliar({ base, fonte, refId, pergunta, className }: { base: string; fonte: "reuniao" | "aula"; refId: string; pergunta: string; className?: string }) {
  const qc = useQueryClient(), chave = ["avaliacao", base, fonte, refId];
  const q = useQuery({ queryKey: chave, queryFn: () => api.get<{ nota: number; comentario: string | null } | null>(`${base}/avaliacao?fonte=${fonte}&ref_id=${refId}`) });
  const [nota, setNota] = useState(0), [texto, setTexto] = useState(""), [mudar, setMudar] = useState(false);
  const enviar = useMutation({
    mutationFn: () => api.post<{ nota: number; comentario: string | null }>(`${base}/avaliacao`, { fonte, ref_id: refId, nota, comentario: texto.trim() || null }),
    onSuccess: (r) => { toast.success("Avaliação enviada. Obrigado!"); qc.setQueryData(chave, r); setMudar(false); },
    onError: (e) => toast.error((e as Error).message),
  });
  if (q.isLoading || q.error) return null;
  if (q.data && !mudar) return (
    <div className={cn("flex flex-wrap items-center gap-x-3 gap-y-1 text-sm", className)} data-avaliado>
      <span className="text-ink-muted">Sua avaliação</span><Estrelas nota={q.data.nota} tamanho={18} />
      <button type="button" className="min-h-11 text-ink-muted underline underline-offset-4 hover:text-ink" onClick={() => { setNota(q.data!.nota); setTexto(q.data!.comentario ?? ""); setMudar(true); }}>Mudar</button>
    </div>
  );
  const falta = A.pedeComentario(nota) && texto.trim().length < A.COMENTARIO_MIN;
  return (
    <form className={cn("space-y-3", className)} onSubmit={(e) => { e.preventDefault(); if (nota && !falta) enviar.mutate(); }} data-avaliar>
      <EscolhaNota pergunta={pergunta} nota={nota} onChange={setNota} />
      {nota > 0 && <>
        <label className="block text-sm"><span className="text-ink-muted">{A.pedeComentario(nota) ? "O que faltou para ser 5 estrelas?" : "Quer contar o que funcionou? (opcional)"}</span>
          <Textarea className="mt-1 min-h-[76px]" maxLength={1000} value={texto} onChange={(e) => setTexto(e.target.value)} required={A.pedeComentario(nota)} /></label>
        <div className="flex flex-wrap items-center gap-3"><Button type="submit" loading={enviar.isPending} disabled={falta}>Enviar avaliação</Button><span className="text-xs text-ink-muted">Quem lê é a direção da consultoria.</span></div>
      </>}
    </form>
  );
}
