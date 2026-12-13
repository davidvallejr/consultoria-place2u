/** Comercial/Growth: com quem é a reunião — cliente da base (e-mail, telefone e empresa vêm de lá) ou lead que ainda não é cliente. */
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { Field, Input, Select, Textarea } from "@/components/ui";
import { cn } from "@/lib/cn";

export interface Contato { nome?: string; email?: string; telefone?: string; empresa?: string; site?: string; origem?: string }
/** fora da própria carteira vem só o nome (sem e-mail e telefone) */
interface Cliente { id: string; nome: string; empresa: string | null; email?: string | null; telefone?: string | null }

export function ContatoReuniao({ clienteId, contato, descricao, onCliente, onContato, onDescricao }: {
  clienteId: string; contato: Contato; descricao: string;
  onCliente: (id: string) => void; onContato: (c: Contato) => void; onDescricao: (d: string) => void;
}) {
  const [modo, setModo] = useState<"cliente" | "lead">(clienteId ? "cliente" : "lead");
  const [busca, setBusca] = useState("");
  const q = useQuery({ queryKey: ["clientes"], enabled: modo === "cliente", queryFn: () => api.get<{ items: Cliente[] }>("/api/clientes") });
  const lista = useMemo(() => {
    const t = busca.trim().toLowerCase();
    return (q.data?.items ?? []).filter((c) => !t || `${c.nome} ${c.empresa ?? ""} ${c.email ?? ""}`.toLowerCase().includes(t)).slice(0, 80);
  }, [q.data, busca]);
  const cli = q.data?.items.find((c) => c.id === clienteId);
  const set = (p: Partial<Contato>) => onContato({ ...contato, ...p });
  return (
    <div className="space-y-3 rounded-2xl border border-line p-3" data-contato-reuniao>
      <div className="flex items-center gap-1.5" role="tablist">
        <span className="label mb-0 mr-1">Com quem</span>
        <button type="button" role="tab" aria-selected={modo === "cliente"} onClick={() => { setModo("cliente"); }} className={cn("chip h-8 px-3 text-xs", modo === "cliente" && "chip-on")}>Cliente da base</button>
        <button type="button" role="tab" aria-selected={modo === "lead"} onClick={() => { setModo("lead"); onCliente(""); }} className={cn("chip h-8 px-3 text-xs", modo === "lead" && "chip-on")}>Lead (ainda não é cliente)</button>
      </div>
      {modo === "cliente" ? (
        <>
          <Input placeholder="Buscar cliente por nome, empresa ou e-mail" value={busca} onChange={(e) => setBusca(e.target.value)} />
          <Select value={clienteId} onChange={(e) => onCliente(e.target.value)}>
            <option value="">Escolha o cliente</option>
            {lista.map((c) => <option key={c.id} value={c.id}>{c.empresa ? `${c.empresa} · ${c.nome}` : c.nome}</option>)}
          </Select>
          {cli && <p className="text-xs text-ink-muted" data-dados-cliente>{cli.email === undefined ? "O convite usa o e-mail e o telefone do cadastro." : [cli.email, cli.telefone].filter(Boolean).join(" · ") || "Sem e-mail e telefone no cadastro."}{cli.email ? " — recebe o convite." : ""}</p>}
        </>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Nome do lead"><Input value={contato.nome ?? ""} onChange={(e) => set({ nome: e.target.value })} /></Field>
          <Field label="Empresa / loja"><Input value={contato.empresa ?? ""} onChange={(e) => set({ empresa: e.target.value })} /></Field>
          <Field label="E-mail" hint="Recebe o convite com o link da sala."><Input type="email" value={contato.email ?? ""} onChange={(e) => set({ email: e.target.value })} /></Field>
          <Field label="WhatsApp"><Input value={contato.telefone ?? ""} placeholder="(13) 99999-9999" onChange={(e) => set({ telefone: e.target.value })} /></Field>
          <Field label="Site ou loja (link)"><Input value={contato.site ?? ""} onChange={(e) => set({ site: e.target.value })} /></Field>
          <Field label="Origem do lead"><Input value={contato.origem ?? ""} placeholder="Ex.: SDR Julia, Instagram, indicação" onChange={(e) => set({ origem: e.target.value })} /></Field>
        </div>
      )}
      <Field label="Descrição" hint="O que o SDR levantou e o que vai ser tratado. Vai no convite e fica no compromisso.">
        <Textarea rows={4} value={descricao} onChange={(e) => onDescricao(e.target.value)} placeholder="Ex.: Loja de suplementos, fatura 50 mil/mês no Mercado Livre, quer entrar na Shopee. Dor: margem baixa." />
      </Field>
    </div>
  );
}
