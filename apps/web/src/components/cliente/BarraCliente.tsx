/** Barra de baixo no celular do cliente: pula para a parte da página e marca onde a pessoa está. */
import { useEffect, useState } from "react";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/cn";

export const irPara = (id: string) => document.getElementById(id)?.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });
export function BarraCliente({ itens }: { itens: { id: string; rotulo: string; Icone: LucideIcon; aviso?: number }[] }) {
  const [atual, setAtual] = useState(itens[0]?.id);
  const ids = itens.map((i) => i.id).join(",");
  useEffect(() => {
    const ver = () => {
      const alvos = ids.split(",").map((id) => ({ id, el: document.getElementById(id) })).filter((x) => x.el).map((x) => ({ id: x.id, y: x.el!.getBoundingClientRect().top })).sort((a, b) => a.y - b.y);
      setAtual([...alvos].reverse().find((a) => a.y <= innerHeight * 0.35)?.id ?? alvos[0]?.id);
    };
    ver(); addEventListener("scroll", ver, { passive: true });
    return () => removeEventListener("scroll", ver);
  }, [ids]);
  return (
    <nav aria-label="Partes do painel" className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl sm:hidden print:hidden">
      <div className="flex">{itens.map(({ id, rotulo, Icone, aviso }) => (
        <button key={id} type="button" aria-current={atual === id || undefined} onClick={() => irPara(id)} className={cn("relative flex h-16 min-w-0 flex-1 flex-col items-center justify-center gap-1 text-[11px] font-medium", atual === id ? "text-[var(--escola)]" : "text-ink-muted")}>
          <span className="relative"><Icone className="h-[22px] w-[22px]" />{!!aviso && <span className="absolute -right-2.5 -top-1.5 min-w-4 rounded-full bg-[var(--escola)] px-1 text-center text-[10px] font-bold leading-4 text-white">{aviso}</span>}</span>{rotulo}
        </button>))}</div>
    </nav>
  );
}

/** resumo da reunião: quando vem com marcadores no meio do texto, vira lista */
export function TextoResumo({ texto, className }: { texto: string; className?: string }) {
  const partes = texto.split(/\s*[▪•]\s*/).map((p) => p.trim()).filter(Boolean);
  return partes.length < 2 ? <p className={cn("whitespace-pre-line", className)}>{texto.trim()}</p> : <ul className={cn("list-disc space-y-1.5 pl-5", className)}>{partes.map((p, i) => <li key={i}>{p}</li>)}</ul>;
}
