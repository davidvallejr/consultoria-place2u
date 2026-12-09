/**
 * Página do cliente (/c/:token, sem senha): "Olá, {cliente}. Você tem {n} de {cota} reuniões em {mês}." → escolhe um horário
 * livre do seu especialista → confirma → recebe o convite do Google com Meet. Abaixo: próximas reuniões (remarcar até 24 h
 * antes), planos de ação aprovados e as tarefas dele.
 */
import { PagamentosCliente, type PagamentoCliente } from "@/components/placepay/PagamentosCliente";
import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { FASE_TXT, type Fase } from "@place2u/domain";
import { logout } from "@/lib/session";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { PreRequisitosForm, type Pre } from "@/components/PreRequisitosForm";
import { toast } from "sonner";
import { Video } from "lucide-react";
import { api } from "@/lib/api";
import { diaDe, hora } from "@/lib/agenda";
import { MESES_LONGOS, fullDate, dayMonth, cap } from "@/lib/format";
import { Badge, Button, Dialog, LoadError, Spinner } from "@/components/ui";
import { EscolherHorario } from "@/components/EscolherHorario";
import { Evolucao, type Diag } from "@/components/Diagnostico";
import { type Tarefa } from "@/components/PlanoAcao";
import { PlanoVisoes } from "@/components/PlanoVisoes";
import { usePersonalizar } from "@/components/PersonalizarTela";
import { ClienteShell, Selo } from "@/components/ClienteShell";
import { JornadaCliente, type JornadaJ } from "@/components/Jornada";
import { useMarketplace } from "@/lib/consultoria";

interface Dados {
  cliente: { nome: string; empresa: string | null; email: string | null };
  contrato: { id: string; tipo: string; inicio: string; fim: string; reunioes_por_mes: number; duracao_min: number; especialista: { nome: string; cor: string }; produtos?: string[]; reunioes?: { por_mes: number; meses: number; total: number; feitas: number } } | null;
  mes: string; usadas_no_mes: number; hoje: string;
  reunioes: { id: string; titulo: string; inicio: string; fim: string; meet_link: string | null; link_sala: string | null; drive_link: string | null; tem_plano?: boolean; status: string; confirmacao: "pendente" | "confirmado" | "recusado"; pode_remarcar: boolean }[];
  assinatura?: { status: "assinar"; link: string } | { status: "assinado" } | null;
  planos: { id: string; resumo: string; decisoes: string[]; proximos_passos: { titulo: string; responsavel: string; prazo_dias?: number }[]; aprovado_em: string; reuniao_em: string }[];
  tarefas: Tarefa[];
  diagnosticos: Diag[]; progresso: number | null;
  processo?: { fase: Fase; dia: number; proximo_passo: Tarefa | null } | null;
  pagamentos?: PagamentoCliente[];
  /** PR-02: o que foi vendido, feito/combinado, com o link de cada entrega */
  /** PR-05: relatórios da semana enviados/publicados pelo consultor */
  /** PR-01: implantação aberta (o que falta para começar) */
  implantacao?: { dia: number; faltam: string[]; prerequisitos: Pre } | null;
  relatorios?: { semana: string; texto: string; enviado_em: string }[];
  entregaveis?: { titulo: string; quantidade: number; periodo: "mes" | "contrato"; feito_mes: number; feito_total: number; devido: number; ultimas: { feito_em: string; nota: string | null; link: string | null }[] }[];
}

