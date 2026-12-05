/** Carteira do consultor (painel do "personal" no MFIT): clientes ativos, aderência, próximas sessões e atrasados. */
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { AZUL, LARANJA, diaDe, hora } from "@/lib/agenda";
import { dayMonth } from "@/lib/format";
import { Badge, Card, Spinner } from "@/components/ui";
import { cn } from "@/lib/cn";

interface Dados {
  contratos: { id: string; cliente_id: string; tipo: string; fim: string; reunioes_por_mes: number; reunioes_mes: number; tarefas_feitas: number; tarefas_total: number; tarefas_atrasadas: number; cliente_nome: string; cliente_empresa: string | null; proxima_reuniao: string | null; ultima_reuniao: string | null; ultima_nota: number | null; canais: string[] }[];
  proximas: { id: string; titulo: string; inicio: string; tipo: string; confirmacao: string; cliente_empresa: string | null; cliente_nome: string | null; link_sala: string | null }[];
  atrasadas: { id: string; titulo: string; prazo: string; responsavel: string; contrato_id: string; cliente_empresa: string | null; cliente_nome: string }[];
  aderencia: number | null; resumo: { clientes: number; com_reuniao_no_mes: number; atrasadas: number; proximas: number };
}

export function Carteira({ especialistaId }: { especialistaId: string }) {
  const q = useQuery({ queryKey: ["carteira", especialistaId], queryFn: () => api.get<Dados>(`/api/especialistas/${especialistaId}/carteira`) });
  if (q.error) return null;
  if (!q.data) return <Spinner />;
  const { contratos, proximas, atrasadas, aderencia, resumo } = q.data;
  return (
    <section className="mb-6 space-y-4">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <N label="Clientes ativos" valor={String(resumo.clientes)} sub="contratos ativos na carteira" />
        <N label="Aderência" valor={aderencia == null ? "—" : `${aderencia}%`} sub={`${resumo.com_reuniao_no_mes} de ${resumo.clientes} com reunião no mês`} cor={aderencia == null ? undefined : aderencia >= 80 ? "#047857" : aderencia >= 50 ? "#b45309" : "#dd3c20"} />
        <N label="Próximas sessões" valor={String(resumo.proximas)} sub={proximas[0] ? `${dayMonth(diaDe(proximas[0].inicio))} ${hora(proximas[0].inicio)} · ${proximas[0].cliente_empresa ?? proximas[0].cliente_nome ?? proximas[0].titulo.replace(/^\[Place2u\]\s*/, "")}` : "nada marcado"} />
        <N label="Tarefas atrasadas" valor={String(resumo.atrasadas)} sub="prazo vencido, ainda abertas" cor={resumo.atrasadas ? "#dd3c20" : "#047857"} />
      </div>
      <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
        <Card className="p-5">
          <h2 className="mb-3 font-semibold">Clientes</h2>
          {contratos.length === 0 ? <p className="text-sm text-ink-muted">Nenhum contrato ativo.</p> : (
            <ul className="divide-y divide-line">
              {contratos.map((k) => { const pct = k.tarefas_total ? Math.round((100 * k.tarefas_feitas) / k.tarefas_total) : null; const semReuniao = k.reunioes_por_mes > 0 && k.reunioes_mes === 0; return (
                <li key={k.id} className="flex flex-wrap items-center gap-3 py-2.5 text-sm">
                  <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: k.tipo === "assessoria" ? LARANJA : AZUL }} />
                  <Link to={`/clientes/${k.cliente_id}`} className="min-w-0 flex-1 truncate font-semibold hover:underline">{k.cliente_empresa ?? k.cliente_nome}</Link>
                  <span className={cn("text-xs", semReuniao ? "font-semibold text-coral-700" : "text-ink-muted")}>{k.reunioes_mes}/{k.reunioes_por_mes} no mês</span>
                  {pct != null && <span className="flex items-center gap-1.5 text-xs text-ink-muted"><span className="h-1.5 w-16 overflow-hidden rounded-full bg-canvas"><span className="block h-full rounded-full bg-emerald-500" style={{ width: `${pct}%` }} /></span>{pct}%</span>}
                  {k.tarefas_atrasadas > 0 && <Badge tone="bg-coral-950 text-coral-700 ring-coral-900">{k.tarefas_atrasadas} atrasada(s)</Badge>}
                  {k.ultima_nota != null && <Badge>nota {k.ultima_nota}</Badge>}
                  <span className="text-xs text-ink-soft">{k.proxima_reuniao ? `próx. ${dayMonth(diaDe(k.proxima_reuniao))}` : "sem próxima"}</span>
                </li>); })}
            </ul>
          )}
        </Card>
        <div className="space-y-4">
          <Card className="p-5">
            <h2 className="mb-2 font-semibold">Próximas sessões</h2>
            {proximas.length === 0 ? <p className="text-sm text-ink-muted">Nada marcado.</p> : <ul className="space-y-1.5 text-sm">{proximas.slice(0, 8).map((r) => <li key={r.id} className="flex items-center gap-2"><span className="w-24 shrink-0 tabular-nums text-ink-muted">{dayMonth(diaDe(r.inicio))} {hora(r.inicio)}</span><span className="min-w-0 flex-1 truncate">{r.cliente_empresa ?? r.cliente_nome ?? r.titulo.replace(/^\[Place2u\]\s*/, "")}</span>{r.confirmacao === "pendente" && r.tipo === "reuniao_cliente" && <span className="h-2 w-2 rounded-full bg-amber-400" title="cliente não confirmou" />}</li>)}</ul>}
          </Card>
          <Card className="p-5">
            <h2 className="mb-2 font-semibold">Atrasados</h2>
            {atrasadas.length === 0 ? <p className="text-sm text-emerald-300">Nada atrasado.</p> : <ul className="space-y-1.5 text-sm">{atrasadas.slice(0, 8).map((t) => <li key={t.id} className="flex items-center gap-2"><span className="w-12 shrink-0 text-coral-700">{dayMonth(t.prazo)}</span><span className="min-w-0 flex-1 truncate">{t.titulo}</span><span className="truncate text-xs text-ink-muted">{t.cliente_empresa ?? t.cliente_nome}</span></li>)}</ul>}
          </Card>
        </div>
      </div>
    </section>
  );
}
function N({ label, valor, sub, cor }: { label: string; valor: string; sub?: string; cor?: string }) {
  return <div className="card p-4"><p className="text-[11px] font-semibold uppercase tracking-wide text-ink-soft">{label}</p><p className="mt-1 text-2xl font-bold tabular-nums" style={cor ? { color: cor } : undefined}>{valor}</p>{sub && <p className="mt-1 truncate text-xs text-ink-muted">{sub}</p>}</div>;
}
