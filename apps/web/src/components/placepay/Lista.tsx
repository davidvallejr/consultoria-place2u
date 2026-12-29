/** Peças das listas de Cobranças: abas sublinhadas, filtros com contagem, situação em ponto + texto e a moldura única (ferramentas, tabela e rodapé). */
import { Search } from "lucide-react";
import { cn } from "@/lib/cn";

export type Tom = "ok" | "alerta" | "atraso" | "info" | "neutro";
const PONTO: Record<Tom, string> = { ok: "bg-emerald-500", alerta: "bg-amber-500", atraso: "bg-coral-500", info: "bg-sky-500", neutro: "bg-ink-soft" };

/** Situação sem cápsula: o ponto dá a cor, o texto continua legível. Só o atraso pinta o texto também. */
export function Status({ tom, children }: { tom: Tom; children: React.ReactNode }) {
  return <span className={cn("inline-flex items-center gap-2 whitespace-nowrap text-sm", tom === "atraso" ? "font-medium text-coral-700" : tom === "neutro" ? "text-ink-muted" : "text-ink")}><span aria-hidden className={cn("h-2 w-2 shrink-0 rounded-full", PONTO[tom])} />{children}</span>;
}

export function Abas<T extends string>({ value, onChange, items }: { value: T; onChange: (v: T) => void; items: { value: T; label: string }[] }) {
  return (
    <div className="sem-barra mb-6 flex gap-6 border-b border-line">{items.map((i) => (
      <button key={i.value} type="button" aria-current={value === i.value ? "page" : undefined} onClick={() => onChange(i.value)}
        className={cn("relative whitespace-nowrap pb-3 pt-1 text-[15px] transition-colors after:absolute after:inset-x-0 after:bottom-0 after:h-0.5", value === i.value ? "font-semibold text-ink after:bg-brand-600" : "font-medium text-ink-muted hover:text-ink")}>{i.label}</button>
    ))}</div>
  );
}

/** Filtro vazio não ocupa espaço (a não ser o escolhido e os fixos). */
export function Filtros<T extends string>({ value, onChange, items }: { value: T; onChange: (v: T) => void; items: { value: T; label: string; n: number; fixo?: boolean }[] }) {
  return (
    <div className="sem-barra flex min-w-0 gap-1">{items.filter((i) => i.fixo || i.n > 0 || i.value === value).map((i) => (
      <button key={i.value} type="button" aria-pressed={value === i.value} onClick={() => onChange(i.value)}
        className={cn("flex h-9 shrink-0 items-center gap-1.5 rounded-lg px-3 text-sm transition-colors", value === i.value ? "bg-canvas font-semibold text-ink" : "font-medium text-ink-muted hover:text-ink")}>
        {i.label}<span className="tabular-nums text-ink-soft">{i.n}</span></button>
    ))}</div>
  );
}

export function Busca({ value, onChange, placeholder, className }: { value: string; onChange: (v: string) => void; placeholder: string; className?: string }) {
  return (
    <label className={cn("relative block w-full sm:w-72", className)}><span className="sr-only">Buscar</span>
      <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-soft" />
      <input value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} className="h-9 w-full rounded-lg border border-line bg-surface pl-9 pr-3 text-sm outline-none placeholder:text-ink-soft focus:border-brand-500" />
    </label>
  );
}

/** Uma moldura só: ferramentas em cima, a lista no meio, o total embaixo. */
export function Moldura({ ferramentas, rodape, vazio, children }: { ferramentas?: React.ReactNode; rodape?: React.ReactNode; vazio?: React.ReactNode; children?: React.ReactNode }) {
  return (
    <div className="card overflow-hidden">
      {ferramentas && <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-line px-3 py-2.5">{ferramentas}</div>}
      {vazio ? <div className="px-6 py-14 text-center text-sm text-ink-muted">{vazio}</div> : <div className="overflow-x-auto">{children}</div>}
      {!vazio && rodape && <div className="flex items-center justify-between border-t border-line px-5 py-3 text-sm text-ink-muted">{rodape}</div>}
    </div>
  );
}
export const TH = "whitespace-nowrap px-3 py-2.5 text-left text-[13px] font-medium text-ink-muted first:pl-5 last:pr-5";
export const TD = "px-3 py-3.5 align-middle first:pl-5 last:pr-5";
export const TR = "cursor-pointer transition-colors hover:bg-canvas/70";

const MESES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
/** "15 jan"; com o ano só quando não é o atual. */
export function dia(iso: string) {
  const [a, m, d] = iso.slice(0, 10).split("-");
  return `${Number(d)} ${MESES[Number(m) - 1]}${Number(a) === new Date().getFullYear() ? "" : ` ${a}`}`;
}
export function TituloSecao({ children, lado }: { children: React.ReactNode; lado?: React.ReactNode }) {
  return <div className="flex min-h-8 items-center justify-between gap-3"><h3 className="text-[15px] font-semibold">{children}</h3>{lado}</div>;
}
