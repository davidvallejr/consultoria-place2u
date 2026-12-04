/**
 * Ficha do cliente ("ficha do aluno" do MFIT): contrato e cota do mês, plano de ação com progresso, reuniões com gravação,
 * diagnóstico e evolução por canal. Padrão PageHeader + Card do fork.
 */
import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ArrowLeft, Copy, FileSignature, LineChart, Mail, Phone, Video } from "lucide-react";
import { api } from "@/lib/api";
import { useMe } from "@/lib/session";
import { AZUL, LARANJA, CANAIS, CANAL_TONE, diaDe, hora, type Canal, type Evento } from "@/lib/agenda";
import { dateRange, dayMonth, fullDate, cap, phoneBR } from "@/lib/format";
import { Avatar, Badge, Button, Card, Dialog, Input, LoadError, PageHeader, Select, Spinner, Textarea } from "@/components/ui";
import { temas as T } from "@place2u/domain";
import { DetalheEvento } from "@/components/EventoDialogs";
import { Evolucao, type Diag } from "@/components/Diagnostico";
import { ContratoAssinatura } from "@/components/ContratoAssinatura";
import { PlanoAcao, TarefaDialog, type Tarefa } from "@/components/PlanoAcao";
import { AplicarTreinoDialog, type Treino } from "@/pages/TreinosPage";
import { Dumbbell } from "lucide-react";

interface Ficha {
  cliente: { id: string; nome: string; empresa: string | null; email: string | null; telefone: string | null; link: string; notion_url?: string | null; nivel: T.Nivel | null; onde_paramos: string | null; temas_feitos: Record<string, string> };
  contratos: { id: string; tipo: "consultoria" | "assessoria"; inicio: string; fim: string; status: string; reunioes_por_mes: number; duracao_min: number; canais: string[]; especialista_id: string; especialista_nome: string; especialista_cor: string; especialista_foto: string | null; tarefas_feitas: number; tarefas_total: number; tarefas_atrasadas: number; reunioes_mes: number }[];
  reunioes: { id: string; contrato_id: string; titulo: string; inicio: string; fim: string; status: string; confirmacao: string; tipo: string; meet_link: string | null; link_sala: string | null; gravacao_status: string | null; arquivo_url: string | null; drive_link: string | null; plano_id: string | null; plano_aprovado_em: string | null; termometro: { nota: number; leitura: string } | null }[];
  tarefas: (Tarefa & { contrato_id: string })[];
  diagnosticos: Diag[];
}
const STATUS: Record<string, string> = { ativo: "bg-emerald-50 text-emerald-800 ring-emerald-200", pendente: "bg-amber-50 text-amber-800 ring-amber-200", pausado: "bg-slate-100 text-slate-700 ring-slate-200", encerrado: "bg-slate-100 text-slate-500 ring-slate-200", cancelado: "bg-coral-50 text-coral-700 ring-coral-100" };

