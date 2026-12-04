/** Cadastro dos especialistas (gestor): lista + novo. Cada um abre em /especialistas/:id para editar dados e janelas. */
import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useMutation, useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { Plus } from "lucide-react";
import { api } from "@/lib/api";
import type { Especialista } from "@/lib/agenda";
import { Avatar, Badge, Button, Dialog, Field, Input, LoadError, PageHeader, Spinner } from "@/components/ui";

export default function EspecialistasPage() {
  const nav = useNavigate();
  const q = useQuery({ queryKey: ["especialistas"], queryFn: () => api.get<{ items: Especialista[] }>("/api/especialistas") });
  const [novo, setNovo] = useState(false);
  const [f, setF] = useState({ nome: "", email_google: "", cor: "#0d607d", senha: "" });
  const criar = useMutation({
    mutationFn: () => api.post<{ id: string }>("/api/especialistas", { ...f, senha: f.senha || undefined }),
    onSuccess: (r) => { toast.success("Especialista criado. Agora defina as janelas de disponibilidade."); nav(`/especialistas/${r.id}`); },
    onError: (e) => toast.error((e as Error).message),
  });
  return (
    <div className="page py-6">
      <PageHeader title="Especialistas" subtitle="Quem aparece nas linhas do multicalendário." actions={<Button onClick={() => setNovo(true)}><Plus className="h-4 w-4" />Novo especialista</Button>} />
      {q.error ? <LoadError error={q.error} retry={() => q.refetch()} /> : !q.data ? <Spinner /> : (
        <ul className="card divide-y divide-line">
          {q.data.items.map((e) => (
            <li key={e.id}>
              <Link to={`/especialistas/${e.id}`} className="flex items-center gap-3 px-5 py-3 hover:bg-canvas">
                <span className="h-3 w-3 shrink-0 rounded-full" style={{ background: e.cor }} />
                <Avatar name={e.nome} src={e.foto_url} className="h-9 w-9 text-xs" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold">{e.nome}</span>
                  <span className="block truncate text-xs text-ink-muted">{e.email_google}{e.login_email ? "" : " · sem acesso ao painel"}</span>
                </span>
                {!e.ativo && <Badge>inativo</Badge>}
                <Badge>{Object.values(e.janelas).reduce((n, fx) => n + (fx?.length ?? 0), 0)} faixa(s)</Badge>
              </Link>
            </li>
          ))}
          {!q.data.items.length && <li className="p-8 text-center text-sm text-ink-muted">Nenhum especialista ainda.</li>}
        </ul>
      )}
      <Dialog open={novo} onOpenChange={setNovo} size="sm" title="Novo especialista"
        footer={<><Button variant="ghost" onClick={() => setNovo(false)}>Cancelar</Button><Button loading={criar.isPending} disabled={!f.nome || !f.email_google} onClick={() => criar.mutate()}>Criar</Button></>}>
        <div className="space-y-3">
          <Field label="Nome"><Input value={f.nome} onChange={(e) => setF({ ...f, nome: e.target.value })} autoFocus /></Field>
          <Field label="E-mail do Google Workspace" hint="A agenda pessoal dele entra como ocupado (free/busy) por este e-mail."><Input type="email" value={f.email_google} onChange={(e) => setF({ ...f, email_google: e.target.value })} /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Cor"><Input type="color" value={f.cor} onChange={(e) => setF({ ...f, cor: e.target.value })} className="h-12 p-1" /></Field>
            <Field label="Senha do painel" hint="Opcional. Login = e-mail acima."><Input type="password" value={f.senha} onChange={(e) => setF({ ...f, senha: e.target.value })} autoComplete="new-password" /></Field>
          </div>
        </div>
      </Dialog>
    </div>
  );
}
