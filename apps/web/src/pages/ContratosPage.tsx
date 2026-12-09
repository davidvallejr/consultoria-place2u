/** Contratos (gestor cria; especialista vê os seus): cliente × especialista, tipo, período, cota mensal, entregáveis padrão → tarefas. */
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Copy, FileSignature, Plus } from "lucide-react";
import { ClausulasEditor, type Clausula } from "@/components/ClausulasEditor";
import { api } from "@/lib/api";
import { useMe } from "@/lib/session";
import type { Especialista } from "@/lib/agenda";
import type { Cliente } from "@/pages/ClientesPage";
import { dayMonth, todayISO, addDays } from "@/lib/format";
import { Badge, Button, Dialog, Field, Input, LoadError, PageHeader, Select, Spinner, Switch, Textarea } from "@/components/ui";
import { ProdutosInput } from "@/components/ProdutosInput";

export interface Contrato { id: string; cliente_id: string; especialista_id: string; tipo: "consultoria" | "assessoria"; inicio: string; fim: string; reunioes_por_mes: number; duracao_min: number; entregaveis_padrao: string[]; produtos?: string[]; reunioes_total?: number | null; status: "pendente" | "ativo" | "pausado" | "encerrado" | "cancelado";
  cliente_nome: string; cliente_empresa: string | null; especialista_nome: string; especialista_cor: string; reunioes_mes: number; tarefas_abertas: number; link: string }
const STATUS_TONE = { pendente: "bg-amber-950/50 text-amber-300 ring-amber-900", ativo: "bg-emerald-950/50 text-emerald-300 ring-emerald-900", pausado: "bg-surface text-ink-muted ring-line", encerrado: "bg-surface text-ink-muted ring-line", cancelado: "bg-coral-950 text-coral-700 ring-coral-900" };
const STATUS_TXT: Record<string, string> = { pendente: "aguardando assinatura" };
interface ConfigContrato { empresa: { nome: string; documento: string | null; endereco: string | null; cidade: string | null }; clausulas: Clausula[]; forma_pagamento: string | null; exigir: boolean }
const ENTREGAVEIS_PADRAO = "Diagnóstico da conta\nPlano de 90 dias\nOtimização dos 10 anúncios principais\nRelatório mensal";

