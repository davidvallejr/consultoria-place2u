/** Clientes (gestor): lista com link público, novo/editar. */
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Plus } from "lucide-react";
import { api } from "@/lib/api";
import { Tabela } from "@/components/Tabela";
import { Button, Dialog, Field, Input, PageHeader } from "@/components/ui";

export interface Cliente { id: string; nome: string; empresa: string | null; email: string | null; telefone: string | null; token_publico: string; link: string; contratos_ativos: number; usuario: string | null }
const VAZIO = { nome: "", empresa: "", email: "", telefone: "" };

export default function ClientesPage() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["clientes"], queryFn: () => api.get<{ items: Cliente[] }>("/api/clientes") });
  const [edit, setEdit] = useState<(typeof VAZIO & { id?: string }) | null>(null);
  const salvar = useMutation({
    mutationFn: (f: typeof VAZIO & { id?: string }) => { const b = { nome: f.nome, empresa: f.empresa || null, email: f.email || null, telefone: f.telefone || null }; return f.id ? api.patch<{ aviso: string | null }>(`/api/clientes/${f.id}`, b) : api.post<{ aviso: string | null }>("/api/clientes", b); },
    onSuccess: (r) => { if (r.aviso) toast.warning(r.aviso, { duration: 12_000 }); else toast.success("Salvo."); setEdit(null); qc.invalidateQueries({ queryKey: ["clientes"] }); },
    onError: (e) => toast.error((e as Error).message),
  });
  const trocar = useMutation({
    mutationFn: (id: string) => api.post<{ link: string }>(`/api/clientes/${id}/novo-link`, {}),
    onSuccess: (r) => { void qc.invalidateQueries({ queryKey: ["clientes"] }); void navigator.clipboard.writeText(r.link).then(() => toast.success("Link novo copiado. O antigo parou de abrir."), () => toast.success("Link trocado. O antigo parou de abrir.")); },
    onError: (e) => toast.error((e as Error).message),
  });
  const copiar = (link: string) => navigator.clipboard.writeText(link).then(() => toast.success("Link copiado."));
  return (
    <div className="page py-6">
      <PageHeader title="Clientes" subtitle="Clique no cliente para abrir a ficha: contrato, plano, reuniões, gravações e evolução. Cada um tem um link sem senha e um usuário próprio." actions={<Button onClick={() => setEdit({ ...VAZIO })}><Plus className="h-4 w-4" />Novo cliente</Button>} />
      <Tabela nome="Clientes" itens={q.data?.items} chave={(c) => c.id} texto={(c) => `${c.empresa ?? ""} ${c.nome} ${c.email ?? ""} ${c.telefone ?? ""}`} placeholder="Buscar cliente" link={(c) => `/clientes/${c.id}`} erro={q.error} tentar={() => q.refetch()} vazio="Nenhum cliente ainda."
        colunas={[
          { t: "Cliente", v: (c) => c.empresa || c.nome, ord: (c) => c.empresa || c.nome },
          { t: "Contato", v: (c) => (c.empresa ? c.nome : "—"), ord: (c) => c.nome, a: "sm" },
          { t: "E-mail", v: (c) => c.email ?? "—", ord: (c) => c.email, a: "md", className: "text-ink-muted" },
          { t: "Usuário", v: (c) => c.usuario ?? (c.email ? "e-mail repetido" : "falta e-mail"), ord: (c) => c.usuario ?? "", a: "md", className: "text-ink-muted" },
          { t: "Contratos", v: (c) => c.contratos_ativos || "—", ord: (c) => c.contratos_ativos, direita: true },
        ]}
        acoes={(c) => <><Button size="sm" variant="ghost" onClick={() => setEdit({ id: c.id, nome: c.nome, empresa: c.empresa ?? "", email: c.email ?? "", telefone: c.telefone ?? "" })}>Editar</Button><Button size="sm" variant="ghost" className="hidden sm:inline-flex" onClick={() => copiar(c.link)}>Copiar link</Button><Button size="sm" variant="ghost" className="hidden sm:inline-flex" loading={trocar.isPending && trocar.variables === c.id} onClick={() => confirm(`Trocar o link de ${c.empresa || c.nome}?\n\nO link que o cliente já tem para de funcionar na hora. Você precisa mandar o novo.`) && trocar.mutate(c.id)}>Trocar link</Button></>} />
      <Dialog open={!!edit} onOpenChange={(v) => !v && setEdit(null)} size="sm" title={edit?.id ? "Editar cliente" : "Novo cliente"}
        footer={<><Button variant="ghost" onClick={() => setEdit(null)}>Cancelar</Button><Button loading={salvar.isPending} disabled={!edit?.nome} onClick={() => edit && salvar.mutate(edit)}>Salvar</Button></>}>
        {edit && (
          <div className="space-y-3">
            <Field label="Nome do contato"><Input value={edit.nome} onChange={(e) => setEdit({ ...edit, nome: e.target.value })} autoFocus /></Field>
            <Field label="Empresa"><Input value={edit.empresa} onChange={(e) => setEdit({ ...edit, empresa: e.target.value })} /></Field>
            <Field label="E-mail" hint="É o login do cliente e onde chega o convite das reuniões."><Input type="email" value={edit.email} onChange={(e) => setEdit({ ...edit, email: e.target.value })} /></Field>
            <Field label="Telefone" hint="WhatsApp que recebe o código para entrar sem senha."><Input value={edit.telefone} onChange={(e) => setEdit({ ...edit, telefone: e.target.value })} /></Field>
          </div>
        )}
      </Dialog>
    </div>
  );
}
