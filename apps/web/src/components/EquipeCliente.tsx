/** Equipe do cliente: além do consultor do contrato, quem cuida dele (Sucesso do cliente, atendimento, suporte, analista).
 *  O atendimento marca consultoria só com o consultor e o CS ligados aqui; quem está ligado vê o cliente na carteira. */
import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Users, X } from "lucide-react";
import { Link } from "react-router-dom";
import { api } from "@/lib/api";
import { Button, Card, Select } from "@/components/ui";

const FUNCOES = [["cs", "Sucesso do cliente"], ["atendimento", "Atendimento"], ["suporte", "Suporte"], ["analista", "Analista"], ["consultor", "Consultor (além do contrato)"]] as const;
type Item = { funcao: string; id: string; nome: string; cargo: string | null };

export function EquipeCliente({ clienteId }: { clienteId: string }) {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["equipe-cliente", clienteId], queryFn: () => api.get<{ contrato: { id: string; nome: string }[]; items: Item[]; pode: boolean }>(`/api/clientes/${clienteId}/equipe`) });
  const pessoas = useQuery({ queryKey: ["especialistas"], enabled: !!q.data?.pode, queryFn: () => api.get<{ items: { id: string; nome: string; cargo: string | null; ativo: boolean }[] }>("/api/especialistas") });
  const [itens, setItens] = useState<{ funcao: string; especialista_id: string }[]>([]);
  const [nova, setNova] = useState({ funcao: "cs", especialista_id: "" });
  useEffect(() => { if (q.data) setItens(q.data.items.map((x) => ({ funcao: x.funcao, especialista_id: x.id }))); }, [q.data]);
  const salvar = useMutation({
    mutationFn: (lista: typeof itens) => api.put(`/api/clientes/${clienteId}/equipe`, { items: lista }),
    onSuccess: () => { toast.success("Equipe do cliente salva."); void qc.invalidateQueries({ queryKey: ["equipe-cliente", clienteId] }); },
    onError: (e) => toast.error((e as Error).message),
  });
  const grupos = useQuery({ queryKey: ["grupos-cliente", clienteId], queryFn: () => api.get<{ items: { jid: string; nome: string; cliente_id: string | null; tipo: string }[]; pode: boolean }>(`/api/central/grupos?cliente=${clienteId}`) });
  const livres = useQuery({ queryKey: ["grupos-livres"], enabled: !!q.data?.pode, queryFn: () => api.get<{ items: { jid: string; nome: string; cliente_id: string | null; tipo: string }[] }>("/api/central/grupos") });
  const [grupo, setGrupo] = useState("");
  const ligar = useMutation({
    mutationFn: (b: { jid: string; cliente_id: string | null }) => api.patch(`/api/central/grupos/${encodeURIComponent(b.jid)}`, { cliente_id: b.cliente_id, tipo: "cliente" }),
    onSuccess: () => { toast.success("Grupo salvo. Já aparece na central de atendimento."); setGrupo(""); void qc.invalidateQueries({ queryKey: ["grupos-cliente", clienteId] }); void qc.invalidateQueries({ queryKey: ["grupos-livres"] }); },
    onError: (e) => toast.error((e as Error).message),
  });
  if (!q.data) return null;
  const nome = (id: string) => pessoas.data?.items.find((p) => p.id === id)?.nome ?? q.data.items.find((x) => x.id === id)?.nome ?? "…";
  const txt = (f: string) => FUNCOES.find((x) => x[0] === f)?.[1] ?? f;
  return (
    <Card className="p-5" data-equipe-cliente>
      <h2 className="mb-1 flex items-center gap-2 font-semibold"><Users className="h-[18px] w-[18px] text-ink-muted" />Equipe do cliente</h2>
      <p className="hint mb-3">O atendimento marca consultoria só com o consultor e o CS ligados aqui.</p>
      <ul className="space-y-1.5 text-sm">
        {q.data.contrato.map((p) => <li key={`k${p.id}`}><b>Consultor do contrato:</b> {p.nome}</li>)}
        {itens.map((x) => (
          <li key={`${x.funcao}${x.especialista_id}`} className="flex items-center gap-2"><span className="flex-1"><b>{txt(x.funcao)}:</b> {nome(x.especialista_id)}</span>
            {q.data.pode && <button type="button" aria-label={`Tirar ${nome(x.especialista_id)}`} className="grid h-8 w-8 place-items-center rounded-full hover:bg-canvas" onClick={() => salvar.mutate(itens.filter((y) => y !== x))}><X className="h-4 w-4" /></button>}</li>))}
        {!q.data.contrato.length && !itens.length && <li className="text-ink-muted">Ninguém ligado ainda.</li>}
      </ul>
      {q.data.pode && (
        <div className="mt-3 flex flex-wrap gap-2">
          <Select aria-label="Função" value={nova.funcao} onChange={(e) => setNova({ ...nova, funcao: e.target.value })} className="h-10 w-auto text-sm">{FUNCOES.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</Select>
          <Select aria-label="Pessoa" value={nova.especialista_id} onChange={(e) => setNova({ ...nova, especialista_id: e.target.value })} className="h-10 w-auto min-w-44 text-sm">
            <option value="">Escolha a pessoa…</option>{(pessoas.data?.items ?? []).filter((p) => p.ativo).map((p) => <option key={p.id} value={p.id}>{p.nome}{p.cargo ? ` (${p.cargo})` : ""}</option>)}</Select>
          <Button variant="outline" disabled={!nova.especialista_id} loading={salvar.isPending} onClick={() => { salvar.mutate([...itens, nova]); setNova({ ...nova, especialista_id: "" }); }}>Ligar</Button>
        </div>)}
      <div className="mt-5 border-t border-line pt-4" data-grupos-cliente>
        <p className="mb-1 font-semibold">Grupos do WhatsApp</p>
        <ul className="space-y-1.5 text-sm">
          {(grupos.data?.items ?? []).map((g) => <li key={g.jid} className="flex items-center gap-2"><Link className="flex-1 underline" to={`/atendimento?c=${encodeURIComponent(`g:${g.jid}`)}`}>{g.nome}</Link>
            {q.data.pode && <button type="button" aria-label={`Desligar ${g.nome}`} className="grid h-8 w-8 place-items-center rounded-full hover:bg-canvas" onClick={() => ligar.mutate({ jid: g.jid, cliente_id: null })}><X className="h-4 w-4" /></button>}</li>)}
          {!grupos.data?.items.length && <li className="text-ink-muted">Nenhum grupo ligado.</li>}
        </ul>
        {q.data.pode && (
          <div className="mt-2 flex flex-wrap gap-2">
            <Select aria-label="Grupo" value={grupo} onChange={(e) => setGrupo(e.target.value)} className="h-10 w-auto min-w-52 text-sm"><option value="">Escolha o grupo…</option>
              {(livres.data?.items ?? []).filter((g) => !g.cliente_id && g.tipo === "cliente").map((g) => <option key={g.jid} value={g.jid}>{g.nome}</option>)}</Select>
            <Button variant="outline" disabled={!grupo} loading={ligar.isPending} onClick={() => ligar.mutate({ jid: grupo, cliente_id: clienteId })}>Ligar grupo</Button>
          </div>)}
      </div>
    </Card>
  );
}
