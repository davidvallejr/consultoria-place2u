/**
 * Medição do painel do cliente (regras em domain/experiencia.ts). Registra onde o cliente clica, cliques repetidos no mesmo
 * lugar (3 em 1,2 s), cliques em algo clicável que não respondeu, mensagens de erro que apareceram e os passos do onboarding.
 * Nunca o que ele digita. Junta tudo e manda a cada 15 s e ao sair da tela.
 */
import { toast } from "sonner";

type Evento = { t: "tela" | "clique" | "raiva" | "morto" | "erro" | "passo"; area?: string | null; alvo?: string | null };
let base: string | null = null, fila: Evento[] = [], timer: number | undefined;

function enviar(saindo = false) {
  if (!base || !fila.length) return;
  const corpo = JSON.stringify({ tela: location.pathname.replace(/^\/c\/[^/]+/, "/c/:token").replace(/[0-9a-f]{8}-[0-9a-f-]{27}/gi, ":id"), eventos: fila.splice(0, 60) });
  if (saindo && navigator.sendBeacon) { navigator.sendBeacon(`${base}/uso`, new Blob([corpo], { type: "application/json" })); return; }
  void fetch(`${base}/uso`, { method: "POST", headers: { "content-type": "application/json" }, body: corpo, keepalive: true, credentials: "same-origin" }).catch(() => undefined);
}
export function marcarUso(e: Evento) {
  if (!base) return;
  fila.push({ ...e, alvo: e.alvo?.slice(0, 120) ?? null });
  if (fila.length >= 50) enviar();
}

const INTERATIVO = "a,button,input,select,textarea,label,summary,[role=button],[role=tab],[role=link],[role=checkbox],[role=radio],[tabindex]";
/** a parte do painel: o data-uso-area mais próximo, senão o id da seção */
const areaDe = (el: Element) => (el.closest("[data-uso-area]") as HTMLElement | null)?.dataset.usoArea ?? el.closest("section[id]")?.id ?? (el.closest("header") ? "topo" : null);
/** o nome do que foi clicado, como a pessoa vê: rótulo do botão/link (campos: só o nome do campo, nunca o valor) */
function nomeDe(el: Element): string {
  const alvo = el.closest(INTERATIVO) ?? el;
  const h = alvo as HTMLElement, rot = h.dataset?.uso || h.getAttribute("aria-label") || h.getAttribute("title");
  if (rot) return rot;
  if (alvo instanceof HTMLInputElement || alvo instanceof HTMLTextAreaElement || alvo instanceof HTMLSelectElement) return `Campo: ${alvo.labels?.[0]?.textContent?.trim() || alvo.name || alvo.getAttribute("placeholder") || alvo.type}`;
  const txt = (h.innerText || h.textContent || "").replace(/\s+/g, " ").trim();
  return txt ? txt.slice(0, 60) : `${alvo.tagName.toLowerCase()}${alvo.closest(INTERATIVO) ? "" : " (texto ou imagem)"}`;
}

export function iniciarMedicao(b: string) {
  base = b;
  let ultimo: { el: Element; n: number; em: number } | null = null;
  const clique = (ev: MouseEvent) => {
    const el = ev.target as Element | null; if (!el?.closest) return;
    if (el.closest("[data-uso-ignorar]")) return;
    const area = areaDe(el), alvo = nomeDe(el), agora = Date.now();
    const mesmo = ultimo && (ultimo.el === el || ultimo.el.contains(el) || el.contains(ultimo.el)) && agora - ultimo.em < 1200;
    ultimo = mesmo ? { el, n: ultimo!.n + 1, em: agora } : { el, n: 1, em: agora };
    if (ultimo.n === 3) marcarUso({ t: "raiva", area, alvo });
    if (ultimo.n > 1) return;
    marcarUso({ t: "clique", area, alvo });
    // parecia clicável (mão do mouse ou elemento de ação) e nada mudou na tela em 700 ms: clique sem resposta
    const clicavel = !!el.closest(INTERATIVO) || getComputedStyle(el).cursor === "pointer";
    if (!clicavel || el.closest("input,select,textarea,label")) return;
    const url = location.href; let mudou = false;
    const obs = new MutationObserver(() => { mudou = true; obs.disconnect(); });
    obs.observe(document.body, { subtree: true, childList: true, attributes: true, characterData: true });
    window.setTimeout(() => { obs.disconnect(); if (!mudou && location.href === url && document.visibilityState === "visible") marcarUso({ t: "morto", area, alvo }); }, 700);
  };
  // mensagem de erro que apareceu para o cliente
  const original = toast.error;
  const comErro = ((msg: unknown, ...resto: unknown[]) => { marcarUso({ t: "erro", area: null, alvo: typeof msg === "string" ? msg : "Erro" }); return (original as (...a: unknown[]) => unknown)(msg, ...resto); }) as typeof toast.error;
  try { (toast as { error: typeof toast.error }).error = comErro; } catch { /* sem como interceptar: segue sem erros */ }
  const sair = () => enviar(true), vis = () => { if (document.visibilityState === "hidden") enviar(true); };
  document.addEventListener("click", clique, true); window.addEventListener("pagehide", sair); document.addEventListener("visibilitychange", vis);
  timer = window.setInterval(() => enviar(), 15_000);
  marcarUso({ t: "tela", area: null, alvo: null });
  return () => {
    enviar(true); document.removeEventListener("click", clique, true); window.removeEventListener("pagehide", sair); document.removeEventListener("visibilitychange", vis); window.clearInterval(timer);
    try { (toast as { error: typeof toast.error }).error = original; } catch { /* idem */ }
    base = null;
  };
}

/** Microsoft Clarity: só no painel do cliente e só quando a gestão colou o código em Integrações */
export function ligarClarity(projeto: string) {
  const w = window as unknown as { clarity?: unknown };
  if (w.clarity || !/^[a-z0-9]{4,20}$/i.test(projeto)) return;
  const f = function (...a: unknown[]) { ((f as unknown as { q: unknown[] }).q ??= []).push(a); };
  w.clarity = f;
  const s = document.createElement("script"); s.async = true; s.src = `https://www.clarity.ms/tag/${projeto}`; document.head.appendChild(s);
}
