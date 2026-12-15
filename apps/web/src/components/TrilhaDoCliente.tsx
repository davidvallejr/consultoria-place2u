import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { jogo as J, jornada as Jn, trilhaAulas as T } from "@place2u/domain";
import { api } from "@/lib/api";
import { Badge, Button, Card, LoadError, Select, Spinner } from "@/components/ui";

interface Dados {
  perfil: T.PerfilAulas; fonte: "onboarding" | "jogo" | "contrato" | null;
  passadas: { treino_id: string; titulo: string; curso: string; de: "trilha" | "jornada"; concluida: boolean }[];
  cursos: { id: string; titulo: string }[];
  sugestoes: { treino_id: string; titulo: string; curso: string; etapa: string; motivo: string | null }[];
  outras: { treino_id: string; titulo: string; curso: string }[];
}
const FONTE = { onboarding: "pelas respostas da entrada", jogo: "pelo jogo do cliente", contrato: "pelos canais do contrato (ele não respondeu a entrada)" } as const;
const nomeEtapa = (id: string) => Jn.ETAPAS.find((e: { id: string; label: string }) => e.id === id)?.label ?? id;

/** Ficha do cliente: o cliente só vê as aulas que o consultor passa. As sugestões pelo perfil ajudam a escolher. */
export function TrilhaDoCliente({ id }: { id: string }) {
  const qc = useQueryClient(), k = ["trilha-aulas-cliente", id], q = useQuery({ queryKey: k, queryFn: () => api.get<Dados>(`/api/trilha-aulas/cliente/${id}`) });
  const [por, setPor] = useState("");
  const ajustar = useMutation({ mutationFn: (b: { treino_id: string; acao: "por" | null }) => api.put(`/api/trilha-aulas/cliente/${id}/ajuste`, b),
    onSuccess: (_r, b) => { qc.invalidateQueries({ queryKey: k }); setPor(""); toast.success(b.acao ? "Aula passada ao cliente" : "Aula tirada do cliente"); }, onError: (e: Error) => toast.error(e.message) });
  if (q.error) return <LoadError error={q.error} retry={() => q.refetch()} />;
  if (!q.data) return <Card className="flex h-24 items-center justify-center"><Spinner /></Card>;
  const { perfil, fonte, passadas, cursos, sugestoes, outras } = q.data, etapas = [...new Set(sugestoes.map((a) => a.etapa))];
  const perfilTxt = [perfil.canais.map((c) => T.NOME_CANAL[c] ?? c).join(", "), perfil.base && J.BASES[perfil.base], perfil.momento && J.MOMENTOS_JOGO[perfil.momento]].filter(Boolean).join(" · ");
  return (
    <Card className="p-5" data-uso-area="trilha-aulas">
      <h3 className="text-lg font-semibold">Aulas do cliente</h3>
      <p className="mt-1 text-sm text-ink-muted">O cliente só vê as aulas que você passa para ele.</p>
      <h4 className="mt-4 text-sm font-semibold">Passadas ao cliente</h4>
      {!passadas.length && !cursos.length && <p className="mt-1 text-sm text-ink-muted">Nenhuma ainda. Passe uma sugestão abaixo ou escolha na biblioteca.</p>}
      <ul className="mt-1 divide-y divide-line">
        {cursos.map((c) => <li key={c.id} className="flex items-center gap-2 py-2 text-sm"><span className="min-w-0 flex-1 font-medium">{c.titulo}</span><Badge>Curso inteiro</Badge></li>)}
        {passadas.map((a) => (
          <li key={a.treino_id} className="flex flex-wrap items-center gap-2 py-2 text-sm">
            <span className="min-w-0 flex-1"><span className="font-medium">{a.titulo}</span> <span className="text-ink-muted">· {a.curso}</span></span>
            {a.concluida && <Badge>Assistida</Badge>}
            {a.de === "jornada" ? <span className="text-xs text-ink-muted">na jornada</span>
              : <Button size="sm" variant="ghost" loading={ajustar.isPending} onClick={() => ajustar.mutate({ treino_id: a.treino_id, acao: null })}>Tirar</Button>}
          </li>))}
      </ul>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <Select aria-label="Aula da biblioteca" value={por} onChange={(e) => setPor(e.target.value)} className="min-w-0 flex-1">
          <option value="">Escolher aula da biblioteca…</option>
          {[...sugestoes, ...outras].map((o) => <option key={o.treino_id} value={o.treino_id}>{o.titulo} · {o.curso}</option>)}
        </Select>
        <Button size="sm" disabled={!por} loading={ajustar.isPending} onClick={() => ajustar.mutate({ treino_id: por, acao: "por" })}>Passar ao cliente</Button>
      </div>
      {sugestoes.length > 0 && <>
        <h4 className="mt-5 text-sm font-semibold">Sugestões pelo perfil</h4>
        <p className="text-xs text-ink-muted">{fonte ? <>Escolhidas {FONTE[fonte]}: {perfilTxt || "sem detalhes"}.</> : "Sem perfil ainda: na ordem dos cursos."} O cliente não vê estas até você passar.</p>
        {etapas.map((e) => (
          <div key={e} className="mt-3">
            <h5 className="text-xs font-semibold text-ink-muted">{nomeEtapa(e)}</h5>
            <ul className="mt-1 divide-y divide-line">{sugestoes.filter((a) => a.etapa === e).map((a) => (
              <li key={a.treino_id} className="flex flex-wrap items-center gap-2 py-2 text-sm">
                <span className="min-w-0 flex-1"><span className="font-medium">{a.titulo}</span> <span className="text-ink-muted">· {a.curso}</span>{a.motivo && <span className="block text-xs text-ink-muted">{a.motivo}</span>}</span>
                <Button size="sm" variant="secondary" loading={ajustar.isPending} onClick={() => ajustar.mutate({ treino_id: a.treino_id, acao: "por" })}>Passar</Button>
              </li>))}
            </ul>
          </div>))}
      </>}
    </Card>
  );
}
