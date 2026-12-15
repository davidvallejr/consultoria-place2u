/** Ficha do cliente: a trilha de aulas montada pelo perfil dele. O consultor tira ou põe aula; o cliente vê "Sua trilha". */
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { jogo as J, jornada as Jn, trilhaAulas as T } from "@place2u/domain";
import { api } from "@/lib/api";
import { Badge, Button, Card, LoadError, Select, Spinner } from "@/components/ui";

interface Dados {
  perfil: T.PerfilAulas; fonte: "onboarding" | "jogo" | "contrato" | null;
  trilha: { aula_id: string; treino_id: string; titulo: string; curso: string; etapa: string; motivo: string | null; posta: boolean; concluida: boolean }[];
  outras: { treino_id: string; titulo: string; curso: string; tirada: boolean }[];
}
const FONTE = { onboarding: "pelas respostas da entrada", jogo: "pelo jogo do cliente", contrato: "só pelos canais do contrato (ele não respondeu a entrada)" } as const;
const nomeEtapa = (id: string) => Jn.ETAPAS.find((e: { id: string; label: string }) => e.id === id)?.label ?? id;

export function TrilhaDoCliente({ id }: { id: string }) {
  const qc = useQueryClient(), k = ["trilha-aulas-cliente", id], q = useQuery({ queryKey: k, queryFn: () => api.get<Dados>(`/api/trilha-aulas/cliente/${id}`) });
  const [por, setPor] = useState("");
  const ajustar = useMutation({ mutationFn: (b: { treino_id: string; acao: "tirar" | "por" | null }) => api.put(`/api/trilha-aulas/cliente/${id}/ajuste`, b),
    onSuccess: () => { qc.invalidateQueries({ queryKey: k }); setPor(""); toast.success("Trilha ajustada"); }, onError: (e: Error) => toast.error(e.message) });
  if (q.error) return <LoadError error={q.error} retry={() => q.refetch()} />;
  if (!q.data) return <Card className="flex h-24 items-center justify-center"><Spinner /></Card>;
  const { perfil, fonte, trilha, outras } = q.data, etapas = [...new Set(trilha.map((a) => a.etapa))];
  const tiradas = outras.filter((o) => o.tirada), livres = outras.filter((o) => !o.tirada);
  const perfilTxt = [perfil.canais.map((c) => T.NOME_CANAL[c] ?? c).join(", "), perfil.base && J.BASES[perfil.base], perfil.momento && J.MOMENTOS_JOGO[perfil.momento]].filter(Boolean).join(" · ");
  return (
    <Card className="p-5" data-uso-area="trilha-aulas">
      <h3 className="text-lg font-semibold">Trilha de aulas</h3>
      <p className="mt-1 text-sm text-ink-muted">{fonte ? <>Montada {FONTE[fonte]}: {perfilTxt || "sem detalhes"}.</> : "Sem perfil ainda: a trilha usa as aulas na ordem dos cursos."} O cliente vê as próximas em "Sua trilha".</p>
      {!trilha.length && <p className="mt-3 text-sm text-ink-muted">Nenhuma aula liberada para este cliente.</p>}
      {etapas.map((e) => (
        <div key={e} className="mt-4">
          <h4 className="text-sm font-semibold">{nomeEtapa(e)}</h4>
          <ul className="mt-1 divide-y divide-line">{trilha.filter((a) => a.etapa === e).map((a) => (
            <li key={a.treino_id} className="flex flex-wrap items-center gap-2 py-2 text-sm">
              <span className="min-w-0 flex-1"><span className="font-medium">{a.titulo}</span> <span className="text-ink-muted">· {a.curso}</span>{a.motivo && <span className="block text-xs text-ink-muted">{a.motivo}</span>}</span>
              {a.concluida && <Badge>Assistida</Badge>}
              <Button size="sm" variant="ghost" loading={ajustar.isPending} onClick={() => ajustar.mutate({ treino_id: a.treino_id, acao: a.posta ? null : "tirar" })}>{a.posta ? "Desfazer" : "Tirar"}</Button>
            </li>))}
          </ul>
        </div>))}
      {livres.length > 0 && (
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <Select aria-label="Aula para pôr na trilha" value={por} onChange={(e) => setPor(e.target.value)} className="min-w-0 flex-1">
            <option value="">Pôr outra aula na trilha…</option>
            {livres.map((o) => <option key={o.treino_id} value={o.treino_id}>{o.titulo} · {o.curso}</option>)}
          </Select>
          <Button size="sm" disabled={!por} loading={ajustar.isPending} onClick={() => ajustar.mutate({ treino_id: por, acao: "por" })}>Pôr na trilha</Button>
        </div>)}
      {tiradas.length > 0 && <p className="mt-3 text-xs text-ink-muted">Tiradas: {tiradas.map((o, i) => <span key={o.treino_id}>{i ? ", " : ""}{o.titulo} (<button type="button" className="underline" onClick={() => ajustar.mutate({ treino_id: o.treino_id, acao: null })}>voltar</button>)</span>)}</p>}
    </Card>
  );
}
