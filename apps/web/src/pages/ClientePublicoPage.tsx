/**
 * Página do cliente (/c/:token, sem senha): "Olá, {cliente}. Você tem {n} de {cota} reuniões em {mês}." → escolhe um horário
 * livre do seu especialista → confirma → recebe o convite do Google com Meet. Abaixo: próximas reuniões (remarcar até 24 h
 * antes), planos de ação aprovados e as tarefas dele.
 */
import { useState } from "react";
import { useParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { CheckCircle2, Video } from "lucide-react";
import { api } from "@/lib/api";
import { diaDe, hora } from "@/lib/agenda";
import { MESES_LONGOS, fullDate, dayMonth, cap } from "@/lib/format";
import { Badge, Button, Dialog, LoadError, Spinner } from "@/components/ui";
import { EscolherHorario } from "@/components/EscolherHorario";
import { cn } from "@/lib/cn";
import { Evolucao, type Diag } from "@/components/Diagnostico";
import { Logo } from "@/components/Logo";

interface Dados {
  cliente: { nome: string; empresa: string | null; email: string | null };
  contrato: { id: string; tipo: string; inicio: string; fim: string; reunioes_por_mes: number; duracao_min: number; especialista: { nome: string; cor: string } } | null;
  mes: string; usadas_no_mes: number; hoje: string;
  reunioes: { id: string; titulo: string; inicio: string; fim: string; meet_link: string | null; link_sala: string | null; drive_link: string | null; status: string; confirmacao: "pendente" | "confirmado" | "recusado"; pode_remarcar: boolean }[];
  planos: { id: string; resumo: string; decisoes: string[]; proximos_passos: { titulo: string; responsavel: string; prazo_dias?: number }[]; aprovado_em: string; reuniao_em: string }[];
  tarefas: { id: string; titulo: string; descricao: string | null; responsavel: "especialista" | "cliente"; prazo: string | null; status: string }[];
  diagnosticos: Diag[]; progresso: number | null;
}

export default function ClientePublicoPage() {
  const { token = "" } = useParams();
  const qc = useQueryClient();
  const base = `/api/public/c/${token}`;
  const q = useQuery({ queryKey: ["cliente-publico", token], queryFn: () => api.get<Dados>(base) });
  const [escolhido, setEscolhido] = useState<string | null>(null);
  const [remarcando, setRemarcando] = useState<string | null>(null);
  const [feito, setFeito] = useState<{ inicio: string; meet_link: string | null; link_sala?: string | null } | null>(null);
  const marcar = useMutation({
    mutationFn: () => (remarcando ? api.post<{ inicio: string; meet_link: string | null; link_sala?: string | null }>(`${base}/remarcar/${remarcando}`, { inicio: escolhido }) : api.post<{ inicio: string; meet_link: string | null; link_sala?: string | null }>(`${base}/marcar`, { inicio: escolhido })),
    onSuccess: (r) => { setFeito({ inicio: r.inicio, meet_link: r.meet_link ?? null, link_sala: r.link_sala ?? null }); setEscolhido(null); setRemarcando(null); qc.invalidateQueries({ queryKey: ["cliente-publico", token] }); qc.invalidateQueries({ queryKey: ["escolher-horario"] }); },
    onError: (e) => toast.error((e as Error).message),
  });
  const confirmar = useMutation({
    mutationFn: (id: string) => api.post(`${base}/confirmar/${id}`),
    onSuccess: () => { toast.success("Presença confirmada. Até lá!"); qc.invalidateQueries({ queryKey: ["cliente-publico", token] }); },
    onError: (e) => toast.error((e as Error).message),
  });
  const cancelar = useMutation({
    mutationFn: (id: string) => api.del(`${base}/reuniao/${id}`),
    onSuccess: () => { toast.success("Reunião cancelada."); qc.invalidateQueries({ queryKey: ["cliente-publico", token] }); qc.invalidateQueries({ queryKey: ["escolher-horario"] }); },
    onError: (e) => toast.error((e as Error).message),
  });
  if (q.error) return <div className="page py-16"><LoadError error={q.error} retry={() => q.refetch()} /></div>;
  if (!q.data) return <div className="flex h-[50vh] items-center justify-center"><Spinner className="h-7 w-7" /></div>;
  const d = q.data, k = d.contrato;
  const restantes = k ? Math.max(0, k.reunioes_por_mes - d.usadas_no_mes) : 0;
  const mesNome = MESES_LONGOS[Number(d.mes.slice(5, 7)) - 1];
  const proximas = d.reunioes.filter((r) => r.status === "marcado" && r.fim >= new Date().toISOString()).sort((a, b) => a.inicio.localeCompare(b.inicio));
  const passadas = d.reunioes.filter((r) => !proximas.includes(r));
  return (
    <div className="min-h-dvh bg-canvas">
      <header className="border-b border-line bg-white"><div className="page flex h-14 items-center"><Logo /></div></header>
      <main className="page space-y-6 py-8">
        <section className="card p-6">
          <h1 className="text-2xl font-bold tracking-tight">Olá, {d.cliente.nome.split(" ")[0]}.</h1>
          {!k ? <p className="mt-2 text-ink-muted">Você não tem um contrato ativo no momento. Fale com a Place2u.</p> : (
            <>
              <p className="mt-1 text-ink-muted">Você tem <b className="text-ink">{d.usadas_no_mes} de {k.reunioes_por_mes}</b> reuniões marcadas em {mesNome} com <b className="text-ink">{k.especialista.nome}</b> ({k.tipo}, até {dayMonth(k.fim)}).</p>
              <p className={cn("mt-1 text-sm", restantes ? "text-emerald-700" : "text-amber-700")}>{restantes ? `Ainda pode marcar ${restantes} neste mês.` : "Cota do mês usada; o próximo mês abre dia 01."}</p>
            </>
          )}
        </section>

        {k && (
          <section className="card p-6">
            <h2 className="text-lg font-semibold tracking-tight">{remarcando ? "Escolha o novo horário" : "Marcar reunião"}</h2>
            <p className="mb-4 text-sm text-ink-muted">Horários livres de {k.especialista.nome} · {k.duracao_min} min · com pelo menos 24 h de antecedência.{remarcando && <button type="button" className="ml-2 underline" onClick={() => { setRemarcando(null); setEscolhido(null); }}>desistir de remarcar</button>}</p>
            <EscolherHorario base={remarcando ? `${base}/slots?ignorar=${remarcando}` : `${base}/slots`} escolhido={escolhido} onEscolher={setEscolhido} />
            {escolhido && (
              <div className="mt-4 flex flex-wrap items-center gap-3 rounded-2xl bg-brand-50 px-4 py-3">
                <span className="text-sm"><b>{cap(fullDate(diaDe(escolhido)))}</b> às <b>{hora(escolhido)}</b></span>
                <Button className="ml-auto" loading={marcar.isPending} onClick={() => marcar.mutate()}>{remarcando ? "Confirmar remarcação" : "Confirmar reunião"}</Button>
              </div>
            )}
          </section>
        )}

        {k && (
          <section className="card p-6">
            <h2 className="text-lg font-semibold tracking-tight">Próximas reuniões</h2>
            {!proximas.length ? <p className="mt-2 text-sm text-ink-muted">Nenhuma reunião marcada.</p> : (
              <ul className="mt-3 divide-y divide-line">
                {proximas.map((r) => (
                  <li key={r.id} className="flex flex-wrap items-center gap-3 py-3">
                    <div className="min-w-0 flex-1"><div className="font-semibold">{cap(fullDate(diaDe(r.inicio)))}</div><div className="text-sm text-ink-muted">{hora(r.inicio)}–{hora(r.fim)}</div></div>
                    {r.confirmacao !== "confirmado" ? <Button size="sm" loading={confirmar.isPending} onClick={() => confirmar.mutate(r.id)}>Confirmar presença</Button> : <Badge tone="bg-emerald-50 text-emerald-800 ring-emerald-200">confirmada</Badge>}
                    {r.link_sala ? <a href={r.link_sala} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 rounded-full bg-brand-700 px-3 py-1.5 text-sm font-semibold text-white"><Video className="h-4 w-4" />Entrar na reunião</a> : r.meet_link ? <a href={r.meet_link} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 rounded-full bg-brand-700 px-3 py-1.5 text-sm font-semibold text-white"><Video className="h-4 w-4" />Meet</a> : <Badge>convite a caminho</Badge>}
                    {r.pode_remarcar && <Button size="sm" variant="outline" onClick={() => { setRemarcando(r.id); setEscolhido(null); window.scrollTo({ top: 0, behavior: "smooth" }); }}>Remarcar</Button>}
                    {r.pode_remarcar && <Button size="sm" variant="ghost" className="text-coral-600" onClick={() => { if (confirm("Cancelar esta reunião?")) cancelar.mutate(r.id); }}>Cancelar</Button>}
                  </li>
                ))}
              </ul>
            )}
            {passadas.length > 0 && <p className="mt-3 text-xs text-ink-soft">{passadas.length} reunião(ões) anterior(es).
              {passadas.filter((r) => r.drive_link).map((r) => <a key={r.id} href={r.drive_link!} target="_blank" rel="noreferrer" className="ml-2 underline">Gravação de {dayMonth(diaDe(r.inicio))}: abrir no Drive</a>)}</p>}
          </section>
        )}

        {k && d.diagnosticos.length > 0 && (
          <section className="card p-6">
            <h2 className="text-lg font-semibold tracking-tight">Evolução da sua conta</h2>
            <p className="mb-3 text-sm text-ink-muted">Os números que {k.especialista.nome.split(" ")[0]} registra a cada reunião.</p>
            <Evolucao itens={d.diagnosticos} />
          </section>
        )}

        {d.planos.length > 0 && (
          <section className="card p-6">
            <h2 className="text-lg font-semibold tracking-tight">Planos de ação</h2>
            <div className="mt-3 space-y-4">
              {d.planos.map((p) => (
                <article key={p.id} className="rounded-2xl border border-line p-4">
                  <p className="text-xs text-ink-muted">Reunião de {dayMonth(diaDe(p.reuniao_em))}</p>
                  <p className="mt-1 font-medium">{p.resumo}</p>
                  {p.decisoes.length > 0 && <ul className="mt-2 list-disc pl-5 text-sm">{p.decisoes.map((x, i) => <li key={i}>{x}</li>)}</ul>}
                </article>
              ))}
            </div>
          </section>
        )}

        {k && d.tarefas.length > 0 && (
          <section className="card p-6">
            <div className="flex flex-wrap items-center gap-3"><h2 className="text-lg font-semibold tracking-tight">Plano de ação</h2>{d.progresso != null && <><span className="text-sm text-ink-muted">{d.progresso}% concluído</span><div className="h-2 w-32 overflow-hidden rounded-full bg-canvas"><div className="h-full rounded-full bg-emerald-500" style={{ width: `${d.progresso}%` }} /></div></>}</div>
            <ul className="mt-3 divide-y divide-line">
              {d.tarefas.map((t) => (
                <li key={t.id} className="flex items-center gap-3 py-2.5 text-sm">
                  <CheckCircle2 className={cn("h-4 w-4 shrink-0", t.status === "feita" ? "text-emerald-600" : "text-ink-soft")} />
                  <span className={cn("flex-1", t.status === "feita" && "line-through text-ink-muted")}>{t.titulo}</span>
                  <Badge>{t.responsavel === "cliente" ? "sua" : k.especialista.nome.split(" ")[0]}</Badge>
                  {t.prazo && <span className="text-xs text-ink-muted">{dayMonth(t.prazo)}</span>}
                </li>
              ))}
            </ul>
          </section>
        )}
      </main>
      <Dialog open={!!feito} onOpenChange={(v) => !v && setFeito(null)} size="sm" title="Reunião confirmada" footer={<Button onClick={() => setFeito(null)}>Fechar</Button>}>
        {feito && (
          <div className="space-y-3 text-sm">
            <p><b>{cap(fullDate(diaDe(feito.inicio)))}</b> às <b>{hora(feito.inicio)}</b>.</p>
            {feito.link_sala && <p>Link da reunião: <a href={feito.link_sala} className="font-semibold text-brand-700 underline">{feito.link_sala}</a></p>}
            {feito.meet_link ? <a href={feito.meet_link} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 rounded-full bg-brand-700 px-4 py-2 font-semibold text-white"><Video className="h-4 w-4" />Link do Meet</a>
              : <p className="text-ink-muted">O convite com o link do Google Meet chega no seu e-mail{d.cliente.email ? ` (${d.cliente.email})` : ""}.</p>}
          </div>
        )}
      </Dialog>
    </div>
  );
}
