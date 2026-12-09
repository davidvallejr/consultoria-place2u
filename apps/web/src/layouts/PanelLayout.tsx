/**
 * Cabeçalho no layout do fork place2u-consultoria: botão "Menu" lateral com busca, marca, grupos em pílula
 * (Hoje · Agenda · Clientes · Equipe · Mensagens), menu do avatar; segunda linha com as abas do grupo atual;
 * no celular, barra inferior com até 5 grupos. A estrutura vem de `components/panel/menu.ts`.
 */
import { Suspense } from "react";
import { NavLink, Outlet, Navigate, useLocation, Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { CalendarDays, ChevronDown, LogOut } from "lucide-react";
import { cn } from "@/lib/cn";
import { api } from "@/lib/api";
import { logout, useMe } from "@/lib/session";
import { TemaBotao } from "@/components/TemaBotao";
import { ProtecaoTela } from "@/components/ProtecaoTela";
import { Avatar, Menu, MenuContent, MenuItem, MenuLabel, MenuSeparator, MenuTrigger, Spinner } from "@/components/ui";
import { Logo } from "@/components/Logo";
import { MenuLateral } from "@/components/panel/MenuLateral";
import { CONFIGURACOES, abasDo, gruposDo, ondeEstou } from "@/components/panel/menu";
import { PAPEL_TXT } from "@/lib/session";
import { Merovingio } from "@/components/Merovingio";


export default function PanelLayout() {
  const me = useMe();
  const loc = useLocation();
  const naoLidas = useQuery({
    queryKey: ["conversas", "badge"], enabled: !!me.data && me.data.papel !== "marketing", refetchInterval: 60_000,
    queryFn: () => api.get<{ items: { nao_lidas: number }[] }>("/api/conversas").then((r) => r.items.reduce((s, c) => s + (c.nao_lidas ?? 0), 0)),
  });
  if (me.isLoading) return <div className="flex h-[60vh] items-center justify-center"><Spinner className="h-7 w-7" /></div>;
  if (!me.data) return <Navigate to={`/entrar?volta=${encodeURIComponent(loc.pathname + loc.search)}`} replace />;
  if (me.data.papel === "cliente") return <Navigate to="/meu" replace />;
  if (me.data.papel === "closer") return <Navigate to="/cobrar" replace />;
  const grupos = gruposDo(me.data);
  const aqui = ondeEstou(loc.pathname);
  const abas = aqui ? abasDo(aqui.grupo, me.data) : [];
  const grupoAtivo = aqui?.grupo.id ?? (loc.pathname.startsWith("/copiloto") ? "agenda" : undefined);
  const badge = naoLidas.data ?? 0;
  const config = abasDo(CONFIGURACOES, me.data);

  return (
    <div className="min-h-dvh bg-canvas">
      <header className="sticky top-0 z-40 border-b border-line bg-canvas/90 backdrop-blur-md">
        <div className="flex h-[52px] items-center gap-3 px-4 sm:gap-6 sm:px-6">
          <MenuLateral me={me.data} naoLidas={badge} />
          <Link to="/hoje" className="flex shrink-0 items-center"><Logo /></Link>
          <nav className="hidden min-w-0 flex-1 items-center md:flex">
            <div className="sem-barra flex max-w-full items-center gap-1">
              {grupos.map((g) => (
                <NavLink key={g.id} to={g.to} end={g.end}
                  className={({ isActive }) => cn("relative flex items-center gap-2 rounded-full px-3 py-1.5 text-[14.5px] font-medium text-ink-muted transition hover:text-ink", (isActive || g.id === grupoAtivo) && "text-ink font-semibold")} title={g.label}>
                  <span>{g.label}</span>
                  {g.id === "mensagens" && badge > 0 && <span className="ml-1.5 inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-coral-600 px-1 text-[11px] font-bold text-white">{badge}</span>}
                </NavLink>
              ))}
            </div>
          </nav>
          <div className="ml-auto flex items-center gap-2 md:ml-0">
            <Menu>
              <MenuTrigger className="flex items-center gap-2 rounded-full border border-line bg-surface py-1.5 pl-1.5 pr-3 transition hover:shadow-soft">
                <Avatar name={me.data.nome} className="h-8 w-8 text-xs" /><ChevronDown className="h-4 w-4 text-ink-muted" />
              </MenuTrigger>
              <MenuContent className="w-72">
                <div className="px-3 py-2"><div className="truncate text-sm font-semibold">{me.data.nome}</div><div className="truncate text-xs text-ink-muted">{me.data.email} · {PAPEL_TXT[me.data.papel]}</div></div>
                {me.data.especialistaId && <><MenuSeparator /><Link to={`/especialistas/${me.data.especialistaId}`}><MenuItem icon={CalendarDays}>Minha agenda e Google</MenuItem></Link></>}
                {config.length > 0 && <><MenuSeparator /><MenuLabel>Configurações</MenuLabel>{config.map((a) => <Link key={a.to} to={a.to}><MenuItem icon={a.icon}>{a.label}</MenuItem></Link>)}</>}
                <MenuSeparator />
                <div className="px-1"><TemaBotao comTexto className="w-full justify-start rounded-xl px-2" /></div>
                <MenuItem icon={LogOut} danger onSelect={logout}>Sair</MenuItem>
              </MenuContent>
            </Menu>
          </div>
        </div>
        {abas.length > 1 && (
          <nav aria-label={`Abas de ${aqui!.grupo.label}`} className="border-t border-line/60 bg-canvas/80">
            <div className="scroll-x sem-barra flex gap-1 px-3 py-1.5 sm:px-5">
              {abas.map((a) => (
                <NavLink key={a.to} to={a.to} end={a.end} className={({ isActive }) => cn("flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 py-1.5 text-sm font-semibold transition", isActive ? "bg-brand-50 text-brand-900" : "text-ink-muted hover:bg-canvas hover:text-ink")}>
                  {a.label}
                  {a.to === "/mensagens" && badge > 0 && <span className="rounded-full bg-coral-600 px-1.5 text-[11px] font-bold text-white">{badge}</span>}
                </NavLink>
              ))}
            </div>
          </nav>
        )}
      </header>
      <main className="pb-20 md:pb-0">
        {/* o menu continua na tela enquanto a página carrega ou se ela der erro */}
        <ProtecaoTela key={loc.pathname} compacto>
          <Suspense fallback={<div className="flex h-[50vh] items-center justify-center"><Spinner className="h-7 w-7" /></div>}><Outlet /></Suspense>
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
                {g.id === "mensagens" && badge > 0 && <span className="absolute right-[24%] top-0.5 h-2.5 w-2.5 rounded-full bg-coral-600 ring-2 ring-canvas" />}
              </NavLink>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
