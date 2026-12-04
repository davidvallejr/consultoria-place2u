import { NavLink, Outlet, Navigate, useLocation } from "react-router-dom";
import { BarChart3, Briefcase, CalendarDays, CalendarRange, LifeBuoy, LogOut, MessageCircle, Repeat, UsersRound, Video } from "lucide-react";
import { cn } from "@/lib/cn";
import { logout, useMe } from "@/lib/session";
import { Spinner } from "@/components/ui";

const PAPEL_TXT = { admin: "Gestor", especialista: "Especialista", marketing: "Marketing" } as const;

export default function PanelLayout() {
  const me = useMe();
  const loc = useLocation();
  if (me.isLoading) return <div className="flex h-[60vh] items-center justify-center"><Spinner className="h-7 w-7" /></div>;
  if (!me.data) return <Navigate to={`/entrar?volta=${encodeURIComponent(loc.pathname + loc.search)}`} replace />;
  const nav = [
    { to: "/agenda", label: "Agenda", icon: CalendarDays, end: true },
    { to: "/agenda/mes", label: "Mês", icon: CalendarRange },
    ...(me.data.papel !== "especialista" ? [{ to: "/gravar", label: "Gravar", icon: Video }] : []),
    ...(me.data.papel !== "marketing" ? [{ to: "/escalar", label: "Pedir ajuda", icon: LifeBuoy }] : []),
    ...(me.data.papel !== "marketing" ? [{ to: "/contratos", label: "Contratos", icon: Briefcase }, { to: "/dinamica", label: "Dinâmica", icon: BarChart3 }] : []),
    ...(me.data.isAdmin ? [{ to: "/clientes", label: "Clientes", icon: UsersRound }, { to: "/especialistas", label: "Equipe", icon: UsersRound }, { to: "/rituais", label: "Rituais", icon: Repeat }, { to: "/whatsapp", label: "WhatsApp", icon: MessageCircle }] : []),
  ];
  return (
    <div className="min-h-dvh bg-white">
      <header className="sticky top-0 z-30 flex h-16 items-center gap-4 border-b border-line bg-white px-4 sm:px-6">
        <span className="text-[17px] font-bold tracking-tight">Place2u<span className="font-medium text-brand-600"> Agenda</span></span>
        <nav className="flex items-center gap-1">
          {nav.map((n) => (
            <NavLink key={n.to} to={n.to} end={n.end} className={({ isActive }) => cn("flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-semibold", isActive ? "bg-ink text-white" : "text-ink-muted hover:bg-canvas")}>
              <n.icon className="h-4 w-4" /><span className="hidden sm:inline">{n.label}</span>
            </NavLink>
          ))}
        </nav>
        <div className="ml-auto flex items-center gap-3 text-sm">
          <span className="hidden text-ink-muted sm:inline">{me.data.nome} · {PAPEL_TXT[me.data.papel]}</span>
          <button type="button" onClick={logout} className="rounded-full p-2 text-ink-muted hover:bg-canvas" aria-label="Sair"><LogOut className="h-4 w-4" /></button>
        </div>
      </header>
      <Outlet />
    </div>
  );
}
