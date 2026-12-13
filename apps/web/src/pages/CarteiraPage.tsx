/**
 * Minha carteira: os sellers da pessoa (última e próxima reunião, lições em aberto) e todas as lições de casa numa
 * lista só, para concluir sem abrir cliente por cliente. Quem precisa de atenção aparece primeiro.
 */
import { useMemo } from "react";
import { useSearchParams, Link } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { cobranca as C, prazoContrato } from "@place2u/domain";
import { api } from "@/lib/api";
import { useMe } from "@/lib/session";
import { CANAIS, diaDe, hora } from "@/lib/agenda";
import { dayMonth, todayISO } from "@/lib/format";
import { Tabela } from "@/components/Tabela";
import { Button, PageHeader, Tabs } from "@/components/ui";
import { MeuProgresso } from "@/components/jogo/Progresso";

interface Contrato { id: string; cliente_id: string; cliente_nome: string; cliente_empresa: string | null; canais: string[] | null; reunioes_por_mes: number; reunioes_mes: number; tarefas_feitas: number; tarefas_total: number; tarefas_atrasadas: number; proxima_reuniao: string | null; ultima_reuniao: string | null; inicio: string; fim: string; aulas_vistas: number; pagamento: C.SituacaoCliente | null }
interface Licao { id: string; titulo: string; prazo: string | null; responsavel: string; especialista_id: string; cliente_empresa: string | null; cliente_nome: string }
const nome = (x: { cliente_empresa: string | null; cliente_nome: string }) => x.cliente_empresa || x.cliente_nome;
const canal = (c: string) => CANAIS.find((x) => x.value === c)?.label ?? c;
const QUEM: Record<string, string> = { cliente: "com o seller", especialista: "com você", equipe: "com a equipe", sistema: "automática" };

/** quanto falta do contrato e quanto já passou */
function Prazo({ k, hoje }: { k: Contrato; hoje: string }) {
  const p = prazoContrato(k.inicio, k.fim, hoje);
  return (
    <span className="block w-28" title={`Termina em ${dayMonth(k.fim.slice(0, 10))}. ${p.pct}% do prazo já passou.`}>
      <span className={p.faltam <= 30 ? "font-semibold text-coral-700" : undefined}>{p.faltam < 0 ? "venceu" : p.faltam === 0 ? "termina hoje" : `${p.faltam} dia${p.faltam > 1 ? "s" : ""}`}</span>
      <span aria-hidden className="mt-1 block h-1 overflow-hidden rounded-full bg-ink/10"><span className="block h-full rounded-full bg-ink-soft" style={{ width: `${p.pct}%` }} /></span>
    </span>
  );
}

