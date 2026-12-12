/** Configurações › Permissões: o link único de cadastro da equipe e os pedidos esperando aprovação. */
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Copy } from "lucide-react";
import { tiposUsuario as TU } from "@place2u/domain";
import { api } from "@/lib/api";
import { Badge, Button, Card, Input, LoadError, SectionTitle, Select } from "@/components/ui";

interface Pedido { id: string; usuario_id: string | null; nome: string; email: string; telefone: string; criado_em: string; email_atual: string | null; ja_tem_senha: boolean | null; cargo: string | null; repetido: boolean; whatsapp: "confere" | "diferente" | "sem_cadastro" }
const ATENCAO = "bg-amber-500/15 text-amber-700 ring-amber-500/30 dark:text-amber-300";
const OK = "bg-emerald-500/15 text-emerald-600 ring-emerald-500/30 dark:text-emerald-300";

export function CadastroEquipe() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["cadastro-equipe-admin"], refetchInterval: 30_000, queryFn: () => api.get<{ link: string | null; pedidos: Pedido[] }>("/api/permissoes/cadastro") });
  const [tipos, setTipos] = useState<Record<string, string>>({});
  const base = { onError: (e: Error) => { toast.error(e.message); qc.invalidateQueries({ queryKey: ["cadastro-equipe-admin"] }); } };
  const ok = (msg: string) => { toast.success(msg); qc.invalidateQueries({ queryKey: ["cadastro-equipe-admin"] }); qc.invalidateQueries({ queryKey: ["permissoes"] }); };
  const link = useMutation({ ...base, mutationFn: (ligado: boolean) => api.post("/api/permissoes/cadastro/link", { ligado }), onSuccess: (_r, l) => ok(l ? "Link novo criado." : "Link desligado.") });
  const decidir = useMutation({ ...base, mutationFn: (b: { p: Pedido; aprovar: boolean }) => api.post(`/api/permissoes/cadastro/pedidos/${b.p.id}/${b.aprovar ? "aprovar" : "recusar"}`, b.aprovar && !b.p.usuario_id ? { tipo_uso: tipos[b.p.id] } : {}), onSuccess: (_r, b) => ok(b.aprovar ? `${b.p.nome} já pode entrar.` : "Pedido recusado.") });
  const todos = useMutation({ ...base, mutationFn: () => api.post<{ aprovados: number; falhas: string[] }>("/api/permissoes/cadastro/aprovar-conferidos", {}), onSuccess: (r) => { ok(`${r.aprovados} acesso(s) liberado(s).`); r.falhas.forEach((f) => toast.error(f)); } });
  if (q.error) return <Card className="mb-6 p-5"><LoadError error={q.error} retry={() => q.refetch()} /></Card>;
  if (!q.data) return null;
  const { link: url, pedidos } = q.data;
  const conferidos = pedidos.filter((p) => p.usuario_id && p.whatsapp === "confere" && !p.repetido).length;
  const ocupado = decidir.isPending || todos.isPending;
  return (
    <Card className="mb-6 p-5">
      <SectionTitle title="Link de cadastro da equipe" subtitle="Um link só para todos: a pessoa acha o nome, cria a senha e espera a sua aprovação. A diretoria não aparece na lista." />
      {url ? (
        <div className="flex flex-wrap items-center gap-2">
          <Input readOnly value={url} aria-label="Link de cadastro" onFocus={(e) => e.target.select()} className="h-10 min-w-0 flex-1 basis-72" />
          <Button onClick={() => navigator.clipboard.writeText(url).then(() => toast.success("Link copiado."), () => toast.error("Não consegui copiar. Selecione o link e copie."))}><Copy className="h-4 w-4" />Copiar link</Button>
          <Button variant="ghost" loading={link.isPending} onClick={() => confirm("O link atual para de funcionar. Criar outro?") && link.mutate(true)}>Trocar</Button>
          <Button variant="ghost" disabled={link.isPending} onClick={() => confirm("Ninguém mais consegue se cadastrar por este link. Desligar?") && link.mutate(false)}>Desligar</Button>
        </div>
      ) : <Button loading={link.isPending} onClick={() => link.mutate(true)}>Criar o link</Button>}
      {pedidos.length > 0 && (
        <div className="mt-6">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2"><h3 className="font-semibold">{pedidos.length} esperando aprovação</h3>{conferidos > 0 && <Button size="sm" loading={todos.isPending} disabled={ocupado} onClick={() => todos.mutate()}>Aprovar {conferidos} com WhatsApp igual ao cadastro</Button>}</div>
          <ul className="divide-y divide-line">
            {pedidos.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center gap-3 py-3">
                <div className="min-w-0 flex-1 basis-72 space-y-1">
                  <div className="text-sm font-semibold">{p.nome}{p.cargo && <span className="font-normal text-ink-muted"> · {p.cargo}</span>}</div>
                  <div className="break-words text-xs text-ink-muted">{p.telefone} · {p.email}{p.email_atual && p.email_atual.toLowerCase() !== p.email && ` (hoje: ${p.email_atual})`}</div>
                  <div className="flex flex-wrap gap-1.5">
                    {!p.usuario_id ? <Badge tone={ATENCAO}>Não estava na lista</Badge> : <Badge tone={p.whatsapp === "confere" ? OK : ATENCAO}>{p.whatsapp === "confere" ? "WhatsApp igual ao cadastro" : p.whatsapp === "diferente" ? "WhatsApp diferente do cadastro" : "Sem WhatsApp no cadastro"}</Badge>}
                    {p.repetido && <Badge tone={ATENCAO}>Mais de um pedido para este nome</Badge>}
                    {p.ja_tem_senha && <Badge>Troca a senha atual</Badge>}
                  </div>
                </div>
                {!p.usuario_id && <Select value={tipos[p.id] ?? ""} onChange={(e) => setTipos({ ...tipos, [p.id]: e.target.value })} aria-label={`Tipo de usuário de ${p.nome}`} className="h-9 w-52 text-sm"><option value="">Escolha o tipo</option>{TU.TIPOS_USUARIO.filter((t) => t.papel === "especialista").map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}</Select>}
                <Button size="sm" disabled={ocupado || (!p.usuario_id && !tipos[p.id])} onClick={() => decidir.mutate({ p, aprovar: true })}>Aprovar</Button>
                <Button size="sm" variant="ghost" disabled={ocupado} onClick={() => decidir.mutate({ p, aprovar: false })}>Recusar</Button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Card>
  );
}
