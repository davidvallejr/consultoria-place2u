/** Acha na página o que o guia explica, pelo texto que a pessoa lê no botão, no campo ou no título. */
const norma = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/\s+/g, " ").trim().toLowerCase();
export const estaVisivel = (e: Element) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== "hidden"; };
const rotulos = (e: HTMLElement): string[] => [e.getAttribute("aria-label"), e.getAttribute("placeholder"), e.getAttribute("title"), /^(INPUT|SELECT|TEXTAREA)$/.test(e.tagName) ? (e as HTMLInputElement).labels?.[0]?.innerText : e.innerText].filter((x): x is string => !!x).map((x) => norma(x).replace(/^\d+ (?=\D)(?!dias)/, "")); // "0 Não abriu" vale por "Não abriu"
const raiz = (fora?: boolean): ParentNode => (!fora && document.querySelector("main")) || document.body;
const CONTROLES = "button, a[href], input, select, textarea, summary, label, [role=tab], [role=switch], [role=combobox]";

function porTexto(sel: string, texto: string, fora?: boolean): HTMLElement | null {
  const t = norma(texto), es = [...raiz(fora).querySelectorAll<HTMLElement>(sel)].filter((e) => !e.closest("[data-passeio]") && estaVisivel(e));
  return es.find((e) => rotulos(e).some((r) => r === t || r.replace(/[\s(]*\d[\d\s/.,$r)]*$/, "") === t)) ?? es.find((e) => rotulos(e).some((r) => r.startsWith(t))) ?? null;
}
export const controle = (texto: string, fora?: boolean) => porTexto(CONTROLES, texto, fora);
/** o item existe nesta tela, para esta pessoa, agora? (botão, campo, coluna ou título) */
export const temItem = (texto: string, fora?: boolean) => !!porTexto(`${CONTROLES}, th, h1, h2, h3, dt`, texto, fora);

/** "=Texto" = botão, link ou campo · "#Texto" = o bloco com aquele título · o resto = seletor CSS */
export function acharAlvo(alvo: string | string[] | undefined, fora?: boolean): HTMLElement | null {
  for (const a of alvo === undefined ? [] : Array.isArray(alvo) ? alvo : [alvo]) {
    if (a.startsWith("=")) { const e = controle(a.slice(1), fora); if (e) return e; }
    else if (/^#[^a-z]/.test(a)) { const h = porTexto("h1, h2, h3", a.slice(1), fora), b = h?.closest<HTMLElement>("section, article, .card, details"); if (h) return b && !b.querySelector("h1") ? b : h.parentElement ?? h; }
    else { const e = [...document.querySelectorAll<HTMLElement>(a)].find(estaVisivel); if (e) return e; }
  }
  return null;
}
