/**
 * Minha carteira: os sellers da pessoa (última e próxima reunião, lições em aberto) e todas as lições de casa numa
 * lista só, para concluir sem abrir cliente por cliente. Quem precisa de atenção aparece primeiro.
 */
import { useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, ChevronRight } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { useMe } from "@/lib/session";
import { CANAIS, CANAL_TONE, diaDe, hora, type Canal } from "@/lib/agenda";
import { dayMonth, todayISO } from "@/lib/format";
import { Badge, Button, Input, LoadError, Spinner, Tabs } from "@/components/ui";
import { cn } from "@/lib/cn";

interface Contrato { id: string; cliente_id: string; cliente_nome: string; cliente_empresa: string | null; canais: string[] | null; reunioes_por_mes: number; reunioes_mes: number; tarefas_feitas: number; tarefas_total: number; tarefas_atrasadas: number; proxima_reuniao: string | null; ultima_reuniao: string | null }
interface Licao { id: string; titulo: string; prazo: string | null; responsavel: string; especialista_id: string; cliente_empresa: string | null; cliente_nome: string }
const nome = (x: { cliente_empresa: string | null; cliente_nome: string }) => x.cliente_empresa || x.cliente_nome;
const semAcento = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const QUEM: Record<string, string> = { cliente: "com o seller", especialista: "com você", equipe: "com a equipe", sistema: "automática" };

