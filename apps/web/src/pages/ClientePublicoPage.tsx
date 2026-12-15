/**
 * Página do cliente (/c/:token, sem senha): "Olá, {cliente}. Você tem {n} de {cota} reuniões em {mês}." → escolhe um horário
 * livre do seu especialista → confirma → recebe o convite do Google com Meet. Abaixo: próximas reuniões (remarcar até 24 h
 * antes), planos de ação aprovados e as tarefas dele.
 */
import { AulasFixas, Estante, type AulaFixa } from "@/components/Estante";
import { PagamentosCliente, SituacaoCliente, type PagamentoCliente } from "@/components/placepay/PagamentosCliente";
import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { cobranca as C, FASE_TXT, jogo as J, type Fase, type SituacaoCurso } from "@place2u/domain";
import { logout } from "@/lib/session";
import { TrocarSenhaDialog } from "@/components/TrocarSenhaDialog";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { PreRequisitosForm, type Pre } from "@/components/PreRequisitosForm";
import { toast } from "sonner";
import { BookOpen, Calculator, CalendarDays, CreditCard, Home, ListChecks, Map as Mapa, Video } from "lucide-react";
import { BarraCliente, TextoResumo, irPara } from "@/components/cliente/BarraCliente";
import { CalculadoraPrecos } from "@/components/cliente/CalculadoraPrecos";
import { ProximasReunioes, ReunioesAnteriores, type ReuniaoCliente } from "@/components/cliente/Reunioes";
import { api } from "@/lib/api";
import { diaDe, hora } from "@/lib/agenda";
import { MESES_LONGOS, fullDate, dayMonth, cap } from "@/lib/format";
import { Button, Dialog, LoadError, Spinner } from "@/components/ui";
import { EscolherHorario } from "@/components/EscolherHorario";
import { Evolucao, type Diag } from "@/components/Diagnostico";
import { type Tarefa } from "@/components/PlanoAcao";
import { PlanoVisoes } from "@/components/PlanoVisoes";
import { usePersonalizar } from "@/components/PersonalizarTela";
import { PerguntaEsforco } from "@/components/cliente/Medicao";
import { ClienteShell, Selo } from "@/components/ClienteShell";
import { JornadaCliente, type JornadaJ } from "@/components/Jornada";
import { cn } from "@/lib/cn";
import { JogoCliente } from "@/components/jogo/JogoCliente";
import { Negocio } from "@/components/jogo/Negocio";
import type { JogoC } from "@/components/jogo/tipos";
import { useMarketplace } from "@/lib/consultoria";
import { Avaliar } from "@/components/Avaliar";
import { Entrada, PortaoAberto, type DadosEntrada, type PassoDaEntrada } from "@/components/onboarding/Entrada";
import { Dicas, ContaPronta, EsperaEncontro, type Envio } from "@/components/onboarding/NoPainel";
import { entradaQuery } from "@/lib/entrada";
import { ContinuarAula, FiltroCursos, situacaoDe, type Continuar } from "@/components/FiltroCursos";


