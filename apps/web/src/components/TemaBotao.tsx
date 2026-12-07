/** Alterna o tema: escuro → claro → do sistema. */
import { Monitor, Moon, Sun } from "lucide-react";
import { TEMA_TXT, useTema, type Tema } from "@/lib/tema";
import { cn } from "@/lib/cn";

const PROX: Record<Tema, Tema> = { escuro: "claro", claro: "auto", auto: "escuro" };
export function TemaBotao({ className, comTexto }: { className?: string; comTexto?: boolean }) {
  const [tema, setTema] = useTema();
  const I = tema === "claro" ? Sun : tema === "auto" ? Monitor : Moon;
  return <button type="button" onClick={() => setTema(PROX[tema])} title={`Tema: ${TEMA_TXT[tema]} (clique para trocar)`} aria-label={`Tema ${TEMA_TXT[tema]}`} className={cn("inline-flex items-center gap-1.5 rounded-full p-2 text-sm text-ink-muted hover:bg-surface hover:text-ink", className)}><I className="h-4 w-4" />{comTexto && <span>Tema: {TEMA_TXT[tema]}</span>}</button>;
}