export default function ClientePublicoPage() {
  const { token = "" } = useParams();
  const qc = useQueryClient();
  const nav = useNavigate();
  const mkt = useMarketplace();
  const { ve, botao } = usePersonalizar("painel-cliente", [{ id: "jornada", label: "Sua jornada" }, { id: "proximo", label: "Seu próximo passo" }, { id: "marcar", label: "Marcar reunião" }, { id: "reunioes", label: "Próximas reuniões" }, { id: "evolucao", label: "Evolução da conta" }, { id: "planos", label: "Resumos das reuniões" }, { id: "aulas", label: "Biblioteca de aulas" }, { id: "plano", label: "Seu plano de ação" }, { id: "pagamentos", label: "Seus pagamentos" }]);
  // com token = link público; sem token (/meu) = cliente logado, preso ao próprio contrato
  const base = token ? `/api/public/c/${token}` : "/api/cliente";
  const q = useQuery({ queryKey: ["cliente-publico", token], queryFn: () => api.get<Dados>(base) });
  // área de membros: a escola (capa, logo, cor) e a jornada que o consultor montou para este cliente
  const escola = useQuery({ queryKey: ["cliente-escola"], queryFn: () => api.get<{ nome: string; capa_url: string | null; logo_url: string | null; cor: string }>(`${base}/escola`), staleTime: 300_000 });
  const jornada = useQuery({ queryKey: ["cliente-jornada", token], queryFn: () => api.get<JornadaJ | null>(`${base}/jornada`) });
  const [escolhido, setEscolhido] = useState<string | null>(null);
  const [remarcando, setRemarcando] = useState<string | null>(null);
  const [feito, setFeito] = useState<{ inicio: string; meet_link: string | null; link_sala?: string | null } | null>(null);
  const salvarPre = useMutation({
    mutationFn: (p: Pre) => api.put<{ faltam: string[] }>(`${base}/prerequisitos`, p),
    onSuccess: (r) => { toast.success(r.faltam.length ? `Salvo. Ainda falta: ${r.faltam.join(", ")}.` : "Tudo certo, obrigado! Já podemos começar."); qc.invalidateQueries({ queryKey: ["cliente-publico", token] }); },
    onError: (e) => toast.error((e as Error).message),
  });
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
  // defensivo: resposta antiga/parcial da API não derruba a tela
  const d = { ...q.data, reunioes: q.data.reunioes ?? [], planos: q.data.planos ?? [], tarefas: q.data.tarefas ?? [], diagnosticos: q.data.diagnosticos ?? [], mes: q.data.mes ?? new Date().toISOString().slice(0, 7), usadas_no_mes: q.data.usadas_no_mes ?? 0 }, k = d.contrato;
  const restantes = k ? Math.max(0, k.reunioes_por_mes - d.usadas_no_mes) : 0;
  const mesNome = MESES_LONGOS[Number(d.mes.slice(5, 7)) - 1];
  const proximas = d.reunioes.filter((r) => r.status === "marcado" && r.fim >= new Date().toISOString()).sort((a, b) => a.inicio.localeCompare(b.inicio));
  const passadas = d.reunioes.filter((r) => !proximas.includes(r));
  const j = jornada.data, prox = d.processo?.proximo_passo ?? null;
  return (
    <ClienteShell base={base} acoes={<>{botao}{!token && <button type="button" className="text-sm text-ink-muted hover:text-ink" onClick={logout}>Sair</button>}</>}>
      <div className="space-y-14">
        {/* a abertura: a folha que sobe uma vez — quem é você aqui, o próximo passo e o selo do que é essencial */}
        <section className="folha abrir overflow-hidden">
          {escola.data?.capa_url && <div className="h-36 bg-cover bg-center sm:h-48" style={{ backgroundImage: `url(${escola.data.capa_url})` }} />}
          <div className="grid gap-10 p-7 sm:p-12 lg:grid-cols-[1fr_auto] lg:items-center">
            <div className="min-w-0">
              <h1 className="text-[42px] font-semibold leading-[1.02] sm:text-[60px]">Olá, {d.cliente.nome.split(" ")[0]}.</h1>
              {!k ? <p className="mt-4 max-w-xl text-lg text-ink-muted">Você não tem um contrato ativo no momento. Fale com a sua consultoria.</p> : (
                <p className="mt-4 max-w-xl text-lg leading-relaxed text-ink-muted">{cap(k.tipo)} com <span className="text-ink">{k.especialista.nome}</span>, até {dayMonth(k.fim)}.{d.processo ? <> Hoje é o dia {d.processo.dia}, na etapa <span className="text-ink">{FASE_TXT[d.processo.fase].replace(/ \(.*\)$/, "")}</span>.</> : null}</p>
              )}
              {d.assinatura?.status === "assinar" && (
                <a href={d.assinatura.link} className="mt-9 flex w-full max-w-xl items-center gap-5 rounded-[22px] bg-amber-500/15 px-5 py-4 text-left ring-1 ring-amber-500/40 transition hover:bg-amber-500/25" data-assinar>
                  <span className="h-11 w-1.5 shrink-0 rounded-full bg-amber-500" aria-hidden />
                  <span className="min-w-0 flex-1"><span className="block text-sm text-ink-muted">Seu próximo passo</span><span className="mt-0.5 block text-lg font-semibold">Assinar o contrato</span><span className="block text-sm text-ink-muted">Leva 1 minuto, com código no seu WhatsApp. É o que libera o seu acompanhamento completo.</span></span>
                </a>
              )}
              {ve("proximo") && k && (prox ? (
                <button type="button" onClick={() => nav(token ? `/c/${token}/t/${prox.id}` : `/meu/t/${prox.id}`)} className="group mt-9 flex w-full max-w-xl items-center gap-5 rounded-[22px] bg-canvas px-5 py-4 text-left transition hover:bg-line/60">
                  <span className="h-11 w-1.5 shrink-0 rounded-full bg-[var(--escola)]" aria-hidden />
                  <span className="min-w-0 flex-1"><span className="block text-sm text-ink-muted">Seu próximo passo{prox.prazo ? `, até ${dayMonth(prox.prazo)}` : ""}</span><span className="mt-0.5 line-clamp-2 block text-lg font-semibold leading-snug">{prox.titulo}</span></span>
                  <span className="shrink-0 rounded-full bg-ink px-4 py-2 text-sm font-semibold text-canvas transition group-hover:scale-[1.03]">Abrir</span>
                </button>
              ) : <p className="mt-9 max-w-xl text-ink-muted">Nenhum dever de casa aberto. {k.especialista.nome.split(" ")[0]} manda o próximo depois da reunião.</p>)}
            </div>
            {j && j.resumo.obrigatorios > 0 && (
              <div className="flex items-center gap-5 lg:flex-col lg:text-center">
                <Selo feitos={j.resumo.cumpridos} total={j.resumo.obrigatorios} certificado={!!j.certificado} />
                <div className="max-w-[12rem] text-sm text-ink-muted">{j.certificado ? <Link to={`/certificado/${j.certificado.codigo}`} className="font-semibold text-[var(--escola)] underline-offset-4 hover:underline">Ver o seu certificado</Link> : j.resumo.faltam ? <>Faltam {j.resumo.faltam} para o seu certificado.</> : "Mínimo cumprido. O certificado sai no fim da consultoria."}</div>
              </div>
            )}
          </div>
          {k && (
            <div className="grid gap-5 border-t border-line px-7 py-6 text-sm sm:grid-cols-[1fr_auto] sm:px-12">
              <div>
                <p className="text-ink-muted">O que você contratou</p>
                {(k.produtos?.length ?? 0) > 0 ? <div className="mt-2 flex flex-wrap gap-2">{k.produtos!.map((p) => <span key={p} className="rounded-full bg-canvas px-3 py-1.5 font-medium">{p}</span>)}</div>
                  : <p className="mt-1 font-medium">{cap(k.tipo)}</p>}
                {(d.entregaveis?.length ?? 0) > 0 && (
                  <ul className="mt-4 space-y-1.5">
                    {d.entregaveis!.map((e) => {
                      const alvo = e.periodo === "mes" ? e.quantidade : e.devido, feito = e.periodo === "mes" ? e.feito_mes : e.feito_total, ult = e.ultimas[0];
                      return (
                        <li key={e.titulo} className="flex flex-wrap items-baseline gap-x-2">
                          <span className="font-semibold tabular-nums">{feito} de {alvo}</span>
                          <span>{e.titulo} {e.periodo === "mes" ? "neste mês" : "no contrato"}</span>
                          {ult?.link && <a href={ult.link} target="_blank" rel="noreferrer" className="text-ink-muted underline underline-offset-2">ver a última entrega</a>}
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
              <div className="sm:text-right">
                <p className="text-ink-muted">Suas reuniões</p>
                <p className="mt-1 text-[15px]"><span className="font-semibold">{k.reunioes_por_mes} por mês</span>{k.reunioes ? <span className="text-ink-muted">, {k.reunioes.total} no contrato</span> : null}</p>
                <p className="mt-0.5 text-ink-muted">{k.reunioes ? `${k.reunioes.feitas} de ${k.reunioes.total} feitas. ` : ""}{restantes ? `Em ${mesNome}, ainda pode marcar ${restantes}.` : `A cota de ${mesNome} já foi usada.`}</p>
              </div>
            </div>
          )}
        </section>

        {d.implantacao && d.implantacao.faltam.length > 0 && (
          <section className="secao">
            <h2 className="text-[28px] font-semibold">Antes de começar</h2>
            <p className="mb-6 mt-2 max-w-2xl text-ink-muted">Para operar a sua conta precisamos de: {d.implantacao.faltam.join(", ")}. Leva 2 minutos.</p>
            <PreRequisitosForm inicial={d.implantacao.prerequisitos} salvando={salvarPre.isPending} onSalvar={(p) => salvarPre.mutate(p)} />
          </section>
        )}

        {(d.relatorios?.length ?? 0) > 0 && (
          <section className="secao">
            <h2 className="text-[28px] font-semibold">Relatório da semana</h2>
            <p className="mb-6 mt-2 text-ink-muted">Semana de {new Date(`${d.relatorios![0].semana}T12:00:00`).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" })}. O que foi feito, o que mudou nos números e o que vem agora.</p>
            <div className="max-w-2xl whitespace-pre-wrap break-words text-[15px] leading-relaxed">{d.relatorios![0].texto.replace(/\*([^*\n]+)\*/g, "$1")}</div>
            {d.relatorios!.length > 1 && (
              <details className="mt-6 text-sm">
                <summary className="cursor-pointer text-ink-muted">Semanas anteriores</summary>
                {d.relatorios!.slice(1).map((r) => <div key={r.semana} className="mt-4 max-w-2xl whitespace-pre-wrap break-words text-ink-muted">{r.texto.replace(/\*([^*\n]+)\*/g, "$1")}</div>)}
              </details>
            )}
          </section>
        )}

        {ve("jornada") && j && j.etapas.some((e) => e.itens.length) && (
          <section className="secao">
            <h2 className="text-[28px] font-semibold">Sua jornada</h2>
            <p className="mb-8 mt-2 max-w-2xl text-ink-muted">O caminho que {j.contrato.consultor.split(" ")[0]} montou para você. Os essenciais são o mínimo para colocar em prática o que foi combinado.</p>
            <JornadaCliente j={j} linkItem={(i) => (i.tipo === "tarefa" ? (token ? `/c/${token}/t/${i.ref_id}` : `/meu/t/${i.ref_id}`) : `${token ? `/c/${token}` : "/meu"}/curso/${i.curso_id}?aula=${i.ref_id}`)} />
          </section>
        )}

        {ve("marcar") && k && (
          <section className="secao">
            <h2 className="text-[28px] font-semibold">{remarcando ? "Escolha o novo horário" : "Marcar reunião"}</h2>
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

        {ve("pagamentos") && !!d.pagamentos?.length && (
          <section className="secao">
            <h2 className="text-[28px] font-semibold">Seus pagamentos</h2>
            <p className="mb-6 mt-2 max-w-2xl text-ink-muted">Acompanhe as parcelas e pague a próxima por aqui. Cada encontro libera conforme o valor pago.</p>
            <PagamentosCliente itens={d.pagamentos} />
          </section>
        )}

        {ve("reunioes") && k && (
          <section className="secao">
            <h2 className="text-[28px] font-semibold">Próximas reuniões</h2>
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
            {passadas.length > 0 && (<>
              <h3 className="mt-6 text-lg font-semibold">Reuniões anteriores</h3>
              <p className="text-sm text-ink-muted">Entre em cada uma para assistir, ver o plano e o que ficou definido.</p>
              <ul className="mt-2 divide-y divide-line">
                {passadas.map((r) => (
                  <li key={r.id}><Link to={`${token ? `/c/${token}` : "/meu"}/r/${r.id}`} className="flex items-center justify-between gap-3 py-3 hover:text-brand-700">
                    <span><span className="font-medium">{cap(fullDate(diaDe(r.inicio)))}</span><span className="block text-sm text-ink-muted">{r.titulo}</span></span>
                    <span className="flex shrink-0 gap-1.5 text-xs text-ink-muted">{r.drive_link && <span className="rounded-full bg-ink/5 px-2 py-0.5">▶ gravação</span>}{r.tem_plano && <span className="rounded-full bg-ink/5 px-2 py-0.5">plano</span>}</span>
                  </Link></li>
                ))}
              </ul>
            </>)}
          </section>
        )}

        {ve("evolucao") && mkt && k && d.diagnosticos.length > 0 && (
          <section className="secao">
            <h2 className="text-[28px] font-semibold">Evolução da sua conta</h2>
            <p className="mb-3 text-sm text-ink-muted">Os números que {k.especialista.nome.split(" ")[0]} registra a cada reunião.</p>
            <Evolucao itens={d.diagnosticos} />
          </section>
        )}

        {ve("planos") && d.planos.length > 0 && (
          <section className="secao">
            <h2 className="text-[28px] font-semibold">Planos de ação</h2>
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
          <section className="secao">
            <div className="flex flex-wrap items-center gap-3"><h2 className="text-[28px] font-semibold">Seu plano de ação</h2>{d.progresso != null && <><span className="text-sm text-ink-muted">{d.progresso}% concluído</span><div className="h-2 w-32 overflow-hidden rounded-full bg-canvas"><div className="h-full rounded-full bg-emerald-500" style={{ width: `${d.progresso}%` }} /></div></>}</div>
            <p className="mb-4 mt-1 text-sm text-ink-muted">Clique em cada tarefa para ver o passo a passo e marcar o checklist. Conclua os deveres antes da próxima reunião — {k.especialista.nome.split(" ")[0]} revisa com você.</p>
            <PlanoVisoes tarefas={d.tarefas} chave={`cli-${token || "meu"}`} relatorioUrl={`${base}/relatorio`} nomeConsultor={k.especialista.nome.split(" ")[0]} onAbrir={(t) => nav(token ? `/c/${token}/t/${t.id}` : `/meu/t/${t.id}`)} />
          </section>
        )}
      </div>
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
    </ClienteShell>
  );
}

/** Biblioteca (o cliente pode assistir tudo): cursos por seção, em pôster vertical como na escola da Kiwify. */
function SuasAulas({ base, token }: { base: string; token: string }) {
  const q = useQuery({ queryKey: ["cliente-cursos", base], queryFn: () => api.get<{ items: { id: string; titulo: string; descricao: string | null; capa_url: string | null; capa_vertical_url: string | null; secao: string | null; progresso: { feitas: number; total: number; pct: number } }[] }>(`${base}/cursos`) });
  if (!q.data?.items.length) return null;
  const secoes = [...new Set(q.data.items.map((k) => k.secao || "Cursos"))];
  return (
    <section className="secao">
      <h2 className="text-[28px] font-semibold">Biblioteca de aulas</h2>
      <p className="mb-4 mt-1 text-sm text-ink-muted">Tudo o que está liberado para você. Assista no seu ritmo — o vídeo conta o que foi assistido de verdade.</p>
      <div className="space-y-5">{secoes.map((sec) => (
        <div key={sec}>
          <p className="mb-4 text-xl font-semibold">{sec}</p>
          <div className="-mx-5 flex snap-x gap-4 overflow-x-auto px-5 pb-6 pt-1 sm:-mx-1 sm:px-1">{q.data!.items.filter((k) => (k.secao || "Cursos") === sec).map((k) => (
            <Link key={k.id} to={token ? `/c/${token}/curso/${k.id}` : `/meu/curso/${k.id}`} className="objeto w-[168px] shrink-0 snap-start sm:w-[188px]">
              <div className="aspect-[2/3] bg-canvas">{k.capa_vertical_url || k.capa_url ? <img src={(k.capa_vertical_url || k.capa_url)!} alt="" className="h-full w-full object-cover" loading="lazy" /> : <div className="flex h-full items-center justify-center p-3 text-center text-sm font-semibold text-ink-muted">{k.titulo}</div>}</div>
              <div className="space-y-1.5 p-2.5"><p className="line-clamp-2 text-sm font-semibold leading-snug">{k.titulo}</p><div className="flex items-center gap-2 text-[11px] text-ink-muted"><div className="h-1.5 flex-1 overflow-hidden rounded-full bg-canvas"><div className="h-full rounded-full bg-[var(--escola,#ff6f21)]" style={{ width: `${k.progresso.pct}%` }} /></div>{k.progresso.feitas}/{k.progresso.total}</div></div>
            </Link>))}
          </div>
        </div>))}
      </div>
    </section>
  );
}
