/** O que este cliente ainda não sabe que foi feito e o que já foi enviado a ele. Usado na ficha e na lateral da conversa. */
import { useQuery } from "@tanstack/react-query";
import { comunicacao as C } from "@place2u/domain";
import { api } from "@/lib/api";
import { EnviarParaCliente, LinhaEnvio, type Envio } from "@/components/EnviarParaCliente";

export interface Pendencia { motivo: C.Motivo; tipo: C.Tipo | null; ref: string | null; titulo: string; cliente_id: string; cliente: string; responsavel: string | null; desde: string | null }

export function ComunicacaoCliente({ clienteId, max = 6 }: { clienteId: string; max?: number }) {
  const p = useQuery({ queryKey: ["comunicacao", "pendencias", clienteId], queryFn: () => api.get<{ items: Pendencia[] }>(`/api/comunicacoes/pendencias?cliente=${clienteId}`) });
  const h = useQuery({ queryKey: ["comunicacao", "historico", clienteId], queryFn: () => api.get<{ items: Envio[] }>(`/api/comunicacoes/cliente/${clienteId}`) });
  if (!p.data || !h.data) return null;
  const falta = p.data.items.filter((x) => x.tipo && x.ref), envios = h.data.items.filter((e) => e.status !== "dispensado");
  return (
    <div className="space-y-4 text-sm" data-comunicacao-cliente>
      <div><p className="label mb-1">Feito e não comunicado</p>
        {!falta.length ? <p className="text-ink-muted">Nada pendente.</p> : <ul className="space-y-3">{falta.slice(0, max).map((x) => <li key={x.ref}><p className="mb-1">{x.titulo}{x.motivo === "falhou" && <span className="text-coral-700"> (o envio falhou)</span>}</p><EnviarParaCliente pequeno tipo={x.tipo!} refId={x.ref!} /></li>)}</ul>}
        {falta.length > max && <p className="mt-2 text-ink-muted">e mais {falta.length - max}</p>}</div>
      {envios.length > 0 && <div><p className="label mb-1">Enviado ao cliente</p><ul className="space-y-2">{envios.slice(0, max).map((e) => <li key={e.id}><p>{e.tipo ? C.TIPO_TXT[e.tipo] : ""}</p><LinhaEnvio e={e} /></li>)}</ul></div>}
    </div>
  );
}
