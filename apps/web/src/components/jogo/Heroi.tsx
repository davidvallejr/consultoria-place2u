/**
 * O personagem: quem vende pela internet, de capuz e com a encomenda nas costas. Cada peça aparece quando a frente dela
 * começa a andar e muda de material conforme completa. Desenho próprio, sem imagem de fora.
 */
import { cn } from "@/lib/cn";
import type { PecaResumo } from "./tipos";

const MATERIAL = ["", "#93a4b5", "var(--escola, #ff6f21)", "#ffc857"];
export function Heroi({ forma, pecas, className, andando, rotulo }: { forma: number; pecas: PecaResumo[]; className?: string; andando?: boolean; rotulo?: string }) {
  const n = (id: string) => pecas.find((p) => p.id === id)?.nivel ?? 0, cor = (id: string) => MATERIAL[n(id)]!;
  const manto = forma >= 4 ? "#3b4f86" : forma >= 2 ? "#36506a" : "#46566a", sombra = forma >= 4 ? "#293a68" : forma >= 2 ? "#263c52" : "#334254";
  return (
    <svg viewBox="0 0 120 150" role={rotulo ? "img" : undefined} aria-label={rotulo} aria-hidden={rotulo ? undefined : true} className={cn("heroi overflow-visible", andando && "heroi-anda", className)}>
      {forma >= 5 && <circle className="heroi-halo" cx="62" cy="62" r="56" fill="#ffc857" opacity=".2" />}
      <ellipse cx="60" cy="146" rx={24 + forma} ry="3.5" fill="#000" opacity=".28" />
      <g className="heroi-corpo">
        {n("capa") > 0 && <path className="heroi-capa" d={n("capa") > 1 ? "M46 62 C24 78 12 104 8 130 C22 124 30 131 42 126 L56 70 Z" : "M46 62 C32 76 26 92 24 112 C32 108 38 112 46 108 L56 70 Z"} fill={cor("capa")} />}
        {/* a encomenda nas costas */}
        <g><rect x="24" y="66" width="26" height="28" rx="3" fill="#c99a63" /><path d="M24 78h26M37 66v28" stroke="#9a7041" strokeWidth="2.5" /></g>
        {n("escudo") > 0 && <g><path d="M20 80 L40 74 L50 82 C52 102 44 114 34 119 C24 112 17 98 20 80Z" fill={cor("escudo")} stroke="#1c2836" strokeWidth="2" />{n("escudo") > 1 && <path d="m27 95 6 6 11-13" fill="none" stroke="#1c2836" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" />}</g>}
        {/* pernas */}
        <g className="heroi-perna-a"><rect x="50" y="116" width="9" height="26" rx="4" fill="#1e2a38" />{n("botas") > 0 && <path d="M48 128h12v9h5a3 3 0 0 1 3 3v4H48z" fill={cor("botas")} />}</g>
        <g className="heroi-perna-b"><rect x="65" y="116" width="9" height="26" rx="4" fill="#1e2a38" />{n("botas") > 0 && <path d="M63 128h12v9h5a3 3 0 0 1 3 3v4H63z" fill={cor("botas")} />}</g>
        {/* manto */}
        <path d="M62 52 C46 58 41 92 39 124 C50 130 76 130 87 124 C84 92 79 58 62 52Z" fill={manto} /><path d="M62 52 C52 62 49 96 49 127 C45 126.500 42 125.500 39 124 C41 92 46 58 62 52Z" fill={sombra} />
        {n("armadura") > 0 && <g><path d="M50 72 C58 67 70 67 78 72 L77 93 C72 100 67 103 64 104 C60 103 55 100 51 93Z" fill={cor("armadura")} />{n("armadura") > 1 && <path d="M64 70v32M52 82h25" stroke="#1c2836" strokeOpacity=".4" strokeWidth="2" />}</g>}
        {forma >= 4 && <g fill={MATERIAL[3]}><path d="M40 74a12 9 0 0 1 17-10l-3 12z" /><path d="M86 74a12 9 0 0 0-17-10l3 12z" /></g>}
        {n("bussola") > 0 && <g><path d="M45 108q19 7 37 0" fill="none" stroke="#1c2836" strokeWidth="3" /><circle cx="64" cy="111" r="7" fill={cor("bussola")} stroke="#1c2836" strokeWidth="2" /><path className="heroi-agulha" d="m64 106 2.500 5-2.500 5-2.500-5z" fill="#1c2836" /></g>}
        {/* cabeça: capuz com a luz dos olhos */}
        <path d="M62 14 C40 14 33 36 38 52 C44 64 80 66 87 52 C92 36 84 14 62 14Z" fill={manto} /><path d="M62 14 C40 14 33 36 38 52 C41 58 49 61 57 62 C44 50 44 26 62 14Z" fill={sombra} />
        <path d="M51 40 C51 27 84 27 85 40 C85 53 78 58 68 58 C57 58 51 52 51 40Z" fill="#131c27" />
        <g className="heroi-olhos" fill={forma >= 3 ? "#ffe7a6" : "#e8f1f7"}><ellipse cx="63" cy="43" rx="3.600" ry="5.500" /><ellipse cx="77" cy="43" rx="3.600" ry="5.500" /></g>
        {forma >= 2 && <path d="M41 58 C54 69 74 69 86 57 L88 64 C75 76 52 76 40 66Z" fill="var(--escola, #ff6f21)" />}
        {forma >= 3 && <path d="m62 3 5 9-5 8-5-8z" fill={MATERIAL[3]} />}
        {/* braço e lanterna */}
        <g className="heroi-braco"><path d="M80 76 C90 80 96 84 100 88" stroke={manto} strokeWidth="9" strokeLinecap="round" fill="none" />
          {n("lanterna") > 0 && <g><circle className="heroi-luz" cx="102" cy="106" r={14 + n("lanterna") * 8} fill="#ffc857" opacity=".22" /><path d="M102 88v6" stroke="#1c2836" strokeWidth="2.500" /><rect x="95" y="94" width="14" height="20" rx="4" fill={cor("lanterna")} /><rect x="98" y="98" width="8" height="12" rx="3" fill="#fff3c9" /></g>}
        </g>
      </g>
    </svg>
  );
}
