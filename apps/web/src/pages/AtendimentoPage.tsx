/**
 * Fila de atendimento (PR-04): toda mensagem de cliente com tipo, dono e prazo em horário útil.
 * Atrasou → sino do dono; 2× o prazo → head; urgente sem resposta em 1 h útil → diretoria.
 * Responder no WhatsApp (grupo ou conversa) fecha o item sozinho; "Resolvido" fecha o que pedia solução.
 */
import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { AlertTriangle, KeyRound, ListChecks } from "lucide-react";
import { atendimento as A } from "@place2u/domain";
import { api } from "@/lib/api";
import { RoteiroCrise } from "@/components/RoteiroCrise";
import { Tabela } from "@/components/Tabela";
import { Badge, Button, Card, Dialog, LoadError, PageHeader, Select, Spinner, Stat, Tabs } from "@/components/ui";

interface Item {
  id: string; origem: "grupo" | "conversa"; cliente: string | null; empresa: string | null; grupo: string | null; dono: string | null;
  tipo: A.Tipo; tema: string; sentimento: A.Sentimento; sinais: A.Sinal[]; resumo: string; classificado_por: string;
  status: "aberto" | "respondido"; roteiro: string | null; resposta_financeira?: string; recebida_em: string; respondida_em: string | null; respondido_por: string | null; nivel: 0 | 1 | 2 | 3; restam: number | null;
}
interface Dados { itens: Item[]; metricas: { recebidas: number; respondidas: number; no_prazo: number; mediana_min: number; abertas: number }; grupos_sem_cliente: { jid: string; nome: string }[]; ia: boolean; relatorios?: { id: string; semana: string; cliente_id: string; cliente: string }[]; implantacoes?: { contrato_id: string; cliente_id: string; cliente: string; dia: number; feitos: number; total: number; atrasados: number }[] }

const TOM: Record<A.Tipo, string> = {
  urgente: "bg-coral-950 text-coral-700 ring-coral-900", pedido: "bg-sky-950/50 text-sky-300 ring-sky-900", duvida: "bg-violet-950/50 text-violet-300 ring-violet-900",
  financeiro: "bg-amber-950/50 text-amber-300 ring-amber-900", social: "", automatica: "",
};
const horas = (min: number) => (min < 60 ? `${min} min` : `${Math.floor(min / 60)} h${min % 60 ? ` ${min % 60}` : ""}`);
const quando = (iso: string) => new Date(iso).toLocaleString("pt-BR", { weekday: "short", hour: "2-digit", minute: "2-digit" });

