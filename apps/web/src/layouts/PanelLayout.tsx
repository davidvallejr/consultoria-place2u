/**
 * Cabeçalho como o painel de anfitrião do Airbnb: poucos itens no topo (Agenda · Clientes · Equipe) e, ao entrar num deles,
 * uma segunda linha com as abas daquele assunto. O que não é do dia a dia (WhatsApp, sair) fica no menu do avatar.
 */
import { NavLink, Outlet, Navigate, useLocation, Link } from "react-router-dom";
import { ChevronDown, LogOut, MessageCircle } from "lucide-react";
import { cn } from "@/lib/cn";
import { logout, useMe, type Me } from "@/lib/session";
import { Avatar, Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger, Spinner } from "@/components/ui";

const PAPEL_TXT = { admin: "Gestor", especialista: "Equipe", marketing: "Marketing" } as const;
interface Aba { to: string; label: string; end?: boolean }
interface Grupo { id: string; label: string; to: string; abas: Aba[] }

/** Grupos e abas por papel. A primeira aba de cada grupo é o destino do item do topo. */
function gruposDe(me: Me): Grupo[] {
  const admin = me.isAdmin, mkt = me.papel === "marketing";
  const agenda: Aba[] = [{ to: "/agenda", label: "Multicalendário", end: true }, { to: "/agenda/mes", label: "Grade mensal" }];
  if (!mkt) agenda.push({ to: "/escalar", label: "Pedir ajuda" });
  if (admin || mkt) agenda.push({ to: "/gravar", label: "Gravar conteúdo" });
  if (admin) agenda.push({ to: "/rituais", label: "Rituais" });
  const clientes: Aba[] = [{ to: "/contratos", label: "Contratos" }];
  if (admin) clientes.push({ to: "/clientes", label: "Clientes" });
  const equipe: Aba[] = [];
  if (!mkt) equipe.push({ to: "/dinamica", label: "Dinâmica" });
  if (admin) equipe.push({ to: "/especialistas", label: "Pessoas" });
  const g: Grupo[] = [{ id: "hoje", label: "Hoje", to: "/hoje", abas: [{ to: "/hoje", label: "Hoje", end: true }] }, { id: "agenda", label: "Agenda", to: "/agenda", abas: agenda }];
  if (!mkt) g.push({ id: "clientes", label: "Clientes", to: clientes[0].to, abas: clientes });
  if (equipe.length) g.push({ id: "equipe", label: "Equipe", to: equipe[0].to, abas: equipe });
  if (!mkt) { const m: Aba[] = [{ to: "/mensagens", label: "Caixa de entrada" }]; if (admin) m.push({ to: "/automacoes", label: "Automações" }); g.push({ id: "mensagens", label: "Mensagens", to: "/mensagens", abas: m }); }
  return g;
}

export default function PanelLayout() {
  const me = useMe();
  const loc = useLocation();
  if (me.isLoading) return <div className="flex h-[60vh] items-center justify-center"><Spinner className="h-7 w-7" /></div>;
  if (!me.data) return <Navigate to={`/entrar?volta=${encodeURIComponent(loc.pathname + loc.search)}`} replace />;
  const grupos = gruposDe(me.data);
  const ativo = grupos.find((g) => g.abas.some((a) => (a.end ? loc.pathname === a.to : loc.pathname.startsWith(a.to)))) ?? grupos.find((g) => loc.pathname.startsWith("/especialistas") && g.id === "equipe") ?? grupos[0];
  const nome = me.data.nome;
  return (
    <div className="min-h-dvh bg-white">
      <header className="sticky top-0 z-30 border-b border-line bg-white">
        <div className="flex h-14 items-center gap-6 px-4 sm:px-6">
          <Link to="/hoje" className="text-[17px] font-bold tracking-tight">Place2u<span className="font-medium text-brand-600"> Agenda</span></Link>
          <nav className="flex flex-1 items-center justify-center gap-1 sm:gap-2">
            {grupos.map((g) => (
              <Link key={g.id} to={g.to} className={cn("relative rounded-full px-3 py-1.5 text-sm font-semibold transition hover:bg-canvas", ativo.id === g.id ? "text-ink after:absolute after:-bottom-[13px] after:left-3 after:right-3 after:h-0.5 after:rounded-full after:bg-ink" : "text-ink-muted")}>{g.label}</Link>
            ))}
          </nav>
          <Menu>
            <MenuTrigger className="flex items-center gap-2 rounded-full border border-line py-1 pl-1 pr-2 hover:shadow-card">
              <Avatar name={nome} className="h-8 w-8 text-xs" /><ChevronDown className="h-4 w-4 text-ink-muted" />
            </MenuTrigger>
            <MenuContent className="w-64">
              <div className="px-3 py-2"><div className="truncate text-sm font-semibold">{nome}</div><div className="text-xs text-ink-muted">{PAPEL_TXT[me.data.papel]}</div></div>
              <MenuSeparator />
              {me.data.isAdmin && <Link to="/whatsapp"><MenuItem icon={MessageCircle}>WhatsApp dos avisos</MenuItem></Link>}
              <MenuItem icon={LogOut} onSelect={logout}>Sair</MenuItem>
            </MenuContent>
          </Menu>
        </div>
        {ativo.abas.length > 1 && (
          <div className="sem-barra flex items-center gap-1 px-4 pb-2 sm:px-6">
            {ativo.abas.map((a) => (
              <NavLink key={a.to} to={a.to} end={a.end} className={({ isActive }) => cn("whitespace-nowrap rounded-full px-3 py-1 text-[13px] font-semibold", isActive ? "bg-ink text-white" : "text-ink-muted hover:bg-canvas hover:text-ink")}>{a.label}</NavLink>
            ))}
          </div>
        )}
      </header>
      <Outlet />
    </div>
  );
}