export default function ContratosPage() {
  const me = useMe();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["contratos"], queryFn: () => api.get<{ items: Contrato[] }>("/api/contratos") });
  const clientes = useQuery({ queryKey: ["clientes"], queryFn: () => api.get<{ items: Cliente[] }>("/api/clientes"), enabled: !!me.data?.isAdmin });
  const especialistas = useQuery({ queryKey: ["especialistas"], queryFn: () => api.get<{ items: Especialista[] }>("/api/especialistas"), enabled: !!me.data?.isAdmin });
  const [busca, setBusca] = useState("");
  const [modelo, setModelo] = useState<ConfigContrato | null>(null);
  const salvarModelo = useMutation({ mutationFn: (m: ConfigContrato) => api.put("/api/contratos/config", m), onSuccess: () => { toast.success("Modelo do contrato salvo."); setModelo(null); }, onError: (e) => toast.error((e as Error).message) });
  const [novo, setNovo] = useState<{ cliente_id: string; especialista_id: string; tipo: "consultoria" | "assessoria"; inicio: string; fim: string; reunioes_por_mes: number; duracao_min: number; entregaveis: string; pre_agendar: boolean; produtos: string[]; reunioes_total: string; pendencias?: string } | null>(null);
  const criar = useMutation({
    mutationFn: (f: NonNullable<typeof novo>) => api.post<{ id: string; link: string; pre_agenda: { marcados: number; sem_horario: string[] } | null }>("/api/contratos", { ...f, reunioes_total: f.reunioes_total ? Number(f.reunioes_total) : null, entregaveis: undefined, pendencias: undefined, pendencias_acordadas: f.pendencias || undefined, entregaveis_padrao: f.entregaveis.split("\n").map((s) => s.trim()).filter(Boolean) }),
    onSuccess: (r) => { toast.success(r.pre_agenda ? `Contrato criado: ${r.pre_agenda.marcados} encontro(s) já marcados com o cliente convidado${r.pre_agenda.sem_horario.length ? ` (${r.pre_agenda.sem_horario.length} sem horário livre)` : ""}.` : "Contrato criado: entregáveis viraram tarefas e o link do cliente está pronto."); setNovo(null); qc.invalidateQueries({ queryKey: ["contratos"] }); qc.invalidateQueries({ queryKey: ["agenda"] }); },
    onError: (e) => { toast.error((e as Error).message); if (/entrega faltando/.test((e as Error).message)) setNovo((n) => n && { ...n, pendencias: n.pendencias ?? "" }); },
  });
  /** PR-08/C2: pausa pede a data de volta; encerrar/cancelar oferece a pausa antes e avisa que a cobrança futura para hoje. */
  const mudarStatus = (id: string, status: Contrato["status"]) => {
    if (status === "pausado") {
      const d = prompt("Pausa até quando? Data de retorno (AAAA-MM-DD). Ex.: dezembro e férias voltam em janeiro.", "");
      if (d && /^\d{4}-\d{2}-\d{2}$/.test(d.trim())) mudar.mutate({ id, status, retorno_em: d.trim() }); else if (d !== null) toast.error("Use a data no formato AAAA-MM-DD.");
      return;
    }
    if ((status === "encerrado" || status === "cancelado") && !confirm("Antes de encerrar: o cliente aceitou pausa com data de retorno ou um plano menor? Se sim, escolha \"pausado\".\n\nEncerrando, as cobranças futuras do PlacePay deste cliente são canceladas hoje (as vencidas continuam). Confirmar?")) return;
    mudar.mutate({ id, status });
  };
  const mudar = useMutation({
    mutationFn: (x: { id: string; status: Contrato["status"]; retorno_em?: string }) => api.patch<{ cobrancas_canceladas?: number }>(`/api/contratos/${x.id}`, { status: x.status, retorno_em: x.retorno_em }),
    onSuccess: (r) => { toast.success(r.cobrancas_canceladas ? `Atualizado. ${r.cobrancas_canceladas} cobrança(s) futura(s) do PlacePay canceladas hoje.` : "Atualizado."); qc.invalidateQueries({ queryKey: ["contratos"] }); }, onError: (e) => toast.error((e as Error).message),
  });
  const abrirNovo = () => setNovo({ cliente_id: clientes.data?.items[0]?.id ?? "", especialista_id: especialistas.data?.items[0]?.id ?? "", tipo: "assessoria", inicio: todayISO(), fim: addDays(todayISO(), 180), reunioes_por_mes: 1, duracao_min: 60, entregaveis: ENTREGAVEIS_PADRAO, pre_agendar: false , produtos: [], reunioes_total: "" });
  return (
    <div className="page py-6">
      <PageHeader title="Contratos" subtitle="Reuniões por mês, duração e entregáveis de cada cliente." actions={me.data?.isAdmin && <div className="flex gap-2"><Button variant="outline" onClick={() => api.get<ConfigContrato>("/api/contratos/config").then(setModelo).catch((e) => toast.error((e as Error).message))}><FileSignature className="h-4 w-4" />Modelo do contrato</Button><Button onClick={abrirNovo}><Plus className="h-4 w-4" />Novo contrato</Button></div>} />
      {q.data && q.data.items.length > 10 && <Input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar cliente, consultor ou tipo…" className="mb-3 h-10" />}
      {q.error ? <LoadError error={q.error} retry={() => q.refetch()} /> : !q.data ? <Spinner /> : (
        <ul className="card divide-y divide-line">
          {q.data.items.filter((k) => !busca || `${k.cliente_empresa ?? ""} ${k.cliente_nome} ${k.especialista_nome} ${k.tipo} ${k.status}`.toLowerCase().includes(busca.toLowerCase())).map((k) => (
            <li key={k.id} className="flex flex-wrap items-center gap-3 px-5 py-3">
              <span className="h-3 w-3 shrink-0 rounded-full" style={{ background: k.especialista_cor }} />
              <div className="min-w-0 flex-1">
                <div className="truncate font-semibold">{k.cliente_empresa || k.cliente_nome} <span className="font-normal text-ink-muted">· {k.tipo} · {k.especialista_nome}</span></div>
                {(k.produtos?.length ?? 0) > 0 && <div className="mb-0.5 flex flex-wrap gap-1">{k.produtos!.map((p) => <span key={p} className="rounded-full bg-brand-50 px-2 py-0.5 text-[11px] font-semibold text-brand-900">{p}</span>)}</div>}
                <div className="text-xs text-ink-muted">{dayMonth(k.inicio)} → {dayMonth(k.fim)} · {k.reunioes_mes}/{k.reunioes_por_mes} reuniões neste mês · {k.duracao_min} min · {k.tarefas_abertas} tarefa(s) aberta(s)</div>
              </div>
              <Badge tone={STATUS_TONE[k.status]}>{STATUS_TXT[k.status] ?? k.status}</Badge>
              {me.data?.isAdmin && (
                <Select value={k.status} onChange={(e) => mudarStatus(k.id, e.target.value as Contrato["status"])} className="h-9 w-32 py-0 text-sm">
                  <option value="pendente">pendente</option><option value="ativo">ativo</option><option value="pausado">pausado</option><option value="encerrado">encerrado</option><option value="cancelado">cancelado</option>
                </Select>
              )}
              <Button size="sm" variant="outline" onClick={() => navigator.clipboard.writeText(k.link).then(() => toast.success("Link copiado."))}><Copy className="h-3.5 w-3.5" />Link</Button>
            </li>
          ))}
          {!q.data.items.length && <li className="p-8 text-center text-sm text-ink-muted">Nenhum contrato ainda.</li>}
        </ul>
      )}
      <Dialog open={!!modelo} onOpenChange={(v) => !v && setModelo(null)} title="Modelo do contrato" description="Dados da contratada e cláusulas próprias entram no contrato que o cliente assina pelo link. Modelo para revisão do advogado." size="lg"
        footer={<><Button variant="ghost" onClick={() => setModelo(null)}>Cancelar</Button><Button loading={salvarModelo.isPending} onClick={() => modelo && salvarModelo.mutate(modelo)}>Salvar</Button></>}>
        {modelo && (
          <div className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Contratada (razão social)"><Input value={modelo.empresa.nome} onChange={(e) => setModelo({ ...modelo, empresa: { ...modelo.empresa, nome: e.target.value } })} /></Field>
              <Field label="CNPJ"><Input value={modelo.empresa.documento ?? ""} onChange={(e) => setModelo({ ...modelo, empresa: { ...modelo.empresa, documento: e.target.value || null } })} /></Field>
              <Field label="Endereço"><Input value={modelo.empresa.endereco ?? ""} onChange={(e) => setModelo({ ...modelo, empresa: { ...modelo.empresa, endereco: e.target.value || null } })} /></Field>
              <Field label="Cidade (foro)"><Input value={modelo.empresa.cidade ?? ""} onChange={(e) => setModelo({ ...modelo, empresa: { ...modelo.empresa, cidade: e.target.value || null } })} /></Field>
              <Field label="Forma de pagamento" hint="Ex.: em 6 parcelas mensais por boleto." className="sm:col-span-2"><Input value={modelo.forma_pagamento ?? ""} onChange={(e) => setModelo({ ...modelo, forma_pagamento: e.target.value || null })} /></Field>
            </div>
            <Switch checked={modelo.exigir} onChange={(v) => setModelo({ ...modelo, exigir: v })} label="Exigir assinatura" description="Contrato novo nasce “aguardando assinatura” e só fica ativo quando o cliente assina pelo link ou responde ACEITO no WhatsApp." />
            <Field label="Cláusulas próprias"><ClausulasEditor value={modelo.clausulas} onChange={(c) => setModelo({ ...modelo, clausulas: c })} /></Field>
          </div>
        )}
      </Dialog>
      <Dialog open={!!novo} onOpenChange={(v) => !v && setNovo(null)} title="Novo contrato"
        footer={<><Button variant="ghost" onClick={() => setNovo(null)}>Cancelar</Button><Button loading={criar.isPending} disabled={!novo?.cliente_id || !novo?.especialista_id} onClick={() => novo && criar.mutate(novo)}>Criar contrato</Button></>}>
        {novo && (
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Cliente"><Select value={novo.cliente_id} onChange={(e) => setNovo({ ...novo, cliente_id: e.target.value })}>{(clientes.data?.items ?? []).map((c) => <option key={c.id} value={c.id}>{c.empresa || c.nome}</option>)}</Select></Field>
            <Field label="Consultor responsável"><Select value={novo.especialista_id} onChange={(e) => setNovo({ ...novo, especialista_id: e.target.value })}>{(especialistas.data?.items ?? []).filter((e) => e.ativo && e.funcao !== "especialista").map((e) => <option key={e.id} value={e.id}>{e.nome}</option>)}</Select></Field>
            <Field label="Tipo"><Select value={novo.tipo} onChange={(e) => { const t = e.target.value as "consultoria" | "assessoria"; setNovo({ ...novo, tipo: t, pre_agendar: t === "consultoria", reunioes_por_mes: t === "consultoria" ? 2 : 1 }); }}><option value="consultoria">Consultoria</option><option value="assessoria">Assessoria</option></Select></Field>
            <Field label="Reuniões por mês (negociado)" hint="O cliente só consegue marcar essa quantidade por mês no link dele."><Input type="number" min={0} max={31} value={novo.reunioes_por_mes} onChange={(e) => setNovo({ ...novo, reunioes_por_mes: Number(e.target.value) })} /></Field>
            <Field label="Produtos contratados" hint="O que o cliente comprou. Aparece no contrato, no cadastro e no painel dele." className="sm:col-span-2"><ProdutosInput valor={novo.produtos} onChange={(produtos) => setNovo({ ...novo, produtos })} /></Field>
            <Field label="Total de reuniões no contrato" hint={`Vazio: ${novo.reunioes_por_mes} por mês × meses do contrato.`}><Input type="number" min={0} value={novo.reunioes_total} onChange={(e) => setNovo({ ...novo, reunioes_total: e.target.value })} placeholder="automático" /></Field>
            <Field label="Início"><Input type="date" value={novo.inicio} onChange={(e) => setNovo({ ...novo, inicio: e.target.value })} /></Field>
            <Field label="Fim"><Input type="date" value={novo.fim} onChange={(e) => setNovo({ ...novo, fim: e.target.value })} /></Field>
            <Field label="Duração da reunião"><Select value={novo.duracao_min} onChange={(e) => setNovo({ ...novo, duracao_min: Number(e.target.value) })}>{[30, 45, 60, 90].map((d) => <option key={d} value={d}>{d} min</option>)}</Select></Field>
            <div className="sm:col-span-2"><Switch checked={novo.pre_agendar} onChange={(v) => setNovo({ ...novo, pre_agendar: v })} label="Já marcar os encontros do período" description="Distribui as reuniões por mês nos horários livres do especialista e convida o e-mail do cliente (com Meet). Ele pode remarcar pelo link." /></div>
            <Field label="Entregáveis (um por linha, com quantidade e período)" hint='Ex.: "10 cadastros", "1 pesquisa de mercado", "plano de ação mensal". Viram o checklist feito/combinado que o cliente vê no portal. Garantia de vendas não entra.' className="sm:col-span-2"><Textarea value={novo.entregaveis} onChange={(e) => setNovo({ ...novo, entregaveis: e.target.value })} /></Field>
            {novo.pendencias !== undefined && <Field label="Pendências do contrato anterior (acordo por escrito)" hint="O que vira bônus neste contrato, o que se troca e até quando. Fica registrado no contrato novo." className="sm:col-span-2"><Textarea value={novo.pendencias} onChange={(e) => setNovo({ ...novo, pendencias: e.target.value })} placeholder="Ex.: a pesquisa de mercado que faltou será entregue até 15/01 como bônus." /></Field>}
          </div>
        )}
      </Dialog>
    </div>
  );
}