export default function AtendimentoPage() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["atendimento"], queryFn: () => api.get<Dados>("/api/atendimento"), refetchInterval: 60_000 });
  const clientes = useQuery({ queryKey: ["clientes"], enabled: !!q.data?.grupos_sem_cliente.length, queryFn: () => api.get<{ items: { id: string; nome: string; empresa: string | null }[] }>("/api/clientes") });
  const inval = () => { void qc.invalidateQueries({ queryKey: ["atendimento"] }); void qc.invalidateQueries({ queryKey: ["atendimento-sino"] }); };
  const erro = (e: unknown) => toast.error((e as Error).message);
  const mudar = useMutation({ mutationFn: (b: { id: string; status?: string; tipo?: string }) => api.patch(`/api/atendimento/${b.id}`, b), onSuccess: inval, onError: erro });
  const vincular = useMutation({ mutationFn: (b: { jid: string; cliente_id: string }) => api.patch(`/api/atendimento/grupos/${encodeURIComponent(b.jid)}`, { cliente_id: b.cliente_id }), onSuccess: () => { toast.success("Grupo vinculado: as próximas mensagens entram na fila."); inval(); }, onError: erro });
  const [aberto, setAberto] = useState<string | null>(null);
  const [aba, setAba] = useState<"responder" | "solucao">("responder");

  const { responder, solucao } = useMemo(() => {
    const it = q.data?.itens ?? [];
    return { responder: it.filter((i) => i.status === "aberto").sort((a, b) => b.nivel - a.nivel || (a.restam ?? 0) - (b.restam ?? 0)), solucao: it.filter((i) => i.status === "respondido") };
  }, [q.data]);

  if (q.isLoading) return <div className="flex h-[40vh] items-center justify-center"><Spinner className="h-7 w-7" /></div>;
  if (q.error || !q.data) return <LoadError error={q.error} retry={() => q.refetch()} />;
  const m = q.data.metricas;
  const lista = aba === "responder" ? responder : solucao;

  return (
    <div className="page space-y-5 py-6">
      <PageHeader title="Fila de atendimento" subtitle={`Cada mensagem de cliente com dono e prazo (horário útil, seg–sex 9h–18h). Classificação ${q.data.ia ? "pela IA" : "por palavras-chave (ligue a IA em Configurações para ler melhor)"}.`} />

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat label="Esperando resposta" value={responder.length} sub={`${responder.filter((i) => i.nivel > 0).length} atrasadas`} />
        <Stat label="1ª resposta (mediana)" value={horas(m.mediana_min)} sub="últimos 7 dias, horário útil" />
        <Stat label="Respondidas no prazo" value={m.respondidas ? `${Math.round((100 * m.no_prazo) / m.respondidas)}%` : "—"} sub={`${m.no_prazo} de ${m.respondidas}`} />
        <Stat label="Entraram em 7 dias" value={m.recebidas} />
      </div>

      {(q.data.implantacoes?.length ?? 0) > 0 && (
        <div className="rounded-xl bg-surface p-4 shadow-card">
          <p className="text-sm font-semibold">Implantações em andamento ({q.data.implantacoes!.length})</p>
          <p className="mt-0.5 text-xs text-ink-muted">D0 a D7: grupo, boas-vindas, pré-requisitos, acessos, kickoff, diagnóstico em documento e plano de 30 dias.</p>
          <div className="mt-3 flex flex-wrap gap-2">
            {q.data.implantacoes!.map((i) => (
              <Link key={i.contrato_id} to={`/clientes/${i.cliente_id}?aba=contratos`} className={`rounded-full px-3 py-1 text-sm ring-1 hover:bg-canvas ${i.atrasados ? "ring-coral-900 text-coral-700" : "ring-line"}`}>
                {i.cliente} · D{Math.max(0, i.dia)} · {i.feitos}/{i.total}{i.atrasados ? ` · ${i.atrasados} atrasado(s)` : ""}
              </Link>
            ))}
          </div>
        </div>
      )}

      {(q.data.relatorios?.length ?? 0) > 0 && (
        <div className="rounded-xl bg-surface p-4 shadow-card">
          <p className="text-sm font-semibold">Relatórios da semana para revisar e enviar ({q.data.relatorios!.length})</p>
          <p className="mt-0.5 text-xs text-ink-muted">Rascunho pronto com o que foi registrado. Confira, complete e envie no grupo do cliente.</p>
          <div className="mt-3 flex flex-wrap gap-2">
            {q.data.relatorios!.map((r) => <Link key={r.id} to={`/clientes/${r.cliente_id}?aba=contratos`} className="rounded-full px-3 py-1 text-sm ring-1 ring-line hover:bg-canvas">{r.cliente}</Link>)}
          </div>
        </div>
      )}

      <Tabs value={aba} onChange={setAba} items={[{ value: "responder", label: "Para responder", count: responder.length }, { value: "solucao", label: "Respondido, falta resolver", count: solucao.length }]} />

      <Tabela key={aba} nome={aba === "responder" ? "Mensagens para responder" : "Mensagens para resolver"} itens={lista} chave={(i) => i.id} texto={(i) => `${i.empresa ?? ""} ${i.cliente ?? ""} ${i.resumo} ${i.tema} ${i.dono ?? ""} ${A.TIPO_TXT[i.tipo]}`} placeholder="Buscar cliente, assunto ou responsável" aoAbrir={(i) => setAberto(i.id)} vazio={aba === "responder" ? "Ninguém esperando resposta." : "Nada pendente de solução."}
        colunas={[
          { t: "Cliente", v: (i) => i.empresa || i.cliente || "Cliente", ord: (i) => i.empresa || i.cliente },
          { t: "Mensagem", v: (i) => <span className="line-clamp-2">{i.resumo || "(sem texto)"}</span>, a: "sm", className: "max-w-md" },
          { t: "Tipo", v: (i) => A.TIPO_TXT[i.tipo], ord: (i) => i.tipo, a: "md" },
          { t: "Responsável", v: (i) => i.dono ?? "ninguém", ord: (i) => i.dono, a: "lg" },
          aba === "responder"
            ? { t: "Prazo", v: (i) => (i.restam == null ? "—" : i.restam < 0 ? <span className="font-semibold text-coral-700">atrasado {horas(-i.restam)}</span> : horas(i.restam)), ord: (i) => i.restam }
            : { t: "Respondido", v: (i) => (i.respondida_em ? quando(i.respondida_em) : "—"), ord: (i) => i.respondida_em },
        ]} />
      {(() => { const i = q.data.itens.find((x) => x.id === aberto); return i && (
        <Dialog open onOpenChange={(v) => !v && setAberto(null)} size="md" title={i.empresa || i.cliente || "Cliente"}>
          <div className="flex flex-wrap items-start gap-3">
            <div className="min-w-0 flex-1 space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-semibold">{i.empresa || i.cliente || "Cliente"}</span>
                <Badge tone={TOM[i.tipo]}>{A.TIPO_TXT[i.tipo]}</Badge>
                <span className="text-xs text-ink-muted">{i.tema}</span>
                {i.sinais.map((s) => <Badge key={s} tone="bg-amber-950/50 text-amber-300 ring-amber-900">{s === "contem_senha" && <KeyRound className="h-3 w-3" />}{A.SINAL_TXT[s]}</Badge>)}
              </div>
              <p className="text-[15px]">{i.resumo || "(sem texto)"}</p>
              <RoteiroCrise id={i.id} roteiro={i.roteiro} senha={i.sinais.includes("contem_senha")} aberto={i.status === "aberto"} financeira={i.resposta_financeira} />
              <p className="text-xs text-ink-muted">
                {i.origem === "grupo" ? `Grupo ${i.grupo ?? ""}` : "Conversa direta"} · chegou {quando(i.recebida_em)} · dono {i.dono ?? "sem dono"}
                {i.respondida_em && ` · respondido ${quando(i.respondida_em)}${i.respondido_por ? ` por ${i.respondido_por}` : ""}`}
              </p>
            </div>
            <div className="flex shrink-0 flex-col items-end gap-2">
              {i.status === "aberto" && i.restam !== null && (
                <Badge tone={i.restam < 0 ? "bg-coral-950 text-coral-700 ring-coral-900" : "bg-emerald-950/50 text-emerald-300 ring-emerald-900"}>
                  {i.restam < 0 && <AlertTriangle className="h-3 w-3" />}{i.restam < 0 ? `atrasado ${horas(-i.restam)}` : `vence em ${horas(i.restam)}`}
                </Badge>
              )}
              {i.nivel >= 2 && <span className="text-xs font-semibold text-coral-700">{A.NIVEL_TXT[i.nivel]}</span>}
              <div className="flex items-center gap-2">
                <Select aria-label="Tipo" value={i.tipo} onChange={(e) => mudar.mutate({ id: i.id, tipo: e.target.value })} className="h-8 w-32 text-xs">
                  {A.TIPOS.map((t) => <option key={t} value={t}>{A.TIPO_TXT[t]}</option>)}
                </Select>
                {i.status === "aberto"
                  ? <Button size="sm" variant="secondary" onClick={() => { mudar.mutate({ id: i.id, status: "ignorado" }); setAberto(null); }}>Não precisa</Button>
                  : <Button size="sm" onClick={() => { mudar.mutate({ id: i.id, status: "resolvido" }); setAberto(null); }}>Resolvido</Button>}
              </div>
            </div>
          </div>
        </Dialog>); })()}

      {q.data.grupos_sem_cliente.length > 0 && (
        <Card>
          <div className="space-y-3 p-4">
            <div className="flex items-center gap-2 font-semibold"><ListChecks className="h-4 w-4" />{q.data.grupos_sem_cliente.length} grupos sem cliente</div>
            <p className="text-sm text-ink-muted">Só entra na fila o grupo ligado a um cliente: é assim que a mensagem ganha dono. Grupo da equipe ou que não é de cliente pode ficar sem vínculo.</p>
            <div className="divide-y divide-line">
              {q.data.grupos_sem_cliente.map((g) => (
                <div key={g.jid} className="flex flex-wrap items-center justify-between gap-2 py-2">
                  <span className="truncate text-sm">{g.nome}</span>
                  <Select aria-label={`Cliente do grupo ${g.nome}`} defaultValue="" className="h-8 w-64 text-sm" onChange={(e) => e.target.value && vincular.mutate({ jid: g.jid, cliente_id: e.target.value })}>
                    <option value="">Vincular ao cliente…</option>
                    {(clientes.data?.items ?? []).map((c) => <option key={c.id} value={c.id}>{c.empresa ? `${c.empresa} (${c.nome})` : c.nome}</option>)}
                  </Select>
                </div>
              ))}
            </div>
          </div>
        </Card>
      )}
    </div>
  );
}
