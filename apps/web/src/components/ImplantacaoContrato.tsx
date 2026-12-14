/**
 * Implantação D0–D7 do contrato (PR-01): passos com prazo a partir do D0, os automáticos se marcam sozinhos,
 * e o formulário de pré-requisitos (o cliente preenche no portal; o consultor pode completar aqui).
 */
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Check, Link2 } from "lucide-react";
import { api } from "@/lib/api";
import { Button, Input, Popover, PopoverClose, PopoverContent, PopoverTrigger } from "@/components/ui";
import type { liberacao as L } from "@place2u/domain";
import { LiberacaoContrato } from "@/components/LiberacaoContrato";
import { PreRequisitosForm, type Pre } from "@/components/PreRequisitosForm";

interface Passo { chave: string; titulo: string; dia: number; quem: string; auto?: string; feito: boolean; vence: string; atrasado: boolean; marca: { em: string; por: string; link: string | null } | null }
interface Estado { d0: string; dia: number; passos: Passo[]; atrasados: number; feitos: number; concluida: boolean; prerequisitos: Pre; faltam: string[]; concluida_em: string | null; liberacao: L.Liberacao | null }

const dm = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

export function ImplantacaoContrato({ contratoId }: { contratoId: string }) {
  const qc = useQueryClient();
  const chave = ["implantacao", contratoId];
  const q = useQuery({ queryKey: chave, queryFn: () => api.get<Estado | null>(`/api/contratos/${contratoId}/implantacao`) });
  const set = (s: Estado) => qc.setQueryData(chave, s);
  const erro = (e: unknown) => toast.error((e as Error).message);
  const [link, setLink] = useState("");
  const [abrirPre, setAbrirPre] = useState(false);
  const abrir = useMutation({ mutationFn: () => api.post<Estado>(`/api/contratos/${contratoId}/implantacao`, {}), onSuccess: set, onError: erro });
  const marcar = useMutation({ mutationFn: (x: { chave: string; feito: boolean }) => api.patch<Estado>(`/api/contratos/${contratoId}/implantacao/passos/${x.chave}`, { feito: x.feito, link }), onSuccess: (s) => { setLink(""); set(s); }, onError: erro });
  const pre = useMutation({ mutationFn: (p: Pre) => api.put<Estado>(`/api/contratos/${contratoId}/implantacao/prerequisitos`, p), onSuccess: (s) => { set(s); setAbrirPre(false); toast.success("Pré-requisitos salvos."); }, onError: erro });

  if (q.isLoading) return null;
  const s = q.data;
  if (!s) return (
    <div className="mt-3 flex items-center gap-2 rounded-xl bg-canvas p-3 text-sm">
      <span className="flex-1 text-ink-muted">Sem implantação D0–D7 neste contrato.</span>
      <Button size="sm" variant="secondary" className="h-7 px-2 text-xs" loading={abrir.isPending} onClick={() => abrir.mutate()}>Abrir implantação (D0 hoje)</Button>
    </div>
  );
  if (s.concluida_em) return <p className="mt-3 rounded-xl bg-canvas p-3 text-xs text-ink-muted">Implantação concluída em {new Date(s.concluida_em).toLocaleDateString("pt-BR")}.</p>;

  return (
    <div className="mt-3 rounded-xl bg-canvas p-3">
      {s.liberacao && <div className="mb-5"><LiberacaoContrato<Estado> contratoId={contratoId} l={s.liberacao} onMudou={(x) => { set(x); void qc.invalidateQueries({ queryKey: ["onboarding-clientes"] }); }} /></div>}
      <p className="mb-2 text-xs font-semibold text-ink-muted">
        Implantação · D{Math.max(0, s.dia)} de 7 · {s.feitos} de {s.passos.length} feitos{s.atrasados ? <span className="text-coral-700"> · {s.atrasados} atrasado(s)</span> : null}
      </p>
      <ul className="space-y-1.5">
        {s.passos.map((p) => (
          <li key={p.chave} className="flex items-start gap-2 text-sm">
            <span className={`mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full ${p.feito ? "bg-emerald-600 text-white" : p.atrasado ? "ring-1 ring-coral-700" : "ring-1 ring-line"}`}>{p.feito && <Check className="h-3 w-3" />}</span>
            <span className="min-w-0 flex-1">
              <span className={p.feito ? "text-ink-muted" : ""}>{p.titulo}</span>
              <span className={`ml-2 text-xs ${p.atrasado ? "text-coral-700" : "text-ink-muted"}`}>D{p.dia} · {dm(p.vence)}{p.quem === "cliente" ? " · cliente" : p.quem === "cs" ? " · Sucesso do cliente" : ""}</span>
              {p.marca?.link && <a href={p.marca.link} target="_blank" rel="noreferrer" className="ml-2 inline-flex items-center gap-0.5 text-xs underline"><Link2 className="h-3 w-3" />documento</a>}
              {p.chave === "prerequisitos" && !p.feito && <span className="block text-xs text-ink-muted">Falta: {s.faltam.join(", ")}. O cliente preenche no portal. <button type="button" className="underline" onClick={() => setAbrirPre((v) => !v)}>{abrirPre ? "fechar" : "preencher aqui"}</button></span>}
            </span>
            {!p.auto && !p.feito && (p.chave === "diagnostico" ? (
              <Popover>
                <PopoverTrigger asChild><Button size="sm" variant="secondary" className="h-7 px-2 text-xs">Feito</Button></PopoverTrigger>
                <PopoverContent align="end" className="w-72 space-y-2 p-3">
                  <Input placeholder="Link do documento do diagnóstico" value={link} onChange={(e) => setLink(e.target.value)} />
                  <PopoverClose asChild><Button size="sm" className="w-full" disabled={!link} onClick={() => marcar.mutate({ chave: p.chave, feito: true })}>Marcar como entregue</Button></PopoverClose>
                </PopoverContent>
              </Popover>
            ) : <Button size="sm" variant="secondary" className="h-7 px-2 text-xs" onClick={() => marcar.mutate({ chave: p.chave, feito: true })}>Feito</Button>)}
            {!p.auto && p.feito && <button type="button" className="text-xs text-ink-soft hover:text-ink" onClick={() => marcar.mutate({ chave: p.chave, feito: false })}>desfazer</button>}
          </li>
        ))}
      </ul>
      {abrirPre && <div className="mt-3"><PreRequisitosForm inicial={s.prerequisitos} salvando={pre.isPending} onSalvar={(p) => pre.mutate(p)} /></div>}
    </div>
  );
}
