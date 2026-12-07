/**
 * Página do cliente (/c/:token, sem senha): "Olá, {cliente}. Você tem {n} de {cota} reuniões em {mês}." → escolhe um horário
 * livre do seu especialista → confirma → recebe o convite do Google com Meet. Abaixo: próximas reuniões (remarcar até 24 h
 * antes), planos de ação aprovados e as tarefas dele.
 */
import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { FASE_TXT, type Fase } from "@place2u/domain";
import { logout } from "@/lib/session";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Video } from "lucide-react";
import { api } from "@/lib/api";
import { diaDe, hora } from "@/lib/agenda";
import { MESES_LONGOS, fullDate, dayMonth, cap } from "@/lib/format";
import { Badge, Button, Dialog, LoadError, Spinner } from "@/components/ui";
import { EscolherHorario } from "@/components/EscolherHorario";
import { cn } from "@/lib/cn";
import { Evolucao, type Diag } from "@/components/Diagnostico";
import { Logo } from "@/components/Logo";
import { TemaBotao } from "@/components/TemaBotao";
import { type Tarefa } from "@/components/PlanoAcao";
import { PlanoVisoes } from "@/components/PlanoVisoes";
import { usePersonalizar } from "@/components/PersonalizarTela";
import { BarraJornada, JornadaCliente, type JornadaJ } from "@/components/Jornada";
import { Award } from "lucide-react";

interface Dados {
  cliente: { nome: string; empresa: string | null; email: string | null };
  contrato: { id: string; tipo: string; inicio: string; fim: string; reunioes_por_mes: number; duracao_min: number; especialista: { nome: string; cor: string } } | null;
  mes: string; usadas_no_mes: number; hoje: string;
  reunioes: { id: string; titulo: string; inicio: string; fim: string; meet_link: string | null; link_sala: string | null; drive_link: string | null; status: string; confirmacao: "pendente" | "confirmado" | "recusado"; pode_remarcar: boolean }[];
  planos: { id: string; resumo: string; decisoes: string[]; proximos_passos: { titulo: string; responsavel: string; prazo_dias?: number }[]; aprovado_em: string; reuniao_em: string }[];
  tarefas: Tarefa[];
  diagnosticos: Diag[]; progresso: number | null;
  processo?: { fase: Fase; dia: number; proximo_passo: Tarefa | null };
}

