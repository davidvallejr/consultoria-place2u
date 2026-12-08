/**
 * Os losangos do PlacePay: produtos da categoria do cliente flutuando devagar ao redor do checkout.
 * Fotos do banco de imagens (Configurações › PlacePay); sem foto, um ícone elegante da categoria no gradiente do canal.
 * Respeita "reduzir movimento".
 */
import { Baby, Car, Dumbbell, Home, Package, PawPrint, Shirt, ShoppingBag, Smartphone, Sparkles, Wrench, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/cn";

const ICONES: Record<string, LucideIcon[]> = {
  automotivo: [Car, Wrench, Package], moda: [Shirt, ShoppingBag, Sparkles], casa: [Home, Package, Sparkles], beleza: [Sparkles, ShoppingBag, Package],
  eletronicos: [Smartphone, Package, Sparkles], esporte: [Dumbbell, Package, ShoppingBag], pet: [PawPrint, Package, Sparkles], infantil: [Baby, Package, Sparkles],
  ferramentas: [Wrench, Package, Home], geral: [ShoppingBag, Package, Sparkles],
};

// posições pensadas para emoldurar o card central sem cobri-lo (em % da tela)
const LUGARES = [
  { x: 6, y: 10, s: 110 }, { x: 16, y: 52, s: 82 }, { x: 5, y: 78, s: 96 }, { x: 24, y: 26, s: 64 },
  { x: 84, y: 8, s: 100 }, { x: 74, y: 40, s: 70 }, { x: 88, y: 62, s: 112 }, { x: 76, y: 84, s: 76 },
  { x: 32, y: 88, s: 58 }, { x: 66, y: 16, s: 56 },
];

export function Losangos({ imagens, categoria, tema, className }: { imagens: { url: string }[]; categoria: string; tema: { primaria: string; secundaria: string }; className?: string }) {
  const icones = ICONES[categoria] ?? ICONES.geral;
  return (
    <div aria-hidden className={cn("pointer-events-none absolute inset-0 overflow-hidden", className)}>
      <style>{`@keyframes pp-flutua{0%,100%{transform:translateY(0) rotate(45deg)}50%{transform:translateY(-14px) rotate(45deg)}}
        @keyframes pp-surge{from{opacity:0;transform:scale(.6) rotate(45deg)}to{opacity:1;transform:scale(1) rotate(45deg)}}
        @media (prefers-reduced-motion: reduce){.pp-los{animation:none!important}}`}</style>
      {LUGARES.map((l, i) => {
        const img = imagens.length ? imagens[i % imagens.length] : null;
        const Icone = icones[i % icones.length];
        return (
          <span key={i} className="pp-los absolute overflow-hidden rounded-[26%] shadow-[0_20px_60px_-15px_rgba(0,0,0,.6)] ring-1 ring-white/25"
            style={{ left: `${l.x}%`, top: `${l.y}%`, width: l.s, height: l.s, opacity: 0, transform: "rotate(45deg)",
              animation: `pp-surge .9s cubic-bezier(.2,.8,.2,1) ${0.08 * i}s forwards, pp-flutua ${7 + (i % 4)}s ease-in-out ${1 + 0.3 * i}s infinite`,
              background: img ? "#111" : `linear-gradient(135deg, ${i % 2 ? tema.primaria : tema.secundaria}, ${i % 2 ? tema.secundaria : tema.primaria})` }}>
            {img ? <img src={img.url} alt="" loading="lazy" className="h-[142%] w-[142%] max-w-none -translate-x-[15%] -translate-y-[15%] -rotate-45 object-cover" />
              : <span className="flex h-full w-full -rotate-45 items-center justify-center"><Icone className="h-1/3 w-1/3 text-white/90 drop-shadow" strokeWidth={1.4} /></span>}
          </span>
        );
      })}
    </div>
  );
}
