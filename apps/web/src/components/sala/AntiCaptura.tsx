/**
 * Dissuasão de captura para quem RECEBE a reunião (cliente/parceiro convidado). Navegador nenhum consegue PROIBIR
 * gravação de tela (isso só existe em app nativo — no Android, FLAG_SECURE); então aqui fazemos o que dá para fazer na web:
 *  - marca d'água com o nome de quem está vendo + data/hora, em diagonal sobre a tela (vazou, sabe-se de quem);
 *  - a tela embaça quando a janela perde o foco ou a aba some (ferramentas de captura costumam roubar o foco);
 *  - Print Screen detectado: embaça, limpa a área de transferência e avisa a sala;
 *  - impressão sai em branco, clique direito e copiar desligados.
 */
import { useEffect, useState } from "react";

export function AntiCaptura({ nome, onCaptura }: { nome: string; onCaptura?: () => void }) {
  const [oculto, setOculto] = useState(false);
  const [agora, setAgora] = useState(() => new Date());
  useEffect(() => { const t = setInterval(() => setAgora(new Date()), 30_000); return () => clearInterval(t); }, []);
  useEffect(() => {
    const some = () => setOculto(true), volta = () => setOculto(document.hidden);
    const vis = () => setOculto(document.hidden);
    const tecla = (e: KeyboardEvent) => {
      const print = e.key === "PrintScreen" || (e.metaKey && e.shiftKey && ["3", "4", "5", "s", "S"].includes(e.key));
      if (!print) return;
      setOculto(true); void navigator.clipboard?.writeText("").catch(() => undefined); onCaptura?.();
      setTimeout(() => setOculto(document.hidden || !document.hasFocus()), 1500);
    };
    const bloqueia = (e: Event) => e.preventDefault();
    window.addEventListener("blur", some); window.addEventListener("focus", volta); document.addEventListener("visibilitychange", vis);
    window.addEventListener("keyup", tecla); window.addEventListener("keydown", tecla);
    document.addEventListener("contextmenu", bloqueia); document.addEventListener("copy", bloqueia);
    const css = document.createElement("style"); css.textContent = "@media print { body { display: none !important; } } .sem-selecao { user-select: none; -webkit-user-select: none; }";
    document.head.appendChild(css); document.body.classList.add("sem-selecao");
    return () => {
      window.removeEventListener("blur", some); window.removeEventListener("focus", volta); document.removeEventListener("visibilitychange", vis);
      window.removeEventListener("keyup", tecla); window.removeEventListener("keydown", tecla);
      document.removeEventListener("contextmenu", bloqueia); document.removeEventListener("copy", bloqueia);
      css.remove(); document.body.classList.remove("sem-selecao");
    };
  }, [onCaptura]);
  const marca = `${nome} · ${agora.toLocaleDateString("pt-BR")} ${agora.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}`;
  return (
    <>
      <div aria-hidden className="pointer-events-none absolute inset-0 z-[35] overflow-hidden">
        <div className="absolute -inset-1/2 flex rotate-[-24deg] flex-wrap content-start gap-x-24 gap-y-20 opacity-[0.07]">
          {Array.from({ length: 80 }, (_, i) => <span key={i} className="whitespace-nowrap text-sm font-semibold text-white">{marca}</span>)}
        </div>
      </div>
      {oculto && (
        <div className="absolute inset-0 z-[60] flex items-center justify-center bg-black/70 backdrop-blur-2xl">
          <p className="max-w-xs text-center text-sm text-white/80">Conteúdo protegido. Volte para esta janela para continuar vendo a reunião.</p>
        </div>
      )}
    </>
  );
}
