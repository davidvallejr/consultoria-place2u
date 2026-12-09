/**
 * Cofre de acessos do cliente (PR-10): login de marketplace/ERP guardado cifrado, nunca no grupo.
 * A senha só aparece quando alguém clica em "ver", e isso fica no histórico. Prefira subconta ou convite de colaborador.
 */
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Eye, KeyRound, Trash2 } from "lucide-react";
import { api } from "@/lib/api";
import { Button, Card, Input } from "@/components/ui";

interface Acesso { id: string; canal: string; usuario: string | null; obs: string | null; tem_segredo: boolean; criado_por: string | null; atualizado_em: string }

export function CofreAcessos({ clienteId }: { clienteId: string }) {
  const qc = useQueryClient();
  const chave = ["cofre", clienteId];
  const q = useQuery({ queryKey: chave, queryFn: () => api.get<{ itens: Acesso[] }>(`/api/clientes/${clienteId}/acessos`) });
  const [novo, setNovo] = useState({ canal: "", usuario: "", segredo: "", obs: "" });
  const [visto, setVisto] = useState<Record<string, string>>({});
  const erro = (e: unknown) => toast.error((e as Error).message);
  const criar = useMutation({ mutationFn: () => api.post(`/api/clientes/${clienteId}/acessos`, novo), onSuccess: () => { setNovo({ canal: "", usuario: "", segredo: "", obs: "" }); void qc.invalidateQueries({ queryKey: chave }); }, onError: erro });
  const ver = useMutation({ mutationFn: (id: string) => api.post<{ segredo: string }>(`/api/clientes/${clienteId}/acessos/${id}/revelar`, {}), onSuccess: (r, id) => { setVisto((v) => ({ ...v, [id]: r.segredo })); setTimeout(() => setVisto((v) => { const { [id]: _, ...resto } = v; return resto; }), 30_000); }, onError: erro });
  const apagar = useMutation({ mutationFn: (id: string) => api.del(`/api/clientes/${clienteId}/acessos/${id}`), onSuccess: () => void qc.invalidateQueries({ queryKey: chave }), onError: erro });

  return (
    <Card className="p-5">
      <h2 className="mb-1 flex items-center gap-2 font-semibold"><KeyRound className="h-4 w-4" />Cofre de acessos</h2>
      <p className="mb-3 text-xs text-ink-muted">Prefira subconta ou convite de colaborador. Se precisar de login, guarde aqui: a senha fica cifrada e quem a vê fica registrado. Nunca no grupo.</p>
      {q.isError && <p className="text-sm text-ink-muted">{(q.error as Error).message}</p>}
      <ul className="mb-3 divide-y divide-line">
        {(q.data?.itens ?? []).map((a) => (
          <li key={a.id} className="flex items-center gap-2 py-2 text-sm">
            <span className="min-w-0 flex-1">
              <span className="font-semibold">{a.canal}</span>{a.usuario && <span className="text-ink-muted"> · {a.usuario}</span>}
              {visto[a.id] && <code className="ml-2 select-all rounded bg-canvas px-1.5 py-0.5">{visto[a.id]}</code>}
              {a.obs && <span className="block text-xs text-ink-muted">{a.obs}</span>}
            </span>
            {a.tem_segredo && !visto[a.id] && <Button size="sm" variant="ghost" className="h-7 px-2 text-xs" onClick={() => ver.mutate(a.id)}><Eye className="h-3.5 w-3.5" />ver</Button>}
            <button type="button" aria-label={`Apagar acesso ${a.canal}`} className="text-ink-soft hover:text-coral-700" onClick={() => apagar.mutate(a.id)}><Trash2 className="h-3.5 w-3.5" /></button>
          </li>
        ))}
        {q.data && !q.data.itens.length && <li className="py-2 text-sm text-ink-muted">Nenhum acesso guardado.</li>}
      </ul>
      <form className="grid gap-2 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); if (novo.canal.trim()) criar.mutate(); }}>
        <Input placeholder="Canal (Mercado Livre, Bling…)" value={novo.canal} onChange={(e) => setNovo({ ...novo, canal: e.target.value })} />
        <Input placeholder="Usuário ou e-mail" value={novo.usuario} onChange={(e) => setNovo({ ...novo, usuario: e.target.value })} autoComplete="off" />
        <Input type="password" placeholder="Senha (opcional)" value={novo.segredo} onChange={(e) => setNovo({ ...novo, segredo: e.target.value })} autoComplete="new-password" />
        <Input placeholder="Observação" value={novo.obs} onChange={(e) => setNovo({ ...novo, obs: e.target.value })} />
        <div className="sm:col-span-2"><Button type="submit" size="sm" variant="secondary" loading={criar.isPending}>Guardar no cofre</Button></div>
      </form>
    </Card>
  );
}
