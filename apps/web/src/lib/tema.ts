/** Tema claro / escuro / do sistema (preferência deste navegador). O index.html aplica antes do primeiro desenho. */
import { useEffect, useState } from "react";

export type Tema = "escuro" | "claro" | "auto";
const CHAVE = "p2u-tema";
export const lerTema = (): Tema => { try { const t = localStorage.getItem(CHAVE); return t === "claro" || t === "auto" ? t : "escuro"; } catch { return "escuro"; } };
export function aplicarTema(t: Tema) {
  const claro = t === "claro" || (t === "auto" && matchMedia("(prefers-color-scheme: light)").matches);
  if (claro) document.documentElement.setAttribute("data-tema", "claro"); else document.documentElement.removeAttribute("data-tema");
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", claro ? "#f5f5f4" : "#0a0a0a");
}
export function useTema() {
  const [tema, setTema] = useState<Tema>(lerTema);
  useEffect(() => {
    aplicarTema(tema);
    try { localStorage.setItem(CHAVE, tema); } catch { /* sem storage: vale só nesta aba */ }
    if (tema !== "auto") return;
    const mq = matchMedia("(prefers-color-scheme: light)"), f = () => aplicarTema("auto");
    mq.addEventListener("change", f); return () => mq.removeEventListener("change", f);
  }, [tema]);
  return [tema, setTema] as const;
}
export const TEMA_TXT: Record<Tema, string> = { escuro: "Escuro", claro: "Claro", auto: "Do sistema" };
