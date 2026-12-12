/**
 * Menu lateral de quem executa (consultor, analista, CS, vendedor, SDR…): uma lista curta, sem submenu.
 * As entradas são as telas liberadas para o tipo de usuário. Finanças é uma entrada só e abre as telas dela quando a
 * pessoa está lá. No celular valem a barra de baixo e o botão Menu.
 */
import { Link, useLocation } from "react-router-dom";
import { CircleHelp } from "lucide-react";
import { cn } from "@/lib/cn";
import { ondeEstou, type gruposDo } from "./menu";

export function MenuSimples({ grupos, naoLidas }: { grupos: ReturnType<typeof gruposDo>; naoLidas: number }) {
  const loc = useLocation();
  const aqui = ondeEstou(loc.pathname);
  // a carteira vem logo depois da agenda; o resto segue a ordem do menu
  const ordenados = grupos.map((g) => (g.id === "agenda" ? { ...g, abas: [...g.abas.slice(0, 1), ...(grupos.find((x) => x.id === "carteira")?.abas ?? []), ...g.abas.slice(1)] } : g)).filter((g) => g.id !== "carteira");
  const item = (ativo: boolean) => cn("flex items-center gap-3 rounded-xl border-l-[3px] border-transparent px-3 py-2.5 text-[15px] font-medium text-white/75 transition hover:bg-white/5 hover:text-white", ativo && "border-brand-500 bg-brand-500/20 font-semibold text-white");
  return (
    <aside className="fixed bottom-0 left-0 top-16 z-30 hidden w-60 overflow-y-auto bg-[#1b1d2b] px-3 py-5 md:block">
      <nav aria-label="Menu principal" className="space-y-1">
        {ordenados.flatMap((g) => {
          if (g.id !== "financas") return g.abas.map((a) => {
            const ativo = aqui?.aba.to === a.to;
            return (
              <Link key={a.to} to={a.to} aria-current={ativo ? "page" : undefined} className={item(ativo)}>
                <a.icon className="h-[18px] w-[18px] shrink-0" /><span className="min-w-0 flex-1 truncate">{a.label}</span>
                {a.to === "/atendimento" && naoLidas > 0 && <span className="rounded-full bg-coral-600 px-2 text-xs font-bold leading-5 text-white">{naoLidas > 99 ? "99+" : naoLidas}</span>}
              </Link>
            );
          });
          const dentro = aqui?.grupo.id === "financas";
          return [
            <Link key="financas" to={g.to} aria-current={dentro ? "true" : undefined} className={item(dentro)}><g.icon className="h-[18px] w-[18px] shrink-0" /><span className="flex-1">Finanças</span></Link>,
            ...(dentro ? g.abas.map((a) => <Link key={a.to} to={a.to} aria-current={aqui?.aba.to === a.to ? "page" : undefined} className={cn("block truncate rounded-lg py-1.5 pl-11 pr-3 text-sm text-white/65 hover:text-white", aqui?.aba.to === a.to && "font-semibold text-white")}>{a.label}</Link>) : []),
          ];
        })}
        <Link to="/primeiros-passos" aria-current={loc.pathname === "/primeiros-passos" ? "page" : undefined} className={cn(item(loc.pathname === "/primeiros-passos"), "mt-4")}><CircleHelp className="h-[18px] w-[18px] shrink-0" /><span>Primeiros passos</span></Link>
      </nav>
    </aside>
  );
}
