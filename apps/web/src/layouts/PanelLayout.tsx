/**
 * Layout do painel no formato do Litoral: topo com a marca e os módulos, lateral com as telas do módulo aberto, busca, avisos, configurações e a conta.
 * No celular: uma linha diz onde a pessoa está, a barra de baixo tem 4 módulos e o Menu abre tudo, com busca.
 * A estrutura vem de `components/panel/menu.ts`.
 */
import { Suspense, useLayoutEffect, useState } from "react";
import { Outlet, Navigate, useLocation, useNavigate, Link } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarDays, ChevronDown, CircleHelp, KeyRound, LogOut, Menu as MenuIcon, Settings } from "lucide-react";
import { cn } from "@/lib/cn";
import { api } from "@/lib/api";
import { logout, painelSimples, podeTela, useMe } from "@/lib/session";
import { TemaBotao } from "@/components/TemaBotao";
import { ProtecaoTela } from "@/components/ProtecaoTela";
import { TermosGate } from "@/components/TermosGate";
import { TrocarSenhaDialog } from "@/components/TrocarSenhaDialog";
import { AvisosSino } from "@/components/AvisosSino";
import { Avatar, Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger, Spinner } from "@/components/ui";
import { Logo } from "@/components/Logo";
import { MenuCompleto } from "@/components/panel/MenuCompleto";
import { Dica } from "@/components/panel/Dica";
import { CONFIGURACOES, CONTA, abasDo, gruposDo, ondeEstou, type Aba } from "@/components/panel/menu";
import { Busca } from "@/components/panel/Busca";
import { BarraLateral, SeletorSecao, type Contexto } from "@/components/panel/BarraLateral";
import { permissoes as PM, tiposUsuario as TU } from "@place2u/domain";
import { PAPEL_TXT } from "@/lib/session";
import { Merovingio } from "@/components/Merovingio";
import { GuiaEquipe, abrirGuia, temGuia } from "@/components/GuiaTela";


