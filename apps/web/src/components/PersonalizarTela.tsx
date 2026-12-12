/**
 * "Personalizar tela": cada página lista os blocos que tem e a pessoa marca o que quer ver (fica salvo neste navegador).
 * Uso: const { ve, botao } = usePersonalizar("ficha-cliente", [{ id: "plano", label: "Plano do cliente" }, …]); {ve("plano") && …}
 */
import { useState } from "react";
import { SlidersHorizontal } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui";
import { cn } from "@/lib/cn";

export interface Secao { id: string; label: string }
const ler = (pagina: string): string[] => { try { return JSON.parse(localStorage.getItem(`p2u-tela:${pagina}`) ?? "[]"); } catch { return []; } };

export function usePersonalizar(pagina: string, secoes: Secao[]) {
  const [ocultas, setOcultas] = useState<string[]>(() => ler(pagina));
  const salvar = (x: string[]) => { setOcultas(x); try { localStorage.setItem(`p2u-tela:${pagina}`, JSON.stringify(x)); } catch { /* sem storage: vale até recarregar */ } };
  const ve = (id: string) => !ocultas.includes(id);
  const escondidas = secoes.filter((s) => ocultas.includes(s.id)).length;
  const botao = (
    <Popover>
      <PopoverTrigger aria-label="Personalizar tela" className={cn("inline-flex min-h-9 items-center gap-1.5 rounded-full border border-line px-3 py-1.5 text-xs font-semibold text-ink-muted hover:text-ink print:hidden", escondidas > 0 && "border-brand-300 text-brand-800")}>
        <SlidersHorizontal className="h-3.5 w-3.5" /><span className="max-sm:hidden">Personalizar tela</span>{escondidas > 0 ? ` · ${escondidas} oculto${escondidas > 1 ? "s" : ""}` : ""}
      </PopoverTrigger>
      <PopoverContent align="end" className="w-64">
        <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-ink-soft">Mostrar nesta tela</p>
        <ul className="space-y-1">{secoes.map((s) => <li key={s.id}><label className="flex cursor-pointer items-center gap-2 rounded-xl px-2 py-1.5 text-sm hover:bg-canvas"><input type="checkbox" className="h-4 w-4 accent-orange-500" checked={ve(s.id)} onChange={(e) => salvar(e.target.checked ? ocultas.filter((x) => x !== s.id) : [...ocultas, s.id])} />{s.label}</label></li>)}</ul>
        {escondidas > 0 && <button type="button" onClick={() => salvar([])} className="mt-2 text-xs text-ink-muted underline">mostrar tudo</button>}
      </PopoverContent>
    </Popover>
  );
  return { ve, botao };
}