export default function CarteiraPage() {
  const eu = useMe().data;
  const id = eu?.especialistaId;
  const qc = useQueryClient();
  const [sp, setSp] = useSearchParams();
  const aba = sp.get("aba") === "licoes" ? "licoes" : sp.get("aba") === "progresso" ? "progresso" : "sellers";
  const hoje = todayISO();
  const q = useQuery({ queryKey: ["carteira", id], enabled: !!id, queryFn: () => api.get<{ contratos: Contrato[] }>(`/api/especialistas/${id}/carteira`) });
  const l = useQuery({ queryKey: ["licoes-abertas", id], enabled: !!id, queryFn: () => api.get<{ items: Licao[] }>("/api/tarefas?status=aberta") });
  const concluir = useMutation({
    mutationFn: (t: string) => api.patch(`/api/tarefas/${t}`, { status: "feita" }),
    onSuccess: () => { toast.success("Concluída."); for (const k of ["licoes-abertas", "carteira", "agenda-minha"]) qc.invalidateQueries({ queryKey: [k] }); },
    onError: (e) => toast.error((e as Error).message),
  });
  // gestão recebe as tarefas de todos: aqui entram só as da própria carteira
  const licoes = useMemo(() => (l.data?.items ?? []).filter((t) => t.especialista_id === id), [l.data, id]);
  const peso = (k: Contrato) => (k.tarefas_atrasadas ? 0 : !k.proxima_reuniao ? 1 : 2);
  const sellers = [...(q.data?.contratos ?? [])].sort((a, b) => peso(a) - peso(b) || nome(a).localeCompare(nome(b)));

  if (eu && !id) return <div className="page py-16 text-center text-ink-muted">Seu login não está ligado a uma pessoa da agenda. Peça à diretoria para ligar em Parceiros.</div>;
  return (
    <div className="page py-6">
      <PageHeader title="Minha carteira" />
      <div className="mb-3"><Tabs<"sellers" | "progresso" | "licoes"> value={aba} onChange={(v) => setSp(v !== "sellers" ? { aba: v } : {}, { replace: true })} items={[{ value: "sellers", label: "Sellers", count: q.data?.contratos.length }, { value: "progresso", label: "Progresso" }, { value: "licoes", label: "Lições e tarefas", count: l.data ? licoes.length : undefined }]} /></div>
      {aba === "progresso" ? <MeuProgresso /> : aba === "sellers" ? (
        <Tabela key="sellers" nome="Sellers da carteira" itens={q.data && sellers} chave={(k) => k.id} texto={(k) => `${k.cliente_empresa ?? ""} ${k.cliente_nome} ${(k.canais ?? []).map(canal).join(" ")}`} placeholder="Buscar seller" link={(k) => `/clientes/${k.cliente_id}`} erro={q.error} tentar={() => q.refetch()} vazio="Nenhum contrato ativo na sua carteira."
          colunas={[
            { t: "Seller", v: nome, ord: nome },
            { t: "Canal", v: (k) => (k.canais ?? []).map(canal).join(", ") || "—", ord: (k) => (k.canais ?? []).join(), a: "md" },
            { t: "Última reunião", v: (k) => k.ultima_reuniao ? dayMonth(diaDe(k.ultima_reuniao)) : "nenhuma", ord: (k) => k.ultima_reuniao, a: "sm" },
            { t: "Próxima", v: (k) => k.proxima_reuniao ? `${dayMonth(diaDe(k.proxima_reuniao))} ${hora(k.proxima_reuniao)}` : <span className="font-semibold text-coral-700">marcar</span>, ord: (k) => k.proxima_reuniao },
            { t: "Tarefas", v: (k) => <>{k.tarefas_total - k.tarefas_feitas || "—"}{k.tarefas_atrasadas > 0 && <span className="ml-1.5 font-semibold text-coral-700">{k.tarefas_atrasadas} atrasada{k.tarefas_atrasadas > 1 ? "s" : ""}</span>}</>, ord: (k) => k.tarefas_total - k.tarefas_feitas, direita: true },
            { t: "Feitas", v: (k) => k.tarefas_total ? `${k.tarefas_feitas} de ${k.tarefas_total}` : "—", ord: (k) => k.tarefas_feitas, a: "lg", direita: true },
            { t: "Aulas vistas", v: (k) => k.aulas_vistas || "—", ord: (k) => k.aulas_vistas, a: "lg", direita: true },
            { t: "Contrato", v: (k) => <Prazo k={k} hoje={hoje} />, ord: (k) => k.fim, a: "sm" },
            { t: "Situação", v: (k) => k.pagamento ? <span className={k.pagamento === "suspenso" ? "font-semibold text-coral-700" : k.pagamento === "pendente" ? "font-semibold text-amber-300" : undefined}>{C.SITUACAO_CLIENTE_TXT[k.pagamento]}</span> : "—", ord: (k) => k.pagamento && ["suspenso", "pendente", "ativo"].indexOf(k.pagamento), a: "sm" },
          ]}
          acoes={(k) => <Link to={`/clientes/${k.cliente_id}?aba=plano`} className="inline-flex h-9 items-center rounded-full border border-line px-4 text-sm font-semibold hover:bg-canvas">Plano</Link>} />
      ) : (
        <Tabela key="licoes" nome="Lições e tarefas" itens={l.data && licoes} chave={(t) => t.id} texto={(t) => `${t.titulo} ${t.cliente_empresa ?? ""} ${t.cliente_nome}`} placeholder="Buscar tarefa ou seller" link={(t) => `/tarefas/${t.id}`} erro={l.error} tentar={() => l.refetch()} vazio="Nada em aberto na sua carteira."
          colunas={[
            { t: "Tarefa", v: (t) => t.titulo, ord: (t) => t.titulo },
            { t: "Seller", v: nome, ord: nome, a: "sm" },
            { t: "Com quem", v: (t) => QUEM[t.responsavel] ?? t.responsavel, ord: (t) => t.responsavel, a: "lg" },
            { t: "Prazo", v: (t) => { const d = t.prazo?.slice(0, 10); return d ? <span className={d < hoje ? "font-semibold text-coral-700" : undefined}>{dayMonth(d)}</span> : "—"; }, ord: (t) => t.prazo },
          ]}
          acoes={(t) => <Button size="sm" variant="outline" disabled={concluir.isPending} onClick={() => concluir.mutate(t.id)}>Concluir</Button>} />
      )}
    </div>
  );
}
