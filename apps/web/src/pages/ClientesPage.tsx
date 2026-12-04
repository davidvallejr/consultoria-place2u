/** Clientes (gestor): lista com link público, novo/editar. */
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Copy, Pencil, Plus } from "lucide-react";
import { Link } from "react-router-dom";
import { api } from "@/lib/api";
import { Badge, Button, Dialog, Field, Input, LoadError, PageHeader, Spinner } from "@/components/ui";

export interface Cliente { id: string; nome: string; empresa: string | null; email: string | null; telefone: string | null; token_publico: string; link: string; contratos_ativos: number }
const VAZIO = { nome: "", empresa: "", email: "", telefone: "" };

export default function ClientesPage() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["clientes"], queryFn: () => api.get<{ items: Cliente[] }>("/api/clientes") });
  const [busca, setBusca] = useState("");
  const [edit, setEdit] = useState<(typeof VAZIO & { id?: string }) | null>(null);
  const salvar = useMutation({
    mutationFn: (f: typeof VAZIO & { id?: string }) => { const b = { nome: f.nome, empresa: f.empresa || null, email: f.email || null, telefone: f.telefone || null }; return f.id ? api.patch(`/api/clientes/${f.id}`, b) : api.post("/api/clientes", b); },
    onSuccess: () => { toast.success("Salvo."); setEdit(null); qc.invalidateQueries({ queryKey: ["clientes"] }); },
    onError: (e) => toast.error((e as Error).message),
  });
  const copiar = (link: string) => navigator.clipboard.writeText(link).then(() => toast.success("Link copiado."));
  return (
    <div className="page py-6">
      <PageHeader title="Clientes" subtitle="Clique no cliente para abrir a ficha: contrato, plano, reuniões, gravações e evolução. Cada um tem um link sem senha." actions={<Button onClick={() => setEdit({ ...VAZIO })}><Plus className="h-4 w-4" />Novo cliente</Button>} />
      {q.data && q.data.items.length > 10 && <Input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar por empresa, nome ou e-mail…" className="mb-3 h-10" />}
      {q.error ? <LoadError error={q.error} retry={() => q.refetch()} /> : !q.data ? <Spinner /> : (
        <ul className="card divide-y divide-line">
          {q.data.items.filter((c) => !busca || `${c.empresa ?? ""} ${c.nome} ${c.email ?? ""}`.toLowerCase().includes(busca.toLowerCase())).map((c) => (
            <li key={c.id} className="flex flex-wrap items-center gap-3 px-5 py-3">
              <Link to={`/clientes/${c.id}`} className="min-w-0 flex-1 text-left hover:underline">
                <span className="block truncate font-semibold">{c.empresa || c.nome}</span>
                <span className="block truncate text-xs text-ink-muted">{c.empresa ? `${c.nome} · ` : ""}{c.email ?? "sem e-mail"}</span>
              </Link>
              <button type="button" aria-label="Editar" onClick={() => setEdit({ id: c.id, nome: c.nome, empresa: c.empresa ?? "", email: c.email ?? "", telefone: c.telefone ?? "" })} className="rounded-full p-1.5 text-ink-muted hover:bg-canvas"><Pencil className="h-4 w-4" /></button>
              <Badge>{c.contratos_ativos} contrato(s) ativo(s)</Badge>
              <Button size="sm" variant="outline" onClick={() => copiar(c.link)}><Copy className="h-3.5 w-3.5" />Link do cliente</Button>
            </li>
          ))}
          {!q.data.items.length && <li className="p-8 text-center text-sm text-ink-muted">Nenhum cliente ainda.</li>}
        </ul>
      )}
      <Dialog open={!!edit} onOpenChange={(v) => !v && setEdit(null)} size="sm" title={edit?.id ? "Editar cliente" : "Novo cliente"}
        footer={<><Button variant="ghost" onClick={() => setEdit(null)}>Cancelar</Button><Button loading={salvar.isPending} disabled={!edit?.nome} onClick={() => edit && salvar.mutate(edit)}>Salvar</Button></>}>
        {edit && (
          <div className="space-y-3">
            <Field label="Nome do contato"><Input value={edit.nome} onChange={(e) => setEdit({ ...edit, nome: e.target.value })} autoFocus /></Field>
            <Field label="Empresa"><Input value={edit.empresa} onChange={(e) => setEdit({ ...edit, empresa: e.target.value })} /></Field>
            <Field label="E-mail" hint="Recebe o convite do Google com o link do Meet."><Input type="email" value={edit.email} onChange={(e) => setEdit({ ...edit, email: e.target.value })} /></Field>
            <Field label="Telefone"><Input value={edit.telefone} onChange={(e) => setEdit({ ...edit, telefone: e.target.value })} /></Field>
          </div>
        )}
      </Dialog>
    </div>
  );
}
