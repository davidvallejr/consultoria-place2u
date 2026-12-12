/**
 * Topo no padrão do sistema Place2u: marca, entradas diretas (as que têm mais de uma tela abrem um submenu com
 * uma linha do que se resolve em cada uma), busca de cliente ou pessoa (⌘K), sino das conversas e a conta.
 * Sem segunda linha de abas. No celular: botão Menu (lateral com busca) e barra inferior com até 5 entradas.
 * A estrutura vem de `components/panel/menu.ts`.
 */
import { Fragment, Suspense, useState } from "react";
import { NavLink, Outlet, Navigate, useLocation, useNavigate, Link } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Bell, CalendarDays, ChevronDown, KeyRound, LogOut } from "lucide-react";
import { cn } from "@/lib/cn";
import { api } from "@/lib/api";
import { logout, painelSimples, podeTela, useMe } from "@/lib/session";
import { TemaBotao } from "@/components/TemaBotao";
import { ProtecaoTela } from "@/components/ProtecaoTela";
import { TermosGate } from "@/components/TermosGate";
import { TrocarSenhaDialog } from "@/components/TrocarSenhaDialog";
import { AvisosSino } from "@/components/AvisosSino";
import { Avatar, Menu, MenuContent, MenuItem, MenuLabel, MenuSeparator, MenuTrigger, Spinner } from "@/components/ui";
import { Logo } from "@/components/Logo";
import { MenuLateral } from "@/components/panel/MenuLateral";
import { CONFIGURACOES, CONTA, abasDo, gruposDo, ondeEstou } from "@/components/panel/menu";
import { Busca } from "@/components/panel/Busca";
import { MenuSimples } from "@/components/panel/MenuSimples";
import { permissoes as PM, tiposUsuario as TU } from "@place2u/domain";
import { PAPEL_TXT } from "@/lib/session";
import { Merovingio } from "@/components/Merovingio";


