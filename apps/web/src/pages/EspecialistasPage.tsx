/** Cadastro dos especialistas (gestor): lista + novo. Cada um abre em /especialistas/:id para editar dados e janelas. */
import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useMutation, useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { Plus } from "lucide-react";
import { api } from "@/lib/api";
import { CARGOS, type Especialista } from "@/lib/agenda";
import { Avatar, Badge, Button, Dialog, Field, Input, LoadError, PageHeader, Select, Spinner } from "@/components/ui";

export default function EspecialistasPage() {
  const nav = useNavigate();
  const q = useQuery({ queryKey: ["especialistas"], queryFn: () => api.get<{ items: Especialista[] }>("/api/especialistas") });
  const [novo, setNovo] = useState(false);
  const [f, setF] = useState({ nome: "", email_google: "", cargo: "Consultor", cor: "#0d607d", senha: "" });
  const criar = useMutation({
    mutationFn: () => api.post<{ id: string }>("/api/especialistas", { ...f, email_google: f.email_google || null, senha: f.senha || undefined }),
    onSuccess: (r) => { toast.success("Pessoa criada. Agora defina as janelas de disponibilidade."); nav(`/especialistas/${r.id}`); },
    onError: (e) => toast.error((e as Error).message),
  });
  return (
    <div className="page py-6">
      <PageHeader title="Equipe" subtitle="Prestadores com cargo, área que cuida e capacidade de carteira (como Gestão → Usuários e Equipes do CRM). Todos são prestadores de serviço; o cargo Consultor atende clientes e os demais cargos recebem escalações, treinam e cuidam da própria área." actions={<Button onClick={() => setNovo(true)}><Plus className="h-4 w-4" />Nova pessoa</Button>} />
      {q.error ? <LoadError error={q.error} retry={() => q.refetch()} /> : !q.data ? <Spinner /> : (
        <ul className="card divide-y divide-line">
          {q.data.items.map((e) => (
            <li key={e.id}>
              <Link to={`/especialistas/${e.id}`} className="flex items-center gap-3 px-5 py-3 hover:bg-canvas">
                <span className="h-3 w-3 shrink-0 rounded-full" style={{ background: e.cor }} />
                <Avatar name={e.nome} src={e.foto_url} className="h-9 w-9 text-xs" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold">{e.nome}</span>
                  <span className="block truncate text-xs text-ink-muted">{e.cargo ?? (e.funcao === "especialista" ? "Especialista" : "Consultor")}{e.area ? ` · ${e.area}` : ""}{e.email_google ? ` · ${e.email_google}` : " · sem e-mail do Google"}{e.login_email ? "" : " · sem acesso ao painel"}</span>
                </span>
                {e.capacidade != null && <Badge tone={(e.clientes_ativos ?? 0) >= e.capacidade ? "bg-coral-950 text-coral-700 ring-coral-900" : "bg-emerald-950/50 text-emerald-300 ring-emerald-900"}>{e.clientes_ativos ?? 0}/{e.capacidade} clientes</Badge>}
                {!e.ativo && <Badge>inativo</Badge>}
                <Badge>{Object.values(e.janelas).reduce((n, fx) => n + (fx?.length ?? 0), 0)} faixa(s)</Badge>
              </Link>
            </li>
          ))}
          {!q.data.items.length && <li className="p-8 text-center text-sm text-ink-muted">Ninguém cadastrado ainda.</li>}
        </ul>
      )}
      <Dialog open={novo} onOpenChange={setNovo} size="sm" title="Nova pessoa"
        footer={<><Button variant="ghost" onClick={() => setNovo(false)}>Cancelar</Button><Button loading={criar.isPending} disabled={!f.nome} onClick={() => criar.mutate()}>Criar</Button></>}>
        <div className="space-y-3">
          <Field label="Nome"><Input value={f.nome} onChange={(e) => setF({ ...f, nome: e.target.value })} autoFocus /></Field>
          <Field label="Cargo" hint="Só o cargo Consultor atende clientes (reuniões, cota, carteira)."><Select value={f.cargo} onChange={(e) => setF({ ...f, cargo: e.target.value })}>{CARGOS.map((c) => <option key={c} value={c}>{c}</option>)}</Select></Field>
          <Field label="E-mail do Google" hint="A agenda pessoal entra como ocupado (free/busy) por este e-mail. Pode preencher depois."><Input type="email" value={f.email_google} onChange={(e) => setF({ ...f, email_google: e.target.value })} /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Cor"><Input type="color" value={f.cor} onChange={(e) => setF({ ...f, cor: e.target.value })} className="h-12 p-1" /></Field>
            <Field label="Senha do painel" hint="Opcional. Login = e-mail acima."><Input type="password" value={f.senha} onChange={(e) => setF({ ...f, senha: e.target.value })} autoComplete="new-password" /></Field>
          </div>
        </div>
      </Dialog>
    </div>
  );
}
