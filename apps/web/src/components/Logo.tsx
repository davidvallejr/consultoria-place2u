/** Marca da Place2u (a mesma do app.place2u.com.br): quadrado laranja com o carrinho-"J" branco e o nome. */
import { cn } from "@/lib/cn";
import { useConsultoria } from "@/lib/consultoria";
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={cn("h-8 w-8", className)} aria-hidden>
      <rect width="64" height="64" rx="14" fill="#ff6f21" />
      <path d="M36 17h11M36 17v16c0 8-5.5 13-12.5 13S11 41 11 33v-5" stroke="#fff" strokeWidth="5.5" fill="none" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="19" cy="51" r="3.2" fill="#fff" /><circle cx="30" cy="51" r="3.2" fill="#fff" />
    </svg>
  );
}
export function Logo({ className, light }: { className?: string; light?: boolean }) {
  const c = useConsultoria().data;
  // white label: outra consultoria vê o logo e o nome dela (sem logo: a inicial na cor dela)
  if (c && !c.casa) return (
    <span className={cn("flex items-center gap-2.5", className)}>
      {c.marca.logo_url ? <img src={c.marca.logo_url} alt="" className="h-8 w-8 rounded-[10px] object-cover" /> : <span className="flex h-8 w-8 items-center justify-center rounded-[10px] text-sm font-bold text-white" style={{ background: c.marca.cor ?? "#0d607d" }}>{c.marca.nome.slice(0, 1).toUpperCase()}</span>}
      <span className={cn("max-w-[16rem] truncate text-[17px] font-bold tracking-tight", light ? "text-white" : "text-ink")}>{c.marca.nome}</span>
    </span>
  );
  return (
    <span className={cn("flex items-center gap-2.5", className)}>
      <LogoMark />
      <span className={cn("text-[17px] font-bold tracking-tight", light ? "text-white" : "text-ink")}>Place2u</span>
    </span>
  );
}
