/** Marca da Place2u (a mesma do app.place2u.com.br): quadrado laranja com o carrinho-"J" branco e o nome. */
import { cn } from "@/lib/cn";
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
  return (
    <span className={cn("flex items-center gap-2.5", className)}>
      <LogoMark />
      <span className={cn("text-[17px] font-bold tracking-tight", light ? "text-white" : "text-ink")}>Place2u</span>
    </span>
  );
}
