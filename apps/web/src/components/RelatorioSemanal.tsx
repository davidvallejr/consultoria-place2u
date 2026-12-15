/**
 * Relatório semanal do contrato (PR-05): o rascunho nasce na sexta com o que foi registrado na semana.
 * O consultor completa os trechos marcados, ajusta o texto e envia para o cliente (ou publica só no portal).
 */
import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { EnviarParaCliente, useSituacoes } from "@/components/EnviarParaCliente";
import { Button, Textarea } from "@/components/ui";

interface Rel { id: string; semana: string; texto: string; status: "rascunho" | "publicado" | "enviado"; editado_em: string | null; enviado_em: string | null; enviado_por: string | null; canal: string | null }

const dm = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

export function RelatorioSemanal({ contratoId }: { contratoId: string }) {
  const qc = useQueryClient();
  const chave = ["relatorios", contratoId];
  const q = useQuery({ queryKey: chave, queryFn: () => api.get<{ itens: Rel[]; grupo: boolean }>(`/api/contratos/${contratoId}/relatorios`) });
  const atual = q.data?.itens[0];
  const [texto, setTexto] = useState("");
  useEffect(() => { if (atual) setTexto(atual.texto); }, [atual?.id, atual?.texto]);
  const inval = () => void qc.invalidateQueries({ queryKey: chave });
  const erro = (e: unknown) => toast.error((e as Error).message);
  const gerar = useMutation({ mutationFn: () => api.post(`/api/contratos/${contratoId}/relatorios/gerar`, {}), onSuccess: inval, onError: erro });
  const enviar = useMutation({
    mutationFn: async () => {
      if (texto !== atual!.texto) await api.patch(`/api/contratos/${contratoId}/relatorios/${atual!.id}`, { texto });
      return api.post(`/api/contratos/${contratoId}/relatorios/${atual!.id}/enviar`, { canal: "portal" });
    },
    onSuccess: () => { toast.success("Relatório publicado no portal do cliente."); inval(); },
    onError: erro,
  });
  const salvar = useMutation({ mutationFn: () => api.patch(`/api/contratos/${contratoId}/relatorios/${atual!.id}`, { texto }), onSuccess: () => { toast.success("Rascunho salvo."); inval(); }, onError: erro });

  const sit = useSituacoes("relatorio", atual ? [atual.id] : []);

  if (!q.data) return null;
  const rascunho = atual?.status === "rascunho";
  const falta = /antes de enviar\)/.test(texto);

  return (
    <div className="mt-3 rounded-xl bg-canvas p-3">
      <div className="mb-2 flex items-center gap-2">
        <p className="flex-1 text-xs font-semibold text-ink-muted">Relatório da semana{atual ? ` · ${dm(atual.semana)}` : ""}</p>
        {(!atual || (rascunho && !atual.editado_em)) && <Button size="sm" variant="secondary" className="h-7 px-2 text-xs" loading={gerar.isPending} onClick={() => gerar.mutate()}>{atual ? "Refazer com os dados de agora" : "Gerar agora"}</Button>}
      </div>
      {!atual && <p className="text-sm text-ink-muted">O rascunho nasce toda sexta às 9h com o que foi registrado na semana: entregas, tarefas, reuniões e números.</p>}
      {atual && rascunho && (
        <>
          <Textarea value={texto} onChange={(e) => setTexto(e.target.value)} rows={12} className="font-sans text-sm" aria-label="Texto do relatório da semana" />
          {falta && <p className="mt-1 text-xs text-amber-300">Complete os trechos marcados "antes de enviar".</p>}
          <div className="mt-2 flex flex-wrap gap-2">
            <EnviarParaCliente tipo="relatorio" refId={atual.id} situacao={sit?.[atual.id]} desligado={falta} antes={async () => { if (texto !== atual.texto) { await api.patch(`/api/contratos/${contratoId}/relatorios/${atual.id}`, { texto }); inval(); } }} />
            <Button size="sm" variant="secondary" disabled={falta} loading={enviar.isPending} onClick={() => enviar.mutate()}>Publicar só no portal</Button>
            {texto !== atual.texto && <Button size="sm" variant="ghost" loading={salvar.isPending} onClick={() => salvar.mutate()}>Salvar rascunho</Button>}
          </div>
        </>
      )}
      {atual && !rascunho && (
<div className="space-y-2"><p className="text-sm text-ink-muted">{atual.status === "enviado" ? atual.canal === "direto" ? "Enviado na conversa do cliente" : "Enviado no grupo" : "Publicado no portal"} em {new Date(atual.enviado_em!).toLocaleDateString("pt-BR")}{atual.enviado_por ? ` por ${atual.enviado_por.split(" ")[0]}` : ""}. O próximo rascunho nasce na sexta.</p><EnviarParaCliente tipo="relatorio" refId={atual.id} situacao={sit?.[atual.id]} /></div>
      )}
    </div>
  );
}
