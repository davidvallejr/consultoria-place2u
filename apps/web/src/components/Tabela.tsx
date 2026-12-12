/**
 * A lista padrão do sistema: campo de busca em cima, tabela embaixo. Toque no título da coluna ordena, toque na linha abre.
 * No celular ficam as colunas essenciais (as marcadas com `a` somem abaixo daquela largura).
 */
import { useMemo, useState } from "react";
import { useNavigate, Link } from "react-router-dom";
import { ChevronDown, Search } from "lucide-react";
import { Button, Input, LoadError, Spinner } from "@/components/ui";
import { cn } from "@/lib/cn";

export const semAcento = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
/** todas as palavras digitadas, em qualquer ordem, com ou sem acento */
export const achar = (texto: string, busca: string) => { const alvo = semAcento(texto); return semAcento(busca).split(/\s+/).every((t) => alvo.includes(t)); };

export interface Coluna<T> {
  t: string; v: (x: T) => React.ReactNode;
  /** valor para ordenar; sem ele a coluna não ordena. vazio vai para o fim */
  ord?: (x: T) => string | number | null | undefined;
  /** só aparece a partir desta largura */
  a?: "sm" | "md" | "lg";
  direita?: boolean; className?: string;
}
const A = { sm: "hidden sm:table-cell", md: "hidden md:table-cell", lg: "hidden lg:table-cell" };
const PASSO = 100;

export function Tabela<T>({ itens, colunas, chave, texto, placeholder = "Buscar", link, aoAbrir, acoes, filtros, vazio = "Nada por aqui ainda.", erro, tentar, apagado, nome, buscaInicial = "" }: {
  itens: T[] | undefined; colunas: Coluna<T>[]; chave: (x: T) => string;
  /** texto em que a busca procura; sem ele a tabela não tem busca */
  texto?: (x: T) => string; placeholder?: string;
  link?: (x: T) => string; aoAbrir?: (x: T) => void;
  /** última coluna, sem título: botões da linha (não abrem a linha) */
  acoes?: (x: T) => React.ReactNode;
  filtros?: React.ReactNode; vazio?: React.ReactNode; erro?: unknown; tentar?: () => void; apagado?: (x: T) => boolean;
  /** nome da tabela para leitor de tela */ nome: string; buscaInicial?: string;
}) {
  const nav = useNavigate();
  const [busca, setBusca] = useState(buscaInicial), [ordem, setOrdem] = useState<{ i: number; desc: boolean } | null>(null), [limite, setLimite] = useState(PASSO);
  const lista = useMemo(() => {
    const l = (itens ?? []).filter((x) => !texto || !busca.trim() || achar(texto(x), busca.trim()));
    const ord = ordem && colunas[ordem.i]?.ord;
    return !ord ? l : [...l].sort((p, q) => {
      const a = ord(p), b = ord(q), va = a == null || a === "", vb = b == null || b === "";
      if (va || vb) return Number(va) - Number(vb);
      return (typeof a === "number" && typeof b === "number" ? a - b : String(a).localeCompare(String(b), "pt-BR", { numeric: true })) * (ordem!.desc ? -1 : 1);
    });
  }, [itens, busca, ordem]); // eslint-disable-line react-hooks/exhaustive-deps
  const abre = !!link || !!aoAbrir;
  const abrir = (x: T) => (aoAbrir ? aoAbrir(x) : link && nav(link(x)));
  return (
    <div>
      {(texto || filtros) && <div className="mb-3 flex flex-wrap items-center gap-2">
        {texto && <div className="relative min-w-0 flex-1 basis-60"><Search aria-hidden className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-soft" /><Input type="search" value={busca} onChange={(e) => { setBusca(e.target.value); setLimite(PASSO); }} placeholder={placeholder} aria-label={placeholder} className="h-11 pl-10" /></div>}
        {filtros}
      </div>}
      {erro ? <LoadError error={erro} retry={tentar} /> : !itens ? <div className="flex h-40 items-center justify-center"><Spinner className="h-7 w-7" /></div> : (
        <div className="overflow-x-auto rounded-2xl border border-line bg-surface">
          <table className="w-full text-left text-sm" aria-label={nome}>
            <thead><tr className="border-b border-line text-xs text-ink-muted">
              {colunas.map((c, i) => { const on = ordem?.i === i; return (
                <th key={c.t} scope="col" aria-sort={on ? (ordem!.desc ? "descending" : "ascending") : undefined} className={cn("whitespace-nowrap px-3 py-2.5 font-medium first:pl-4 last:pr-4", c.direita && "text-right", c.a && A[c.a])}>
                  {c.ord ? <button type="button" onClick={() => setOrdem(on ? (ordem!.desc ? null : { i, desc: true }) : { i, desc: false })} className={cn("inline-flex items-center gap-1 hover:text-ink", on && "font-semibold text-ink")}>{c.t}{on && <ChevronDown className={cn("h-3 w-3", !ordem!.desc && "rotate-180")} />}</button> : c.t}
                </th>); })}
              {acoes && <th className="w-0 pr-4"><span className="sr-only">Ações</span></th>}
            </tr></thead>
            <tbody>
              {lista.slice(0, limite).map((x) => (
                <tr key={chave(x)} onClick={abre ? (e) => { if (!(e.target as HTMLElement).closest("a,button,input,select,label")) abrir(x); } : undefined} className={cn("border-b border-line/70 last:border-0", abre && "cursor-pointer hover:bg-canvas", apagado?.(x) && "opacity-60")}>
                  {colunas.map((c, i) => (
                    <td key={c.t} className={cn("px-3 py-3 align-middle first:pl-4 last:pr-4", c.direita && "text-right tabular-nums", c.a && A[c.a], i === 0 && "font-semibold", c.className)}>
                      {i > 0 || !abre ? c.v(x) : link ? <Link to={link(x)} className="hover:underline">{c.v(x)}</Link> : <button type="button" onClick={() => abrir(x)} className="text-left font-semibold hover:underline">{c.v(x)}</button>}
                    </td>))}
                  {acoes && <td className="whitespace-nowrap py-2 pl-2 pr-3 text-right"><div className="flex items-center justify-end gap-1.5">{acoes(x)}</div></td>}
                </tr>))}
              {!lista.length && <tr><td colSpan={colunas.length + (acoes ? 1 : 0)} className="px-4 py-10 text-center text-ink-muted">{busca.trim() ? `Nada encontrado para “${busca.trim()}”.` : vazio}</td></tr>}
            </tbody>
          </table>
        </div>)}
      {lista.length > limite && <div className="mt-3 text-center"><Button variant="outline" size="sm" onClick={() => setLimite(limite + PASSO)}>Mostrar mais ({lista.length - limite})</Button></div>}
    </div>
  );
}
