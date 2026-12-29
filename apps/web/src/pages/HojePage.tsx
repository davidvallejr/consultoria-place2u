/**
 * Hoje (como o "Hoje" do painel do Airbnb): tudo que acontece no dia sem precisar do multicalendário.
 * Datas importantes → pendências (recolhidas) → abas (Agora · Próximas · Já aconteceram · Sem confirmação · Amanhã) em tabela com busca.
 */
import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { useQuery } from "@tanstack/react-query";
import { ChevronDown, Video } from "lucide-react";
import { api } from "@/lib/api";
import { podeTela, useMe } from "@/lib/session";
import { Renovacoes } from "@/components/Renovacao";
import { CANAIS, CATEGORIAS, categoriaDe, diaDe, hora, type Agenda, type Canal, type Evento } from "@/lib/agenda";
import { MESES_LONGOS, addDays, dayMonth, parseDate, todayISO } from "@/lib/format";
import { LoadError, Menu, MenuContent, MenuItem, MenuTrigger, Spinner } from "@/components/ui";
import { DetalheEvento, ehOcupado } from "@/components/EventoDialogs";
import { Tabela } from "@/components/Tabela";
import { CenaDoDia, TempoAgora, useClima } from "@/components/CenaDoDia";
import { DatasProximas } from "@/components/datas/DatasProximas";
import { cn } from "@/lib/cn";
import { usePersonalizar } from "@/components/PersonalizarTela";
import { InicioContrato } from "@/components/InicioContrato";
import { LembretePassos } from "@/components/LembretePassos";
import { PrimeiroAcesso } from "@/components/PrimeiroAcesso";
import { NovaReuniaoDialog } from "@/components/NovaReuniaoDialog";
import { useMarketplace } from "@/lib/consultoria";
import { PedidosGravacao } from "@/components/marketing/PedidosGravacao";

const SEM = ["domingo", "segunda-feira", "terça-feira", "quarta-feira", "quinta-feira", "sexta-feira", "sábado"];
type Aba = "agora" | "proximas" | "feitas" | "sem_confirmacao" | "amanha";
type Grupo = "todos" | "consultor" | "especialista" | "gestao" | `canal:${Canal}` | `pessoa:${string}`;

