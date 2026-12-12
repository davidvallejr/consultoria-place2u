/**
 * Tema claro / escuro / do sistema (preferência deste navegador). O index.html aplica antes do primeiro desenho, com a mesma regra:
 * sem escolha = claro, como no Litoral; a sala de vídeo e o pagamento continuam escuros. Chave nova porque a antiga gravava "escuro" sozinha.
 */
import { useEffect, useState } from "react";

export type Tema = "escuro" | "claro" | "auto";
const CHAVE = "p2u-tema2";
const padrao = (): Tema => (/^\/(sala|pp)(\/|$)/.test(location.pathname) ? "escuro" : "claro");
export const lerTema = (): Tema => { try { const t = localStorage.getItem(CHAVE); return t === "claro" || t === "auto" || t === "escuro" ? t : padrao(); } catch { return padrao(); } };
export function aplicarTema(t: Tema) {
  const claro = t === "claro" || (t === "auto" && matchMedia("(prefers-color-scheme: light)").matches);
  if (claro) document.documentElement.setAttribute("data-tema", "claro"); else document.documentElement.removeAttribute("data-tema");
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", claro ? "#ffffff" : "#0a0a0a");
}
export function useTema() {
  const [tema, setTema] = useState<Tema>(lerTema);
  useEffect(() => {
    aplicarTema(tema);
    if (tema !== "auto") return;
    const mq = matchMedia("(prefers-color-scheme: light)"), f = () => aplicarTema("auto");
    mq.addEventListener("change", f); return () => mq.removeEventListener("change", f);
  }, [tema]);
  const escolher = (t: Tema) => { try { localStorage.setItem(CHAVE, t); } catch { /* sem storage: vale só nesta aba */ } setTema(t); };
  return [tema, escolher] as const;
}
export const TEMA_TXT: Record<Tema, string> = { escuro: "Escuro", claro: "Claro", auto: "Do sistema" };
