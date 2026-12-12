/** Dica curta ao passar o mouse ou focar pelo teclado. Fica fora da árvore (portal) para não ser cortada por listas que rolam. */
import { useRef, useState } from "react";
import { createPortal } from "react-dom";

export function Dica({ texto, lado = "direita", desligada, className, children }: { texto: string; lado?: "direita" | "baixo"; desligada?: boolean; className?: string; children: React.ReactNode }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null);
  const mostrar = () => {
    const r = ref.current?.getBoundingClientRect();
    if (!r || desligada || window.matchMedia("(hover: none)").matches) return; // no toque a dica só atrapalha
    setPos(lado === "direita" ? { x: r.right + 10, y: r.top + r.height / 2 } : { x: Math.min(r.left + r.width / 2, window.innerWidth - 90), y: r.bottom + 8 });
  };
  const esconder = () => setPos(null);
  return (
    <span ref={ref} className={className ?? "inline-flex"} onMouseEnter={mostrar} onMouseLeave={esconder} onFocus={mostrar} onBlur={esconder} onClick={esconder}>
      {children}
      {pos && !desligada && createPortal(
        <span role="tooltip" style={{ left: pos.x, top: pos.y }}
          className={`pointer-events-none fixed z-[80] whitespace-nowrap rounded-lg bg-ink px-2.5 py-1.5 text-[13px] font-medium text-canvas shadow-card ${lado === "direita" ? "-translate-y-1/2" : "-translate-x-1/2"}`}>{texto}</span>, document.body)}
    </span>
  );
}
