/**
 * Checklist de entregáveis do contrato (PR-02): cada item vendido com feito/combinado no mês e no contrato.
 * O consultor registra a entrega (com link, que vira a prova no portal do cliente); quem gere contratos edita a lista.
 * Pendência de contrato anterior trava a renovação (o novo contrato pede o acordo por escrito).
 */
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Check, Link2, Plus, Trash2, Undo2 } from "lucide-react";
import { entregaveis as Ed } from "@place2u/domain";
import { api } from "@/lib/api";
import { useMe } from "@/lib/session";
import { EnviarParaCliente, useSituacoes } from "@/components/EnviarParaCliente";
import { Button, Input, Popover, PopoverClose, PopoverContent, PopoverTrigger } from "@/components/ui";

interface Entrega { id: string; feito_em: string; quantidade: number; por: string | null; por_id: string | null; nota: string | null; link: string | null; publicacao: boolean; validado_por: string | null }
interface Item { id: string | null; titulo: string; quantidade: number; periodo: "mes" | "contrato"; auto: boolean; feito_mes: number; feito_total: number; devido: number; ultimas: Entrega[] }
interface Checklist { itens: Item[]; pendencias: { titulo: string; faltam: number }[]; contrato: { status: string; pendencias_acordadas: string | null } }

const data = (iso: string) => new Date(iso).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" });

