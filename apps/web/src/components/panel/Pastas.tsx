/**
 * A lista de telas de um módulo. Módulo com `pastas` (Gestão, Finanças) agrupa as telas em pastas que abrem uma por vez;
 * a pasta da tela atual já vem aberta, e pasta com uma tela só vira link direto. Serve a lateral, a linha do celular e o menu completo.
 */
import { useEffect, useState, type ReactNode } from "react";
import { ChevronDown, Folder, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/cn";
import { Aviso } from "./BarraLateral";
import type { Aba } from "./menu";

export type IconesPasta = Record<string, LucideIcon>;
export interface Bloco { nome?: string; icon: LucideIcon; abas: Aba[] }
/** telas seguidas da mesma seção viram uma pasta; sem seção (ou sozinha na seção), a tela fica solta */
export function emBlocos(abas: Aba[], icones: IconesPasta): Bloco[] {
  const l: Bloco[] = [];
  for (const a of abas) { const u = l.at(-1); if (u && a.secao && u.nome === a.secao) u.abas.push(a); else l.push({ nome: a.secao, icon: icones[a.secao ?? ""] ?? Folder, abas: [a] }); }
  return l.map((b) => (b.abas.length === 1 ? { ...b, nome: undefined } : b));
}

export function Pastas({ abas, icones, atual, avisos, item, altura = "min-h-12 text-[15px]" }: { abas: Aba[]; icones: IconesPasta; atual?: string; avisos?: Record<string, number>; item: (a: Aba) => ReactNode; altura?: string }) {
  const blocos = emBlocos(abas, icones), minha = blocos.find((b) => b.nome && b.abas.some((a) => a.to === atual))?.nome ?? null;
  const [aberta, setAberta] = useState<string | null>(minha);
  useEffect(() => { if (minha) setAberta(minha); }, [minha, atual]);
  return (
    <ul className="space-y-0.5">
      {blocos.map((b) => {
        if (!b.nome) return <li key={b.abas[0]!.to}>{item(b.abas[0]!)}</li>;
        const mostra = aberta === b.nome, n = b.abas.reduce((s, a) => s + (avisos?.[a.to] ?? 0), 0);
        return (
          <li key={b.nome}>
            <button type="button" data-pasta={b.nome} onClick={() => setAberta(mostra ? null : b.nome!)} aria-expanded={mostra} className={cn("flex w-full items-center rounded-lg text-left transition-colors hover:bg-canvas hover:text-ink", altura, b.nome === minha ? "font-semibold text-ink" : "font-medium text-ink-muted")}>
              <span className={cn("flex shrink-0 items-center justify-center", altura.startsWith("h-10") ? "w-10" : "w-11")}><b.icon className="h-5 w-5" strokeWidth={1.75} /></span>
              <span className="min-w-0 flex-1 truncate">{b.nome}</span>{!mostra && <Aviso n={n} />}
              <ChevronDown className={cn("mr-2 h-4 w-4 shrink-0 text-ink-soft transition-transform motion-reduce:transition-none", !mostra && "-rotate-90")} />
            </button>
            {mostra && <ul className="mb-1 ml-5 space-y-0.5 border-l border-line pl-1.5">{b.abas.map((a) => <li key={a.to}>{item(a)}</li>)}</ul>}
          </li>
        );
      })}
    </ul>
  );
}
