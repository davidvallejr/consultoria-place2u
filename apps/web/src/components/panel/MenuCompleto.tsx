/**
 * Menu completo com busca, no formato do Litoral: no celular é o botão "Menu" da barra de baixo.
 * Sem texto, lista os módulos e abre um por vez (o atual já vem aberto). Com texto, acha qualquer tela.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { ChevronDown, Search, X } from "lucide-react";
import { cn } from "@/lib/cn";
import type { Me } from "@/lib/session";
import { Aviso } from "./BarraLateral";
import { Pastas } from "./Pastas";
import { buscarNoMenu, ondeEstou, type Aba } from "./menu";

export function MenuCompleto({ me, avisos, aberto, fechar }: { me: Me; avisos: Record<string, number>; aberto: boolean; fechar: () => void }) {
  return aberto ? createPortal(<Corpo me={me} avisos={avisos} fechar={fechar} />, document.body) : null;
}
function Corpo({ me, avisos, fechar }: { me: Me; avisos: Record<string, number>; fechar: () => void }) {
  const loc = useLocation(), nav = useNavigate(), aqui = ondeEstou(loc.pathname);
  const [busca, setBusca] = useState(""), [grupo, setGrupo] = useState<string | null>(aqui?.grupo.id ?? null);
  const caixa = useRef<HTMLDivElement>(null), entrada = useRef(loc.key);
  useEffect(() => { if (loc.key !== entrada.current) fechar(); }, [loc.key]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const antes = document.body.style.overflow, foco = document.activeElement as HTMLElement | null;
    document.body.style.overflow = "hidden"; caixa.current?.focus();
    const tecla = (e: KeyboardEvent) => {
      if (e.key === "Escape") { e.preventDefault(); fechar(); return; }
      if (e.key !== "Tab") return; // o foco não sai do menu
      const alvos = [...(caixa.current?.querySelectorAll<HTMLElement>("a,button,input") ?? [])], a = alvos[0], b = alvos.at(-1);
      if (e.shiftKey && document.activeElement === a) { e.preventDefault(); b?.focus(); } else if (!e.shiftKey && document.activeElement === b) { e.preventDefault(); a?.focus(); }
    };
    document.addEventListener("keydown", tecla);
    return () => { document.removeEventListener("keydown", tecla); document.body.style.overflow = antes; foco?.focus?.(); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const grupos = useMemo(() => buscarNoMenu(me, busca), [me, busca]), procurando = !!busca.trim();
  const linhaAba = (a: Aba) => <Link key={a.to + a.label} to={a.to} onClick={fechar} aria-current={a.to === aqui?.aba.to ? "page" : undefined} className={cn("flex min-h-11 items-center gap-3 rounded-lg px-3 text-[15px] hover:bg-canvas", a.to === aqui?.aba.to && "bg-brand-50 font-semibold text-brand-800")}>
                    <a.icon className="h-5 w-5 shrink-0 text-ink-muted" strokeWidth={1.75} /><span className="min-w-0 flex-1 truncate">{a.label}</span><Aviso n={avisos[a.to]} /></Link>;
  return (
    <div className="fixed inset-0 z-[60]">
      <div className="absolute inset-0 bg-black/40" onClick={fechar} />
      <div ref={caixa} tabIndex={-1} role="dialog" aria-modal="true" aria-label="Menu do painel" className="absolute inset-0 flex flex-col bg-surface outline-none md:inset-auto md:left-1/2 md:top-[10vh] md:max-h-[76vh] md:w-[560px] md:-translate-x-1/2 md:rounded-2xl md:shadow-pop">
        <div className="flex h-16 shrink-0 items-center gap-2 border-b border-line pl-5 pr-3">
          <Search className="h-5 w-5 shrink-0 text-ink-muted" />
          <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar tela" aria-label="Buscar tela" onKeyDown={(e) => { const p = grupos[0]?.abas[0]; if (e.key === "Enter" && procurando && p) { nav(p.to); fechar(); } }}
            className="h-full min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-ink-soft focus-visible:ring-0 focus-visible:ring-offset-0" />
          <button type="button" onClick={fechar} aria-label="Fechar o menu" className="flex h-11 w-11 items-center justify-center rounded-lg text-ink-muted hover:bg-canvas"><X className="h-5 w-5" /></button>
        </div>
        <nav className="safe-bottom min-h-0 flex-1 overflow-y-auto overscroll-contain px-2 py-2">
          {!grupos.length && <p className="px-3 py-10 text-center text-[15px] text-ink-muted">Nada encontrado para “{busca}”.</p>}
          {grupos.map(({ grupo: g, abas }) => {
            const unica = !procurando && abas.length === 1, mostra = procurando || (!unica && grupo === g.id);
            const linha = "flex min-h-12 w-full items-center gap-3 rounded-lg px-3 text-left text-[15px] font-semibold hover:bg-canvas";
            return (
              <section key={g.id} className={cn(g.id === "configuracoes" && !procurando && "mt-2 border-t border-line pt-2")}>
                {procurando ? <p className="px-3 pb-1 pt-3 text-[13px] font-medium text-ink-soft">{g.label}</p>
                  : unica ? <Link to={abas[0]!.to} onClick={fechar} className={linha}><g.icon className="h-5 w-5 text-brand-700" strokeWidth={1.75} /><span className="flex-1">{g.label}</span></Link>
                  : <button type="button" onClick={() => setGrupo(mostra ? null : g.id)} aria-expanded={mostra} className={linha}><g.icon className="h-5 w-5 text-brand-700" strokeWidth={1.75} /><span className="flex-1">{g.label}</span>{!mostra && <Aviso n={abas.reduce((s, a) => s + (avisos[a.to] ?? 0), 0)} />}<ChevronDown className={cn("h-5 w-5 text-ink-muted transition-transform", !mostra && "-rotate-90")} /></button>}
                {mostra && <div className={cn("pb-2", !procurando && "ml-5 border-l border-line pl-2")}>
                  {!procurando && g.pastas ? <Pastas abas={abas} icones={g.pastas} atual={aqui?.aba.to} avisos={avisos} item={linhaAba} altura="min-h-11 text-[15px]" /> : abas.map(linhaAba)}
                </div>}
              </section>
            );
          })}
        </nav>
      </div>
    </div>
  );
}
