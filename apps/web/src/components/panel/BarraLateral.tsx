/**
 * Barra lateral do painel, no formato do Litoral. Liderança e diretoria: só as telas do módulo aberto. Quem executa: a lista curta dele.
 * Recolhida = 64 px, ícones com dica; aberta = 240 px. Fica no fluxo da página e lembra a escolha por módulo neste navegador.
 * No celular vira uma linha (SeletorSecao) que diz onde a pessoa está e abre a lista.
 */
import { useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { ChevronDown, PanelLeftClose, PanelLeftOpen } from "lucide-react";
import { cn } from "@/lib/cn";
import { Dialog } from "@/components/ui";
import { Dica } from "./Dica";
import { Pastas, emBlocos, type IconesPasta } from "./Pastas";
import type { Aba } from "./menu";

export interface Contexto { id: string; titulo: string; abas: Aba[]; atual?: string; /** começa só com os ícones (telas que pedem largura) */ recolhida?: boolean; avisos?: Record<string, number>; /** as seções são pastas que abrem e fecham */ pastas?: IconesPasta }
const CHAVE = "p2u_lateral";
type Memoria = Record<string, "aberta" | "recolhida">;
const ler = (): Memoria => { try { const v = JSON.parse(localStorage.getItem(CHAVE) || "{}"); return v && typeof v === "object" ? v : {}; } catch { return {}; } };
const gravar = (m: Memoria) => { try { localStorage.setItem(CHAVE, JSON.stringify(m)); } catch { /* sem armazenamento: só não lembra */ } };
export const Aviso = ({ n }: { n?: number }) => (n ? <span className="mr-2 inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-coral-600 px-1.5 text-xs font-semibold text-white">{n > 99 ? "99+" : n}</span> : null);

export function BarraLateral({ ctx }: { ctx: Contexto }) {
  const [memoria, setMemoria] = useState<Memoria>(ler);
  const aberta = memoria[ctx.id] ? memoria[ctx.id] === "aberta" : !ctx.recolhida && window.innerWidth >= 1200;
  const alternar = () => setMemoria((m) => { const n: Memoria = { ...m, [ctx.id]: aberta ? "recolhida" : "aberta" }; gravar(n); return n; });
  const linha = (a: Aba) => { const ativo = a.to === ctx.atual, n = ctx.avisos?.[a.to]; return (
    <Dica texto={a.label} desligada={aberta} className="flex w-full">
                  <Link to={a.to} aria-current={ativo ? "page" : undefined} aria-label={aberta ? undefined : a.label} title={aberta ? a.dica : undefined}
                    className={cn("relative flex h-10 w-full items-center rounded-lg text-sm transition-colors", ativo ? "bg-brand-50 font-semibold text-brand-800" : "font-medium text-ink-muted hover:bg-canvas hover:text-ink")}>
                    <span className="flex h-full w-10 shrink-0 items-center justify-center"><a.icon className="h-5 w-5" strokeWidth={1.75} /></span>
                    {aberta ? <><span className="min-w-0 flex-1 truncate">{a.label}</span><Aviso n={n} /></> : !!n && <span className="absolute right-1 top-1 h-2 w-2 rounded-full bg-coral-600 ring-2 ring-surface" />}
                  </Link>
                </Dica>
  ); };
  return (
    <aside aria-label={`Menu de ${ctx.titulo}`} style={{ height: "calc(100dvh - var(--topo))", top: "var(--topo)" }}
      className={cn("sticky z-30 hidden shrink-0 flex-col self-start overflow-hidden border-r border-line bg-surface transition-[width] duration-200 ease-out motion-reduce:transition-none md:flex", aberta ? "w-60" : "w-16")}>
      <div className="flex h-14 shrink-0 items-center gap-1 px-3">
        <Dica texto="Abrir menu" desligada={aberta}>
          <button type="button" onClick={alternar} aria-expanded={aberta} aria-label={aberta ? "Recolher o menu lateral" : "Abrir o menu lateral"} className="flex h-10 w-10 items-center justify-center rounded-lg text-ink-muted transition hover:bg-canvas hover:text-ink">
            {aberta ? <PanelLeftClose className="h-5 w-5" strokeWidth={1.75} /> : <PanelLeftOpen className="h-5 w-5" strokeWidth={1.75} />}
          </button>
        </Dica>
        {aberta && <span className="truncate text-sm font-semibold">{ctx.titulo}</span>}
      </div>
      <nav className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden overscroll-contain border-t border-line px-3 py-3 [scrollbar-width:thin]">
        {ctx.pastas && aberta ? <Pastas abas={ctx.abas} icones={ctx.pastas} atual={ctx.atual} avisos={ctx.avisos} item={linha} altura="h-10 text-sm" />
        : ctx.pastas ? <ul className="space-y-0.5">{emBlocos(ctx.abas, ctx.pastas).map((b) => { const ativo = b.abas.some((a) => a.to === ctx.atual); return <li key={b.nome ?? b.abas[0]!.to}>{!b.nome ? linha(b.abas[0]!) : (
            <Dica texto={b.nome} className="flex w-full"><Link to={b.abas[0]!.to} onClick={alternar} aria-label={b.nome} className={cn("flex h-10 w-full items-center rounded-lg transition-colors", ativo ? "bg-brand-50 text-brand-800" : "text-ink-muted hover:bg-canvas hover:text-ink")}><span className="flex w-10 items-center justify-center"><b.icon className="h-5 w-5" strokeWidth={1.75} /></span></Link></Dica>)}</li>; })}</ul>
        : <ul className="space-y-0.5">
          {ctx.abas.map((a, i) => {
            const bloco = a.secao && a.secao !== ctx.abas[i - 1]?.secao;
            return (
              <li key={a.to}>
                {bloco && (aberta ? <p className={cn("px-2.5 pb-1 text-xs font-medium text-ink-soft", i ? "pt-4" : "pt-0.5")}>{a.secao}</p> : i > 0 && <div className="mx-2 my-2 border-t border-line" />)}
                {linha(a)}
              </li>
            );
          })}
        </ul>}
      </nav>
    </aside>
  );
}

export function SeletorSecao({ ctx }: { ctx: Contexto }) {
  const [aberto, setAberto] = useState(false), loc = useLocation();
  useEffect(() => { setAberto(false); }, [loc.pathname, loc.search]);
  const aqui = ctx.abas.find((a) => a.to === ctx.atual), Icone = aqui?.icon;
  const linha = (a: Aba) => (
              <Link to={a.to} onClick={() => setAberto(false)} aria-current={a.to === ctx.atual ? "page" : undefined} className={cn("flex min-h-12 items-center gap-3 rounded-lg px-3 text-[15px] font-medium", a.to === ctx.atual && "bg-brand-50 font-semibold text-brand-800")}>
                <a.icon className="h-5 w-5 shrink-0 text-ink-muted" strokeWidth={1.75} /><span className="min-w-0 flex-1">{a.label}</span><Aviso n={ctx.avisos?.[a.to]} />
              </Link>
  );
  return (
    <div className="border-b border-line bg-surface md:hidden">
      <button type="button" onClick={() => setAberto(true)} aria-haspopup="dialog" aria-expanded={aberto} className="flex h-12 w-full items-center gap-2.5 px-4 text-left text-[15px]">
        {Icone && <Icone className="h-5 w-5 shrink-0 text-brand-700" strokeWidth={1.75} />}
        <span className="min-w-0 flex-1 truncate font-semibold">{aqui?.label ?? ctx.titulo}</span><ChevronDown className="h-5 w-5 shrink-0 text-ink-muted" />
      </button>
      <Dialog open={aberto} onOpenChange={setAberto} title={ctx.titulo}>
        <nav aria-label={`Menu de ${ctx.titulo}`}>
          {ctx.pastas ? <Pastas abas={ctx.abas} icones={ctx.pastas} atual={ctx.atual} avisos={ctx.avisos} item={linha} /> : ctx.abas.map((a, i) => (
            <div key={a.to}>
              {a.secao && a.secao !== ctx.abas[i - 1]?.secao && <p className="px-3 pb-1 pt-4 text-[13px] font-medium text-ink-soft">{a.secao}</p>}
              {linha(a)}
            </div>
          ))}        </nav>
      </Dialog>
    </div>
  );
}
