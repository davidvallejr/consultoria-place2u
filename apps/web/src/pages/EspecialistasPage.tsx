/** Cadastro dos especialistas (gestor): lista + novo. Cada um abre em /especialistas/:id para editar dados e janelas. */
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useMutation, useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { Plus } from "lucide-react";
import { api } from "@/lib/api";
import { CARGOS, type Especialista } from "@/lib/agenda";
import { Tabela } from "@/components/Tabela";
import { Button, Dialog, Field, Input, PageHeader, Select } from "@/components/ui";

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
      <PageHeader title="Parceiros" subtitle="Empresas parceiras (PJ) com a função contratada, a área atendida e a capacidade de carteira. A função Consultor atende clientes; as demais recebem escalações, dão capacitação e cuidam da área contratada." actions={<Button onClick={() => setNovo(true)}><Plus className="h-4 w-4" />Novo parceiro</Button>} />
      <Tabela nome="Parceiros" itens={q.data?.items} chave={(e) => e.id} texto={(e) => `${e.nome} ${e.cargo ?? ""} ${e.area ?? ""} ${e.email_google ?? ""}`} placeholder="Buscar por nome, função ou área" link={(e) => `/especialistas/${e.id}`} erro={q.error} tentar={() => q.refetch()} vazio="Ninguém cadastrado ainda." apagado={(e) => !e.ativo}
        colunas={[
          { t: "Nome", v: (e) => e.nome, ord: (e) => e.nome },
          { t: "Função", v: (e) => e.cargo ?? (e.funcao === "especialista" ? "Especialista" : "Consultor"), ord: (e) => e.cargo, a: "sm" },
          { t: "Área", v: (e) => e.area ?? "—", ord: (e) => e.area, a: "lg" },
          { t: "Clientes", v: (e) => e.capacidade == null ? e.clientes_ativos || "—" : <span className={(e.clientes_ativos ?? 0) >= e.capacidade ? "font-semibold text-coral-700" : undefined}>{e.clientes_ativos ?? 0} de {e.capacidade}</span>, ord: (e) => e.clientes_ativos ?? 0, direita: true },
          { t: "Falta", v: (e) => [!e.ativo && "inativo", !e.email_google && "e-mail do Google", !e.login_email && "acesso ao painel", !Object.values(e.janelas).some((fx) => fx?.length) && "horários"].filter(Boolean).join(", ") || "—", a: "md", className: "text-ink-muted" },
        ]} />
      <Dialog open={novo} onOpenChange={setNovo} size="sm" title="Novo parceiro"
        footer={<><Button variant="ghost" onClick={() => setNovo(false)}>Cancelar</Button><Button loading={criar.isPending} disabled={!f.nome} onClick={() => criar.mutate()}>Criar</Button></>}>
        <div className="space-y-3">
          <Field label="Nome"><Input value={f.nome} onChange={(e) => setF({ ...f, nome: e.target.value })} autoFocus /></Field>
          <Field label="Função contratada" hint="Só a função Consultor atende clientes (reuniões, cota, carteira)."><Select value={f.cargo} onChange={(e) => setF({ ...f, cargo: e.target.value })}>{CARGOS.map((c) => <option key={c} value={c}>{c}</option>)}</Select></Field>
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
