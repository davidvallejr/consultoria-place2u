/** Marca do painel (vinda do fork place2u-consultoria): quadrado azul-petróleo com a "onda" e o nome. */
import { cn } from "@/lib/cn";
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={cn("h-8 w-8", className)} aria-hidden>
      <rect width="64" height="64" rx="16" fill="#0d607d" />
      <circle cx="41" cy="22" r="7" fill="#ffd27a" />
      <path d="M10 40c6 0 6-5 12-5s6 5 12 5 6-5 12-5 6 5 8 5" stroke="#fff" strokeWidth="4" fill="none" strokeLinecap="round" />
    </svg>
  );
}
export function Logo({ className, light }: { className?: string; light?: boolean }) {
  return (
    <span className={cn("flex items-center gap-2", className)}>
      <LogoMark />
      <span className={cn("text-[17px] font-bold tracking-tight", light ? "text-white" : "text-ink")}>Place2u<span className="font-medium" style={{ color: "#0d607d" }}> Consultoria</span></span>
    </span>
  );
}
