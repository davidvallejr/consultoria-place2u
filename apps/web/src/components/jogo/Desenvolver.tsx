/** Para quem atende: o que desenvolver neste cliente agora, como ajudar e o botão para confirmar o que viu ele fazer. Vale na ficha, antes e depois da reunião. */
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { evolucao as Ev } from "@place2u/domain";
import { api } from "@/lib/api";
import { Button, Dialog, Field, Select, Textarea } from "@/components/ui";
import type { JogoE } from "./tipos";

export const chaveJogo = (contratoId: string) => ["jogo-equipe", contratoId];
export function Reconhecer({ contratoId, cliente, inicial, onClose }: { contratoId: string; cliente: string; inicial?: string; onClose: () => void }) {
  const qc = useQueryClient(), [id, setId] = useState(inicial ?? ""), [motivo, setMotivo] = useState("");
  const enviar = useMutation({ mutationFn: () => api.post<JogoE>(`/api/jogo/contrato/${contratoId}/reconhecer`, { habilidade: id, motivo: motivo.trim() }), onSuccess: (r) => { qc.setQueryData(chaveJogo(contratoId), r); void qc.invalidateQueries({ queryKey: ["progresso"] }); toast.success("Reconhecido. O cliente vê no painel dele."); onClose(); }, onError: (e) => toast.error((e as Error).message) });
  return (
    <Dialog open onOpenChange={(x) => !x && onClose()} size="sm" title="Reconhecer competência" description={`Confirme o que você viu ${cliente} fazer sem ajuda. Ele lê o que você escrever.`} footer={<Button loading={enviar.isPending} disabled={!id || motivo.trim().length < Ev.MOTIVO_MIN} onClick={() => enviar.mutate()}>Reconhecer</Button>}>
      <div className="space-y-4">
        <Field label="Competência"><Select value={id} onChange={(e) => setId(e.target.value)}><option value="">Escolher</option><optgroup label="Técnicas">{Ev.TECNICAS.map((t) => <option key={t.id} value={t.id}>{t.nome}</option>)}</optgroup><optgroup label="Comportamento">{Ev.COMPORTAMENTOS.filter((c) => !c.medida).map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}</optgroup></Select></Field>
        <Field label="O que ele fez"><Textarea value={motivo} maxLength={400} onChange={(e) => setMotivo(e.target.value)} placeholder="Ex.: refez o preço dos três mais vendidos e me explicou a margem de cada um." /></Field>
      </div>
    </Dialog>
  );
}
export function DesenvolverAgora({ itens, onReconhecer }: { itens: JogoE["desenvolver"]; onReconhecer?: (id?: string) => void }) {
  return <ul className="space-y-3">{itens.map((h) => <li key={h.id} className="text-sm"><p><span className="font-semibold">{h.nome}</span> <span className="text-ink-muted">{h.nivel_nome.toLowerCase()}{h.escolhida ? ", escolha do cliente" : ""}</span></p><p className="text-ink-muted">{h.ajudar}</p>{onReconhecer && Ev.reconhecivel(h.id) && <button type="button" className="min-h-9 font-medium underline underline-offset-4" onClick={() => onReconhecer(h.id)}>Reconhecer</button>}</li>)}</ul>;
}
/** bloco da reunião: busca sozinho e some quando a pessoa não tem acesso ao cliente */
export function DesenvolverNaReuniao({ contratoId, podeEditar }: { contratoId: string; podeEditar: boolean }) {
  const q = useQuery({ queryKey: chaveJogo(contratoId), queryFn: () => api.get<JogoE>(`/api/jogo/contrato/${contratoId}`), retry: false, staleTime: 60_000 }), [abrir, setAbrir] = useState<{ id?: string } | null>(null), j = q.data;
  if (!j) return null;
  return (
    <section className="rounded-2xl border border-line bg-surface p-3" data-desenvolver>
      <div className="mb-2 flex flex-wrap items-center gap-2"><h4 className="mr-auto font-semibold">Desenvolver neste cliente</h4><span className="text-sm text-ink-muted">{j.titulo}</span></div>
      <DesenvolverAgora itens={j.desenvolver} onReconhecer={podeEditar && j.ativo ? (id) => setAbrir({ id }) : undefined} />
      {podeEditar && j.ativo && <Button size="sm" variant="secondary" className="mt-3" onClick={() => setAbrir({})}>Reconhecer outra competência</Button>}
      {abrir && <Reconhecer contratoId={contratoId} cliente={j.cliente} inicial={abrir.id} onClose={() => setAbrir(null)} />}
    </section>
  );
}