export default function PanelLayout() {
  const [trocarSenha, setTrocarSenha] = useState(false), [menu, setMenu] = useState(false);
  // cantos e sombras do painel: marca no <html> para valer também em janelas e menus, sem mexer nas páginas do cliente
  useLayoutEffect(() => { const h = document.documentElement; h.setAttribute("data-painel", ""); return () => h.removeAttribute("data-painel"); }, []);
  const me = useMe();
  // Finanças progressivo: a jornada da pessoa no Financeiro diz quais telas já aparecem (sem sessão lá → mostra tudo)
  const jornadaFin = useQuery({
    queryKey: ["financas", "jornada"], staleTime: 60_000, retry: false, enabled: !!me.data && me.data.papel !== "cliente" && podeTela(me.data, "/financeiro"),
    queryFn: async () => { const r = await fetch("/financas/api/v1/eu/jornada", { credentials: "same-origin" }); return r.ok ? ((await r.json()) as { libera: Record<string, boolean> }).libera : null; },
  });
  const loc = useLocation();
  const naoLidas = useQuery({
    // sino = fila de atendimento: meus atrasados + o que subiu para o meu nível (head, diretoria)
    queryKey: ["atendimento-sino"], enabled: !!me.data && PM.ve(me.data.papel, "whatsapp") && podeTela(me.data, "/atendimento") && (!me.data.modulos || me.data.modulos.includes("*") || me.data.modulos.includes("whatsapp")), refetchInterval: 60_000,
    queryFn: () => api.get<{ n: number }>("/api/atendimento/sino").then((r) => r.n),
  });
  if (me.isLoading) return <div className="flex h-[60vh] items-center justify-center"><Spinner className="h-7 w-7" /></div>;
  if (!me.data) return <Navigate to={`/entrar?volta=${encodeURIComponent(loc.pathname + loc.search)}`} replace />;
  if (me.data.papel === "cliente") return <Navigate to="/meu" replace />;
  // closer e prestador têm área própria; "Minhas finanças" vale para todo mundo da equipe
  const financas = podeTela(me.data, "/financeiro") && (loc.pathname === "/minhas-financas" || loc.pathname === "/financeiro" || loc.pathname.startsWith("/financeiro/"));
  if (me.data.papel === "closer" && !financas) return <Navigate to="/cobrar" replace />;
  if (me.data.papel === "prestador" && loc.pathname !== "/minhas-notas-pj" && !financas) return <Navigate to="/minhas-notas-pj" replace />;
  const grupos = gruposDo(me.data, jornadaFin.data);
  const aqui = ondeEstou(loc.pathname);
  const grupoAtivo = aqui?.grupo.id ?? (loc.pathname.startsWith("/copiloto") ? "agenda" : undefined);
  const simples = painelSimples(me.data);
  const tela = TU.telaDaRota(loc.pathname);
  const semTela = (!!tela && !podeTela(me.data, tela)) || (aqui?.grupo.id === "whatsapp" && me.data.mensagens === false);
  const badge = naoLidas.data ?? 0, avisos = { "/atendimento": badge };
  const config = abasDo(CONFIGURACOES, me.data), conta = abasDo(CONTA, me.data), noConfig = grupoAtivo === "configuracoes";
  const grupo = aqui && (grupos.find((g) => g.id === aqui.grupo.id) ?? { ...aqui.grupo, abas: abasDo(aqui.grupo, me.data) });
  // telas do módulo aberto: lateral da liderança e da diretoria; no celular, a linha de todo mundo
  const modulo: Contexto | null = !semTela && grupo && grupo.abas.length > 1 ? { id: grupo.id, titulo: grupo.label, abas: grupo.abas, atual: aqui?.aba.to, recolhida: ["agenda", "whatsapp"].includes(grupo.id), avisos, pastas: grupo.pastas } : null;
  const total = (g: { id: string }) => (g.id === "whatsapp" ? badge : 0);
  const curta = simples ? listaCurta(grupos, grupoAtivo, conta) : [];
  const lateral: Contexto | null = simples ? { id: "menu", titulo: "Menu", abas: curta, atual: aqui?.aba.to, avisos } : modulo;
  // barra do celular: a liderança vê os módulos; quem executa, as telas que mais usa
  const baixo = simples
    ? ["/hoje", "/agenda", "/carteira", "/atendimento", "/canais", "/aprender"].flatMap((to) => curta.filter((a) => a.to === to)).slice(0, 4).map((a) => ({ id: a.to, to: a.to, icon: a.icon, label: NOME_CURTO[a.to] ?? a.label, ativo: a.to === aqui?.aba.to, ponto: !!avisos[a.to as "/atendimento"] }))
    : grupos.filter((g) => !g.soDesktop).slice(0, 4).map((g) => ({ id: g.id, to: g.to, icon: g.icon, label: g.label, ativo: g.id === grupoAtivo, ponto: total(g) > 0 }));
  const baixoAtivo = baixo.some((b) => b.ativo);

  return (
    <div className={cn("min-h-dvh bg-canvas [--rodape:calc(64px+env(safe-area-inset-bottom))] md:[--rodape:0px] md:[--secao:0px]", modulo ? "[--secao:49px]" : "[--secao:0px]")} style={{ ["--topo" as string]: me.data.verComo ? "104px" : "64px" }}>
      {me.data.verComo && <VerComoFaixa nome={me.data.nome} papel={me.data.tipo ? TU.tipoTxt(me.data.tipo) : PAPEL_TXT[me.data.papel]} />}
      <header className={cn("sticky z-40 border-b border-line bg-surface", me.data.verComo ? "top-10" : "top-0")}>
        <div className="flex h-[63px] items-center gap-2 px-4 lg:gap-4">
          <Link to="/hoje" aria-label="Ir para o início" className="flex shrink-0 items-center rounded-lg"><Logo /></Link>
          <nav aria-label="Módulos" className="hidden min-w-0 flex-1 items-center justify-center gap-0.5 md:flex">
            {!simples && grupos.map((g) => { const ativo = g.id === grupoAtivo; return (
              <Dica key={g.id} texto={g.label} lado="baixo" desligada={window.innerWidth >= 1024}>
                <Link to={g.to} aria-label={g.label} aria-current={ativo ? "page" : undefined} className={cn("flex h-10 items-center gap-2 whitespace-nowrap rounded-lg px-3 text-[15px] transition-colors", ativo ? "bg-canvas font-semibold text-ink" : "font-medium text-ink-muted hover:bg-canvas hover:text-ink")}>
                  <g.icon className="h-5 w-5 lg:hidden 2xl:block 2xl:h-[18px] 2xl:w-[18px]" strokeWidth={1.75} /><span className="hidden lg:inline">{g.label}</span>
                  {total(g) > 0 && <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-coral-600 px-1 text-xs font-semibold text-white">{total(g) > 99 ? "99+" : total(g)}</span>}
                </Link>
              </Dica>); })}
          </nav>
          <div className="ml-auto flex shrink-0 items-center gap-0.5 md:ml-0">
            <Busca me={me.data} />
            {!semTela && temGuia(loc.pathname) && <Dica texto="Explicar esta tela" lado="baixo"><button type="button" aria-label="Explicar esta tela" onClick={abrirGuia} className="grid h-11 w-11 place-items-center rounded-lg text-ink-muted transition hover:bg-canvas hover:text-ink"><CircleHelp className="h-5 w-5" strokeWidth={1.75} /></button></Dica>}
            <AvisosSino />
            {config.length > 0 && <Dica texto="Configurações" lado="baixo" className="hidden sm:inline-flex"><Link to="/configuracoes" aria-label="Configurações" aria-current={noConfig ? "page" : undefined} className={cn("grid h-11 w-11 place-items-center rounded-lg transition", noConfig ? "bg-brand-50 text-brand-800" : "text-ink-muted hover:bg-canvas hover:text-ink")}><Settings className="h-5 w-5" strokeWidth={1.75} /></Link></Dica>}
            <Menu>
              <MenuTrigger aria-label="Abrir o menu do perfil" className="flex h-11 items-center gap-1.5 rounded-lg px-1.5 transition hover:bg-canvas"><Avatar name={me.data.nome} className="h-8 w-8 text-xs" /><ChevronDown className="hidden h-4 w-4 text-ink-muted sm:block" /></MenuTrigger>
              <MenuContent className="w-72">
                <div className="px-3 py-2"><div className="truncate text-sm font-semibold">{me.data.nome}</div><div className="truncate text-xs text-ink-muted">{me.data.tipo ? TU.tipoTxt(me.data.tipo) : PAPEL_TXT[me.data.papel]}</div></div>
                <MenuSeparator />
                {me.data.especialistaId && <Link to={`/especialistas/${me.data.especialistaId}`}><MenuItem icon={CalendarDays}>Minha agenda, Google e iCal</MenuItem></Link>}
                {conta.map((a) => <Link key={a.to} to={a.to}><MenuItem icon={a.icon}>{a.label}</MenuItem></Link>)}
                {config.length > 0 && <Link to="/configuracoes"><MenuItem icon={Settings}>Configurações</MenuItem></Link>}
                <div className="px-1"><TemaBotao comTexto className="w-full justify-start rounded-xl px-2" /></div>
                <MenuItem icon={KeyRound} onSelect={() => setTrocarSenha(true)}>Trocar senha</MenuItem>
                <MenuSeparator />
                <MenuItem icon={LogOut} danger onSelect={logout}>Sair</MenuItem>
              </MenuContent>
            </Menu>
          </div>
        </div>
      </header>

      {modulo && <SeletorSecao ctx={modulo} />}
      <div className="md:flex">
      {lateral && <BarraLateral key={lateral.id} ctx={lateral} />}
      <main className={cn("relative min-w-0 flex-1 pb-20 md:pb-0", loc.pathname === "/mensagens" && "pb-0")}>
        {/* o menu continua na tela enquanto a página carrega ou se ela der erro */}
        <TermosGate base="/api/termos" equipe />
        <TrocarSenhaDialog aberto={trocarSenha} onClose={() => setTrocarSenha(false)} />
        <ProtecaoTela key={loc.pathname} compacto>
          <Suspense fallback={<div className="flex h-[50vh] items-center justify-center"><Spinner className="h-7 w-7" /></div>}>{semTela ? <SemTela /> : <Outlet />}</Suspense>
        </ProtecaoTela>
      </main>
      </div>
      <Merovingio />
      {!semTela && <GuiaEquipe me={me.data} />}

      {/* barra inferior no celular: 4 módulos e o menu completo */}
      <nav aria-label="Módulos" className="safe-bottom fixed inset-x-0 bottom-0 z-40 border-t border-line bg-surface md:hidden">
        <div className="flex h-[63px] px-1">
          {baixo.map((b) => <Link key={b.id} to={b.to} aria-current={b.ativo ? "page" : undefined} className="min-w-0 flex-1"><ItemBaixo icon={b.icon} label={b.label} ativo={b.ativo} ponto={b.ponto} /></Link>)}
          <button type="button" onClick={() => setMenu(true)} aria-haspopup="dialog" className="flex-1"><ItemBaixo icon={MenuIcon} label="Menu" ativo={!baixoAtivo} /></button>
        </div>
      </nav>
      <MenuCompleto me={me.data} avisos={avisos} aberto={menu} fechar={() => setMenu(false)} />
    </div>
  );
}

/** nomes que cabem embaixo do ícone no celular */
const NOME_CURTO: Record<string, string> = { "/agenda": "Agenda", "/carteira": "Carteira", "/atendimento": "Atender", "/canais": "Equipe", "/aprender": "Aulas" };

function ItemBaixo({ icon: Icon, label, ativo, ponto }: { icon: typeof MenuIcon; label: string; ativo: boolean; ponto?: boolean }) {
  return <span className={cn("flex h-full flex-col items-center justify-center gap-1 text-xs", ativo ? "font-semibold text-brand-800" : "font-medium text-ink-muted")}><span className="relative"><Icon className="h-6 w-6" strokeWidth={ativo ? 2.1 : 1.75} />{ponto && <span className="absolute -right-1 -top-0.5 h-2.5 w-2.5 rounded-full bg-coral-600 ring-2 ring-surface" />}</span>{label}</span>;
}

/** quem executa vê todas as telas dele numa lista só: a carteira logo depois da agenda; Finanças é uma entrada e abre as telas dela quando está lá */
function listaCurta(grupos: ReturnType<typeof gruposDo>, atual: string | undefined, conta: Aba[]): Aba[] {
  const daCarteira = (a: Aba) => a.secao === "Carteira", carteira = grupos.flatMap((g) => g.abas.filter(daCarteira)), semSecao = (l: Aba[]) => l.map((a) => ({ ...a, secao: undefined }));
  const l = grupos.map((g) => ({ ...g, abas: g.abas.filter((a) => !daCarteira(a)) })).filter((g) => g.abas.length).flatMap((g): Aba[] => g.id === "agenda" ? semSecao([...g.abas.slice(0, 1), ...carteira, ...g.abas.slice(1)])
    : g.id !== "financas" ? semSecao(g.abas) : atual === "financas" ? g.abas.map((a) => ({ ...a, secao: "Finanças" })) : [{ ...g.abas[0]!, label: "Finanças", icon: g.icon, secao: undefined }]);
  return [...(grupos.some((g) => g.id === "agenda") ? [] : carteira), ...l, ...conta.filter((a) => a.to === "/primeiros-passos").map((a) => ({ ...a, secao: "Ajuda" }))];
}

/** link antigo ou digitado de uma tela que o tipo de usuário não tem */
function SemTela() {
  return (
    <div className="page py-16 text-center">
      <h1 className="text-xl font-semibold">Esta tela não está liberada para você</h1>
      <p className="mx-auto mt-2 max-w-md text-sm text-ink-muted">A diretoria define o que cada tipo de usuário vê. Se você precisa dela no dia a dia, peça a liberação.</p>
      <Link to="/hoje" className="chip mt-5 inline-flex h-10 items-center px-4 text-sm font-semibold">Ir para o Início</Link>
    </div>
  );
}

/** diretoria vendo o painel como outra pessoa: faixa fixa com o nome, o perfil e o botão para voltar */
function VerComoFaixa({ nome, papel }: { nome: string; papel: string }) {
  const qc = useQueryClient();
  const nav = useNavigate();
  const sair = () => api.post("/api/ver-como", { usuarioId: null }).then(() => { qc.clear(); nav("/permissoes"); });
  return (
    <div className="sticky top-0 z-50 flex h-10 items-center justify-center gap-3 bg-[#f59e0b] px-4 text-sm font-semibold text-black">
      <span className="truncate">Vendo como {nome} ({papel}), só leitura</span>
      <button type="button" onClick={sair} className="shrink-0 rounded-full bg-black/80 px-3 py-0.5 text-xs text-white hover:bg-black">Voltar ao meu painel</button>
    </div>
  );
}
