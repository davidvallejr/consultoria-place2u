/**
 * Dossiê do plano do cliente (para o jurídico e para mostrar ao cliente): por tarefa, o que foi orientado (com hash do
 * conteúdo), quando foi enviado no WhatsApp, quando o cliente abriu, o que marcou e como foi revisado no encontro — tudo
 * numa corrente de provas encadeada por hash, conferida elo a elo. Imprime/vira PDF pelo navegador.
 */
import { useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, Printer, ShieldAlert, ShieldCheck } from "lucide-react";
import { api } from "@/lib/api";
import { Badge, Button, LoadError, Spinner } from "@/components/ui";
import { HistoricoProvas, RESULTADO_TXT, type Registro } from "@/components/TarefaPagina";
import { RESP_TXT, type Resp } from "@/components/PlanoAcao";
import type { Relatorio, RelatorioItem } from "@/components/PlanoVisoes";

interface Dossie extends Relatorio {
  contrato: { id: string; nome: string; empresa: string | null; cnpj: string | null; inicio: string; fim: string; tipo: string; consultor: string };
  gerado_em: string; corrente: { integra: boolean; quebra_no_elo: number | null; elos: number; hash_final: string | null };
  itens: (RelatorioItem & { trilha: Registro[]; hash_conteudo: string })[];
}
const d = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" }) : "—");
/** campo só-data (prazo, vigência): sem conversão de fuso, senão 10/12 vira 09/12 */
const dia = (iso: string | null) => (iso ? String(iso).slice(0, 10).split("-").reverse().join("/") : "—");

export default function DossiePage() {
  const { id = "" } = useParams();
  const q = useQuery({ queryKey: ["dossie", id], queryFn: () => api.get<Dossie>(`/api/contratos/${id}/relatorio?dossie=1`) });
  if (q.error) return <div className="page py-6"><LoadError error={q.error} retry={() => q.refetch()} /></div>;
  if (!q.data) return <div className="flex h-[40vh] items-center justify-center"><Spinner className="h-7 w-7" /></div>;
  const { contrato: k, corrente: c, resumo: r, itens } = q.data;
  return (
    <div className="page max-w-4xl py-6 print:max-w-none print:py-0">
      <div className="mb-4 flex items-center gap-2 print:hidden">
        <button type="button" onClick={() => history.back()} className="inline-flex items-center gap-1.5 text-sm font-medium text-ink-muted hover:text-ink"><ArrowLeft className="h-4 w-4" />Voltar</button>
        <Button size="sm" variant="outline" className="ml-auto" onClick={() => window.print()}><Printer className="h-4 w-4" />Imprimir / PDF</Button>
      </div>
      <header className="mb-5 space-y-1">
        <p className="text-xs uppercase tracking-wide text-ink-soft">Dossiê do plano de ação · Place2u</p>
        <h1 className="text-2xl font-bold tracking-tight">{k.empresa || k.nome}</h1>
        <p className="text-sm text-ink-muted">{k.empresa && `${k.nome} · `}{k.cnpj && `CNPJ ${k.cnpj} · `}{k.tipo} de {dia(k.inicio)} a {dia(k.fim)} · consultor {k.consultor}</p>
        <p className="text-xs text-ink-soft">Gerado em {new Date(q.data.gerado_em).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })}</p>
      </header>
      <div className={`mb-5 flex items-start gap-3 rounded-2xl border p-4 ${c.integra ? "border-emerald-900 bg-emerald-950/40" : "border-coral-900 bg-coral-950"}`}>
        {c.integra ? <ShieldCheck className="h-6 w-6 shrink-0 text-emerald-400" /> : <ShieldAlert className="h-6 w-6 shrink-0 text-coral-600" />}
        <div className="text-sm">
          <p className="font-semibold">{c.integra ? "Corrente de provas íntegra" : `Corrente quebrada no elo #${c.quebra_no_elo}`} · {c.elos} registro(s)</p>
          <p className="text-ink-muted">Cada registro guarda data, autor e conteúdo e é encadeado ao anterior por SHA-256; o banco recusa alterar ou apagar registros.</p>
          {c.hash_final && <p className="mt-1 break-all font-mono text-[11px] text-ink-soft">Hash final: {c.hash_final}</p>}
        </div>
      </div>
      <div className="mb-6 grid grid-cols-2 gap-2 sm:grid-cols-4">
        {[["Deveres do cliente feitos", `${r.cliente.feitas}/${r.cliente.total}`], ["Atrasados hoje", String(r.cliente.atrasadas)], ["Revisados sem entrega", String(r.cliente.nao_feitas_revisadas)], ["Orientações enviadas", String(r.orientacoes_enviadas)]].map(([l, v]) => <div key={l} className="rounded-2xl bg-canvas p-3"><p className="text-[11px] uppercase text-ink-soft">{l}</p><p className="text-xl font-bold">{v}</p></div>)}
      </div>
      <div className="space-y-4">
        {itens.map((i) => { const rev = i.ultima_revisao ? RESULTADO_TXT[i.ultima_revisao.resultado] : null; return (
          <article key={i.id} className="break-inside-avoid rounded-2xl border border-line p-4">
            <div className="mb-2 flex flex-wrap items-center gap-2">
              <h2 className="mr-auto font-semibold">{i.titulo}</h2>
              <Badge>{RESP_TXT[i.responsavel as Resp] ?? i.responsavel}</Badge>
              <Badge tone={i.status === "feita" ? "bg-emerald-950/50 text-emerald-300 ring-emerald-900" : undefined}>{i.status === "feita" ? `feito em ${d(i.concluida_em)}` : `aberto · prazo ${dia(i.prazo)}`}</Badge>
              {rev && <Badge tone={rev.tone}>{rev.ic} {rev.t}</Badge>}
            </div>
            <p className="mb-2 text-xs text-ink-muted">Criada em {d(i.criado_em)} · checklist {i.checklist.feitos}/{i.checklist.total} · {i.orientacoes.length} envio(s) no WhatsApp · {i.vista_em ? `cliente abriu em ${d(i.vista_em)}` : "sem registro de abertura pelo cliente"}</p>
            <p className="mb-2 break-all font-mono text-[10px] text-ink-soft">Conteúdo atual (SHA-256): {i.hash_conteudo}</p>
            <HistoricoProvas registros={i.trilha} />
          </article>); })}
        {!itens.length && <p className="text-sm text-ink-muted">Nenhuma tarefa neste contrato.</p>}
      </div>
    </div>
  );
}