export default function PanelLayout() {
  const [trocarSenha, setTrocarSenha] = useState(false);
  const me = useMe();
  // Finanças progressivo: a jornada da pessoa no Financeiro diz quais telas já aparecem (sem sessão lá → mostra tudo)
  const jornadaFin = useQuery({
    queryKey: ["financas", "jornada"], staleTime: 60_000, retry: false, enabled: !!me.data && me.data.papel !== "cliente",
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
  const financas = loc.pathname === "/minhas-financas" || loc.pathname === "/financeiro" || loc.pathname.startsWith("/financeiro/");
  if (me.data.papel === "closer" && !financas) return <Navigate to="/cobrar" replace />;
  if (me.data.papel === "prestador" && loc.pathname !== "/minhas-notas-pj" && !financas) return <Navigate to="/minhas-notas-pj" replace />;
  const grupos = gruposDo(me.data, jornadaFin.data);
  const aqui = ondeEstou(loc.pathname);
  const grupoAtivo = aqui?.grupo.id ?? (loc.pathname.startsWith("/copiloto") ? "agenda" : undefined);
  const simples = painelSimples(me.data);
  const tela = TU.telaDaRota(loc.pathname);
  const semTela = !!tela && !podeTela(me.data, tela);
  const badge = naoLidas.data ?? 0;
  const config = abasDo(CONFIGURACOES, me.data);
  const conta = abasDo(CONTA, me.data);
  const item = (ativo: boolean) => cn("flex items-center gap-1 whitespace-nowrap rounded-full px-3 py-2 text-[15px] font-medium text-ink-muted transition hover:text-ink", ativo && "font-semibold text-ink");

  return (
    <div className="min-h-dvh bg-canvas">
      <header className="sticky top-0 z-40 border-b border-line bg-canvas/90 backdrop-blur-md">
        <div className="flex h-16 items-center gap-3 px-4 sm:px-6 lg:gap-5">
          <div className="md:hidden"><MenuLateral me={me.data} naoLidas={badge} /></div>
          <Link to="/hoje" className="flex shrink-0 items-center"><Logo /></Link>
          {!simples && <nav aria-label="Menu principal" className="hidden min-w-0 items-center gap-0.5 md:flex">
            {grupos.map((g) => g.abas.length === 1 ? (
              <NavLink key={g.id} to={g.to} end={g.end} className={({ isActive }) => item(isActive || g.id === grupoAtivo)}>{g.label}</NavLink>
            ) : (
              <SubMenu key={g.id} g={g} ativo={g.id === grupoAtivo} classe={item(g.id === grupoAtivo)} />
            ))}
          </nav>}
          <div className="ml-auto flex min-w-0 flex-1 justify-end lg:justify-center"><Busca me={me.data} /></div>
          <div className="flex shrink-0 items-center gap-2">
            {PM.ve(me.data.papel, "whatsapp") && podeTela(me.data, "/atendimento") && (
              <Link to="/atendimento" className="relative grid h-10 w-10 place-items-center rounded-full text-ink-muted transition hover:bg-surface hover:text-ink" aria-label={badge ? `${badge} mensagens de cliente atrasadas` : "Fila de atendimento"}>
                <Bell className="h-5 w-5" />
                {badge > 0 && <span className="absolute -right-0.5 -top-0.5 inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-coral-600 px-1 text-[11px] font-bold text-white">{badge > 99 ? "99+" : badge}</span>}
              </Link>
            )}
            <AvisosSino />
            <Menu>
              <MenuTrigger className="flex items-center gap-2 rounded-full py-1 pl-1 pr-2 transition hover:bg-surface">
                <Avatar name={me.data.nome} className="h-9 w-9 text-xs" /><span className="hidden max-w-[160px] truncate text-[15px] font-semibold xl:block">{me.data.nome}</span>
              </MenuTrigger>
              <MenuContent className="w-72">
                <div className="px-3 py-2"><div className="truncate text-sm font-semibold">{me.data.nome}</div><div className="truncate text-xs text-ink-muted">{me.data.email} · {me.data.tipo ? TU.tipoTxt(me.data.tipo) : PAPEL_TXT[me.data.papel]}</div></div>
                {me.data.especialistaId && <><MenuSeparator /><Link to={`/especialistas/${me.data.especialistaId}`}><MenuItem icon={CalendarDays}>Minha agenda, Google e iCal</MenuItem></Link></>}
                {conta.map((a) => <Link key={a.to} to={a.to}><MenuItem icon={a.icon}>{a.label}</MenuItem></Link>)}
                {config.length > 0 && <><MenuSeparator /><MenuLabel>Configurações</MenuLabel>{config.map((a) => <Link key={a.to} to={a.to}><MenuItem icon={a.icon}>{a.label}</MenuItem></Link>)}</>}
                <MenuSeparator />
                <div className="px-1"><TemaBotao comTexto className="w-full justify-start rounded-xl px-2" /></div>
                <MenuItem icon={KeyRound} onSelect={() => setTrocarSenha(true)}>Trocar senha</MenuItem>
                <MenuItem icon={LogOut} danger onSelect={logout}>Sair</MenuItem>
              </MenuContent>
            </Menu>
          </div>
        </div>
        {me.data.verComo && <VerComoFaixa nome={me.data.nome} papel={me.data.tipo ? TU.tipoTxt(me.data.tipo) : PAPEL_TXT[me.data.papel]} />}
      </header>
      {simples && <MenuSimples grupos={grupos} naoLidas={badge} />}
      <main className={cn("pb-20 md:pb-0", simples && "md:pl-60")}>
        {/* o menu continua na tela enquanto a página carrega ou se ela der erro */}
        <TermosGate base="/api/termos" equipe />
        <TrocarSenhaDialog aberto={trocarSenha} onClose={() => setTrocarSenha(false)} />
        <ProtecaoTela key={loc.pathname} compacto>
          <Suspense fallback={<div className="flex h-[50vh] items-center justify-center"><Spinner className="h-7 w-7" /></div>}>{semTela ? <SemTela /> : <Outlet />}</Suspense>
        </ProtecaoTela>
      </main>
      <Merovingio />

      {/* barra inferior no celular */}
      <nav className="safe-bottom fixed inset-x-0 bottom-0 z-40 border-t border-line bg-canvas/95 backdrop-blur-md md:hidden">
        <div className="grid grid-cols-5 px-1 pt-1.5">
          {grupos.filter((g) => !g.soDesktop).slice(0, 5).map((g) => {
            const ativo = g.id === grupoAtivo;
            return (
              <NavLink key={g.id} to={g.to} end={g.end} className={cn("relative flex flex-col items-center gap-1 pb-2 text-[11px] font-semibold text-ink-soft", ativo && "text-brand-800")}>
                <span className={cn("flex h-8 w-14 items-center justify-center rounded-full transition", ativo && "bg-brand-100")}><g.icon className="h-[22px] w-[22px]" strokeWidth={ativo ? 2.2 : 1.8} /></span>
                {g.label}
                {g.id === "whatsapp" && badge > 0 && <span className="absolute right-[24%] top-0.5 h-2.5 w-2.5 rounded-full bg-coral-600 ring-2 ring-canvas" />}
              </NavLink>
            );
          })}
        </div>
      </nav>
    </div>
  );
}

/** Entrada do topo com mais de uma tela: abre o submenu com o nome e uma linha do que se resolve em cada tela. */
function SubMenu({ g, ativo, classe }: { g: ReturnType<typeof gruposDo>[number]; ativo: boolean; classe: string }) {
  const nav = useNavigate();
  const loc = useLocation();
  return (
    <Menu>
      <MenuTrigger className={classe} aria-current={ativo ? "page" : undefined}>{g.label}<ChevronDown className="h-3.5 w-3.5 opacity-60" /></MenuTrigger>
      <MenuContent align="start" className="w-80">
        {g.abas.map((a, i) => {
          const titulo = a.secao && a.secao !== g.abas[i - 1]?.secao ? <MenuLabel key={`s-${a.secao}`}>{a.secao}</MenuLabel> : null;
          const aqui = a.end ? loc.pathname === a.to : loc.pathname === a.to || loc.pathname.startsWith(a.to + "/");
          return (
            <Fragment key={a.to}>{titulo}<MenuItem icon={a.icon} onSelect={() => nav(a.to)}>
              <span className="min-w-0"><span className={cn("block", aqui && "font-semibold text-brand-700")}>{a.label}</span>{a.dica && <span className="block text-xs text-ink-muted">{a.dica}</span>}</span>
            </MenuItem></Fragment>
          );
        })}
      </MenuContent>
    </Menu>
  );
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
    <div className="flex items-center justify-center gap-3 bg-amber-500 px-4 py-1.5 text-sm font-semibold text-black">
      Você está vendo o painel como {nome} ({papel}). Só leitura.
      <button type="button" onClick={sair} className="rounded-full bg-black/80 px-3 py-0.5 text-xs text-white hover:bg-black">Voltar ao meu painel</button>
    </div>
  );
}
