/**
 * O "+" da sala: dados do negócio na hora (quem é o cliente, WhatsApp, e-mail, link do negócio no CRM).
 * Salvar leva tudo para a proposta desta reunião (a aba Proposta refaz a história com eles, mantendo produto e valores)
 * — dali sai o link da proposta para o cliente.
 */
import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Plus } from "lucide-react";
import { api } from "@/lib/api";
import { Button, Dialog, Field, Input, Spinner } from "@/components/ui";
import type { DetalheReuniao } from "./FichaReuniao";

export function BotaoNegocioMais({ eventoId, onSalvou }: { eventoId: string; onSalvou: () => void }) {
  const [aberto, setAberto] = useState(false);
  return (
    <>
      <button type="button" title="Dados do negócio e proposta" aria-label="Dados do negócio e proposta" onClick={() => setAberto(true)}
        className="grid h-9 w-9 place-items-center rounded-lg bg-brand-600 text-white transition hover:bg-brand-500" data-negocio-mais><Plus className="h-5 w-5" /></button>
      <Dialog open={aberto} onOpenChange={setAberto} title="Negócio e proposta" description="Quem é o cliente e onde está o negócio. Ao salvar, a proposta desta reunião é montada com esses dados.">
        {aberto && <Form eventoId={eventoId} onPronto={() => { setAberto(false); onSalvou(); }} />}
      </Dialog>
    </>
  );
}

function Form({ eventoId, onPronto }: { eventoId: string; onPronto: () => void }) {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["reuniao", eventoId], queryFn: () => api.get<DetalheReuniao>(`/api/reunioes/${eventoId}`) });
  const [f, setF] = useState({ nome: "", empresa: "", telefone: "", email: "", crm: "" });
  const [salvando, setSalvando] = useState(false);
  useEffect(() => {
    const d = q.data; if (!d) return;
    setF({ nome: d.contato?.nome ?? "", empresa: d.contato?.empresa ?? "", telefone: d.contato?.telefone ?? "", email: d.contato?.email ?? "", crm: d.crm.link ?? "" });
  }, [q.data]);
  if (!q.data) return <Spinner />;
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF((x) => ({ ...x, [k]: e.target.value }));
  const salvar = async () => {
    setSalvando(true);
    try {
      const corpo: Record<string, unknown> = { contato: { nome: f.nome, empresa: f.empresa, telefone: f.telefone, email: f.email } };
      if (f.crm.trim() !== (q.data!.crm.link ?? "")) corpo.crm_link = f.crm.trim() || null;
      await api.patch(`/api/reunioes/${eventoId}`, corpo);
      void qc.invalidateQueries({ queryKey: ["reuniao", eventoId] });
      toast.success("Dados salvos. A proposta foi refeita com eles: confira na aba Proposta e gere o link.");
      onPronto();
    } catch (e) { toast.error((e as Error).message); } finally { setSalvando(false); }
  };
  return (
    <div className="space-y-3">
      <div className="grid gap-2 sm:grid-cols-2">
        <Field label="Nome do cliente"><Input value={f.nome} onChange={set("nome")} placeholder="Ex.: Karla Souza" /></Field>
        <Field label="Empresa"><Input value={f.empresa} onChange={set("empresa")} /></Field>
        <Field label="WhatsApp"><Input value={f.telefone} onChange={set("telefone")} inputMode="tel" placeholder="(13) 99999-9999" /></Field>
        <Field label="E-mail"><Input value={f.email} onChange={set("email")} type="email" /></Field>
      </div>
      <Field label="Link do negócio no CRM (opcional)"><Input value={f.crm} onChange={set("crm")} placeholder="https://crm.place2u.com.br/…/deal/…" /></Field>
      <p className="text-xs text-ink-muted">Produto, valores e parcelas você escolhe na aba Proposta. As respostas do CRM (dor, objetivos, nicho…) ficam na aba Ficha e também entram na proposta.</p>
      <Button className="w-full" loading={salvando} disabled={!f.nome.trim()} onClick={salvar}>Salvar e montar a proposta</Button>
    </div>
  );
}
