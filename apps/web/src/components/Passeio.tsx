/**
 * O guia na tela: ilumina uma parte por vez e diz o que cada botão, campo e coluna faz. Parte que a pessoa não tem é
 * pulada, e cada item só aparece se existe na tela dela. O texto mora em lib/guia-telas.ts; quando abre, em domain/guia.ts.
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { guia as G } from "@place2u/domain";
import { acharAlvo, controle, temItem } from "@/lib/guia-alvo";
import type { Guia, Item, Parada } from "@/lib/guia-telas";

/** outra janela na frente (termos, primeiro acesso) ou a tela ainda carregando: espera */
const ocupada = () => !!document.querySelector("[data-termos], [role=dialog]:not([data-passeio]), main .animate-spin, main .animate-pulse");

/** espera a tela ficar livre e chama uma vez */
export function useAbrirQuandoLivre(ligado: boolean, abrir: () => void) {
  const f = useRef(abrir); f.current = abrir;
  useEffect(() => {
    if (!ligado) return;
    let livres = 0;
    const t = setInterval(() => { livres = ocupada() ? 0 : livres + 1; if (livres >= 3) { clearInterval(t); f.current(); } }, 400);
    return () => clearInterval(t);
  }, [ligado]);
}

const alvoDe = (p: Parada) => acharAlvo(p.alvo, p.fora) ?? (p.abrir ? controle(p.abrir) : null);
const itensDe = (p: Parada): Item[] => (p.itens ?? []).filter((i) => i[2] || temItem(i[0], p.fora));
const existe = (p: Parada) => (p.abrir ? !!controle(p.abrir) : (!p.alvo || !!alvoDe(p)) && (!!p.texto || itensDe(p).length > 0));

