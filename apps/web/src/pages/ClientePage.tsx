/**
 * Ficha do cliente no padrão do sistema Place2u: "‹ Clientes", nome grande, linha de dados (CNPJ · produtos · nicho ·
 * consultores), ações (Drive, link, Editar, ⋯) e abas em pílula (?aba=). A Visão geral abre com os avisos do que
 * precisa ser resolvido (cada um leva à aba certa), os números do mês, a leitura do Merovíngio e as próximas reuniões.
 */
import { EntregaveisContrato } from "@/components/EntregaveisContrato";
import { RelatorioSemanal } from "@/components/RelatorioSemanal";
import { ComunicacaoCliente } from "@/components/ComunicacaoCliente";
import { ImplantacaoContrato } from "@/components/ImplantacaoContrato";
import { MetaCiclo } from "@/components/MetaCiclo";
import { CofreAcessos } from "@/components/CofreAcessos";
import { PagamentosCliente, SituacaoCliente, type PagamentoCliente } from "@/components/placepay/PagamentosCliente";
import { useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { AlertTriangle, ArrowUpRight, ChevronLeft, Copy, FileSignature, MoreHorizontal, LineChart, Video } from "lucide-react";
import { api } from "@/lib/api";
import { podeTela, useMe } from "@/lib/session";
import { ConversaEquipe } from "@/components/ConversaEquipe";
import { ComportamentoCliente } from "@/components/ComportamentoCliente";
import { UsoDoPainelCliente } from "@/components/UsoDoPainelCliente";
import { PrecosDaFicha } from "@/components/cliente/CalculadoraPrecos";
import { TrilhaDoCliente } from "@/components/TrilhaDoCliente";
import { SaudeDoCliente } from "@/components/SaudeDoCliente";
import { RenovacaoDoCliente } from "@/components/Renovacao";
import { CartaoLeitura, MerovingioSVG, useMerovingio } from "@/components/Merovingio";
import { AZUL, LARANJA, CANAIS, diaDe, hora, type Evento } from "@/lib/agenda";
import { dateRange, dayMonth, fullDate, cap, phoneBR } from "@/lib/format";
import { Avatar, Badge, Button, Card, Dialog, Field, Input, LoadError, Menu, MenuContent, MenuItem, MenuTrigger, SectionTitle, Select, Spinner, Tabs, Textarea } from "@/components/ui";
import { cobranca as C, FAIXA_TXT, FASES, NICHOS, UFS, faixaFaturamento, normalizarNicho, regiaoDe, temas as T, type Fase } from "@place2u/domain";
import { KeyRound, Route } from "lucide-react";
import { DetalheEvento } from "@/components/EventoDialogs";
import { Evolucao, type Diag } from "@/components/Diagnostico";
import { ContratoAssinatura } from "@/components/ContratoAssinatura";
import { TarefaDialog, type Tarefa } from "@/components/PlanoAcao";
import { PlanoVisoes } from "@/components/PlanoVisoes";
import { usePersonalizar } from "@/components/PersonalizarTela";
import { MontarDoTexto, PlanoLista } from "@/components/PlanoRapido";
import { BotaoHistorico } from "@/components/Historico";
import { Search, Send, ShieldCheck } from "lucide-react";
import { cn } from "@/lib/cn";
import { FuncionariosCard, VideosAssistidos, type Funcionario } from "@/components/VideosCliente";
import { JornadaEditor, RelatorioConsumo } from "@/components/Jornada";
import { OnboardingDoCliente } from "@/components/onboarding/SituacaoCliente";
import { JogoEquipe } from "@/components/jogo/JogoEquipe";
import { useMarketplace } from "@/lib/consultoria";
import { ContratoResumo } from "@/components/ContratoResumo";
import { EquipeCliente } from "@/components/EquipeCliente";

interface Ficha {
  cliente: { id: string; nome: string; empresa: string | null; email: string | null; telefone: string | null; link: string; notion_url?: string | null; nivel: T.Nivel | null; onde_paramos: string | null; temas_feitos: Record<string, string>; cnpj: string | null; nicho: string | null; uf: string | null; faturamento_medio: number | string | null; produtos: string[]; drive_folder_id?: string | null };
  acesso: { email: string; ativo: boolean; ultimo_login: string | null; tem_senha: boolean } | null;
  /** o WhatsApp do sistema está conectado: dá para entrar com o código */
  codigo_whatsapp: boolean;
  entregas_alerta?: { faltam: number; dias: number; itens: string[] } | null;
  funcionarios?: Funcionario[];
  contratos: { id: string; tipo: "consultoria" | "assessoria"; inicio: string; fim: string; status: string; reunioes_por_mes: number; duracao_min: number; canais: string[]; especialista_id: string; especialista_nome: string; especialista_cor: string; especialista_foto: string | null; tarefas_feitas: number; tarefas_total: number; tarefas_atrasadas: number; reunioes_mes: number }[];
  reunioes: { id: string; contrato_id: string; titulo: string; inicio: string; fim: string; status: string; confirmacao: string; tipo: string; meet_link: string | null; link_sala: string | null; gravacao_status: string | null; arquivo_url: string | null; drive_link: string | null; plano_id: string | null; plano_aprovado_em: string | null; termometro: { nota: number; leitura: string } | null }[];
  tarefas: (Tarefa & { contrato_id: string })[];
  diagnosticos: Diag[];
}
const STATUS: Record<string, string> = { ativo: "bg-emerald-950/50 text-emerald-300 ring-emerald-900", pendente: "bg-amber-950/50 text-amber-300 ring-amber-900", pausado: "bg-surface text-ink-muted ring-line", encerrado: "bg-surface text-ink-muted ring-line", cancelado: "bg-coral-950 text-coral-700 ring-coral-900" };

export default function ClientePage() {
  const { id = "" } = useParams();
  const [params, setParams] = useSearchParams();
  const aba = (params.get("aba") ?? "geral") as Aba;
  const irPara = (a: Aba) => setParams(a === "geral" ? {} : { aba: a }, { replace: true });
  const [editar, setEditar] = useState(false);
  const me = useMe();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["ficha-cliente", id], queryFn: () => api.get<Ficha>(`/api/clientes/${id}/ficha`) });
  // Merovíngio: a leitura do contrato ativo deste cliente (mesma consulta do assistente; marketing não vê)
  const mv = useMerovingio(!!me.data && me.data.papel !== "marketing" && me.data.papel !== "cliente");
  const leiturasMv = (mv.data?.leituras ?? []).filter((l) => l.cliente_id === id);
  const [aberto, setAberto] = useState<Evento | null>(null);
  const [tarefaAberta, setTarefaAberta] = useState<string | null>(null);
  const [onde, setOnde] = useState<string | null>(null);
  const mkt = useMarketplace(); // diagnóstico por canal e canais só para marketplace
  const { ve, botao } = usePersonalizar("ficha-cliente", [{ id: "numeros", label: "Números do topo" }, { id: "onde", label: "Onde paramos" }, { id: "perfil", label: "Perfil do cliente" }, { id: "evolucao", label: "Evolução da conta" }, { id: "reunioes", label: "Reuniões" }, { id: "jornada", label: "Jornada do cliente" }, { id: "consumo", label: "Relatório: o que foi visto" }, { id: "plano", label: "Plano do cliente" }, { id: "videos", label: "Vídeos: quem assistiu" }, { id: "pagamentos", label: "Pagamentos (PlacePay)" }, { id: "contratos", label: "Contratos" }, { id: "processo", label: "Processo de treinamento" }, { id: "acesso", label: "Acesso do cliente" }, { id: "diag", label: "Último diagnóstico" }]);
  const enviarLicoes = useMutation({ mutationFn: (contratoId: string) => api.post<{ enviados: number }>(`/api/contratos/${contratoId}/enviar-licoes`, {}), onSuccess: (r) => toast.success(`${r.enviados} dever(es) de casa na fila do WhatsApp do cliente.`), onError: (e) => toast.error((e as Error).message) });
  const mover = useMutation({
    mutationFn: async ({ t, c }: { t: Tarefa; c: "a_fazer" | "fazendo" | "revisar" | "feito" }) => {
      if (c === "feito") return api.patch(`/api/tarefas/${t.id}`, { status: "feita" });
      if (t.status === "feita") await api.patch(`/api/tarefas/${t.id}`, { status: "aberta" });
      return api.patch(`/api/tarefas/${t.id}/mfit`, { andamento: c });
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["ficha-cliente", id] }), onError: (e) => toast.error((e as Error).message),
  });
  const mfit = useMutation({ mutationFn: (b: { nivel?: T.Nivel | null; onde_paramos?: string | null; cnpj?: string | null; nicho?: string | null; uf?: string | null; faturamento_medio?: number | null }) => api.patch(`/api/clientes/${id}/mfit`, b), onSuccess: () => { toast.success("Salvo."); qc.invalidateQueries({ queryKey: ["ficha-cliente", id] }); }, onError: (e) => toast.error((e as Error).message) });
  if (q.error) return <div className="page py-6"><LoadError error={q.error} retry={() => q.refetch()} /></div>;
  if (!q.data) return <div className="flex h-[40vh] items-center justify-center"><Spinner className="h-7 w-7" /></div>;
  const { cliente: cl, contratos, reunioes, tarefas, diagnosticos } = q.data;
  // o mesmo contrato que o painel do cliente usa: o ativo mais recente (assim plano e jornada editados aqui são os que ele vê)
  const ativo = contratos.filter((k) => k.status === "ativo").sort((a, b) => String((b as { criado_em?: string }).criado_em ?? "").localeCompare(String((a as { criado_em?: string }).criado_em ?? "")))[0] ?? contratos[0];
  const agora = new Date().toISOString();
  const proximas = reunioes.filter((r) => r.status === "marcado" && r.fim >= agora).sort((a, b) => a.inicio.localeCompare(b.inicio));
  const passadas = reunioes.filter((r) => !proximas.includes(r));
  const feitas = tarefas.filter((t) => t.status === "feita").length, progresso = tarefas.length ? Math.round((100 * feitas) / tarefas.length) : null;
  const ultimo = [...diagnosticos].reverse()[0];
  const naoMkt = me.data?.papel !== "marketing", recarregar = () => void qc.invalidateQueries({ queryKey: ["ficha-cliente", id] });
  // liderança não mexe no plano dos outros: orienta quem conduz (consultor ou CS) — a API confere o mesmo
  const soOrienta = !!me.data && !me.data.isAdmin && !!me.data.lider && me.data.especialistaId !== ativo?.especialista_id && me.data.cargo !== "Sucesso do cliente";
  const conduz = naoMkt && !soOrienta;
  const equipe = [...new Map(contratos.filter((k) => k.status === "ativo").map((k) => [k.especialista_id, { id: k.especialista_id, nome: k.especialista_nome, foto: k.especialista_foto }])).values()];
  const ABAS: { value: Aba; label: string; count?: number }[] = [
    { value: "geral", label: "Visão geral" },
    { value: "reunioes", label: "Reuniões", count: proximas.length },
    { value: "plano", label: "Plano de ação", count: ativo?.tarefas_atrasadas },
    ...(naoMkt ? [{ value: "jornada" as Aba, label: "Jornada" }] : []),
    ...(mkt ? [{ value: "canais" as Aba, label: "Canais" }] : []),
    { value: "contratos", label: "Contratos" },
    ...(me.data && podeTela(me.data, "/canais") ? [{ value: "equipe" as Aba, label: "Equipe" }] : []),
    ...(naoMkt ? [{ value: "pagamentos" as Aba, label: "Pagamentos" }, { value: "acesso" as Aba, label: "Acesso" }] : []),
  ];
  // o que precisa ser resolvido, cada aviso leva à aba onde se resolve
  const diaDoMes = new Date().getDate();
  const diasParaVencer = ativo ? Math.ceil((new Date(ativo.fim).getTime() - Date.now()) / 86_400_000) : null;
  const ea = q.data.entregas_alerta;
  const avisos: AvisoT[] = [
    ...(ea ? [{ titulo: `Faltam ${ea.faltam} entrega(s) do mês e o mês acaba em ${ea.dias} dia(s)`, texto: `${ea.itens.join(", ")}. O cliente vê feito/combinado no portal: entregue ou combine a troca por escrito.`, acao: "Ver entregas", aba: "contratos" as Aba }] : []),
    ...(ativo && ativo.tarefas_atrasadas > 0 ? [{ titulo: `${ativo.tarefas_atrasadas} tarefa(s) do plano com prazo vencido`, texto: "O cliente fica sem avançar e a próxima reunião começa cobrando o que ficou para trás. Reveja os prazos ou cobre a entrega.", acao: "Ver o plano de ação", aba: "plano" as Aba }] : []),
    ...(ativo?.status === "ativo" && ativo.reunioes_mes === 0 && diaDoMes >= 10 && proximas.length === 0 ? [{ titulo: "Nenhuma reunião neste mês", texto: `Já é dia ${diaDoMes} e a cota de ${ativo.reunioes_por_mes} reunião(ões) não começou. Cliente sem reunião é o primeiro sinal de saída.`, acao: "Ver reuniões", aba: "reunioes" as Aba }] : []),
    ...(ativo?.status === "ativo" && diasParaVencer != null && diasParaVencer >= 0 && diasParaVencer <= 30 ? [{ titulo: `Contrato vence em ${diasParaVencer} dia(s)`, texto: `Termina em ${dayMonth(ativo.fim)}. Prepare a renovação com os resultados do período antes da última reunião.`, acao: "Ver contratos", aba: "contratos" as Aba }] : []),
  ];
  const abrir = (r: Ficha["reunioes"][number]) => setAberto({ id: r.id, especialista_id: ativo?.especialista_id ?? "", tipo: r.tipo, titulo: r.titulo, inicio: r.inicio, fim: r.fim, contrato_id: r.contrato_id, cliente_id: cl.id, cliente_nome: cl.nome, cliente_empresa: cl.empresa, meet_link: r.meet_link, sala: null, origem: "sistema", status: r.status, confirmacao: r.confirmacao, contrato_tipo: ativo?.tipo ?? null } as unknown as Evento);
  return (
    <div className="page py-6">
      <Link to="/clientes" className="mb-4 inline-flex items-center gap-1 text-[15px] font-medium text-brand-600 hover:underline"><ChevronLeft className="h-4 w-4" />Clientes</Link>
      <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">{cl.empresa || cl.nome}</h1>
      <div className="mt-2 flex flex-wrap items-center gap-x-2.5 gap-y-1.5 text-[15px] text-ink-muted">
        {[cl.cnpj, cl.produtos?.length ? cl.produtos.join(" · ") : null, cl.nicho, cl.empresa ? cl.nome : null, cl.telefone ? phoneBR(cl.telefone) : null].filter(Boolean).map((x, i) => <span key={i} className="flex items-center gap-2.5">{i > 0 && <span aria-hidden className="text-ink-soft">·</span>}{x}</span>)}
        {equipe.length > 0 && <span className="flex items-center gap-2"><span aria-hidden className="text-ink-soft">·</span>
          <span className="flex -space-x-1.5">{equipe.slice(0, 5).map((e) => <Avatar key={e.id} name={e.nome} src={e.foto} className="h-7 w-7 text-[10px] ring-2 ring-canvas" />)}</span>
          {equipe.length === 1 ? equipe[0]!.nome : "Consultores"}</span>}
      </div>
      <div className="mt-5 flex flex-wrap items-center gap-2">
        {cl.drive_folder_id && <a href={`https://drive.google.com/drive/folders/${cl.drive_folder_id}`} target="_blank" rel="noreferrer" className="inline-flex h-11 items-center gap-1.5 rounded-full bg-surface px-5 text-[15px] font-semibold hover:bg-line/60">Abrir pasta no Drive<ArrowUpRight className="h-4 w-4" /></a>}
        <Button variant="secondary" onClick={() => navigator.clipboard.writeText(cl.link).then(() => toast.success("Link do cliente copiado."))}><Copy className="h-4 w-4" />Copiar link do cliente</Button>
        <Button variant="secondary" onClick={() => setEditar(true)}>Editar</Button>
        <Menu>
          <MenuTrigger className="grid h-11 w-11 place-items-center rounded-full bg-surface hover:bg-line/60" aria-label="Mais ações"><MoreHorizontal className="h-5 w-5" /></MenuTrigger>
          <MenuContent align="start">
            <a href={cl.link} target="_blank" rel="noreferrer"><MenuItem icon={ArrowUpRight}>Abrir o painel do cliente</MenuItem></a>
            {ativo && <Link to={`/contratos/${ativo.id}/dossie`}><MenuItem icon={ShieldCheck}>Dossiê do contrato</MenuItem></Link>}
          </MenuContent>
        </Menu>
        <span className="ml-auto">{botao}</span>
      </div>

      <Tabs className="mb-6 mt-6" value={aba} onChange={irPara} items={ABAS} />

      {aba === "geral" && <>
      {avisos.length > 0 && <div className="mb-5 space-y-3">{avisos.map((a) => <Aviso key={a.titulo} {...a} onAcao={() => irPara(a.aba)} />)}</div>}
      {ve("numeros") && <>
      <div className="mb-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Numero label="Reuniões no mês" valor={ativo ? `${ativo.reunioes_mes} / ${ativo.reunioes_por_mes}` : "—"} sub={ativo ? `${ativo.tipo} · até ${dayMonth(ativo.fim)}` : "sem contrato ativo"} cor={ativo?.tipo === "assessoria" ? LARANJA : AZUL} />
        <Numero label="Plano de ação" valor={progresso == null ? "—" : `${progresso}%`} sub={`${feitas} de ${tarefas.length} tarefas feitas`} barra={progresso ?? 0} />
        <Numero label="Atrasadas" valor={String(ativo?.tarefas_atrasadas ?? 0)} sub="tarefas com prazo vencido" cor={(ativo?.tarefas_atrasadas ?? 0) > 0 ? "#dd3c20" : "#047857"} />
        <Numero label="Última nota" valor={ultimo?.nota != null ? `${ultimo.nota}/10` : "—"} sub={ultimo ? `${CANAIS.find((x) => x.value === ultimo.canal)?.label ?? ultimo.canal} · ${dayMonth(ultimo.registrado_em)}` : "sem diagnóstico"} />
      </div>
      </>}
      {id && ["admin", "head", "especialista"].includes(me.data?.papel ?? "") && <div className="mb-5"><SaudeDoCliente id={id} /></div>}
      {id && ["admin", "head", "especialista"].includes(me.data?.papel ?? "") && <div className="mb-5"><RenovacaoDoCliente id={id} /></div>}
      {leiturasMv.length > 0 && (
        <section className="mb-5">
          <div className="mb-2 flex items-center gap-2"><MerovingioSVG size={28} /><h2 className="font-semibold">Leitura do Merovíngio</h2><span className="text-xs text-ink-muted">causalidade: o que está acontecendo, o que derrubaria a leitura e as jogadas em ordem</span></div>
          <div className="grid gap-3 lg:grid-cols-2">{leiturasMv.map((l) => <CartaoLeitura key={l.contrato_id} l={l} />)}</div>
        </section>
      )}
      {id && ["admin", "head", "especialista"].includes(me.data?.papel ?? "") && <div className="mb-5"><ComportamentoCliente id={id} /></div>}
      {id && ["admin", "head", "especialista"].includes(me.data?.papel ?? "") && <div className="mb-5"><UsoDoPainelCliente id={id} /></div>}
      {id && ["admin", "head", "especialista"].includes(me.data?.papel ?? "") && <div className="mb-5"><TrilhaDoCliente id={id} /></div>}
      <div className="grid gap-4 lg:grid-cols-2">
          {ve("onde") && <>
          <Card className="border-amber-900 bg-amber-950/50 p-5">
            <div className="mb-2 flex flex-wrap items-center gap-2"><h2 className="font-semibold">📍 Onde paramos</h2><span className="text-xs text-ink-muted">o fio da meada da consultoria</span>
              <Select value={cl.nivel ?? ""} onChange={(e) => mfit.mutate({ nivel: (e.target.value || null) as T.Nivel | null })} className="ml-auto h-8 w-auto py-0 text-xs"><option value="">Nível do cliente?</option>{T.NIVEIS.map((n) => <option key={n} value={n}>{T.NIVEL_TXT[n]}</option>)}</Select></div>
            <Textarea value={onde ?? cl.onde_paramos ?? ""} onChange={(e) => setOnde(e.target.value)} onBlur={() => { if (onde != null && onde !== (cl.onde_paramos ?? "")) mfit.mutate({ onde_paramos: onde }); }} placeholder="Em que ponto da consultoria o cliente está. Atualizado sozinho quando um plano é aprovado." className="min-h-[56px] bg-surface text-sm" />
            {Object.keys(cl.temas_feitos ?? {}).length > 0 && <p className="mt-2 text-xs text-ink-muted">🏷 {Object.keys(cl.temas_feitos).length} tema(s) já abordados: {Object.keys(cl.temas_feitos).slice(0, 8).map((k) => T.temaPorId(k)?.titulo ?? k).join(" · ")}{Object.keys(cl.temas_feitos).length > 8 ? " …" : ""}</p>}
            <p className="mt-1 text-xs text-ink-muted">💡 Próximos temas pelo nível: {T.sugerirTemas(cl.nivel, ativo?.canais ?? [], cl.temas_feitos ?? {}, 3).map((t) => t.titulo).join(" · ") || "—"}</p>
          </Card>
          </>}
      <Card className="p-5">
        <SectionTitle title="Próximas reuniões" subtitle="As marcadas daqui para frente · a confirmação é do cliente" action={reunioes.length > 0 ? <button type="button" onClick={() => irPara("reunioes")} className="text-sm font-semibold text-brand-600 hover:underline">Ver todas</button> : undefined} />
        {proximas.length === 0 ? <p className="text-sm text-ink-muted">Nenhuma reunião marcada. O cliente marca pelo link dele ou a equipe marca na Agenda.</p> : (
          <ul className="divide-y divide-line">{proximas.slice(0, 4).map((r) => (
            <li key={r.id} className="flex items-center gap-3 py-2.5 text-sm"><span className="w-28 shrink-0"><b>{dayMonth(diaDe(r.inicio))}</b> <span className="text-ink-muted">{hora(r.inicio)}</span></span>
              <button type="button" onClick={() => abrir(r)} className="min-w-0 flex-1 truncate text-left hover:underline">{r.titulo.replace(/^\[Place2u\]\s*/, "")}</button>
              <Badge tone={r.confirmacao === "confirmado" ? "bg-emerald-950/50 text-emerald-300 ring-emerald-900" : "bg-amber-950/50 text-amber-300 ring-amber-900"}>{r.confirmacao === "confirmado" ? "confirmada" : "aguardando"}</Badge></li>))}</ul>
        )}
      </Card>
      </div>
      </>}

      {aba === "contratos" && <div className="grid gap-4 lg:grid-cols-2">
          {naoMkt && <EquipeCliente clienteId={cl.id} />}
          {!!me.data && ["admin", "head", "especialista"].includes(me.data.papel) && <Card className="p-5"><h2 className="mb-3 font-semibold">Comunicação com o cliente</h2><ComunicacaoCliente clienteId={cl.id} /></Card>}
          {ve("contratos") && <>
          <Card className="p-5">
            <h2 className="mb-3 flex items-center gap-2 font-semibold"><FileSignature className="h-[18px] w-[18px] text-ink-muted" />Contratos</h2>
            {contratos.length === 0 ? <p className="text-sm text-ink-muted">Nenhum contrato. <Link to="/contratos" className="underline">Criar em Contratos</Link>.</p> : contratos.map((k) => (
              <div key={k.id} className="mb-2 rounded-2xl border border-line p-3 text-sm" style={{ boxShadow: `inset 4px 0 0 ${k.tipo === "assessoria" ? LARANJA : AZUL}` }}>
                <div className="flex items-center gap-2"><b className="capitalize">{k.tipo}</b><Badge tone={STATUS[k.status]}>{k.status}</Badge></div>
                <p className="mt-1 text-ink-muted">{dateRange(k.inicio, k.fim)} · {k.duracao_min} min por reunião</p>
                <ContratoResumo k={k} podeEditar={!!me.data?.isAdmin} onMudou={() => qc.invalidateQueries({ queryKey: ["ficha-cliente", id] })} />
                <Link to={`/especialistas/${k.especialista_id}`} className="mt-2 flex items-center gap-2 rounded-xl bg-canvas p-2 hover:bg-surface"><Avatar name={k.especialista_nome} src={k.especialista_foto} className="h-8 w-8 text-xs" /><span className="min-w-0"><span className="block truncate font-semibold">{k.especialista_nome}</span><span className="block text-xs text-ink-muted">consultor · {k.reunioes_mes}/{k.reunioes_por_mes} no mês</span></span></Link>
                <ContratoAssinatura contratoId={k.id} />
                <EntregaveisContrato contratoId={k.id} podeEditar={!!me.data?.isAdmin || me.data?.papel === "administrativo"} />
                {k.status === "ativo" && <ImplantacaoContrato contratoId={k.id} />}
                {k.status === "ativo" && <MetaCiclo contratoId={k.id} />}
                {k.status === "ativo" && <RelatorioSemanal contratoId={k.id} />}
              </div>
            ))}
          </Card>
          </>}
          {ve("processo") && <>
          {ativo && ativo.status === "ativo" && me.data?.papel !== "marketing" && <ProcessoCard contratoId={ativo.id} onAplicou={() => qc.invalidateQueries({ queryKey: ["ficha-cliente", id] })} />}
          </>}
      </div>}

      {aba === "reunioes" && <>
          {ve("reunioes") && <>
          <Card className="p-5">
            <h2 className="mb-3 flex items-center gap-2 font-semibold"><Video className="h-[18px] w-[18px] text-ink-muted" />Reuniões <span className="text-ink-soft">{reunioes.length}</span></h2>
            {reunioes.length === 0 ? <p className="text-sm text-ink-muted">Nenhuma reunião ainda. O cliente marca pelo link dele ou a equipe marca na Agenda.</p> : (
              <ul className="divide-y divide-line">
                {[...proximas, ...passadas].map((r) => (
                  <li key={r.id} className="flex flex-wrap items-center gap-3 py-2.5 text-sm">
                    <span className="w-28 shrink-0"><b>{dayMonth(diaDe(r.inicio))}</b> <span className="text-ink-muted">{hora(r.inicio)}</span></span>
                    <button type="button" onClick={() => abrir(r)} className="min-w-0 flex-1 truncate text-left hover:underline">{r.titulo.replace(/^\[Place2u\]\s*/, "")}</button>
                    {r.status === "marcado" && r.fim >= agora && <Badge tone={r.confirmacao === "confirmado" ? "bg-emerald-950/50 text-emerald-300 ring-emerald-900" : "bg-amber-950/50 text-amber-300 ring-amber-900"}>{r.confirmacao === "confirmado" ? "confirmada" : "aguardando confirmação"}</Badge>}
                    {r.status === "realizado" && <Badge tone="bg-emerald-950/50 text-emerald-300 ring-emerald-900">realizada</Badge>}
                    {r.status === "faltou" && <Badge tone="bg-coral-950 text-coral-700 ring-coral-900">faltou</Badge>}
                    {r.termometro && <Badge tone={r.termometro.leitura === "vendendo" ? "bg-emerald-950/50 text-emerald-300 ring-emerald-900" : r.termometro.leitura === "perdendo" ? "bg-coral-950 text-coral-700 ring-coral-900" : undefined}>{r.termometro.leitura} {r.termometro.nota}</Badge>}
                    {r.plano_aprovado_em && <Badge>plano aprovado</Badge>}
                    {r.drive_link ? <a href={r.drive_link} target="_blank" rel="noreferrer" className="text-xs font-semibold text-brand-700 hover:underline">Gravação no Drive</a> : r.arquivo_url ? <a href={r.arquivo_url} target="_blank" rel="noreferrer" className="text-xs font-semibold text-brand-700 hover:underline">Gravação</a> : r.gravacao_status ? <span className="text-xs text-ink-soft">{r.gravacao_status}</span> : null}
                  </li>
                ))}
              </ul>
            )}
          </Card>
          </>}
      </>}

      {aba === "plano" && <div className="space-y-4">
          {ve("plano") && <>
          <Card className="p-5">
            <div className="mb-3 flex flex-wrap items-center gap-2">
              <h2 className="mr-auto font-semibold">Plano do cliente <span className="text-sm font-normal text-ink-muted">· {feitas} de {tarefas.length} feitas</span></h2>
              {naoMkt && ativo && <>
                <BotaoHistorico url={`/api/contratos/${ativo.id}/plano/historico`} onMudou={recarregar} />
                <Menu>
                  <MenuTrigger className="grid h-10 w-10 place-items-center rounded-full hover:bg-canvas" aria-label="Mais ações do plano"><MoreHorizontal className="h-5 w-5" /></MenuTrigger>
                  <MenuContent>
                    <Link to={`/treinos?contrato=${ativo.id}`}><MenuItem icon={Search}>Pôr aulas e treinos no plano</MenuItem></Link>
                    {ativo.status === "ativo" && <MenuItem icon={Send} onSelect={() => enviarLicoes.mutate(ativo.id)}>Enviar ao WhatsApp do cliente</MenuItem>}
                    <Link to={`/contratos/${ativo.id}/dossie`}><MenuItem icon={ShieldCheck}>Dossiê com as provas</MenuItem></Link>
                  </MenuContent>
                </Menu>
              </>}
            </div>
            {soOrienta && <p className="hint mb-3">A liderança não mexe no plano: oriente o consultor ou o CS a resolver e mostre como.</p>}
            {conduz && ativo?.status === "ativo" && <div className="mb-5 rounded-2xl bg-canvas p-4"><MontarDoTexto key={ativo.id} contratoId={ativo.id} onFeito={recarregar} /></div>}
            {ativo ? <PlanoVisoes lista={<PlanoLista contratoId={ativo.id} tarefas={tarefas.filter((t) => (t as { contrato_id?: string }).contrato_id === ativo.id)} onAbrir={(t) => setTarefaAberta(t.id)} onMudou={recarregar} podeEditar={conduz} />} tarefas={tarefas} chave={ativo.id} relatorioUrl={`/api/contratos/${ativo.id}/relatorio`} onAbrir={(t) => setTarefaAberta(t.id)} onMover={me.data?.papel !== "marketing" ? (t, c) => mover.mutate({ t, c }) : undefined} />
              : <p className="text-sm text-ink-muted">Sem contrato.</p>}
          </Card>
          </>}
          {ve("videos") && me.data?.papel !== "marketing" && <VideosAssistidos clienteId={id} />}
      </div>}

      {aba === "jornada" && <div className="space-y-4">
          {me.data?.papel !== "marketing" && <OnboardingDoCliente clienteId={id} />}
          {ve("jornada") && ativo && me.data?.papel !== "marketing" && <JogoEquipe contratoId={ativo.id} />}
          {ve("jornada") && ativo && me.data?.papel !== "marketing" && <JornadaEditor contratoId={ativo.id} linkCliente={cl.link} gestao={!!(me.data?.isAdmin || me.data?.papel === "head")} />}
          {ve("consumo") && ativo && me.data?.papel !== "marketing" && <RelatorioConsumo contratoId={ativo.id} />}
      </div>}

      {aba === "canais" && <div className="grid gap-4 lg:grid-cols-[1fr_340px]">
        <div className="space-y-4">
          {id && me.data?.papel !== "marketing" && <PrecosDaFicha clienteId={id} />}
          {ve("evolucao") && mkt && <>
          <Card className="p-5">
            <h2 className="mb-3 flex items-center gap-2 font-semibold"><LineChart className="h-[18px] w-[18px] text-ink-muted" />Evolução da conta</h2>
            <Evolucao itens={diagnosticos} />
            {diagnosticos.length > 0 && <p className="mt-2 text-xs text-ink-muted">O diagnóstico é registrado pelo consultor no painel da reunião (Depois da reunião → Diagnóstico da conta).</p>}
          </Card>
          </>}
          {ve("perfil") && <>
          <PerfilCard cl={cl} salvar={(b) => mfit.mutate(b)} />
          </>}
        </div>
        <div className="space-y-4">
          {ve("diag") && mkt && <>
          {ultimo && <Card className="p-5"><h2 className="mb-2 font-semibold">Último diagnóstico</h2><p className="text-xs text-ink-muted">{cap(fullDate(ultimo.registrado_em))} · {CANAIS.find((x) => x.value === ultimo.canal)?.label ?? ultimo.canal}</p>
            <dl className="mt-2 grid grid-cols-2 gap-2 text-sm">{[["Vendas", ultimo.vendas == null ? "—" : `R$ ${Number(ultimo.vendas).toLocaleString("pt-BR")}`], ["Reputação", ultimo.reputacao == null ? "—" : `${ultimo.reputacao}/100`], ["Anúncios", ultimo.anuncios ?? "—"], ["ACOS", ultimo.acos == null ? "—" : `${ultimo.acos}%`]].map(([k, v]) => <div key={String(k)} className="rounded-xl bg-canvas p-2"><dt className="text-[11px] text-ink-muted">{k}</dt><dd className="font-bold">{v as string}</dd></div>)}</dl>
            {ultimo.observacao && <p className="mt-2 text-sm">{ultimo.observacao}</p>}</Card>}
          </>}
        </div>
      </div>}

      {aba === "pagamentos" && <>
          {ve("pagamentos") && me.data?.papel !== "marketing" && <PagamentosDaFicha clienteId={id} />}
      </>}

      {aba === "equipe" && <ConversaEquipe canal={cl.id} className="h-[70dvh] min-h-[420px]" />}
      {aba === "acesso" && <div className="grid gap-4 lg:grid-cols-2">
          {ve("acesso") && <>
          {me.data?.papel !== "marketing" && <AcessoCard clienteId={id} email={cl.email} telefone={cl.telefone} linkSemSenha={cl.link} codigo={q.data.codigo_whatsapp && !!cl.telefone} acesso={q.data.acesso} onMudou={() => qc.invalidateQueries({ queryKey: ["ficha-cliente", id] })} />}
          {me.data?.papel !== "marketing" && <CofreAcessos clienteId={id} />}
          {me.data?.papel !== "marketing" && <FuncionariosCard clienteId={id} funcionarios={q.data.funcionarios ?? []} onMudou={() => qc.invalidateQueries({ queryKey: ["ficha-cliente", id] })} />}
          </>}
      </div>}

      {editar && <EditarCliente cl={cl} onClose={() => setEditar(false)} onSalvo={() => { setEditar(false); qc.invalidateQueries({ queryKey: ["ficha-cliente", id] }); }} />}
      <DetalheEvento e={aberto} onClose={() => { setAberto(null); qc.invalidateQueries({ queryKey: ["ficha-cliente", id] }); }} />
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

/** Perfil que segmenta os treinos (como no Notion "Clientes - Ativos" e no CRM): CNPJ, nicho, UF, faturamento médio, produtos. */
function PerfilCard({ cl, salvar }: { cl: Ficha["cliente"]; salvar: (b: { cnpj?: string | null; nicho?: string | null; uf?: string | null; faturamento_medio?: number | null }) => void }) {
  const [fat, setFat] = useState<string | null>(null);
  const [cnpj, setCnpj] = useState<string | null>(null);
  const valor = cl.faturamento_medio == null ? null : Number(cl.faturamento_medio);
  const faixa = faixaFaturamento(valor), canon = normalizarNicho(cl.nicho), regiao = regiaoDe(cl.uf);
  const nichoNaLista = !cl.nicho || NICHOS.includes(cl.nicho);
  return (
    <Card className="p-5">
      <div className="mb-3 flex flex-wrap items-center gap-2"><h2 className="font-semibold">Perfil do cliente</h2><span className="text-xs text-ink-muted">segmenta os treinos: nicho · região · faixa de faturamento</span>
        <span className="ml-auto flex flex-wrap gap-1">{canon && <Badge tone="bg-sky-950/50 text-sky-300 ring-sky-900">{canon}</Badge>}{regiao && <Badge tone="bg-emerald-950/50 text-emerald-300 ring-emerald-900">{regiao}</Badge>}{faixa && <Badge tone="bg-amber-950/50 text-amber-300 ring-amber-900">{FAIXA_TXT[faixa]}</Badge>}</span></div>
      <div className="grid gap-3 sm:grid-cols-4">
        <label className="text-xs text-ink-muted">Nicho<Select value={cl.nicho ?? ""} onChange={(e) => salvar({ nicho: e.target.value || null })} className="mt-1 h-9 text-sm"><option value="">—</option>{!nichoNaLista && <option value={cl.nicho!}>{cl.nicho}</option>}{NICHOS.map((n) => <option key={n} value={n}>{n}</option>)}</Select></label>
        <label className="text-xs text-ink-muted">UF<Select value={cl.uf ?? ""} onChange={(e) => salvar({ uf: e.target.value || null })} className="mt-1 h-9 text-sm"><option value="">—</option>{UFS.map((u) => <option key={u} value={u}>{u}</option>)}</Select></label>
        <label className="text-xs text-ink-muted">Faturamento médio/mês (R$)<Input type="number" min={0} value={fat ?? (valor ?? "")} onChange={(e) => setFat(e.target.value)} onBlur={() => { if (fat != null) salvar({ faturamento_medio: fat === "" ? null : Number(fat) }); setFat(null); }} className="mt-1 h-9 text-sm" /></label>
        <label className="text-xs text-ink-muted">CNPJ<Input value={cnpj ?? cl.cnpj ?? ""} onChange={(e) => setCnpj(e.target.value)} onBlur={() => { if (cnpj != null && cnpj !== (cl.cnpj ?? "")) salvar({ cnpj: cnpj || null }); setCnpj(null); }} className="mt-1 h-9 text-sm" /></label>
      </div>
      {cl.produtos?.length > 0 && <div className="mt-3"><p className="mb-1 text-xs text-ink-muted">Produtos contratados (dos contratos)</p><div className="flex flex-wrap gap-1">{cl.produtos.map((p: string) => <span key={p} className="rounded-full bg-brand-50 px-2 py-0.5 text-[11px] font-semibold text-brand-900">{p}</span>)}</div></div>}
    </Card>
  );
}

interface Processo { perfil: { nicho_canonico: string | null; regiao: string | null; faixa: string | null }; fase_atual: Fase; dia: number; fases: { id: Fase; label: string; curto: string; descricao: string; servem: number; aplicados: number; feitos: number; treinos: { id: string; titulo: string; responsavel: string; prazo_dias: number; semana: number | null; serve: boolean; tarefa_id: string | null; tarefa_status: string | null; fonte: string | null }[] }[] }
/** Processo de treinamento do contrato: fases da jornada, o que serve ao perfil, o que já virou tarefa; botões para aplicar. */
function ProcessoCard({ contratoId, onAplicou }: { contratoId: string; onAplicou: () => void }) {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["processo", contratoId], queryFn: () => api.get<Processo>(`/api/contratos/${contratoId}/processo`) });
  const [aberta, setAberta] = useState<Fase | null>(null);
  const aplicar = useMutation({ mutationFn: (b: { fase?: Fase; ids?: string[]; responsaveis?: string[] }) => api.post<{ aplicados: number }>(`/api/contratos/${contratoId}/processo/aplicar`, b), onSuccess: (r) => { toast.success(r.aplicados ? `${r.aplicados} treino(s) viraram tarefas.` : "Nada novo para aplicar: já está tudo no plano."); qc.invalidateQueries({ queryKey: ["processo", contratoId] }); onAplicou(); }, onError: (e) => toast.error((e as Error).message) });
  if (!q.data) return null;
  const d = q.data;
  return (
    <Card className="p-5">
      <h2 className="mb-1 flex items-center gap-2 font-semibold"><Route className="h-[18px] w-[18px] text-ink-muted" />Processo de treinamento</h2>
      <p className="mb-3 text-xs text-ink-muted">Dia {d.dia} do contrato · fase atual: <b className="text-ink">{FASES.find((f) => f.id === d.fase_atual)?.label}</b>. Treinos filtrados pelo perfil{d.perfil.nicho_canonico || d.perfil.regiao || d.perfil.faixa ? ` (${[d.perfil.nicho_canonico, d.perfil.regiao, d.perfil.faixa && FAIXA_TXT[d.perfil.faixa as keyof typeof FAIXA_TXT]].filter(Boolean).join(" · ")})` : " — preencha nicho, UF e faturamento para afinar"}.</p>
      <ol className="space-y-1.5">
        {d.fases.map((f) => { const atual = f.id === d.fase_atual, ab = aberta === f.id; return (
          <li key={f.id} className={cn("rounded-2xl border p-2.5 text-sm", atual ? "border-brand-300 bg-brand-50" : "border-line")}>
            <button type="button" className="flex w-full items-center gap-2 text-left" onClick={() => setAberta(ab ? null : f.id)}>
              <span className="min-w-0 flex-1"><span className="font-semibold">{f.curto}</span>{atual && <Badge tone="bg-brand-700 text-white ring-brand-700" className="ml-2">agora</Badge>}<span className="block text-xs text-ink-muted">{f.servem} servem · {f.aplicados} no plano · {f.feitos} feitos</span></span>
              <span className="h-1.5 w-16 overflow-hidden rounded-full bg-canvas"><span className="block h-full rounded-full bg-emerald-500" style={{ width: `${f.aplicados ? Math.round((100 * f.feitos) / f.aplicados) : 0}%` }} /></span>
            </button>
            {ab && (
              <div className="mt-2 space-y-2 border-t border-line pt-2">
                <p className="text-xs text-ink-muted">{f.descricao}</p>
                <div className="flex flex-wrap gap-1.5"><Button size="sm" className="h-7 text-xs" loading={aplicar.isPending} onClick={() => aplicar.mutate({ fase: f.id, responsaveis: ["cliente"] })}>Deveres de casa do cliente</Button><Button size="sm" variant="outline" className="h-7 text-xs" loading={aplicar.isPending} onClick={() => aplicar.mutate({ fase: f.id })}>Tudo da fase (cliente + equipe)</Button></div>
                <ul className="max-h-64 space-y-1 overflow-y-auto text-xs">
                  {f.treinos.map((t) => (
                    <li key={t.id} className={cn("flex items-center gap-2 rounded-lg px-1.5 py-1", !t.serve && "opacity-50")}>
                      <span className={cn("h-2 w-2 shrink-0 rounded-full", t.tarefa_status === "feita" ? "bg-emerald-500" : t.tarefa_id ? "bg-amber-400" : "bg-line")} />
                      <span className="min-w-0 flex-1 truncate" title={t.fonte ?? undefined}>{t.titulo}</span>
                      <span className="shrink-0 text-ink-soft">{t.responsavel === "cliente" ? "cliente" : "equipe"}{t.semana ? ` · s${t.semana}` : ""}</span>
                      {!t.tarefa_id && <button type="button" className="shrink-0 font-semibold text-brand-700 hover:underline" onClick={() => aplicar.mutate({ ids: [t.id] })}>aplicar</button>}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </li>
        ); })}
      </ol>
    </Card>
  );
}

/** Os dois acessos do cliente ao mesmo painel: o link sem senha e o usuário dele (código no WhatsApp ou senha). */
function AcessoCard({ clienteId, email, telefone, linkSemSenha, codigo, acesso, onMudou }: { clienteId: string; email: string | null; telefone: string | null; linkSemSenha: string; codigo: boolean; acesso: Ficha["acesso"]; onMudou: () => void }) {
  const [novoEmail, setNovoEmail] = useState("");
  const [criado, setCriado] = useState<{ email: string; senha: string; link: string } | null>(null);
  const erro = (e: unknown) => toast.error((e as Error).message);
  const criar = useMutation({ mutationFn: () => api.post<{ email: string; senha: string; link: string }>(`/api/clientes/${clienteId}/acesso`, novoEmail ? { email: novoEmail } : {}), onSuccess: (r) => { setCriado(r); onMudou(); }, onError: erro });
  const revogar = useMutation({ mutationFn: () => api.del(`/api/clientes/${clienteId}/acesso`), onSuccess: () => { toast.success("Usuário desligado."); onMudou(); }, onError: erro });
  const ligar = useMutation({ mutationFn: () => api.post(`/api/clientes/${clienteId}/acesso/ligar`, {}), onSuccess: () => { toast.success("Usuário religado."); onMudou(); }, onError: erro });
  const convite = useMutation({ mutationFn: () => api.post<{ telefone: string; email: string; expira_horas: number }>(`/api/clientes/${clienteId}/acesso/convite`, !acesso && novoEmail ? { email: novoEmail } : {}),
    onSuccess: (r) => { toast.success(`Link enviado no WhatsApp ${r.telefone}. Vale ${r.expira_horas} horas e funciona uma vez.`); onMudou(); }, onError: erro });
  const entrar = `${new URL(linkSemSenha).origin}/entrar`;
  const copiar = (t: string, m: string) => navigator.clipboard.writeText(t).then(() => toast.success(m));
  // só cita o usuário se ele tiver como entrar: código no WhatsApp ou senha já criada
  const comUsuario = acesso?.ativo && (codigo || acesso.tem_senha) ? `\n\nSe preferir entrar com o seu usuário:\n${entrar}\nE-mail: ${acesso.email}\n${codigo ? "Escolha \"Código no WhatsApp\" e digite o código que chegar." : "Use a senha que passamos para você."}` : "";
  const msg = criado ? `Olá! Seu usuário no painel da Place2u está pronto.\nEntre em ${criado.link}\nE-mail: ${criado.email}\nSenha temporária: ${criado.senha}\nLá você vê o próximo passo, o plano de ação e a evolução da sua conta.` : "";
  return (
    <Card className="p-5">
      <h2 className="mb-1 flex items-center gap-2 font-semibold"><KeyRound className="h-[18px] w-[18px] text-ink-muted" />Acesso do cliente</h2>
      <p className="text-xs text-ink-muted">Os dois abrem o mesmo painel, só com os dados dele.</p>
      <div className="mt-4">
        <h3 className="text-sm font-semibold">Link sem senha</h3>
        <p className="mt-0.5 text-xs text-ink-muted">Abre direto. Quem tiver o link entra, então mande só para o cliente.</p>
        <div className="mt-2 flex flex-wrap gap-2"><Button size="sm" variant="outline" onClick={() => copiar(linkSemSenha, "Link copiado.")}><Copy className="h-3.5 w-3.5" />Copiar link</Button><a href={linkSemSenha} target="_blank" rel="noreferrer" className="inline-flex h-9 items-center rounded-full border border-line bg-surface px-3 text-xs font-medium hover:bg-canvas">Abrir</a></div>
      </div>
      <div className="mt-4 border-t border-line pt-4">
        <h3 className="text-sm font-semibold">Usuário dele</h3>
        {acesso?.ativo ? <>
          <p className="mt-0.5 break-words text-sm">{acesso.email}<span className="text-ink-muted">{acesso.ultimo_login ? `, último acesso ${dayMonth(String(acesso.ultimo_login).slice(0, 10))}` : ", nunca entrou"}</span></p>
          <p className="mt-0.5 text-xs text-ink-muted">{codigo ? `Entra com o código que chega no WhatsApp ${telefone}${acesso.tem_senha ? " ou com a senha." : ". Ainda não criou senha."}` : acesso.tem_senha ? "Entra com a senha." : telefone ? "Ainda sem senha: gere uma e mande para ele. O código por WhatsApp só funciona depois de conectar o WhatsApp do sistema." : "Ainda sem senha: gere uma e mande para ele. Sem telefone no cadastro, o código por WhatsApp não chega."}</p>
        </> : <p className="mt-0.5 text-sm text-ink-muted">{acesso ? "Desligado: ele não consegue entrar com o usuário. O link sem senha continua abrindo." : email ? "O e-mail do cadastro já é o login de outra pessoa. Informe outro." : "Falta o e-mail. Preencha no cadastro ou informe aqui."}</p>}
        {!acesso && <Input type="email" value={novoEmail} onChange={(e) => setNovoEmail(e.target.value)} placeholder="E-mail do cliente" aria-label="E-mail do cliente" className="mt-2 h-9 text-sm" />}
        <div className="mt-2 flex flex-wrap gap-2">
          {acesso && !acesso.ativo ? <Button size="sm" loading={ligar.isPending} onClick={() => ligar.mutate()}>Religar</Button>
            : <Button size="sm" variant={acesso ? "outline" : "primary"} loading={criar.isPending} disabled={!acesso && !novoEmail} onClick={() => (!acesso?.tem_senha || confirm("Gerar uma senha nova? A senha atual do cliente para de funcionar.")) && criar.mutate()}>{acesso ? "Gerar senha" : "Criar usuário"}</Button>}
          {(!acesso || acesso.ativo) && <Button size="sm" variant={acesso?.tem_senha ? "outline" : "primary"} loading={convite.isPending} disabled={!telefone || !codigo || (!acesso && !email && !novoEmail)}
            title={!telefone ? "Preencha o telefone do cliente" : !codigo ? "O WhatsApp do sistema está desconectado" : undefined}
            onClick={() => (!acesso?.tem_senha || confirm("Ele já tem senha. Mandar o link para criar uma nova? A atual continua valendo até ele trocar.")) && convite.mutate()}>Enviar link para criar senha (WhatsApp)</Button>}
          {acesso?.ativo && <Button size="sm" variant="ghost" className="text-coral-600" onClick={() => { if (confirm("Desligar o usuário do cliente e dos funcionários dele? O link sem senha continua abrindo.")) revogar.mutate(); }}>Desligar</Button>}
        </div>
      </div>
      <div className="mt-4 border-t border-line pt-4"><Button size="sm" onClick={() => copiar(`Olá! Este é o seu painel da Place2u: próximo passo, reuniões, plano de ação e evolução.\n\nAbra direto, sem senha:\n${linkSemSenha}${comUsuario}`, "Mensagem copiada. É só colar na conversa com o cliente.")}>Copiar mensagem com os acessos</Button></div>
      <Dialog open={!!criado} onOpenChange={(v) => !v && setCriado(null)} size="sm" title="Senha criada" description="A senha aparece só agora. Copie e mande para o cliente." footer={<><Button variant="outline" onClick={() => copiar(msg, "Mensagem copiada.")}>Copiar mensagem</Button><Button onClick={() => setCriado(null)}>Fechar</Button></>}>
        {criado && <dl className="space-y-1 text-sm"><div><dt className="text-xs text-ink-muted">Entrar em</dt><dd className="font-mono">{criado.link}</dd></div><div><dt className="text-xs text-ink-muted">E-mail</dt><dd className="font-mono">{criado.email}</dd></div><div><dt className="text-xs text-ink-muted">Senha temporária</dt><dd className="font-mono text-lg font-bold tracking-wider">{criado.senha}</dd></div></dl>}
      </Dialog>
    </Card>
  );
}

/** Pagamentos do PlacePay deste cliente: o mesmo que ele vê no painel dele, com todas as parcelas. */
function PagamentosDaFicha({ clienteId }: { clienteId: string }) {
  const me = useMe().data;
  const q = useQuery({ queryKey: ["pp-pagamentos-cliente", clienteId], queryFn: () => api.get<{ itens: PagamentoCliente[]; situacao: C.SituacaoCliente | null; so_situacao?: boolean }>(`/api/placepay/clientes/${clienteId}/pagamentos`), staleTime: 30_000 });
  return (
    <Card className="p-5">
      <div className="mb-3 flex items-center justify-between gap-2"><h2 className="font-semibold">Pagamentos</h2>{podeTela(me, "/placepay") && <Link to={`/placepay?aba=vender`} className="text-xs font-semibold text-brand-700 hover:underline">Nova cobrança</Link>}</div>
      {!q.data ? <Spinner /> : q.data.so_situacao ? <SituacaoCliente s={q.data.situacao} /> : <PagamentosCliente itens={q.data.itens} equipe />}
    </Card>
  );
}

type Aba = "geral" | "reunioes" | "plano" | "jornada" | "canais" | "contratos" | "pagamentos" | "acesso" | "equipe";
interface AvisoT { titulo: string; texto: string; acao: string; aba: Aba }

/** Aviso em âmbar: o que está errado, por que importa e onde resolver. */
function Aviso({ titulo, texto, acao, onAcao }: AvisoT & { onAcao: () => void }) {
  return (
    <div className="flex gap-3 rounded-2xl border border-amber-500/40 bg-amber-500/10 p-4">
      <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-500" />
      <div className="min-w-0">
        <p className="font-semibold">{titulo}</p>
        <p className="mt-0.5 text-sm text-ink-muted">{texto}</p>
        <button type="button" onClick={onAcao} className="mt-1.5 text-sm font-semibold text-brand-600 hover:underline">{acao} →</button>
      </div>
    </div>
  );
}

/** Editar o cadastro (nome, empresa, contato). Perfil, nicho e produtos ficam na aba Canais. */
function EditarCliente({ cl, onClose, onSalvo }: { cl: Ficha["cliente"]; onClose: () => void; onSalvo: () => void }) {
  const [f, setF] = useState({ nome: cl.nome, empresa: cl.empresa ?? "", email: cl.email ?? "", telefone: cl.telefone ?? "" });
  const salvar = useMutation({ mutationFn: () => api.patch(`/api/clientes/${cl.id}`, { nome: f.nome, empresa: f.empresa || null, email: f.email || null, telefone: f.telefone || null }), onSuccess: () => { toast.success("Cadastro salvo."); onSalvo(); }, onError: (e) => toast.error((e as Error).message) });
  return (
    <Dialog open onOpenChange={(v) => !v && onClose()} title="Editar cliente" description="Nome, empresa e contato. O WhatsApp usa o telefone daqui." footer={<><Button variant="ghost" onClick={onClose}>Cancelar</Button><Button onClick={() => salvar.mutate()} disabled={!f.nome.trim() || salvar.isPending}>Salvar</Button></>}>
      <div className="space-y-3">
        <Field label="Nome do responsável"><Input value={f.nome} onChange={(e) => setF({ ...f, nome: e.target.value })} /></Field>
        <Field label="Empresa"><Input value={f.empresa} onChange={(e) => setF({ ...f, empresa: e.target.value })} /></Field>
        <Field label="E-mail"><Input type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></Field>
        <Field label="WhatsApp"><Input value={f.telefone} onChange={(e) => setF({ ...f, telefone: e.target.value })} placeholder="(11) 99999-9999" /></Field>
      </div>
    </Dialog>
  );
}