interface Dados {
  cliente: { nome: string; empresa: string | null; email: string | null };
  /** contratos ativos (assessoria + consultoria ao mesmo tempo): o cliente alterna entre eles */
  contratos?: { id: string; tipo: string; especialista: string }[];
  contrato: { id: string; situacao?: "ativo" | "pausado" | "encerrado"; retorno_em?: string | null; tipo: string; inicio: string; fim: string; reunioes_por_mes: number; duracao_min: number; especialista: { nome: string; cor: string }; produtos?: string[]; reunioes?: { por_mes: number; meses: number; total: number; feitas: number } } | null;
  mes: string; usadas_no_mes: number; hoje: string;
  reunioes: ReuniaoCliente[];
  assinatura?: { status: "assinar"; link: string } | { status: "assinado" } | null;
  planos: { id: string; resumo: string; decisoes: string[]; proximos_passos: { titulo: string; responsavel: string; prazo_dias?: number }[]; aprovado_em: string; reuniao_em: string }[];
  tarefas: Tarefa[];
  diagnosticos: Diag[]; progresso: number | null;
  processo?: { fase: Fase; dia: number; proximo_passo: Tarefa | null } | null;
  pagamentos?: PagamentoCliente[]; /** só para a equipe sem permissão de ver valores */ pagamento_situacao?: C.SituacaoCliente | null;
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
  const [senha, setSenha] = useState(false);
  const mkt = useMarketplace();
  const { ve, botao } = usePersonalizar("painel-cliente", [{ id: "trilha", label: "Sua trilha" }, { id: "jornada", label: "Sua jornada" }, { id: "proximo", label: "Seu próximo passo" }, { id: "marcar", label: "Marcar reunião" }, { id: "reunioes", label: "Próximas reuniões" }, { id: "evolucao", label: "Evolução da conta" }, { id: "planos", label: "Resumos das reuniões" }, { id: "aulas", label: "Biblioteca de aulas" }, { id: "precos", label: "Calculadora de preços" }, { id: "plano", label: "Seu plano de ação" }, { id: "pagamentos", label: "Seus pagamentos" }]);
  // com token = link público; sem token (/meu) = cliente logado, preso ao próprio contrato
  const base = token ? `/api/public/c/${token}` : "/api/cliente";
  // qual dos contratos ativos está na tela (lembra nesta aba, para voltar da tarefa no mesmo)
  const [contratoId, setContratoId] = useState(() => { try { return sessionStorage.getItem("p2u-contrato") ?? ""; } catch { return ""; } });
  const no = (url: string) => (contratoId ? `${url}?contrato=${contratoId}` : url);
  const trocar = (id: string) => { setContratoId(id); setRemarcando(null); setEscolhido(null); try { sessionStorage.setItem("p2u-contrato", id); } catch { /* sem storage: vale só nesta tela */ } };
  const q = useQuery({ queryKey: ["cliente-publico", token, contratoId], queryFn: () => api.get<Dados>(no(base)), placeholderData: (antes) => antes });
  // área de membros: a escola (capa, logo, cor) e a jornada que o consultor montou para este cliente
  const escola = useQuery({ queryKey: ["cliente-escola"], queryFn: () => api.get<{ nome: string; capa_url: string | null; logo_url: string | null; cor: string }>(`${base}/escola`), staleTime: 300_000 });
  const jornada = useQuery({ queryKey: ["cliente-jornada", token, contratoId], queryFn: () => api.get<JornadaJ | null>(no(`${base}/jornada`)) });
  const jogo = useQuery({ queryKey: ["cliente-jogo", token, contratoId], queryFn: () => api.get<JogoC | null>(no(`${base}/jogo`)) }).data ?? null;
  const pedirNota = useQuery({ queryKey: ["avaliacao-pendente", base], queryFn: () => api.get<{ id: string; inicio: string; consultor: string } | null>(`${base}/avaliacao/pendente`) });
  // a entrada: até terminar, só ela aparece; as aulas e o plano esperam o primeiro encontro
  const entrada = useQuery(entradaQuery(base, contratoId)), etapa = entrada.data?.etapa, livre = etapa === "livre", agenda = entrada.data?.agenda ?? null, fechada = agenda?.aberta === false;
  const [portao, setPortao] = useState<DadosEntrada | null>(null);
  const cumprir = useMutation({
    mutationFn: ({ id, valor }: { id: string; valor?: unknown }) => api.put<DadosEntrada>(no(`${base}/onboarding/${id}`), { valor }),
    onSuccess: (r) => {
      const antes = entrada.data;
      // terminou: primeiro a conquista, depois o painel já com tudo atualizado
      if (antes?.etapa === "perfil" && r.etapa !== "perfil") { setPortao({ ...antes, etapa: r.etapa, respostas: r.respostas, contrato_id: r.contrato_id, agenda: r.agenda }); scrollTo({ top: 0 }); void qc.invalidateQueries({ predicate: (x) => x.queryKey[0] !== "cliente-entrada" }); }
      qc.setQueryData(entradaQuery(base, contratoId).queryKey, r);
    },
    onError: (e) => { toast.error((e as Error).message); void entrada.refetch(); },
  });
  const salvarPasso = (p: Pick<PassoDaEntrada, "id">, valor?: unknown) => cumprir.mutateAsync({ id: p.id, valor });
  const enviarItem = (chave: string, x: Envio = {}) => {
    const corpo = new FormData(); x.fotos?.forEach((f) => corpo.append("arquivo", f));
    return (x.fotos ? api.post<DadosEntrada>(no(`${base}/liberacao/fotos/arquivos`), corpo) : api.put<DadosEntrada>(no(`${base}/liberacao/${chave}`), { link: x.link, planilha: x.planilha })).then((r) => {
      qc.setQueryData(entradaQuery(base, contratoId).queryKey, r); const i = r.agenda?.itens.find((y) => y.chave === chave);
      if (i?.estado === "devolvido") toast.error("Precisa de um ajuste. Veja o que falta no item."); else toast.success(r.agenda?.aberta && agenda?.aberta === false ? "Tudo pronto. A agenda abriu: escolha o horário." : i?.estado === "aprovado" ? "Pronto." : "Enviado. A equipe vai conferir.");
    }, (e) => { toast.error((e as Error).message); throw e; });
  };
  const temPrecos = !!useQuery({ queryKey: ["cliente-precos", base], queryFn: () => api.get<{ canais: string[] }>(`${base}/precos`), enabled: livre }).data?.canais.length;
  const aulasQ = useQuery({ ...cursosDoCliente(base), enabled: livre }).data, temAulas = !!aulasQ?.items.length || !!aulasQ?.proximos;
  const [escolhido, setEscolhido] = useState<string | null>(null);
  const [remarcando, setRemarcando] = useState<string | null>(null);
  const [feito, setFeito] = useState<{ inicio: string; meet_link: string | null; link_sala?: string | null } | null>(null);
  const salvarPre = useMutation({
    mutationFn: (p: Pre) => api.put<{ faltam: string[] }>(no(`${base}/prerequisitos`), p),
    onSuccess: (r) => { toast.success(r.faltam.length ? `Salvo. Ainda falta: ${r.faltam.join(", ")}.` : "Tudo certo, obrigado! Já podemos começar."); qc.invalidateQueries({ queryKey: ["cliente-publico", token] }); },
    onError: (e) => toast.error((e as Error).message),
  });
  const marcar = useMutation({
    mutationFn: () => (remarcando ? api.post<{ inicio: string; meet_link: string | null; link_sala?: string | null }>(`${base}/remarcar/${remarcando}`, { inicio: escolhido }) : api.post<{ inicio: string; meet_link: string | null; link_sala?: string | null }>(no(`${base}/marcar`), { inicio: escolhido })),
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
  if (entrada.error && !entrada.data) return <div className="page py-16"><LoadError error={entrada.error} retry={() => entrada.refetch()} /></div>;
  if (!q.data || !entrada.data) return <div className="flex h-[50vh] items-center justify-center"><Spinner className="h-7 w-7" /></div>;
  // defensivo: resposta antiga/parcial da API não derruba a tela
  const d = { ...q.data, reunioes: q.data.reunioes ?? [], planos: q.data.planos ?? [], tarefas: q.data.tarefas ?? [], diagnosticos: q.data.diagnosticos ?? [], mes: q.data.mes ?? new Date().toISOString().slice(0, 7), usadas_no_mes: q.data.usadas_no_mes ?? 0 }, k = d.contrato;
  const ativo = !!k && (k.situacao ?? "ativo") === "ativo"; // pausado/encerrado: a história fica, as ações somem
  const assinar = d.assinatura?.status === "assinar" ? d.assinatura.link! : d.pagamentos?.find((p) => p.contrato?.status === "assinar")?.contrato?.link ?? null;
  const restantes = k ? Math.max(0, k.reunioes_por_mes - d.usadas_no_mes) : 0;
  const mesNome = MESES_LONGOS[Number(d.mes.slice(5, 7)) - 1];
  const proximas = d.reunioes.filter((r) => r.status === "marcado" && r.fim >= new Date().toISOString()).sort((a, b) => a.inicio.localeCompare(b.inicio));
  // consultoria começa com pelo menos dois encontros marcados: um abre o plano, o outro cobra
  const faltaMarcar = !!k && etapa === "encontro" && proximas.length < (k.tipo === "consultoria" ? Math.min(2, k.reunioes_por_mes) : 1);
  const passadas = d.reunioes.filter((r) => !proximas.includes(r));
  // sem contrato ativo as aulas fecham: a jornada mostra só os deveres, que ainda abrem para consulta
  const j = jornada.data && !ativo ? { ...jornada.data, etapas: jornada.data.etapas.map((e) => ({ ...e, estado: "passada" as const, itens: e.itens.filter((i) => i.tipo === "tarefa") })) } : jornada.data;
  const prox = d.processo?.proximo_passo ?? null;
  // pausado ou encerrado sem personagem: não faz sentido criar um agora
  const trilha = ve("trilha") && k && jogo && (ativo || jogo.personagem) ? jogo : null, missao = trilha?.personagem ? trilha.proxima : null;
  // com a agenda aberta, as reuniões anteriores ficam embaixo dela, na coluna ao lado
  const agendaAberta = (ve("marcar") || !!remarcando) && !!k && ativo && (!fechada || !!remarcando);
  const veReunioes = ve("reunioes") && !!k && (ativo ? agendaAberta || d.reunioes.length > 0 : passadas.length > 0);
  const conta = !token && <><button type="button" className="text-sm text-ink-muted hover:text-ink" onClick={() => setSenha(true)}>Senha</button><button type="button" className="text-sm text-ink-muted hover:text-ink" onClick={logout}>Sair</button><TrocarSenhaDialog aberto={senha} onClose={() => setSenha(false)} /></>;
  if (portao || etapa === "perfil") {
    const hoje = proximas.find((r) => r.link_sala && Date.parse(r.inicio) - Date.now() < 12 * 3600_000), pagar = d.pagamentos?.find((p) => p.proxima);
    const urgente = [...(assinar ? [["Assinar o contrato", assinar]] : []), ...(hoje ? [[`Entrar na reunião das ${hora(hoje.inicio)}`, hoje.link_sala!]] : []), ...(pagar ? [["Pagar a parcela", pagar.link]] : [])] as [string, string][];
    return (
      <ClienteShell base={base} acoes={conta}>
        {portao ? <><PortaoAberto d={portao} onIr={(para) => { setPortao(null); setTimeout(() => (para === "marcar" ? irPara("marcar") : scrollTo({ top: 0 })), 60); }} /><PerguntaEsforco base={base} momento="onboarding" className="mx-auto mt-4 max-w-xl" /></>
          : <Entrada d={entrada.data} salvando={cumprir.isPending} onSalvar={salvarPasso} ajuda={(texto) => api.post(no(`${base}/onboarding/ajuda`), { texto }).catch((e) => { toast.error((e as Error).message); throw e; })}
              rodape={urgente.length > 0 && <p className="flex flex-wrap gap-x-5 gap-y-1">{urgente.map(([t, l]) => <a key={t} href={l} className="inline-flex min-h-11 items-center font-semibold text-ink underline underline-offset-4">{t}</a>)}</p>} />}
      </ClienteShell>
    );
  }
  return (
    <ClienteShell base={base} acoes={<>{botao}{!token && <><button type="button" className="text-sm text-ink-muted hover:text-ink" onClick={() => setSenha(true)}>Senha</button><button type="button" className="text-sm text-ink-muted hover:text-ink" onClick={logout}>Sair</button><TrocarSenhaDialog aberto={senha} onClose={() => setSenha(false)} /></>}</>}>
      <div className="space-y-4 pb-12 sm:space-y-5 sm:pb-0">
        {/* a abertura: a folha que sobe uma vez — quem é você aqui, o próximo passo e o selo do que é essencial */}
        <section className="vitrine abrir" id="inicio">
          {escola.data?.capa_url && <div className="h-36 bg-cover bg-center sm:h-48" style={{ backgroundImage: `url(${escola.data.capa_url})` }} />}
          <div className="relative">
          {trilha?.personagem && <div className="vitrine-cena"><Negocio base={J.baseDe(trilha.personagem)} fase={trilha.estagio} pecas={trilha.pecas} avatar={trilha.avatar} className="h-full w-full" rotulo={`O seu negócio hoje, no estágio ${trilha.titulo}`} /></div>}
          <div className={cn("relative grid gap-5 p-5 sm:gap-8 sm:p-8 lg:min-h-[340px] lg:items-center", trilha?.personagem ? "-mt-8 lg:mt-0" : "lg:grid-cols-[1fr_auto]")}>
            <div className={cn("min-w-0", trilha?.personagem && "lg:max-w-[33rem]")}>
              <h1 className="text-[34px] font-semibold leading-[1.05] sm:text-[52px]">Olá, {d.cliente.nome.split(" ")[0]}.</h1>
              {!k && etapa === "encontro" ? <p className="mt-4 max-w-xl text-lg text-ink-muted">A sua entrada está completa. {assinar ? "Assine o contrato para conhecer o seu consultor e abrir a agenda." : "Estamos definindo o seu consultor e, assim que ele estiver pronto, a agenda aparece aqui."}</p> : !k ? <p className="mt-4 max-w-xl text-lg text-ink-muted">Você não tem um contrato ativo no momento. Fale com a sua consultoria.</p> : !ativo ? (
                <p className="mt-3 max-w-xl text-base leading-relaxed text-ink-muted sm:mt-4 sm:text-lg">{cap(k.tipo)} com <span className="text-ink">{k.especialista.nome}</span>. {k.situacao === "pausado" ? <>O contrato está pausado{k.retorno_em ? <>, com volta em <span className="text-ink">{dayMonth(k.retorno_em)}</span></> : null}.</> : "O contrato foi encerrado."} Tudo o que fizemos continua aqui para você consultar.</p>
              ) : (
                <p className="mt-3 max-w-xl text-base leading-relaxed text-ink-muted sm:mt-4 sm:text-lg">{cap(k.tipo)} com <span className="text-ink">{k.especialista.nome}</span>, até {dayMonth(k.fim)}.{d.processo ? <> Hoje é o dia {d.processo.dia}, na etapa <span className="text-ink">{FASE_TXT[d.processo.fase].replace(/ \(.*\)$/, "")}</span>.</> : null}</p>
              )}
              {(d.contratos?.length ?? 0) > 1 && (
                <div className="mt-5 flex flex-wrap gap-2" role="group" aria-label="Seus contratos">
                  {d.contratos!.map((x) => <button key={x.id} type="button" aria-pressed={x.id === k?.id} onClick={() => trocar(x.id)} className={cn("chip max-sm:h-10 max-sm:px-4", x.id === k?.id && "chip-on")}>{cap(x.tipo)} com {x.especialista.split(" ")[0]}</button>)}
                </div>
              )}
              {assinar && (
                <a href={assinar} className="mt-5 flex w-full max-w-xl items-center gap-5 rounded-[22px] bg-amber-500/15 px-5 py-4 text-left ring-1 ring-amber-500/40 transition hover:bg-amber-500/25" data-assinar>
                  <span className="h-11 w-1.5 shrink-0 rounded-full bg-amber-500" aria-hidden />
                  <span className="min-w-0 flex-1"><span className="block text-sm text-ink-muted">Seu próximo passo</span><span className="mt-0.5 block text-lg font-semibold">Assinar o contrato</span><span className="block text-sm text-ink-muted">Leva 1 minuto, com código no seu WhatsApp. É o que libera o seu acompanhamento completo.</span></span>
                </a>
              )}
              {ve("proximo") && k && ativo && ((fechada && !proximas.length) || faltaMarcar ? (
                <button type="button" onClick={() => irPara("marcar")} className="group mt-5 flex w-full max-w-xl items-center gap-4 rounded-[22px] bg-white/10 px-4 py-4 ring-1 ring-white/15 backdrop-blur-md text-left transition hover:bg-white/15 sm:mt-5 sm:gap-5 sm:px-5">
                  <span className="min-w-0 flex-1"><span className="block text-sm text-ink-muted">Seu próximo passo</span><span className="mt-0.5 block text-lg font-semibold leading-snug">{fechada ? "Deixar a conta pronta" : `Marcar o ${proximas.length ? "segundo" : "primeiro"} encontro com ${k.especialista.nome.split(" ")[0]}`}</span></span>
                  <span className="shrink-0 rounded-full bg-[var(--escola)] px-5 py-2.5 text-sm font-semibold text-white transition group-hover:scale-[1.03]">{fechada ? "Ver" : "Escolher"}</span>
                </button>
              ) : prox ? (
                <button type="button" onClick={() => nav(token ? `/c/${token}/t/${prox.id}` : `/meu/t/${prox.id}`)} className="group mt-5 flex w-full max-w-xl items-center gap-4 rounded-[22px] bg-white/10 px-4 py-4 ring-1 ring-white/15 backdrop-blur-md sm:gap-5 sm:px-5 text-left transition hover:bg-white/15">
                  <span className="min-w-0 flex-1"><span className="block text-sm text-ink-muted">Seu próximo passo{prox.prazo ? `, até ${dayMonth(prox.prazo)}` : ""}</span><span className="mt-0.5 line-clamp-2 block text-lg font-semibold leading-snug">{prox.titulo}</span></span>
                  <span className="shrink-0 rounded-full bg-[var(--escola)] px-5 py-2.5 text-sm font-semibold text-white transition group-hover:scale-[1.03]">Abrir</span>
                </button>
              ) : missao ? (
                <button type="button" onClick={() => irPara("trilha")} className="group mt-5 flex w-full max-w-xl items-center gap-4 rounded-[22px] bg-white/10 px-4 py-4 ring-1 ring-white/15 backdrop-blur-md text-left transition hover:bg-white/15 sm:mt-5 sm:gap-5 sm:px-5">
                  <span className="min-w-0 flex-1"><span className="block text-sm text-ink-muted">Sua próxima tarefa</span><span className="mt-0.5 line-clamp-2 block text-lg font-semibold leading-snug">{missao.titulo}</span></span>
                  <span className="shrink-0 rounded-full bg-[var(--escola)] px-5 py-2.5 text-sm font-semibold text-white transition group-hover:scale-[1.03]">Ver na trilha</span>
                </button>
              ) : trilha && !trilha.personagem ? <p className="mt-6 max-w-xl text-ink-muted sm:mt-5">Responda cinco perguntas logo abaixo e receba a sua trilha de vendedor a empresário do e-commerce.</p> : <p className="mt-5 max-w-xl text-ink-muted">Nenhuma tarefa aberta. {k.especialista.nome.split(" ")[0]} manda a próxima depois da reunião.</p>)}
            </div>
            {(!trilha?.personagem || j?.certificado) && j && j.resumo.obrigatorios > 0 && (
              <div className="flex items-center gap-5 lg:flex-col lg:text-center">
                <Selo feitos={j.resumo.cumpridos} total={j.resumo.obrigatorios} certificado={!!j.certificado} tamanho={innerWidth < 640 ? 112 : 148} />
                <div className="max-w-[12rem] text-sm text-ink-muted">{j.certificado ? <Link to={`/certificado/${j.certificado.codigo}`} className="font-semibold text-[var(--escola)] underline-offset-4 hover:underline">Ver o seu certificado</Link> : !ativo ? null : j.resumo.faltam ? <>{j.resumo.faltam === 1 ? "Falta" : "Faltam"} {j.resumo.faltam} para o seu certificado.</> : "Mínimo cumprido. O certificado sai no fim da consultoria."}</div>
              </div>
            )}
          </div>
          </div>
          {k && (
            <div className="relative grid border-t border-line bg-surface text-sm sm:grid-cols-2 lg:grid-cols-3 [&>*]:px-5 [&>*]:py-4 sm:[&>*]:px-8 max-sm:[&>*+*]:border-t sm:[&>*+*]:border-l [&>*]:border-line" data-resumo>
              {ativo && <button type="button" className="flex flex-col items-start text-left transition hover:bg-white/5" onClick={() => irPara(proximas[0] ? "reunioes" : "marcar")}>
                <span className="block text-ink-muted">Próxima reunião</span>
                <span className="mt-1 block text-lg font-semibold">{proximas[0] ? `${dayMonth(diaDe(proximas[0].inicio))}, às ${hora(proximas[0].inicio)}` : "Nenhuma marcada"}</span>
                <span className="block text-ink-muted">{proximas[0] ? `com ${k.especialista.nome.split(" ")[0]}` : fechada ? "Veja o que falta para abrir a agenda" : restantes ? "Escolha um horário" : `A cota de ${mesNome} já foi usada`}</span>
              </button>}
              <div>
                <p className="text-ink-muted">Suas reuniões</p>
                <p className="mt-1 text-lg font-semibold">{k.reunioes ? `${k.reunioes.feitas} de ${k.reunioes.total} feitas` : `${k.reunioes_por_mes} por mês`}</p>
                {k.reunioes && <div className="my-2 h-1.5 max-w-[220px] overflow-hidden rounded-full bg-white/15" aria-hidden><div className="h-full rounded-full bg-[var(--escola)]" style={{ width: `${Math.min(100, (k.reunioes.feitas / Math.max(1, k.reunioes.total)) * 100)}%` }} /></div>}
                <p className="text-ink-muted">{k.reunioes ? `${k.reunioes_por_mes} por mês. ` : ""}{!ativo ? null : restantes ? `Em ${mesNome}, ainda pode marcar ${restantes}.` : `A cota de ${mesNome} já foi usada.`}</p>
              </div>
              <div className="max-lg:col-span-full max-lg:!border-l-0 max-lg:border-t">
                <p className="text-ink-muted">O que você contratou</p>
                <p className="mt-1 text-lg font-semibold leading-snug">{k.produtos?.length ? k.produtos.join(", ") : cap(k.tipo)}</p>
                {(d.entregaveis?.length ?? 0) > 0 && (
                  <ul className="mt-2 space-y-1">
                    {d.entregaveis!.map((e) => {
                      const alvo = e.periodo === "mes" ? e.quantidade : e.devido, feito = e.periodo === "mes" ? e.feito_mes : e.feito_total, ult = e.ultimas[0];
                      return (
                        <li key={e.titulo} className="flex flex-wrap items-baseline gap-x-2 text-ink-muted">
                          <span className="font-semibold tabular-nums text-ink">{feito} de {alvo}</span>
                          <span>{e.titulo} {e.periodo === "mes" ? "neste mês" : "no contrato"}</span>
                          {ult?.link && <a href={ult.link} target="_blank" rel="noreferrer" className="underline underline-offset-2">ver a última entrega</a>}
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            </div>
          )}
        </section>

        {/* com a agenda fechada, isto é o próximo passo: vem antes de tudo */}
        {agenda && !agenda.aberta && k && ativo && agenda.itens.some((i) => i.estado !== "aprovado") && <ContaPronta agenda={agenda} contrato={assinar} canais={entrada.data.respostas.canais ?? entrada.data.sugestao.canais ?? []} onEnviar={enviarItem} />}

        {pedirNota.data && (
          <section className="secao" data-pedir-nota>
            <Avaliar base={base} fonte="reuniao" refId={pedirNota.data.id} pergunta={`Como foi a reunião de ${dayMonth(diaDe(pedirNota.data.inicio))} com ${pedirNota.data.consultor.split(" ")[0]}?`} />
          </section>
        )}

        <Dicas itens={entrada.data.dicas} onEntendi={(id) => salvarPasso({ id })} />

        {trilha && <JogoCliente key={trilha.contrato_id} jogo={trilha} base={base} no={no} raiz={token ? `/c/${token}` : "/meu"} />}

        {/* o acesso da equipe é pedido uma vez só: se falta apenas ele, quem pede é "Deixe a conta pronta" */}
        {d.implantacao && d.implantacao.faltam.some((f) => !agenda || !/subconta/i.test(f)) && (
          <section className="secao">
            <h2 className="titulo">Antes de começar</h2>
            <p className="mb-4 mt-1 max-w-2xl text-ink-muted">Para operar a sua conta precisamos de: {d.implantacao.faltam.join(", ")}. Leva 2 minutos.</p>
            <PreRequisitosForm inicial={d.implantacao.prerequisitos} salvando={salvarPre.isPending} onSalvar={(p) => salvarPre.mutate(p)} />
          </section>
        )}

        {(d.relatorios?.length ?? 0) > 0 && (
          <section className="secao">
            <h2 className="titulo">Relatório da semana</h2>
            <p className="mb-4 mt-1 text-ink-muted">Semana de {new Date(`${d.relatorios![0].semana}T12:00:00`).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" })}. O que foi feito, o que mudou nos números e o que vem agora.</p>
            <div className="max-w-2xl whitespace-pre-wrap break-words text-[15px] leading-relaxed">{d.relatorios![0].texto.replace(/\*([^*\n]+)\*/g, "$1")}</div>
            {d.relatorios!.length > 1 && (
              <details className="mt-6 text-sm">
                <summary className="cursor-pointer text-ink-muted">Semanas anteriores</summary>
                {d.relatorios!.slice(1).map((r) => <div key={r.semana} className="mt-4 max-w-2xl whitespace-pre-wrap break-words text-ink-muted">{r.texto.replace(/\*([^*\n]+)\*/g, "$1")}</div>)}
              </details>
            )}
          </section>
        )}


        {agenda?.aberta && k && ativo && agenda.itens.some((i) => i.estado !== "aprovado") && <ContaPronta agenda={agenda} contrato={assinar} canais={entrada.data.respostas.canais ?? entrada.data.sugestao.canais ?? []} onEnviar={enviarItem} />}
        {/* grid-cols-1: sem coluna declarada no celular, a faixa de dias de "Marcar reunião" alargava a página inteira */}
        <div className="grid grid-cols-1 items-start gap-4 sm:gap-5 empty:hidden lg:grid-cols-2 lg:[&>:only-child]:col-span-2">
        {veReunioes && k && (
          <section className="secao" id="reunioes">
            <h2 className="titulo">{ativo ? "Próximas reuniões" : "Suas reuniões"}</h2>
            {ativo && <ProximasReunioes itens={proximas} confirmando={confirmar.isPending ? confirmar.variables ?? null : null} onConfirmar={(id) => confirmar.mutate(id)} onCancelar={(id) => cancelar.mutate(id)}
              onRemarcar={(id) => { setRemarcando(id); setEscolhido(null); setTimeout(() => irPara("marcar")); }} />}
            {!agendaAberta && <ReunioesAnteriores itens={passadas} base={token ? `/c/${token}` : "/meu"} />}
          </section>
        )}
        {agendaAberta && k && (
          <div className="space-y-4 sm:space-y-5">
          <section className="secao" id="marcar">
            <h2 className="titulo">{remarcando ? "Escolha o novo horário" : "Marcar reunião"}</h2>
            <p className="mb-4 mt-1 text-ink-muted">{k.duracao_min} minutos com {k.especialista.nome.split(" ")[0]}. {etapa === "encontro" && !remarcando ? proximas.length ? "" : "É o seu primeiro encontro. " : ""}Marque com pelo menos 24 horas de antecedência.{remarcando && <button type="button" className="ml-2 underline" onClick={() => { setRemarcando(null); setEscolhido(null); }}>desistir de remarcar</button>}</p>
            <EscolherHorario base={`${base}/slots?contrato=${k.id}${remarcando ? `&ignorar=${remarcando}` : ""}`} escolhido={escolhido} onEscolher={setEscolhido} />
            {escolhido && (
              <div className="sticky bottom-[76px] z-20 mt-4 flex flex-col gap-3 rounded-[22px] bg-surface p-4 shadow-lg ring-2 ring-[var(--escola)] sm:static sm:flex-row sm:items-center sm:shadow-none">
                <span className="text-sm"><b>{cap(fullDate(diaDe(escolhido)))}</b> às <b>{hora(escolhido)}</b></span>
                <Button className="h-12 rounded-full text-[15px] sm:ml-auto sm:h-11" loading={marcar.isPending} onClick={() => marcar.mutate()}>{remarcando ? "Confirmar remarcação" : "Confirmar reunião"}</Button>
              </div>
            )}
          </section>
          {ve("reunioes") && passadas.length > 0 && <section className="secao"><ReunioesAnteriores itens={passadas} base={token ? `/c/${token}` : "/meu"} /></section>}
          </div>
        )}
        </div>

        {etapa === "encontro" && k && <EsperaEncontro marcado={proximas[0] ? `${fullDate(diaDe(proximas[0].inicio)).toLowerCase()}, às ${hora(proximas[0].inicio)}` : null} />}

        {ve("plano") && livre && k && d.tarefas.length > 0 && (
          <section className="secao" id="tarefas">
            <h2 className="titulo">Seu plano de ação</h2>
            {d.progresso != null && <div className="mb-4 mt-2 flex items-center gap-3"><div className="h-2 flex-1 overflow-hidden rounded-full bg-ink/10 sm:max-w-xs"><div className="h-full rounded-full bg-emerald-500" style={{ width: `${d.progresso}%` }} /></div><span className="whitespace-nowrap text-sm text-ink-muted">{d.progresso}% concluído</span></div>}
            <PlanoVisoes cliente tarefas={d.tarefas} chave={`cli-${token || "meu"}-${k.id}`} relatorioUrl={`${base}/relatorio?contrato=${k.id}`} nomeConsultor={k.especialista.nome.split(" ")[0]} onAbrir={(t) => nav(token ? `/c/${token}/t/${t.id}` : `/meu/t/${t.id}`)} />
          </section>
        )}

        {d.pagamento_situacao !== undefined && <section className="secao"><h2 className="titulo mb-3">Pagamentos</h2><SituacaoCliente s={d.pagamento_situacao} /></section>}
        {ve("pagamentos") && !!d.pagamentos?.length && (
          <section className="secao" id="pagamentos">
            <h2 className="titulo">Seus pagamentos</h2>
            <p className="mb-4 mt-1 max-w-2xl text-ink-muted">Acompanhe as parcelas e pague a próxima por aqui. Cada encontro libera conforme o valor pago.</p>
            <PagamentosCliente itens={d.pagamentos} />
          </section>
        )}

        {/* com personagem, a trilha já mostra estes itens */}
        {ve("jornada") && !trilha?.personagem && j && j.etapas.some((e) => e.itens.length) && (
          <section className="secao">
            <h2 className="titulo">Sua jornada</h2>
            <p className="mb-5 mt-1 max-w-2xl text-ink-muted">O caminho que {j.contrato.consultor.split(" ")[0]} montou para você. Os essenciais são o mínimo para colocar em prática o que foi combinado.</p>
            <JornadaCliente j={j} linkItem={(i) => (i.tipo === "tarefa" ? (token ? `/c/${token}/t/${i.ref_id}` : `/meu/t/${i.ref_id}`) : `${token ? `/c/${token}` : "/meu"}/curso/${i.curso_id}?aula=${i.ref_id}`)} />
          </section>
        )}

        {ve("aulas") && livre && <SuasAulas base={base} token={token} />}

        {ve("precos") && livre && <CalculadoraPrecos base={base} />}

        {ve("evolucao") && mkt && k && d.diagnosticos.length > 0 && (
          <section className="secao">
            <h2 className="titulo">Evolução da sua conta</h2>
            <p className="mb-3 text-sm text-ink-muted">Os números que {k.especialista.nome.split(" ")[0]} {ativo ? "registra" : "registrou"} a cada reunião.</p>
            <Evolucao itens={d.diagnosticos} />
          </section>
        )}

        {ve("planos") && d.planos.length > 0 && (
          <section className="secao">
            <h2 className="titulo">Resumo das reuniões</h2>
            <div className="mt-3 space-y-4">
              {d.planos.map((p) => (
                <article key={p.id} className="rounded-[18px] bg-canvas p-5">
                  <p className="text-sm text-ink-muted">Reunião de {dayMonth(diaDe(p.reuniao_em))}</p>
                  <TextoResumo texto={p.resumo} className="mt-2" />
                  {p.decisoes.length > 0 && <><p className="mt-4 text-sm font-semibold">Ficou definido</p><ul className="mt-1 list-disc space-y-1 pl-5">{p.decisoes.map((x, i) => <li key={i}>{x}</li>)}</ul></>}
                </article>
              ))}
            </div>
          </section>
        )}
      </div>
      <BarraCliente itens={[{ id: "inicio", rotulo: "Início", Icone: Home }, ...(trilha ? [{ id: "trilha", rotulo: "Trilha", Icone: Mapa }] : []), ...(veReunioes ? [{ id: "reunioes", rotulo: "Reuniões", Icone: CalendarDays }] : []),
        ...(ve("plano") && livre && k && d.tarefas.length ? [{ id: "tarefas", rotulo: "Tarefas", Icone: ListChecks, aviso: d.tarefas.filter((t) => t.status !== "feita" && t.responsavel === "cliente").length }] : []),
        ...(ve("pagamentos") && d.pagamentos?.length ? [{ id: "pagamentos", rotulo: "Pagar", Icone: CreditCard }] : []), ...(ve("aulas") && temAulas ? [{ id: "aulas", rotulo: "Aulas", Icone: BookOpen }] : []), ...(ve("precos") && livre && temPrecos ? [{ id: "precos", rotulo: "Preços", Icone: Calculator }] : [])]} />
      <Dialog open={!!feito} onOpenChange={(v) => !v && setFeito(null)} size="sm" title="Reunião confirmada" footer={<Button onClick={() => setFeito(null)}>Fechar</Button>}>
        {feito && (
          <div className="space-y-3 text-sm">
            <p><b>{cap(fullDate(diaDe(feito.inicio)))}</b> às <b>{hora(feito.inicio)}</b>.</p>
            {feito.link_sala && <p>Link da reunião: <a href={feito.link_sala} className="font-semibold text-brand-700 underline">{feito.link_sala}</a></p>}
            {feito.meet_link ? <a href={feito.meet_link} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 rounded-full bg-brand-700 px-4 py-2 font-semibold text-white"><Video className="h-4 w-4" />Link do Meet</a>
              : <p className="text-ink-muted">O convite com o link do Google Meet chega no seu e-mail{d.cliente.email ? ` (${d.cliente.email})` : ""}.</p>}
            <PerguntaEsforco base={base} momento="marcar" />
          </div>
        )}
      </Dialog>
    </ClienteShell>
  );
}

const cursosDoCliente = (base: string) => ({ queryKey: ["cliente-cursos", base], queryFn: () => api.get<{ trilha?: (AulaFixa & { motivo: string | null; etapa: string })[]; chaves: AulaFixa[]; proximos?: { id: string; label: string; faltam: number; cursos: number } | null; items: { id: string; titulo: string; descricao: string | null; capa_url: string | null; capa_vertical_url: string | null; secao: string | null; comecou: boolean; progresso: { feitas: number; total: number; pct: number } }[]; continuar: Continuar | null }>(`${base}/cursos`) });

/** Biblioteca (o cliente pode assistir tudo): cursos por seção, em pôster vertical como na escola da Kiwify. */
function SuasAulas({ base, token }: { base: string; token: string }) {
  const q = useQuery(cursosDoCliente(base));
  const [filtro, setFiltro] = useState<SituacaoCurso | null>(null);
  if (!q.data?.items.length && !q.data?.proximos) return null;
  const raiz = token ? `/c/${token}` : "/meu", c = q.data.continuar;
  const cursos = q.data.items.filter((k) => !filtro || situacaoDe(k) === filtro);
  return (
    <section className="secao" id="aulas">
      <h2 className="titulo">Suas aulas</h2>
      <p className="mb-4 mt-1 text-sm text-ink-muted">As aulas que o seu consultor separou para você. Assista no seu ritmo.</p>
      {q.data.proximos && <p className="mb-4 rounded-2xl bg-canvas p-4 text-sm" data-uso-area="aulas">{q.data.proximos.cursos === 1 ? "Mais 1 curso abre" : `Mais ${q.data.proximos.cursos} cursos abrem`} na etapa {q.data.proximos.label}. {q.data.proximos.faltam ? <>Para abrir, conclua {q.data.proximos.faltam === 1 ? "a tarefa que falta" : `as ${q.data.proximos.faltam} tarefas que faltam`} na sua jornada.</> : "Eles abrem quando o seu contrato chegar nessa etapa."}</p>}
      {c && <ContinuarAula c={c} para={`${raiz}/curso/${c.curso_id}?aula=${c.aula_id}`} />}
      {(() => { // a trilha pelo perfil: as próximas que ainda faltam
        const t = q.data.trilha ?? [], falta = t.filter((a) => !a.concluida);
        return t.length > 0 && <AulasFixas titulo="Separadas pelo seu consultor" texto={falta.length ? `Você já viu ${t.length - falta.length} de ${t.length}.` : `Você viu as ${t.length}.`} aulas={(falta.length ? falta : t).slice(0, 6)} para={(a) => `${raiz}/curso/${a.curso_id}?aula=${a.aula_id}`} />;
      })()}
      <AulasFixas titulo="Aulas-chave" texto="Comece por estas." aulas={q.data.chaves} para={(a) => `${raiz}/curso/${a.curso_id}?aula=${a.aula_id}`} />
      <FiltroCursos cursos={q.data.items} valor={filtro} onChange={setFiltro} className="mb-6" />
      <Estante cursos={cursos} para={(k) => `${raiz}/curso/${k.id}`} />
    </section>
  );
}