export function EntregaveisContrato({ contratoId, podeEditar }: { contratoId: string; podeEditar: boolean }) {
  const qc = useQueryClient();
  const chave = ["entregaveis", contratoId];
  const q = useQuery({ queryKey: chave, queryFn: () => api.get<Checklist>(`/api/contratos/${contratoId}/entregaveis`) });
  const inval = () => { void qc.invalidateQueries({ queryKey: chave }); void qc.invalidateQueries({ queryKey: ["ficha-cliente"] }); };
  const erro = (e: unknown) => toast.error((e as Error).message);
  const [linha, setLinha] = useState("");
  const [nota, setNota] = useState(""), [link, setLink] = useState(""), [qtd, setQtd] = useState(1), [marcados, setMarcados] = useState<string[]>([]);
  const me = useMe();
  const add = useMutation({ mutationFn: () => api.post(`/api/contratos/${contratoId}/entregaveis`, { linha }), onSuccess: () => { setLinha(""); inval(); }, onError: erro });
  const del = useMutation({ mutationFn: (id: string) => api.del(`/api/contratos/${contratoId}/entregaveis/${id}`), onSuccess: inval, onError: erro });
  const entregar = useMutation({ mutationFn: (id: string) => api.post(`/api/contratos/${contratoId}/entregaveis/${id}/entregas`, { quantidade: qtd, nota, link, checklist: marcados }), onSuccess: () => { setNota(""); setLink(""); setQtd(1); setMarcados([]); toast.success("Entrega registrada. O cliente já vê no portal."); inval(); }, onError: erro });
  const validar = useMutation({ mutationFn: (id: string) => api.post(`/api/contratos/${contratoId}/entregas/${id}/validar`, {}), onSuccess: () => { toast.success("Conferido."); inval(); }, onError: erro });
  const desfazer = useMutation({ mutationFn: (id: string) => api.del(`/api/contratos/${contratoId}/entregas/${id}`), onSuccess: inval, onError: erro });

  const envios = useSituacoes("entrega", (q.data?.itens ?? []).flatMap((i) => i.ultimas.slice(0, 3).map((e) => e.id)));

  if (!q.data) return null;
  const { itens, pendencias, contrato } = q.data;
  if (!itens.length && !podeEditar) return null;

  return (
    <div className="mt-3 rounded-xl bg-canvas p-3">
      <p className="mb-2 text-xs font-semibold text-ink-muted">Entregas do contrato · feito / combinado</p>
      <ul className="space-y-2">
        {itens.map((i) => {
          const alvo = i.periodo === "mes" ? i.quantidade : i.devido, feito = i.periodo === "mes" ? i.feito_mes : i.feito_total;
          const ok = feito >= alvo;
          return (
            <li key={i.id ?? i.titulo}>
              <div className="flex items-center gap-2">
                <span className={`grid h-5 w-5 shrink-0 place-items-center rounded-full text-[11px] font-bold ${ok ? "bg-emerald-600 text-white" : "bg-surface text-ink-muted ring-1 ring-line"}`}>{ok ? <Check className="h-3 w-3" /> : ""}</span>
                <span className="min-w-0 flex-1 truncate">{i.titulo}</span>
                <span className={`shrink-0 tabular-nums ${ok ? "text-emerald-300" : "text-ink"}`}>{feito}/{alvo}</span>
                <span className="w-28 shrink-0 text-xs text-ink-muted">{i.periodo === "mes" ? "neste mês" : "no contrato"}{i.auto ? " · agenda" : ""}</span>
                {i.id && contrato.status === "ativo" && (
                  <Popover>
                    <PopoverTrigger asChild><Button size="sm" variant="secondary" className="h-7 px-2 text-xs">Entreguei</Button></PopoverTrigger>
                    <PopoverContent align="end" className="w-72 space-y-2 p-3">
                      <p className="text-sm font-semibold">{i.titulo}</p>
                      {i.quantidade > 1 && <label className="flex items-center gap-2 text-sm">Quantos <Input type="number" min={1} value={qtd} onChange={(e) => setQtd(Math.max(1, Number(e.target.value) || 1))} className="h-8 w-20" /></label>}
                      <Input placeholder="Link da entrega (Drive, anúncio, planilha)" value={link} onChange={(e) => setLink(e.target.value)} />
                      <Input placeholder="O que foi feito (opcional)" value={nota} onChange={(e) => setNota(e.target.value)} />
                      {Ed.ehPublicacao(i.titulo) && (
                        <fieldset className="space-y-1 rounded-lg bg-canvas p-2 text-xs">
                          <legend className="px-1 font-semibold">Antes de publicar (outra pessoa confere depois)</legend>
                          {Ed.CHECK_PUBLICACAO.map((x) => (
                            <label key={x} className="flex items-start gap-2"><input type="checkbox" className="mt-0.5" checked={marcados.includes(x)} onChange={(e) => setMarcados(e.target.checked ? [...marcados, x] : marcados.filter((m) => m !== x))} />{x}</label>
                          ))}
                        </fieldset>
                      )}
                      <PopoverClose asChild><Button size="sm" className="w-full" loading={entregar.isPending} disabled={Ed.ehPublicacao(i.titulo) && marcados.length < Ed.CHECK_PUBLICACAO.length} onClick={() => entregar.mutate(i.id!)}>Registrar entrega</Button></PopoverClose>
                    </PopoverContent>
                  </Popover>
                )}
                {i.id && podeEditar && <button type="button" aria-label={`Tirar ${i.titulo} do contrato`} className="text-ink-soft hover:text-coral-700" onClick={() => del.mutate(i.id!)}><Trash2 className="h-3.5 w-3.5" /></button>}
              </div>
              {i.ultimas.length > 0 && (
                <ul className="ml-7 mt-1 space-y-0.5 text-xs text-ink-muted">
                  {i.ultimas.slice(0, 3).map((e) => (
                    <li key={e.id} className="flex flex-wrap items-center gap-1.5">
                      <span>{data(e.feito_em)}{e.quantidade > 1 ? ` · ${e.quantidade}` : ""}{e.por ? ` · ${e.por.split(" ")[0]}` : ""}{e.nota ? ` · ${e.nota}` : ""}</span>
                      {e.link && <a href={e.link} target="_blank" rel="noreferrer" className="inline-flex items-center gap-0.5 underline"><Link2 className="h-3 w-3" />abrir</a>}
                      {e.publicacao && (e.validado_por ? <span className="text-emerald-300">✓ conferido por {e.validado_por.split(" ")[0]}</span>
                        : me.data?.id !== e.por_id ? <Button size="sm" variant="outline" className="h-6 px-2 text-[11px]" loading={validar.isPending} onClick={() => validar.mutate(e.id)}>Conferir</Button>
                        : <span className="text-amber-300">aguardando 2ª checagem</span>)}
                      {envios?.[e.id] && <EnviarParaCliente pequeno tipo="entrega" refId={e.id} situacao={envios[e.id]} />}
                      <button type="button" aria-label="Desfazer entrega" className="hover:text-ink" onClick={() => desfazer.mutate(e.id)}><Undo2 className="h-3 w-3" /></button>
                    </li>
                  ))}
                </ul>
              )}
            </li>
          );
        })}
      </ul>
      {podeEditar && (
        <form className="mt-3 flex gap-2" onSubmit={(e) => { e.preventDefault(); if (linha.trim()) add.mutate(); }}>
          <Input value={linha} onChange={(e) => setLinha(e.target.value)} placeholder='Ex.: "10 cadastros", "plano de ação mensal"' className="h-8 text-sm" />
          <Button type="submit" size="sm" variant="secondary" className="h-8" aria-label="Adicionar entregável"><Plus className="h-4 w-4" /></Button>
        </form>
      )}
      {pendencias.length > 0 && contrato.status !== "ativo" && (
        <p className="mt-2 text-xs text-amber-300">Ficou faltando: {pendencias.map((p) => `${p.faltam} × ${p.titulo}`).join(", ")}. Isso trava a renovação até ser entregue ou acordado por escrito.</p>
      )}
      {contrato.pendencias_acordadas && <p className="mt-2 text-xs text-ink-muted">Acordo sobre o contrato anterior: {contrato.pendencias_acordadas}</p>}
    </div>
  );
}
