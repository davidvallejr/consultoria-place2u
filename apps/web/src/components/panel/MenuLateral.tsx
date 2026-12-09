/**
 * Menu lateral do painel (layout do fork): os grupos de `menu.ts`, cada um com suas abas, mais Configurações.
 * Abre pelo botão "Menu" do topo, rola por dentro (a página atrás não rola), tem busca, lembra os grupos recolhidos
 * neste navegador e fecha ao trocar de página, com Esc ou tocando fora.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { NavLink, useLocation } from "react-router-dom";
import { ChevronDown, Menu as MenuIcon, Search, X } from "lucide-react";
import { cn } from "@/lib/cn";
import type { Me } from "@/lib/session";
import { buscarNoMenu } from "./menu";

const CHAVE = "p2u_menu_recolhido";
const lerRecolhidas = (): string[] => { try { const v = JSON.parse(localStorage.getItem(CHAVE) || "[]"); return Array.isArray(v) ? v.map(String) : []; } catch { return []; } };
const gravarRecolhidas = (ids: string[]) => { try { localStorage.setItem(CHAVE, JSON.stringify(ids)); } catch { /* sem armazenamento: só não lembra */ } };

export function MenuLateral({ me, naoLidas = 0 }: { me: Me; naoLidas?: number }) {
  const [aberto, setAberto] = useState(false);
  const [busca, setBusca] = useState("");
  const [recolhidas, setRecolhidas] = useState<string[]>(lerRecolhidas);
  const loc = useLocation();
  const campo = useRef<HTMLInputElement>(null);
  useEffect(() => { setAberto(false); }, [loc.pathname]);
  useEffect(() => {
    if (!aberto) return;
    const tecla = (e: KeyboardEvent) => { if (e.key === "Escape") setAberto(false); };
    document.addEventListener("keydown", tecla);
    const antes = document.body.style.overflow;
    document.body.style.overflow = "hidden"; // só o menu rola
    campo.current?.focus();
    return () => { document.removeEventListener("keydown", tecla); document.body.style.overflow = antes; };
  }, [aberto]);
  const grupos = useMemo(() => buscarNoMenu(me, busca), [me, busca]);
  const total = naoLidas;
  const alternar = (id: string) => setRecolhidas((r) => { const n = r.includes(id) ? r.filter((x) => x !== id) : [...r, id]; gravarRecolhidas(n); return n; });

  return (
    <>
      <button type="button" onClick={() => setAberto(true)} aria-label="Abrir o menu" aria-expanded={aberto}
        className="relative flex shrink-0 items-center gap-2 rounded-full border border-line bg-surface px-3 py-2 text-sm font-semibold text-ink transition hover:shadow-soft">
        <MenuIcon className="h-4 w-4" /><span className="hidden sm:inline">Menu</span>
        {total > 0 && <span className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full bg-amber-500 ring-2 ring-canvas" />}
      </button>
      {/* fora do cabeçalho (portal): o desfoque do cabeçalho prenderia o menu dentro dele */}
      {aberto && createPortal(
        <div className="fixed inset-0 z-[60]" role="dialog" aria-modal="true" aria-label="Menu do painel">
          <div className="absolute inset-0 bg-black/60" onClick={() => setAberto(false)} />
          <aside className="absolute inset-y-0 left-0 flex w-[320px] max-w-[88vw] flex-col bg-surface shadow-pop">
            <div className="flex items-center gap-2 border-b border-line px-4 py-3">
              <div className="min-w-0 flex-1"><div className="truncate text-sm font-semibold">Place2u Consultoria</div><div className="truncate text-xs text-ink-muted">{me.nome || me.email}</div></div>
              <button type="button" onClick={() => setAberto(false)} aria-label="Fechar o menu" className="rounded-full p-2 text-ink-muted hover:bg-canvas"><X className="h-5 w-5" /></button>
            </div>
            <div className="border-b border-line px-4 py-2.5">
              <label className="flex items-center gap-2 rounded-full border border-line bg-canvas px-3 py-2 text-sm"><Search className="h-4 w-4 shrink-0 text-ink-muted" />
                <input ref={campo} value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Procurar um painel" aria-label="Procurar um painel" className="w-full bg-transparent outline-none placeholder:text-ink-soft" /></label>
            </div>
            {/* a lista rola por dentro, com a barra sempre à vista */}
            <nav className="min-h-0 flex-1 overflow-y-scroll overscroll-contain px-2 py-2 [scrollbar-gutter:stable] [scrollbar-width:thin]">
              {grupos.length === 0 && <p className="px-3 py-6 text-center text-sm text-ink-muted">Nenhum painel com "{busca}".</p>}
              {grupos.map(({ grupo: g, abas }) => {
                const fechada = !busca && recolhidas.includes(g.id);
                const avisoGrupo = g.id === "whatsapp" ? naoLidas : 0;
                return (
                  <section key={g.id} className={cn("mb-1", g.id === "configuracoes" && "mt-3 border-t border-line pt-3")}>
                    <button type="button" onClick={() => alternar(g.id)} aria-expanded={!fechada}
                      className="flex w-full items-center gap-2 rounded-xl px-3 py-2.5 text-left text-[13px] font-bold uppercase tracking-[0.08em] text-ink hover:bg-canvas">
                      <g.icon className="h-4 w-4 text-brand-700" /><span className="flex-1">{g.label}</span>
                      {fechada && avisoGrupo > 0 && <span className="rounded-full bg-amber-900/60 px-2 text-xs font-bold normal-case tracking-normal text-amber-300">{avisoGrupo}</span>}
                      <ChevronDown className={cn("h-4 w-4 text-ink-muted transition", fechada && "-rotate-90")} />
                    </button>
                    {!fechada && (
                      <div className="mb-1.5 ml-3 border-l border-line pl-2">
                        {abas.map((a) => (
                          <NavLink key={a.to} to={a.to} end={a.end} className={({ isActive }) => cn("flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm text-ink-muted transition hover:bg-canvas hover:text-ink", isActive && "bg-brand-50 font-semibold text-brand-900")}>
                            <a.icon className="h-4 w-4 shrink-0" /><span className="min-w-0 flex-1 truncate">{a.label}</span>
                            {a.to === "/atendimento" && naoLidas > 0 && <span className="rounded-full bg-coral-600 px-2 text-xs font-bold text-white">{naoLidas}</span>}
                          </NavLink>
                        ))}
                      </div>
                    )}
                  </section>
                );
              })}
            </nav>
          </aside>
        </div>, document.body)}
    </>
  );
}