export default function CarteiraPage() {
  const eu = useMe().data;
  const id = eu?.especialistaId;
  const qc = useQueryClient();
  const [sp, setSp] = useSearchParams();
  const aba = sp.get("aba") === "licoes" ? "licoes" : "sellers";
  const [busca, setBusca] = useState("");
  const hoje = todayISO();
  const q = useQuery({ queryKey: ["carteira", id], enabled: !!id, queryFn: () => api.get<{ contratos: Contrato[] }>(`/api/especialistas/${id}/carteira`) });
  const l = useQuery({ queryKey: ["licoes-abertas", id], enabled: !!id, queryFn: () => api.get<{ items: Licao[] }>("/api/tarefas?status=aberta") });
  const concluir = useMutation({
    mutationFn: (t: string) => api.patch(`/api/tarefas/${t}`, { status: "feita" }),
    onSuccess: () => { toast.success("Concluída."); for (const k of ["licoes-abertas", "carteira", "agenda-minha"]) qc.invalidateQueries({ queryKey: [k] }); },
    onError: (e) => toast.error((e as Error).message),
  });
  const casa = (s: string) => semAcento(s).includes(semAcento(busca.trim()));
  // gestão recebe as tarefas de todos: aqui entram só as da própria carteira
  const licoes = useMemo(() => (l.data?.items ?? []).filter((t) => t.especialista_id === id), [l.data, id]);
  const peso = (k: Contrato) => (k.tarefas_atrasadas ? 0 : !k.proxima_reuniao ? 1 : 2);
  const sellers = [...(q.data?.contratos ?? [])].sort((a, b) => peso(a) - peso(b) || nome(a).localeCompare(nome(b)));

  if (eu && !id) return <div className="page py-16 text-center text-ink-muted">Seu login não está ligado a uma pessoa da agenda. Peça à diretoria para ligar em Parceiros.</div>;
  const erro = aba === "sellers" ? q.error : l.error;
  return (
    <div className="mx-auto max-w-5xl space-y-6 px-4 py-6 sm:px-6">
      <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">Sua <span className="text-brand-700">carteira</span></h1>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Tabs<"sellers" | "licoes"> value={aba} onChange={(v) => setSp(v === "licoes" ? { aba: v } : {}, { replace: true })} items={[{ value: "sellers", label: "Sellers", count: q.data?.contratos.length }, { value: "licoes", label: "Lições e tarefas", count: l.data ? licoes.length : undefined }]} />
        <Input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder={aba === "sellers" ? "Buscar seller" : "Buscar tarefa ou seller"} aria-label="Buscar" className="h-10 w-full sm:w-64" />
      </div>
      {erro ? <LoadError error={erro} retry={() => (aba === "sellers" ? q : l).refetch()} /> : !(aba === "sellers" ? q.data : l.data) ? <div className="flex h-40 items-center justify-center"><Spinner className="h-7 w-7" /></div> : aba === "sellers" ? (
        <ul className="space-y-2">
          {sellers.filter((k) => casa(`${k.cliente_empresa ?? ""} ${k.cliente_nome}`)).map((k) => {
            const abertas = k.tarefas_total - k.tarefas_feitas;
            return (
              <li key={k.id}>
                <Link to={`/clientes/${k.cliente_id}`} className={cn("flex flex-wrap items-center gap-x-4 gap-y-2 rounded-2xl border border-line bg-surface px-5 py-4 shadow-card transition hover:border-ink-soft", k.tarefas_atrasadas > 0 && "border-coral-500/40 bg-coral-50")}>
                  <span className="min-w-0 flex-1 basis-60">
                    <span className="block truncate text-base font-semibold">{nome(k)}</span>
                    <span className="block text-sm text-ink-muted">{k.ultima_reuniao ? `Última reunião: ${dayMonth(diaDe(k.ultima_reuniao))}` : "Nenhuma reunião ainda"} · {abertas} {abertas === 1 ? "tarefa" : "tarefas"} em aberto</span>
                  </span>
                  {(k.canais ?? []).map((c) => <Badge key={c} tone={CANAL_TONE[c as Canal]}>{CANAIS.find((x) => x.value === c)?.label ?? c}</Badge>)}
                  {k.tarefas_atrasadas > 0 && <span className="text-sm font-semibold text-coral-700">{k.tarefas_atrasadas} atrasada{k.tarefas_atrasadas > 1 ? "s" : ""}</span>}
                  <span className={cn("text-sm", k.proxima_reuniao ? "text-ink-muted" : "font-semibold text-coral-700")}>{k.proxima_reuniao ? `Próxima: ${dayMonth(diaDe(k.proxima_reuniao))} ${hora(k.proxima_reuniao)}` : "Sem próxima reunião"}</span>
                  <ChevronRight className="h-4 w-4 shrink-0 text-ink-soft" />
                </Link>
              </li>
            );
          })}
          {!sellers.length && <li className="py-10 text-center text-ink-muted">Nenhum contrato ativo na sua carteira.</li>}
        </ul>
      ) : (
        <ul className="space-y-2">
          {licoes.filter((t) => casa(`${t.titulo} ${t.cliente_empresa ?? ""} ${t.cliente_nome}`)).map((t) => {
            const atrasada = !!t.prazo && t.prazo.slice(0, 10) < hoje;
            return (
              <li key={t.id} className={cn("flex flex-wrap items-center gap-3 rounded-2xl border border-line bg-surface px-5 py-3 shadow-card", atrasada && "border-coral-500/40 bg-coral-50")}>
                <Link to={`/tarefas/${t.id}`} className="min-w-0 flex-1 basis-60 hover:underline"><span className="block truncate font-semibold">{t.titulo}</span><span className="block truncate text-sm text-ink-muted">{nome(t)} · {QUEM[t.responsavel] ?? t.responsavel}</span></Link>
                <span className={cn("text-sm text-ink-muted", atrasada && "font-semibold text-coral-700")}>{t.prazo ? `${atrasada ? "Venceu" : "Até"} ${dayMonth(t.prazo.slice(0, 10))}` : "Sem prazo"}</span>
                <Button size="sm" variant="outline" disabled={concluir.isPending} onClick={() => concluir.mutate(t.id)}><Check className="h-4 w-4" />Concluir</Button>
              </li>
            );
          })}
          {!licoes.length && <li className="py-10 text-center text-ink-muted">Nada em aberto na sua carteira.</li>}
        </ul>
      )}
    </div>
  );
}