export default function ClientePage() {
  const { id = "" } = useParams();
  const me = useMe();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["ficha-cliente", id], queryFn: () => api.get<Ficha>(`/api/clientes/${id}/ficha`) });
  const [aberto, setAberto] = useState<Evento | null>(null);
  const [tarefaAberta, setTarefaAberta] = useState<string | null>(null);
  const [escolherTreino, setEscolherTreino] = useState(false);
  const [treinoAplicar, setTreinoAplicar] = useState<Treino | null>(null);
  const [buscaTreino, setBuscaTreino] = useState("");
  const treinos = useQuery({ queryKey: ["treinos"], enabled: escolherTreino, queryFn: () => api.get<{ items: Treino[] }>("/api/treinos") });
  const [onde, setOnde] = useState<string | null>(null);
  const mfit = useMutation({ mutationFn: (b: { nivel?: T.Nivel | null; onde_paramos?: string | null }) => api.patch(`/api/clientes/${id}/mfit`, b), onSuccess: () => { toast.success("Salvo."); qc.invalidateQueries({ queryKey: ["ficha-cliente", id] }); }, onError: (e) => toast.error((e as Error).message) });
  if (q.error) return <div className="page py-6"><LoadError error={q.error} retry={() => q.refetch()} /></div>;
  if (!q.data) return <div className="flex h-[40vh] items-center justify-center"><Spinner className="h-7 w-7" /></div>;
  const { cliente: cl, contratos, reunioes, tarefas, diagnosticos } = q.data;
  const ativo = contratos.find((k) => k.status === "ativo") ?? contratos[0];
  const agora = new Date().toISOString();
  const proximas = reunioes.filter((r) => r.status === "marcado" && r.fim >= agora).sort((a, b) => a.inicio.localeCompare(b.inicio));
  const passadas = reunioes.filter((r) => !proximas.includes(r));
  const feitas = tarefas.filter((t) => t.status === "feita").length, progresso = tarefas.length ? Math.round((100 * feitas) / tarefas.length) : null;
  const ultimo = [...diagnosticos].reverse()[0];
  const abrir = (r: Ficha["reunioes"][number]) => setAberto({ id: r.id, especialista_id: ativo?.especialista_id ?? "", tipo: r.tipo, titulo: r.titulo, inicio: r.inicio, fim: r.fim, contrato_id: r.contrato_id, cliente_id: cl.id, cliente_nome: cl.nome, cliente_empresa: cl.empresa, meet_link: r.meet_link, sala: null, origem: "sistema", status: r.status, confirmacao: r.confirmacao, contrato_tipo: ativo?.tipo ?? null } as unknown as Evento);
  return (
    <div className="page py-6">
      <Link to="/clientes" className="mb-3 inline-flex items-center gap-1.5 text-sm font-medium text-ink-muted hover:text-ink"><ArrowLeft className="h-4 w-4" />Clientes</Link>
      <PageHeader
        title={<span className="flex items-center gap-3"><Avatar name={cl.empresa || cl.nome} className="h-12 w-12 text-base" />{cl.empresa || cl.nome}</span>}
        subtitle={<span className="flex flex-wrap items-center gap-x-3 gap-y-1">{cl.empresa && <span>{cl.nome}</span>}{cl.telefone && <span className="inline-flex items-center gap-1"><Phone className="h-3.5 w-3.5" />{phoneBR(cl.telefone)}</span>}{cl.email && <span className="inline-flex items-center gap-1"><Mail className="h-3.5 w-3.5" />{cl.email}</span>}{ativo?.canais?.map((c) => <Badge key={c} tone={CANAL_TONE[c as Canal]}>{CANAIS.find((x) => x.value === c)?.label ?? c}</Badge>)}</span>}
        actions={<Button variant="outline" onClick={() => navigator.clipboard.writeText(cl.link).then(() => toast.success("Link copiado."))}><Copy className="h-4 w-4" />Link do cliente</Button>} />

      {/* resumo em números, como os cards do MFIT */}
      <div className="mb-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Numero label="Reuniões no mês" valor={ativo ? `${ativo.reunioes_mes} / ${ativo.reunioes_por_mes}` : "—"} sub={ativo ? `${ativo.tipo} · até ${dayMonth(ativo.fim)}` : "sem contrato ativo"} cor={ativo?.tipo === "assessoria" ? LARANJA : AZUL} />
        <Numero label="Plano de ação" valor={progresso == null ? "—" : `${progresso}%`} sub={`${feitas} de ${tarefas.length} tarefas feitas`} barra={progresso ?? 0} />
        <Numero label="Atrasadas" valor={String(ativo?.tarefas_atrasadas ?? 0)} sub="tarefas com prazo vencido" cor={(ativo?.tarefas_atrasadas ?? 0) > 0 ? "#dd3c20" : "#047857"} />
        <Numero label="Última nota" valor={ultimo?.nota != null ? `${ultimo.nota}/10` : "—"} sub={ultimo ? `${CANAIS.find((x) => x.value === ultimo.canal)?.label ?? ultimo.canal} · ${dayMonth(ultimo.registrado_em)}` : "sem diagnóstico"} />
      </div>

      <div className="grid gap-4 lg:grid-cols-[1fr_340px]">
        <div className="space-y-4">
          <Card className="border-amber-200 bg-amber-50/50 p-5">
            <div className="mb-2 flex flex-wrap items-center gap-2"><h2 className="font-semibold">📍 Onde paramos</h2><span className="text-xs text-ink-muted">o fio da meada da consultoria</span>
              <Select value={cl.nivel ?? ""} onChange={(e) => mfit.mutate({ nivel: (e.target.value || null) as T.Nivel | null })} className="ml-auto h-8 w-auto py-0 text-xs"><option value="">Nível do cliente?</option>{T.NIVEIS.map((n) => <option key={n} value={n}>{T.NIVEL_TXT[n]}</option>)}</Select></div>
            <Textarea value={onde ?? cl.onde_paramos ?? ""} onChange={(e) => setOnde(e.target.value)} onBlur={() => { if (onde != null && onde !== (cl.onde_paramos ?? "")) mfit.mutate({ onde_paramos: onde }); }} placeholder="Em que ponto da consultoria o cliente está. Atualizado sozinho quando um plano é aprovado." className="min-h-[56px] bg-white text-sm" />
            {Object.keys(cl.temas_feitos ?? {}).length > 0 && <p className="mt-2 text-xs text-ink-muted">🏷 {Object.keys(cl.temas_feitos).length} tema(s) já abordados: {Object.keys(cl.temas_feitos).slice(0, 8).map((k) => T.temaPorId(k)?.titulo ?? k).join(" · ")}{Object.keys(cl.temas_feitos).length > 8 ? " …" : ""}</p>}
            <p className="mt-1 text-xs text-ink-muted">💡 Próximos temas pelo nível: {T.sugerirTemas(cl.nivel, ativo?.canais ?? [], cl.temas_feitos ?? {}, 3).map((t) => t.titulo).join(" · ") || "—"}</p>
          </Card>
          <Card className="p-5">
            <h2 className="mb-3 flex items-center gap-2 font-semibold"><LineChart className="h-[18px] w-[18px] text-ink-muted" />Evolução da conta</h2>
            <Evolucao itens={diagnosticos} />
            {diagnosticos.length > 0 && <p className="mt-2 text-xs text-ink-muted">O diagnóstico é registrado pelo consultor no painel da reunião (Depois da reunião → Diagnóstico da conta).</p>}
          </Card>
          <Card className="p-5">
            <h2 className="mb-3 flex items-center gap-2 font-semibold"><Video className="h-[18px] w-[18px] text-ink-muted" />Reuniões <span className="text-ink-soft">{reunioes.length}</span></h2>
            {reunioes.length === 0 ? <p className="text-sm text-ink-muted">Nenhuma reunião ainda. O cliente marca pelo link dele ou a equipe marca na Agenda.</p> : (
              <ul className="divide-y divide-line">
                {[...proximas, ...passadas].map((r) => (
                  <li key={r.id} className="flex flex-wrap items-center gap-3 py-2.5 text-sm">
                    <span className="w-28 shrink-0"><b>{dayMonth(diaDe(r.inicio))}</b> <span className="text-ink-muted">{hora(r.inicio)}</span></span>
                    <button type="button" onClick={() => abrir(r)} className="min-w-0 flex-1 truncate text-left hover:underline">{r.titulo.replace(/^\[Place2u\]\s*/, "")}</button>
                    {r.status === "marcado" && r.fim >= agora && <Badge tone={r.confirmacao === "confirmado" ? "bg-emerald-50 text-emerald-800 ring-emerald-200" : "bg-amber-50 text-amber-800 ring-amber-200"}>{r.confirmacao === "confirmado" ? "confirmada" : "aguardando confirmação"}</Badge>}
                    {r.status === "realizado" && <Badge tone="bg-emerald-50 text-emerald-800 ring-emerald-200">realizada</Badge>}
                    {r.status === "faltou" && <Badge tone="bg-coral-50 text-coral-700 ring-coral-100">faltou</Badge>}
                    {r.termometro && <Badge tone={r.termometro.leitura === "vendendo" ? "bg-emerald-50 text-emerald-800 ring-emerald-200" : r.termometro.leitura === "perdendo" ? "bg-coral-50 text-coral-700 ring-coral-100" : undefined}>{r.termometro.leitura} {r.termometro.nota}</Badge>}
                    {r.plano_aprovado_em && <Badge>plano aprovado</Badge>}
                    {r.drive_link ? <a href={r.drive_link} target="_blank" rel="noreferrer" className="text-xs font-semibold text-brand-700 hover:underline">Gravação no Drive</a> : r.arquivo_url ? <a href={r.arquivo_url} target="_blank" rel="noreferrer" className="text-xs font-semibold text-brand-700 hover:underline">Gravação</a> : r.gravacao_status ? <span className="text-xs text-ink-soft">{r.gravacao_status}</span> : null}
                  </li>
                ))}
              </ul>
            )}
          </Card>
          <Card className="p-5">
            {me.data?.papel !== "marketing" && contratos.some((k) => k.status === "ativo") && <div className="float-right"><Button size="sm" variant="outline" onClick={() => setEscolherTreino(true)}><Dumbbell className="h-4 w-4" />Treino da biblioteca</Button></div>}
            <PlanoAcao tarefas={tarefas} onAbrir={(t) => setTarefaAberta(t.id)} />
          </Card>
        </div>
        <div className="space-y-4">
          <Card className="p-5">
            <h2 className="mb-3 flex items-center gap-2 font-semibold"><FileSignature className="h-[18px] w-[18px] text-ink-muted" />Contratos</h2>
            {contratos.length === 0 ? <p className="text-sm text-ink-muted">Nenhum contrato. <Link to="/contratos" className="underline">Criar em Contratos</Link>.</p> : contratos.map((k) => (
              <div key={k.id} className="mb-2 rounded-2xl border border-line p-3 text-sm" style={{ boxShadow: `inset 4px 0 0 ${k.tipo === "assessoria" ? LARANJA : AZUL}` }}>
                <div className="flex items-center gap-2"><b className="capitalize">{k.tipo}</b><Badge tone={STATUS[k.status]}>{k.status}</Badge></div>
                <p className="mt-1 text-ink-muted">{dateRange(k.inicio, k.fim)} · {k.reunioes_por_mes} reunião(ões)/mês · {k.duracao_min} min</p>
                <Link to={`/especialistas/${k.especialista_id}`} className="mt-2 flex items-center gap-2 rounded-xl bg-canvas p-2 hover:bg-slate-100"><Avatar name={k.especialista_nome} src={k.especialista_foto} className="h-8 w-8 text-xs" /><span className="min-w-0"><span className="block truncate font-semibold">{k.especialista_nome}</span><span className="block text-xs text-ink-muted">consultor · {k.reunioes_mes}/{k.reunioes_por_mes} no mês</span></span></Link>
                <ContratoAssinatura contratoId={k.id} />
              </div>
            ))}
          </Card>
          <Card className="p-5">
            <h2 className="mb-2 font-semibold">Link do cliente</h2>
            <p className="mb-2 text-xs text-ink-muted">Marcar e remarcar reuniões, ver o plano, a evolução e as gravações. Sem senha.</p>
            <div className="flex flex-wrap gap-2"><Button size="sm" variant="outline" onClick={() => navigator.clipboard.writeText(cl.link).then(() => toast.success("Link copiado."))}><Copy className="h-3.5 w-3.5" />Copiar</Button><a href={cl.link} target="_blank" rel="noreferrer" className="inline-flex h-9 items-center rounded-full border border-line bg-white px-3 text-xs font-medium hover:bg-canvas">Abrir</a></div>
          </Card>
          {ultimo && <Card className="p-5"><h2 className="mb-2 font-semibold">Último diagnóstico</h2><p className="text-xs text-ink-muted">{cap(fullDate(ultimo.registrado_em))} · {CANAIS.find((x) => x.value === ultimo.canal)?.label ?? ultimo.canal}</p>
            <dl className="mt-2 grid grid-cols-2 gap-2 text-sm">{[["Vendas", ultimo.vendas == null ? "—" : `R$ ${Number(ultimo.vendas).toLocaleString("pt-BR")}`], ["Reputação", ultimo.reputacao == null ? "—" : `${ultimo.reputacao}/100`], ["Anúncios", ultimo.anuncios ?? "—"], ["ACOS", ultimo.acos == null ? "—" : `${ultimo.acos}%`]].map(([k, v]) => <div key={String(k)} className="rounded-xl bg-canvas p-2"><dt className="text-[11px] text-ink-muted">{k}</dt><dd className="font-bold">{v as string}</dd></div>)}</dl>
            {ultimo.observacao && <p className="mt-2 text-sm">{ultimo.observacao}</p>}</Card>}
        </div>
      </div>
      <DetalheEvento e={aberto} onClose={() => { setAberto(null); qc.invalidateQueries({ queryKey: ["ficha-cliente", id] }); }} />
      <Dialog open={escolherTreino} onOpenChange={(v) => !v && setEscolherTreino(false)} size="md" title="Treino da biblioteca" description="Escolha um modelo: vira uma tarefa no plano com checklist e passo a passo.">
        <Input value={buscaTreino} onChange={(e) => setBuscaTreino(e.target.value)} placeholder="Buscar…" className="mb-2 h-9" autoFocus />
        <ul className="max-h-[60vh] divide-y divide-line overflow-y-auto">{(treinos.data?.items ?? []).filter((t) => !buscaTreino || `${t.titulo} ${t.frente ?? ""}`.toLowerCase().includes(buscaTreino.toLowerCase())).map((t) => (
          <li key={t.id}><button type="button" onClick={() => { setEscolherTreino(false); setTreinoAplicar(t); }} className="flex w-full items-start gap-3 py-2 text-left hover:bg-canvas"><span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold">{t.titulo}</span><span className="block text-xs text-ink-muted">{t.frente ?? "Geral"} · {t.passos.length} passos · {t.midias.length} mídias</span></span></button></li>))}</ul>
        <Link to="/treinos" className="mt-2 block text-xs underline">Abrir a biblioteca</Link>
      </Dialog>
      <AplicarTreinoDialog treino={treinoAplicar} contratos={contratos.filter((k) => k.status === "ativo").map((k) => ({ id: k.id, label: `${k.tipo} · ${k.especialista_nome.split(" ")[0]}` }))} onClose={() => setTreinoAplicar(null)} onFeito={() => qc.invalidateQueries({ queryKey: ["ficha-cliente", id] })} />
      <TarefaDialog tarefaId={tarefaAberta} onClose={() => { setTarefaAberta(null); qc.invalidateQueries({ queryKey: ["ficha-cliente", id] }); }} podeEditar={me.data?.papel !== "marketing"} />
    </div>
  );
}

function Numero({ label, valor, sub, cor, barra }: { label: string; valor: string; sub?: string; cor?: string; barra?: number }) {
  return (
    <div className="card p-4">
      <p className="text-[11px] font-semibold uppercase tracking-wide text-ink-soft">{label}</p>
      <p className="mt-1 text-2xl font-bold tabular-nums" style={cor ? { color: cor } : undefined}>{valor}</p>
      {barra != null && <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-canvas"><div className="h-full rounded-full bg-emerald-500" style={{ width: `${barra}%` }} /></div>}
      {sub && <p className="mt-1 truncate text-xs text-ink-muted">{sub}</p>}
    </div>
  );
}