export default function HojePage() {
  const me = useMe();
  const mkt = useMarketplace();
  const { ve, botao } = usePersonalizar("inicio", [{ id: "ceu", label: "O dia lá fora (fundo)" }, { id: "datas", label: "Datas importantes" }, { id: "canais", label: "Canais (gestão)" }, { id: "pendencias", label: "Pendências" }, { id: "compromissos", label: "Compromissos" }]);
  const clima = useClima();
  const today = todayISO();
  const q = useQuery({ queryKey: ["hoje", today], queryFn: () => api.get<Agenda>(`/api/agenda?de=${today}&dias=2`), refetchInterval: 60_000 });
  const [aba, setAba] = useState<Aba>("agora");
  const [grupo, setGrupo] = useState<Grupo>("todos");
  const [aberto, setAberto] = useState<Evento | null>(null);
  // pendências do dia (o que o assistente da agenda do Matheus apontava)
  const pend = useQuery({ queryKey: ["hoje", "pendencias"], enabled: me.data?.papel !== "marketing", refetchInterval: 60_000, queryFn: () => api.get<{ sem_cliente?: { id: string; titulo: string; inicio: string }[]; sem_transcricao: { id: string; cliente_id: string; titulo: string; inicio: string; empresa: string | null; cliente_nome: string }[]; sem_contato: { contrato_id: string; cliente_id: string; empresa: string | null; cliente_nome: string; consultor: string; ultima: string | null }[]; licao_atrasada: { id: string; titulo: string; prazo: string; cliente_id: string; empresa: string | null; cliente_nome: string }[]; diagnostico_velho: { contrato_id: string; cliente_id: string; empresa: string | null; cliente_nome: string; ultimo: string | null }[]; reuniao_perdendo?: { id: string; sala: string | null; titulo: string; empresa: string | null; cliente_nome: string | null; consultor: string; leitura_ao_vivo: { nota: number; leitura: string; riscos?: string[] } | null }[] }>("/api/hoje/pendencias") });
  const [verPend, setVerPend] = useState(false);
  const totalPend = pend.data ? (pend.data.sem_cliente?.length ?? 0) + pend.data.sem_transcricao.length + pend.data.sem_contato.length + pend.data.licao_atrasada.length + pend.data.diagnostico_velho.length + (pend.data.reuniao_perdendo?.length ?? 0) : 0;
  const nav = useNavigate();
  const abrirReuniao = (id: string) => api.get<Evento>(`/api/eventos/${id}`).then(setAberto, (e) => toast.error((e as Error).message));
  const pendencias = useMemo(() => {
    const p = pend.data; if (!p) return [];
    const c = (x: { empresa: string | null; cliente_nome: string | null }) => x.empresa || x.cliente_nome || "Cliente";
    type Item = { id: string; cliente: string; falta: string; quem?: string; data?: string | null; link?: string; urgente?: boolean };
    return [
      ...(p.reuniao_perdendo ?? []).map((x): Item => ({ id: `r${x.id}`, cliente: c(x), falta: `Reunião esfriando agora (${x.leitura_ao_vivo?.nota ?? "—"}/100)`, quem: x.consultor, link: x.sala ? `/sala/${x.sala}` : `/copiloto/${x.id}`, urgente: true })),
      ...p.licao_atrasada.map((x): Item => ({ id: `l${x.id}`, cliente: c(x), falta: `Lição atrasada: ${x.titulo}`, data: x.prazo, link: `/clientes/${x.cliente_id}?aba=plano`, urgente: true })),
      ...(p.sem_cliente ?? []).map((x): Item => ({ id: `s${x.id}`, cliente: x.titulo.replace(/^\[Place2u\]\s*/, ""), falta: "Dizer de qual cliente foi e montar o plano", data: x.inicio })),
      ...p.sem_contato.map((x): Item => ({ id: `c${x.contrato_id}`, cliente: c(x), falta: "Marcar reunião: 10 dias ou mais sem conversa", quem: x.consultor, data: x.ultima, link: `/clientes/${x.cliente_id}` })),
      ...p.sem_transcricao.map((x): Item => ({ id: `t${x.id}`, cliente: c(x), falta: "Montar o plano da reunião", data: x.inicio, link: `/clientes/${x.cliente_id}?aba=plano` })),
      ...p.diagnostico_velho.map((x): Item => ({ id: `d${x.contrato_id}`, cliente: c(x), falta: "Refazer o diagnóstico: 30 dias ou mais", data: x.ultimo, link: `/clientes/${x.cliente_id}` })),
    ];
  }, [pend.data]);
  const agora = new Date().toISOString();
  const pessoas = q.data?.especialistas ?? [];
  const porId = useMemo(() => new Map(pessoas.map((p) => [p.id, p])), [pessoas]);
  const pessoaPassa = (pid: string) => {
    const p = porId.get(pid); if (!p) return false;
    if (grupo === "todos") return true;
    if (grupo === "consultor" || grupo === "especialista") return p.funcao === grupo;
    if (grupo === "gestao") return !!p.gestor;
    if (grupo.startsWith("canal:")) return (p.canais ?? []).includes(grupo.slice(6) as Canal);
    return pid === grupo.slice(7);
  };
  const eventos = useMemo(() => (q.data?.eventos ?? []).filter((e) => !ehOcupado(e) && [e.especialista_id, ...(e.participantes ?? [])].some(pessoaPassa)).sort((a, b) => a.inicio.localeCompare(b.inicio)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [q.data, grupo, porId]);
  const hoje = eventos.filter((e) => diaDe(e.inicio) === today);
  const listas: Record<Aba, Evento[]> = {
    agora: hoje.filter((e) => e.inicio <= agora && e.fim > agora && e.status === "marcado"),
    proximas: hoje.filter((e) => e.inicio > agora && e.status === "marcado"),
    feitas: hoje.filter((e) => e.fim <= agora || e.status !== "marcado"),
    sem_confirmacao: eventos.filter((e) => e.cliente_id && e.confirmacao === "pendente" && e.status === "marcado"),
    amanha: eventos.filter((e) => diaDe(e.inicio) === addDays(today, 1)),
  };
  // abre na primeira aba com conteúdo (de madrugada "Agora" está vazia)
  const [abaAuto, setAbaAuto] = useState(false);
  useEffect(() => { if (q.data && !abaAuto) { setAbaAuto(true); if (!listas.agora.length) setAba(listas.proximas.length ? "proximas" : listas.amanha.length ? "amanha" : listas.feitas.length ? "feitas" : "proximas"); } }, [q.data]); // eslint-disable-line react-hooks/exhaustive-deps
  const dt = parseDate(today);
  const nomeDe = (e: Evento) => e.cliente_empresa || e.cliente_nome || e.titulo.replace(/^\[Place2u\]\s*/, "");
  const quemEsta = (e: Evento) => [e.especialista_id, ...(e.participantes ?? [])].map((id) => porId.get(id)?.nome.split(" ").slice(0, 2).join(" ")).filter(Boolean).join(", ") || "—";
  const situacao = (e: Evento) => e.status !== "marcado" ? e.status
    : e.inicio <= agora && e.fim > agora ? (e.leitura_ao_vivo ? <span className={cn(e.leitura_ao_vivo.leitura === "perdendo" && "font-semibold text-coral-700")}>agora · {e.leitura_ao_vivo.nota}/100</span> : "agora")
    : e.fim <= agora ? "registrar" : e.cliente_id ? (e.confirmacao === "confirmado" ? "confirmado" : e.confirmacao === "recusado" ? "recusou" : "sem confirmação") : "marcado";
  const [novaReuniao, setNovaReuniao] = useState(false);
  const saudacao = new Date().getHours() < 12 ? "Bom dia" : new Date().getHours() < 18 ? "Boa tarde" : "Boa noite";
  const ABAS: { k: Aba; label: string }[] = [{ k: "agora", label: "Agora" }, { k: "proximas", label: "Próximas" }, { k: "feitas", label: "Já aconteceram" }, { k: "sem_confirmacao", label: "Sem confirmação" }, { k: "amanha", label: "Amanhã" }];
  const GRUPOS: { k: Grupo; label: string }[] = [{ k: "todos", label: "Equipe inteira" }, { k: "consultor", label: "Consultores" }, { k: "especialista", label: "Especialistas" }, { k: "gestao", label: "Gestão" }, ...CANAIS.filter((c) => pessoas.some((p) => (p.canais ?? []).includes(c.value))).map((c) => ({ k: `canal:${c.value}` as Grupo, label: `Squad ${c.label}` }))];
  return (
    <div className="relative">
    {ve("ceu") && <CenaDoDia tempo={clima.data?.tempo} />}
    <div className="page relative py-6">
      {me.data?.isAdmin && <PrimeiroAcesso />}
      {me.data?.especialistaId && !me.data.isAdmin && <InicioContrato />}
      {me.data && !me.data.isAdmin && <LembretePassos me={me.data} />}
      <p className="text-sm text-ink-muted first-letter:uppercase">{SEM[dt.getDay()]}, {dt.getDate()} de {MESES_LONGOS[dt.getMonth()]}</p>
      <div className="float-right mt-1 flex max-sm:float-none max-sm:my-2 items-center gap-2">{me.data?.lider && <button type="button" onClick={() => setNovaReuniao(true)} className="chip h-9 px-3 text-sm font-semibold"><Video className="h-4 w-4" />Nova reunião</button>}{botao}</div>
      <NovaReuniaoDialog aberto={novaReuniao} onClose={() => setNovaReuniao(false)} />
      <h1 className="mt-0.5 text-2xl font-bold tracking-tight sm:text-[28px]">{saudacao}, {me.data?.nome.split(" ")[0]}.</h1>
      {ve("ceu") && <div className="mt-1 min-h-5"><TempoAgora q={clima.data} /></div>}
      {me.data && ["consultor", "cs", "head_cs"].includes(me.data.tipo ?? "") && podeTela(me.data, "/acompanhamento") && <div className="mt-5"><Renovacoes resumo /></div>}
      {me.data?.especialistaId && <PedidosGravacao />}
      {/* white label só para a equipe: o Início abre nos treinamentos de cada pessoa */}
      {me.data && !!me.data.usos?.length && !me.data.usos.includes("clientes") && (me.data.isAdmin || me.data.papel === "head") && <TreinamentosDaEquipe />}
      {q.error ? <div className="mt-6"><LoadError error={q.error} retry={() => q.refetch()} /></div> : !q.data ? <div className="mt-10"><Spinner /></div> : (
        <>
          {ve("datas") && <DatasProximas />}
          {ve("compromissos") && <>
          <div className="mt-8 flex items-end justify-between gap-3">
            <div>
              <h2 className="text-xl font-semibold tracking-tight">Seus compromissos</h2>
              <p className="sr-only">{hoje.length ? `${hoje.length} hoje${listas.sem_confirmacao.length ? ` · ${listas.sem_confirmacao.length} sem confirmação do cliente` : ""}` : "Nada marcado para hoje."}</p>
            </div>
            <Menu>
              <MenuTrigger className="flex items-center gap-1.5 rounded-full border border-line px-3.5 py-2 text-sm font-semibold hover:shadow-card">{GRUPOS.find((g) => g.k === grupo)?.label ?? pessoas.find((p) => `pessoa:${p.id}` === grupo)?.nome ?? "Equipe inteira"}<ChevronDown className="h-4 w-4 text-ink-muted" /></MenuTrigger>
              <MenuContent className="max-h-[70dvh] w-64 overflow-y-auto">
                {GRUPOS.map((g) => <MenuItem key={g.k} onSelect={() => setGrupo(g.k)}>{g.label}</MenuItem>)}
              </MenuContent>
            </Menu>
          </div>
          {ve("pendencias") && totalPend > 0 && (
            <div className="mt-4 rounded-2xl border border-line bg-surface">
              <button type="button" onClick={() => setVerPend(!verPend)} className="flex w-full items-center gap-2 px-4 py-3 text-left text-sm font-semibold">{totalPend} pendência{totalPend > 1 ? "s" : ""}<ChevronDown className={cn("ml-auto h-4 w-4 text-ink-muted transition", verPend && "rotate-180")} /></button>
              {verPend && pend.data && (
                <div className="px-4 pb-4"><Tabela nome="Pendências" itens={pendencias} chave={(x) => x.id} texto={(x) => `${x.cliente} ${x.falta} ${x.quem}`} placeholder="Buscar cliente ou pendência" aoAbrir={(x) => (x.link ? nav(x.link) : void abrirReuniao(x.id.slice(1)))}
                  colunas={[
                    { t: "Cliente", v: (x) => x.cliente, ord: (x) => x.cliente },
                    { t: "O que falta", v: (x) => <span className={cn(x.urgente && "font-semibold text-coral-700")}>{x.falta}</span>, ord: (x) => x.falta },
                    { t: "Com quem", v: (x) => x.quem || "—", ord: (x) => x.quem, a: "md" },
                    { t: "Desde", v: (x) => (x.data ? dayMonth(x.data.slice(0, 10)) : "—"), ord: (x) => x.data, a: "sm" },
                  ]} /></div>
              )}
            </div>
          )}
          {/* abas como no Hoje do Airbnb */}
          <div className="mt-4 flex gap-6 overflow-x-auto border-b border-line text-sm font-semibold">
            {ABAS.map((a) => <button key={a.k} type="button" onClick={() => setAba(a.k)} className={cn("-mb-px flex shrink-0 items-center gap-1.5 whitespace-nowrap border-b-2 pb-3 pt-1", aba === a.k ? "border-ink text-ink" : "border-transparent text-ink-muted hover:text-ink")}>{a.label}<span className={cn("rounded-full px-1.5 text-[11px]", aba === a.k ? "bg-ink text-canvas" : "bg-canvas text-ink-muted")}>{listas[a.k].length}</span></button>)}
          </div>
          <div className="mt-4"><Tabela key={aba} nome={ABAS.find((a) => a.k === aba)!.label} itens={listas[aba]} chave={(e) => e.id} texto={(e) => `${nomeDe(e)} ${e.cliente_nome ?? ""} ${e.titulo} ${quemEsta(e)}`} placeholder="Buscar cliente ou pessoa da equipe" aoAbrir={setAberto}
            vazio={aba === "agora" ? "Ninguém em reunião agora." : aba === "proximas" ? "Nada mais marcado para hoje." : aba === "sem_confirmacao" ? "Tudo confirmado." : "Nada por aqui."}
            colunas={[
              { t: "Hora", v: (e) => <span className="tabular-nums">{hora(e.inicio)}</span>, ord: (e) => e.inicio, className: "w-16" },
              { t: "Compromisso", v: nomeDe, ord: nomeDe, className: "font-semibold" },
              { t: "Com quem", v: quemEsta, ord: quemEsta, a: "sm" },
              { t: "Tipo", v: (e) => CATEGORIAS.find((c) => c.value === categoriaDe(e))?.label ?? "—", ord: (e) => categoriaDe(e), a: "md" },
              { t: "Situação", v: situacao, ord: (e) => `${e.status}${e.confirmacao}`, className: "text-ink-muted" },
            ]} /></div>
          </>}
          {me.data?.isAdmin && mkt && ve("canais") && <CanaisResumo />}
        </>
      )}
      <DetalheEvento e={aberto} onClose={() => setAberto(null)} />
    </div>
    </div>
  );
}

/** Canais (como o Início do app.place2u.com.br): clientes e consultores por canal, capacidade operacional por tipo. */
function CanaisResumo() {
  const q = useQuery({ queryKey: ["hoje", "canais"], staleTime: 300_000, queryFn: () => api.get<{ items: { canal: Canal; clientes: number; consultores: number; assessoria: number; consultoria: number; capacidade: number }[]; clientes: number; sem_contrato: number }>("/api/hoje/canais") });
  if (!q.data?.items.length) return null;
  const NOME: Record<string, string> = { ML: "Mercado Livre", SHO: "Shopee", AMZ: "Amazon", TTK: "TikTok", Legacy: "Legacy" };
  return (
    <section className="mt-8">
      <div className="mb-3 flex items-baseline justify-between gap-3"><h2 className="text-xl font-semibold tracking-tight">Canais</h2><span className="text-sm text-ink-muted">{q.data.clientes} clientes · {q.data.sem_contrato} sem contrato</span></div>
      <Tabela nome="Canais" itens={q.data.items} chave={(c) => c.canal} link={() => "/contratos"}
        colunas={[
          { t: "Canal", v: (c) => NOME[c.canal] ?? c.canal, ord: (c) => NOME[c.canal] ?? c.canal },
          { t: "Clientes", v: (c) => c.clientes, ord: (c) => c.clientes, direita: true },
          { t: "Consultores", v: (c) => c.consultores, ord: (c) => c.consultores, direita: true, a: "sm" },
          { t: "Assessoria", v: (c) => c.assessoria, ord: (c) => c.assessoria, direita: true, a: "md" },
          { t: "Consultoria", v: (c) => c.consultoria, ord: (c) => c.consultoria, direita: true, a: "md" },
          { t: "Vagas", v: (c) => (c.capacidade ? Math.max(0, c.capacidade - c.assessoria - c.consultoria) : "—"), ord: (c) => c.capacidade - c.assessoria - c.consultoria, direita: true },
        ]} />
    </section>
  );
}

interface PessoaTreino { id: string; nome: string; cargo: string | null; aulas_feitas: number; ultimo_acesso: string | null; trilhas?: { total: number; concluidas: number; atrasadas: number; status: string } }
function TreinamentosDaEquipe() {
  const q = useQuery({ queryKey: ["aprender-equipe"], queryFn: () => api.get<{ pessoas: PessoaTreino[] }>("/api/aprender/equipe") });
  const ps = q.data?.pessoas ?? [];
  return (
    <section className="mt-6">
      <div className="mb-2 flex items-baseline justify-between"><h2 className="text-lg font-semibold">Treinamentos da equipe</h2><Link to="/aprender" className="text-sm font-semibold text-brand-700 underline">Ver tudo</Link></div>
      {q.error ? <LoadError error={q.error} retry={() => q.refetch()} /> : !q.data ? <Spinner /> : <>
        <Tabela nome="Treinamentos da equipe" itens={ps} chave={(p) => p.id} texto={(p) => `${p.nome} ${p.cargo ?? ""}`} placeholder="Buscar pessoa" vazio="Cadastre a equipe em Pessoas para acompanhar os treinamentos."
          colunas={[
            { t: "Pessoa", v: (p) => p.nome, ord: (p) => p.nome },
            { t: "Função", v: (p) => p.cargo ?? "—", ord: (p) => p.cargo, a: "sm" },
            { t: "Aulas", v: (p) => p.aulas_feitas, ord: (p) => p.aulas_feitas, direita: true },
            { t: "Trilhas", v: (p) => (p.trilhas?.total ? <>{p.trilhas.concluidas} de {p.trilhas.total}{p.trilhas.atrasadas > 0 && <span className="ml-1.5 font-semibold text-coral-700">{p.trilhas.atrasadas} atrasada(s)</span>}</> : "—"), ord: (p) => p.trilhas?.atrasadas },
          ]} />
      </>}
    </section>
  );
}