export default function ClientePublicoPage() {
  const { token = "" } = useParams();
  const qc = useQueryClient();
  const nav = useNavigate();
  const { ve, botao } = usePersonalizar("painel-cliente", [{ id: "jornada", label: "Sua jornada" }, { id: "proximo", label: "Seu próximo passo" }, { id: "marcar", label: "Marcar reunião" }, { id: "reunioes", label: "Próximas reuniões" }, { id: "evolucao", label: "Evolução da conta" }, { id: "planos", label: "Resumos das reuniões" }, { id: "aulas", label: "Biblioteca de aulas" }, { id: "plano", label: "Seu plano de ação" }]);
  // com token = link público; sem token (/meu) = cliente logado, preso ao próprio contrato
  const base = token ? `/api/public/c/${token}` : "/api/cliente";
  const q = useQuery({ queryKey: ["cliente-publico", token], queryFn: () => api.get<Dados>(base) });
  // área de membros: a escola (capa, logo, cor) e a jornada que o consultor montou para este cliente
  const escola = useQuery({ queryKey: ["cliente-escola"], queryFn: () => api.get<{ nome: string; capa_url: string | null; logo_url: string | null; cor: string }>(`${base}/escola`), staleTime: 300_000 });
  const jornada = useQuery({ queryKey: ["cliente-jornada", token], queryFn: () => api.get<JornadaJ | null>(`${base}/jornada`) });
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
    <div className="min-h-dvh bg-canvas" style={{ ["--escola" as string]: escola.data?.cor ?? "#ff6f21" }}>
      <header className="border-b border-line bg-canvas"><div className="page flex h-14 items-center gap-2"><Logo /><TemaBotao className="ml-auto" />{!token && <button type="button" className="text-sm text-ink-muted hover:text-ink" onClick={logout}>Sair</button>}</div></header>
      <main className="page space-y-6 py-8">
        <section className="card overflow-hidden p-0">
          {/* topo da escola, como na área de membros da Kiwify: capa larga + logo + a barra da jornada */}
          <div className="relative min-h-[150px] bg-[#0a0a0a] bg-cover bg-center text-white" style={escola.data?.capa_url ? { backgroundImage: `url(${escola.data.capa_url})` } : undefined}>
            <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/40 to-transparent" />
            <div className="relative flex min-h-[150px] flex-col justify-end gap-3 p-5">
              <div className="flex items-center gap-3">{escola.data?.logo_url && <img src={escola.data.logo_url} alt="" className="h-14 w-14 rounded-full border-2 border-white/80 object-cover" />}<p className="text-sm font-semibold opacity-90">{escola.data?.nome ?? "Place2u"}</p></div>
              {jornada.data && jornada.data.resumo.obrigatorios > 0 && <BarraJornada j={jornada.data} linkCert={jornada.data.certificado ? `/certificado/${jornada.data.certificado.codigo}` : undefined} />}
            </div>
          </div>
          <div className="p-6">
          <div className="float-right">{botao}</div><h1 className="text-2xl font-bold tracking-tight">Olá, {d.cliente.nome.split(" ")[0]}.</h1>
          {!k ? <p className="mt-2 text-ink-muted">Você não tem um contrato ativo no momento. Fale com a Place2u.</p> : (
            <>
              <p className="mt-1 text-ink-muted">Você tem <b className="text-ink">{d.usadas_no_mes} de {k.reunioes_por_mes}</b> reuniões marcadas em {mesNome} com <b className="text-ink">{k.especialista.nome}</b> ({k.tipo}, até {dayMonth(k.fim)}).</p>
              <p className={cn("mt-1 text-sm", restantes ? "text-emerald-400" : "text-amber-300")}>{restantes ? `Ainda pode marcar ${restantes} neste mês.` : "Cota do mês usada; o próximo mês abre dia 01."}</p>
            </>
          )}
          </div>
        </section>

        {jornada.data?.certificado && (
          <section className="card flex flex-wrap items-center gap-3 border-amber-400/40 p-5">
            <Award className="h-8 w-8 text-amber-400" />
            <div className="min-w-0 flex-1"><p className="font-semibold">Seu certificado está pronto</p><p className="text-sm text-ink-muted">Código de verificação <span className="font-mono">{jornada.data.certificado.codigo}</span></p></div>
            <Link to={`/certificado/${jornada.data.certificado.codigo}`} className="inline-flex items-center rounded-full bg-[var(--escola)] px-4 py-2 text-sm font-semibold text-white">Ver e imprimir</Link>
          </section>
        )}

        {ve("jornada") && jornada.data && jornada.data.etapas.some((e) => e.itens.length) && (
          <section className="card p-6">
            <h2 className="text-lg font-semibold tracking-tight">Sua jornada</h2>
            <p className="mb-4 mt-1 text-sm text-ink-muted">O caminho que {jornada.data.contrato.consultor.split(" ")[0]} montou para você, etapa por etapa. Os obrigatórios são o mínimo necessário para colocar em prática o que foi combinado — e para o seu certificado.</p>
            <JornadaCliente j={jornada.data} linkItem={(i) => (i.tipo === "tarefa" ? (token ? `/c/${token}/t/${i.ref_id}` : `/meu/t/${i.ref_id}`) : `${token ? `/c/${token}` : "/meu"}/curso/${i.curso_id}?aula=${i.ref_id}`)} />
          </section>
        )}

        {ve("proximo") && k && d.processo && (
          <section className="card border-brand-300 bg-brand-50 p-6">
            <div className="flex flex-wrap items-center gap-2 text-xs font-semibold uppercase tracking-wide text-brand-900"><span>Dia {d.processo.dia} do contrato</span><span>·</span><span>{FASE_TXT[d.processo.fase]}</span>{d.progresso != null && <span className="ml-auto normal-case tracking-normal text-ink-muted">{d.progresso}% do plano feito</span>}</div>
            {d.processo.proximo_passo ? (
              <button type="button" className="mt-2 block w-full text-left" onClick={() => nav(token ? `/c/${token}/t/${d.processo!.proximo_passo!.id}` : `/meu/t/${d.processo!.proximo_passo!.id}`)}>
                <p className="text-sm text-ink-muted">Seu próximo passo</p>
                <h2 className="text-xl font-bold tracking-tight">{d.processo.proximo_passo.titulo}</h2>
                <p className="mt-1 text-sm text-ink-muted">{d.processo.proximo_passo.frente ?? "Geral"}{d.processo.proximo_passo.prazo ? ` · até ${dayMonth(d.processo.proximo_passo.prazo)}` : ""} · toque para ver o passo a passo</p>
              </button>
            ) : <p className="mt-2 text-sm text-ink-muted">Nenhum dever de casa aberto — {k.especialista.nome.split(" ")[0]} manda o próximo depois da reunião.</p>}
          </section>
        )}

        {ve("marcar") && k && (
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

        {ve("reunioes") && k && (
          <section className="card p-6">
            <h2 className="text-lg font-semibold tracking-tight">Próximas reuniões</h2>
            {!proximas.length ? <p className="mt-2 text-sm text-ink-muted">Nenhuma reunião marcada.</p> : (
              <ul className="mt-3 divide-y divide-line">
                {proximas.map((r) => (
                  <li key={r.id} className="flex flex-wrap items-center gap-3 py-3">
                    <div className="min-w-0 flex-1"><div className="font-semibold">{cap(fullDate(diaDe(r.inicio)))}</div><div className="text-sm text-ink-muted">{hora(r.inicio)}–{hora(r.fim)}</div></div>
                    {r.confirmacao !== "confirmado" ? <Button size="sm" loading={confirmar.isPending} onClick={() => confirmar.mutate(r.id)}>Confirmar presença</Button> : <Badge tone="bg-emerald-950/50 text-emerald-300 ring-emerald-900">confirmada</Badge>}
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

        {ve("evolucao") && k && d.diagnosticos.length > 0 && (
          <section className="card p-6">
            <h2 className="text-lg font-semibold tracking-tight">Evolução da sua conta</h2>
            <p className="mb-3 text-sm text-ink-muted">Os números que {k.especialista.nome.split(" ")[0]} registra a cada reunião.</p>
            <Evolucao itens={d.diagnosticos} />
          </section>
        )}

        {ve("planos") && d.planos.length > 0 && (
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

        {ve("aulas") && <SuasAulas base={base} token={token} />}
        {ve("plano") && k && d.tarefas.length > 0 && (
          <section className="card p-6">
            <div className="flex flex-wrap items-center gap-3"><h2 className="text-lg font-semibold tracking-tight">Seu plano de ação</h2>{d.progresso != null && <><span className="text-sm text-ink-muted">{d.progresso}% concluído</span><div className="h-2 w-32 overflow-hidden rounded-full bg-canvas"><div className="h-full rounded-full bg-emerald-500" style={{ width: `${d.progresso}%` }} /></div></>}</div>
            <p className="mb-4 mt-1 text-sm text-ink-muted">Clique em cada tarefa para ver o passo a passo e marcar o checklist. Conclua os deveres antes da próxima reunião — {k.especialista.nome.split(" ")[0]} revisa com você.</p>
            <PlanoVisoes tarefas={d.tarefas} chave={`cli-${token || "meu"}`} relatorioUrl={`${base}/relatorio`} nomeConsultor={k.especialista.nome.split(" ")[0]} onAbrir={(t) => nav(token ? `/c/${token}/t/${t.id}` : `/meu/t/${t.id}`)} />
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

/** Biblioteca (o cliente pode assistir tudo): cursos por seção, em pôster vertical como na escola da Kiwify. */
function SuasAulas({ base, token }: { base: string; token: string }) {
  const q = useQuery({ queryKey: ["cliente-cursos", base], queryFn: () => api.get<{ items: { id: string; titulo: string; descricao: string | null; capa_url: string | null; capa_vertical_url: string | null; secao: string | null; progresso: { feitas: number; total: number; pct: number } }[] }>(`${base}/cursos`) });
  if (!q.data?.items.length) return null;
  const secoes = [...new Set(q.data.items.map((k) => k.secao || "Cursos"))];
  return (
    <section className="card p-6">
      <h2 className="text-lg font-semibold tracking-tight">Biblioteca de aulas</h2>
      <p className="mb-4 mt-1 text-sm text-ink-muted">Tudo o que está liberado para você. Assista no seu ritmo — o vídeo conta o que foi assistido de verdade.</p>
      <div className="space-y-5">{secoes.map((sec) => (
        <div key={sec}>
          <p className="mb-2 font-semibold">{sec}</p>
          <div className="-mx-1 flex snap-x gap-3 overflow-x-auto px-1 pb-2">{q.data!.items.filter((k) => (k.secao || "Cursos") === sec).map((k) => (
            <Link key={k.id} to={token ? `/c/${token}/curso/${k.id}` : `/meu/curso/${k.id}`} className="w-40 shrink-0 snap-start overflow-hidden rounded-2xl border border-line bg-surface transition hover:-translate-y-0.5 hover:shadow-pop sm:w-44">
              <div className="aspect-[2/3] bg-canvas">{k.capa_vertical_url || k.capa_url ? <img src={(k.capa_vertical_url || k.capa_url)!} alt="" className="h-full w-full object-cover" loading="lazy" /> : <div className="flex h-full items-center justify-center p-3 text-center text-sm font-semibold text-ink-muted">{k.titulo}</div>}</div>
              <div className="space-y-1.5 p-2.5"><p className="line-clamp-2 text-sm font-semibold leading-snug">{k.titulo}</p><div className="flex items-center gap-2 text-[11px] text-ink-muted"><div className="h-1.5 flex-1 overflow-hidden rounded-full bg-canvas"><div className="h-full rounded-full bg-[var(--escola,#ff6f21)]" style={{ width: `${k.progresso.pct}%` }} /></div>{k.progresso.feitas}/{k.progresso.total}</div></div>
            </Link>))}
          </div>
        </div>))}
      </div>
    </section>
  );
}