export type ModoPasseio = G.ModoGuia | "livre";
export function Passeio({ guia, modo, onFim }: { guia: Pick<Guia, "paradas" | "volta">; modo: ModoPasseio; /** viu = false: nada para explicar agora */ onFim: (viu: boolean, parar?: boolean) => void }) {
  const [lista, setLista] = useState<Parada[]>([]), [i, setI] = useState(0), [r, setR] = useState<DOMRect | null>(null), [itens, setItens] = useState<Item[]>([]), [alt, setAlt] = useState(220);
  const caixa = useRef<HTMLDivElement>(null), botao = useRef<HTMLButtonElement>(null), abriu = useRef(false);
  useLayoutEffect(() => { const l = guia.paradas.filter(existe); setLista(l); if (!l.length) onFim(false); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const p = lista[i];
  const medir = useCallback(() => { if (p) setR(alvoDe(p)?.getBoundingClientRect() ?? null); if (caixa.current) setAlt(caixa.current.offsetHeight); }, [p]);
  useEffect(() => {
    if (!p) return;
    if (p.abrir) { controle(p.abrir)?.click(); abriu.current = true; }
    const ajustar = () => {
      const el = alvoDe(p), b = el?.getBoundingClientRect();
      // parte alta da seção logo abaixo do topo; item de menu já está à vista e não rola
      if (el && b && (b.top < 64 || b.bottom > innerHeight)) { if (el.closest("header, nav, aside")) el.scrollIntoView({ block: "nearest" }); else scrollTo({ top: scrollY + b.top - 90, behavior: "instant" as ScrollBehavior }); }
      setItens(itensDe(p)); medir();
    };
    ajustar();
    // a aba aberta agora ainda está carregando: confere de novo o que apareceu
    const ts = [80, 400, 1000, 2000].map((ms) => setTimeout(ms === 80 ? medir : ajustar, ms));
    caixa.current?.querySelector("[data-rolo]")?.scrollTo({ top: 0 });
    botao.current?.focus({ preventScroll: true });
    addEventListener("resize", medir); addEventListener("scroll", medir, true);
    return () => { ts.forEach(clearTimeout); removeEventListener("resize", medir); removeEventListener("scroll", medir, true); };
  }, [p, medir]);
  useEffect(medir, [itens, medir]);
  const fim = useCallback((parar = false) => { if (abriu.current && guia.volta) controle(guia.volta)?.click(); scrollTo({ top: 0 }); onFim(true, parar); }, [guia, onFim]);
  const obrigatorio = modo === "obrigatorio";
  useEffect(() => {
    if (!p) return;
    const tecla = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !obrigatorio) fim();
      if (e.key === "Tab") { const bs = [...(caixa.current?.querySelectorAll<HTMLElement>("button, [tabindex='0']") ?? [])], k = bs.indexOf(document.activeElement as HTMLElement); e.preventDefault(); bs[(k + (e.shiftKey ? -1 : 1) + bs.length) % bs.length]?.focus(); }
    };
    addEventListener("keydown", tecla); return () => removeEventListener("keydown", tecla);
  }, [p, fim, obrigatorio]);
  if (!p) return null;
  const M = 12, larg = Math.min(itens.length > 3 ? 440 : 380, innerWidth - 2 * M), ultimo = i === lista.length - 1;
  const topo = r ? Math.max(8, r.top - 6) : 0, base = r ? Math.min(innerHeight - 8, r.bottom + 6) : 0;
  // ao lado quando o alvo é o menu lateral; senão embaixo; senão em cima; alvo maior que a tela: encostado embaixo; sem alvo: no meio
  const lado = !!r && r.width < 320 && r.right + M + larg < innerWidth && r.left < 80 && (r.top > 64 || r.height > innerHeight / 2);
  const top = !r ? Math.max(M, (innerHeight - alt) / 2) : Math.max(M, lado ? Math.min(Math.max(M, r.top - 8), innerHeight - alt - M) : base + M + alt < innerHeight ? base + M : topo - M - alt > 0 ? topo - M - alt : innerHeight - alt - M);
  const left = !r ? (innerWidth - larg) / 2 : lado ? r.right + M + 6 : Math.min(Math.max(M, r.left), innerWidth - larg - M);
  return createPortal(
    <div className="fixed inset-0 z-[90] print:hidden" onClick={(e) => e.stopPropagation()}>
      <div aria-hidden className="pointer-events-none fixed rounded-2xl ring-2 ring-white/80 transition-all duration-200 motion-reduce:transition-none" style={r ? { top: topo, left: Math.max(6, r.left - 6), width: Math.min(innerWidth - 12, r.width + 12), height: Math.max(0, base - topo), boxShadow: "0 0 0 9999px rgb(0 0 0 / .62)" } : { inset: 0, borderRadius: 0, background: "rgb(0 0 0 / .62)", boxShadow: "none" }} />
      <div ref={caixa} role="dialog" aria-modal="true" aria-labelledby="passeio-titulo" data-passeio={modo} className="fixed flex max-h-[min(76dvh,640px)] flex-col rounded-2xl bg-surface text-ink shadow-2xl" style={{ top, left, width: larg }}>
        <div data-rolo tabIndex={itens.length > 4 ? 0 : undefined} className="min-h-0 overflow-y-auto overscroll-contain px-5 pt-5 outline-none">
          <h2 id="passeio-titulo" className="text-lg font-semibold leading-snug">{p.titulo}</h2>
          {p.texto && <p className="mt-1.5 text-[15px] leading-relaxed text-ink-muted">{p.texto}</p>}
          {itens.length > 0 && <dl className="mt-3 divide-y divide-line border-t border-line">{itens.map(([nome, oque]) => <div key={nome} className="py-2 text-[15px] leading-snug"><dt className="inline font-semibold">{nome}: </dt><dd className="inline text-ink-muted">{oque}</dd></div>)}</dl>}
        </div>
        <div className="shrink-0 px-5 pb-4 pt-3">
          <div className="flex items-center gap-2">
            <span className="whitespace-nowrap text-sm tabular-nums text-ink-muted">{i + 1} de {lista.length}</span>
            {!obrigatorio && !ultimo && <button type="button" onClick={() => fim()} className="min-h-11 px-2 text-sm text-ink-muted hover:text-ink">Pular</button>}
            <span className="flex-1" />
            {i > 0 && <button type="button" onClick={() => setI(i - 1)} className="min-h-11 rounded-full px-3 text-sm font-semibold hover:bg-canvas">Voltar</button>}
            <button ref={botao} type="button" data-seguir onClick={() => (ultimo ? fim() : setI(i + 1))} className="btn-escuro min-h-11 rounded-full bg-ink px-5 text-sm font-semibold text-canvas">{ultimo ? "Concluir" : "Próximo"}</button>
          </div>
          {modo === "parar" && <button type="button" data-parar onClick={() => fim(true)} className="mt-1 min-h-11 w-full rounded-lg text-sm font-medium text-ink-muted underline underline-offset-4 hover:text-ink">Não mostrar mais os guias</button>}
        </div>
      </div>
    </div>, document.querySelector(".area-cliente") ?? document.body); // dentro da área do cliente para herdar a letra e as cores dela
}
