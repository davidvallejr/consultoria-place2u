/**
 * O personagem, em pose de herói. O corpo é um só (feminino ou masculino); rosto, cabelo e cores vêm de quem o cliente
 * escolheu ser. Cada peça aparece quando a frente dela começa a andar e muda de material conforme completa.
 * Quem ainda não escolheu aparece de capuz, com o rosto na sombra. Desenho próprio, sem imagem de fora.
 */
import "./jogo.css";
import { useId, type ReactNode } from "react";
import { cn } from "@/lib/cn";
import type { PecaResumo } from "./tipos";

const OURO = "#ffc857", TINTA = "#141d29", COURO = "#2b394b", ESCOLA = "var(--escola, #ff6f21)";
const MATERIAL = ["", "#a9b8c7", ESCOLA, OURO], MATERIAL_SOMBRA = ["", "#75879a", "#b8480c", "#c98a1c"];
interface Visual { ela: boolean; pele: string; peleSombra: string; traje: string; trajeSombra: string; detalhe: string; cabelo: string; mecha: string; iris: string; atras?: ReactNode; frente: ReactNode; barba?: ReactNode; sobre?: ReactNode }

const VISUAL: Record<string, Visual> = {
  aurora: { ela: true, pele: "#8a5233", peleSombra: "#6b3c23", traje: "#7444b4", trajeSombra: "#4f2b82", detalhe: OURO, cabelo: "#3a2628", mecha: "#5f4340", iris: "#5a3214",
    atras: <g fill="#3a2628"><circle cx="60" cy="13" r="16" /><circle cx="46" cy="19" r="10" /><circle cx="74" cy="19" r="10" /><circle cx="45" cy="28" r="7" /><circle cx="75" cy="28" r="7" /><path d="M50 4q9-6 19-1M44 14q2-6 6-8" stroke="#5f4340" strokeWidth="2" fill="none" strokeLinecap="round" /></g>,
    frente: <><path d="M48 22C48 10 54 8 60 8s12 2 12 14c-3-5-7-7-12-7s-9 2-12 7Z" fill="#3a2628" /><path d="M48.300 18.500q11.700-7 23.400 0" stroke={OURO} strokeWidth="2.400" fill="none" /></> },
  valentina: { ela: true, pele: "#f1c7a8", peleSombra: "#d69f7e", traje: "#128262", trajeSombra: "#0a5742", detalhe: "#f4e2a6", cabelo: "#b23e1d", mecha: "#e0683a", iris: "#1f7a4d",
    atras: <g><path d="M62 5C46 3 43 17 44 27c1 10-6 15-17 17 5 3 9 3 12 2-3 4-8 6-13 6 8 5 20 3 26-5l22-2c6-6 4-16 3-24C76 10 71 6 62 5Z" fill="#8f2f14" /><path d="M46 24c0 12-6 18-14 21M50 30c-1 9-5 15-11 19" stroke="#e0683a" strokeWidth="1.600" fill="none" strokeLinecap="round" /></g>,
    frente: <><path d="M47.500 27C45 11 53 4 62 5c9 .5 13 8 11 22-1-6-3-10-8-13-4 5-12 6-15 7-1 2-2 4-2.500 6Z" fill="#b23e1d" /><path d="M64 8c-4 5-9 7-14 9M67 9c3 3 4 6 4.500 10" stroke="#e0683a" strokeWidth="1.500" fill="none" strokeLinecap="round" /></> },
  yara: { ela: true, pele: "#bd7c50", peleSombra: "#995c36", traje: "#1487a6", trajeSombra: "#0b5a72", detalhe: "#ff9a63", cabelo: "#272b3a", mecha: "#4d566e", iris: "#3a2415",
    atras: <path d="M60 6C46 6 45 18 46 30c0 6-1 9-3 12h34c-2-3-3-6-3-12 1-12 0-24-14-24Z" fill="#272b3a" />,
    frente: <><path d="M60 6.500C49 6 46 15 47.500 30c1-8 4-14 12.500-18.500C68.500 16 71.500 22 72.500 30 74 15 71 6 60 6.500Z" fill="#272b3a" /><path d="M56 9.500c-4 2-6 5-7 10M64 9.500c4 2 6 5 7 10" stroke="#4d566e" strokeWidth="1.400" fill="none" strokeLinecap="round" /></>,
    sobre: <g><path d="M72 33c5 3 6 7 5 11s1 7 0 11-1 6-2 10l-5-1c0-5-2-7-1-11s-1-7-1-11 1-6 4-9Z" fill="#272b3a" /><path d="m69 43 8 3m-8 5 8 2m-7 6 6 1" stroke="#4d566e" strokeWidth="1.500" /><rect x="69.500" y="62" width="6.500" height="3" rx="1" fill="#ff9a63" /></g> },
  dante: { ela: false, pele: "#e6b48f", peleSombra: "#c58d67", traje: "#2d5cb3", trajeSombra: "#1b3a7a", detalhe: "#e6edf4", cabelo: "#8d969f", mecha: "#cfd6dc", iris: "#2d5c8f",
    frente: <><path d="M47.500 25C45 10 51 4 61 4.500 71 4 75 11 72.500 25l-2-7c-5-3-9-4-13-3.500-4 .5-6 2-8 4.500Z" fill="#8d969f" /><path d="M51 13c4-5 10-6 17-4M50 17c5-5 12-6 20-3" stroke="#cfd6dc" strokeWidth="1.500" fill="none" strokeLinecap="round" /></>,
    barba: <><path d="M48 26c0 9 4 16 12 16s12-7 12-16c-1 4-3 5.500-5 5.500-2-1.500-12-1.500-14 0-2 0-4-1.500-5-5.500Z" fill="#8d969f" /><path d="M56 34.800q4 1.600 8 0" stroke="#6b4a3a" strokeWidth="1.400" fill="none" strokeLinecap="round" /><path d="M57 38.500v2M63 38.500v2M60 39v2.500" stroke="#cfd6dc" strokeWidth="1" strokeLinecap="round" /></> },
  malik: { ela: false, pele: "#6b3f28", peleSombra: "#4e2b19", traje: "#4d566b", trajeSombra: "#31384a", detalhe: "#ff8a3c", cabelo: "#2c2833", mecha: "#3a343f", iris: "#3a1f0f",
    frente: <><path d="M48 24c-1-7 0-11 3-13h18c3 2 4 6 3 13l-2-7H50Z" fill="#3a3542" /><g stroke="#2c2833" strokeWidth="4.400" strokeLinecap="round" fill="none"><path d="M51 13q-5-3-5-8M55 11q-2-5-5-8M60 10q0-5-1-9M65 11q2-5 4-8M69 13q5-2 6-7M53 15q8-4 15 0" /></g><path d="M47 6q1 3 3 5M60 3v5M74 7q-1 3-3 5" stroke="#ff8a3c" strokeWidth="1.300" strokeLinecap="round" fill="none" /></>,
    barba: <path d="M55 37.500q5-2 10 0-1 5-5 5t-5-5Z" fill="#2c2833" /> },
  kenji: { ela: false, pele: "#f0cba2", peleSombra: "#d3a273", traje: "#c2343a", trajeSombra: "#861f26", detalhe: "#f7dfab", cabelo: "#2a2e3d", mecha: "#565f78", iris: "#2e1d12",
    frente: <><path d="M47.500 26C43 12 48 8 50 8c0-4 5-6 8-5 4-3 10-1 11 2 5 1 8 8 3.500 21l-2-9-4 2-1-4-5 4-2-4-5 5-1-3Z" fill="#2a2e3d" /><path d="M52 9q4-4 9-3M50 14q3-3 6-4M66 7q4 2 5 7" stroke="#565f78" strokeWidth="1.500" fill="none" strokeLinecap="round" /><path d="M47.500 18.500q12.500-5 25 0v3q-12.500-5-25 0Z" fill="#f7dfab" /><path d="M47.500 19q-6 0-10 5M47.500 21q-4 2-6 7" stroke="#f7dfab" strokeWidth="2" fill="none" strokeLinecap="round" /></> },
};
const SEM_ROSTO = { pele: "#39485b", peleSombra: "#2b3848", traje: "#50647c", trajeSombra: "#34465b", detalhe: "#93a9bd" };

export function Heroi({ avatar, forma, pecas, className, andando, rotulo }: { avatar?: string | null; forma: number; pecas: PecaResumo[]; className?: string; andando?: boolean; rotulo?: string }) {
  const uid = useId().replace(/:/g, ""), v = avatar ? VISUAL[avatar] : undefined, c = v ?? SEM_ROSTO, ela = v?.ela ?? false;
  const n = (id: string) => pecas.find((p) => p.id === id)?.nivel ?? 0, cor = (id: string) => MATERIAL[n(id)]!, esc = (id: string) => MATERIAL_SOMBRA[n(id)]!;
  // ombro, cintura e quadril: a metade da largura de cada um
  const o = ela ? 18 : 23, q = ela ? 13 : 12.5, ci = ela ? 9.5 : 12, br = ela ? 7 : 9.5, pn = ela ? 10 : 11.5;
  const tronco = `M${60 - o} 47Q${60 - o + 4} 42 54 41H66Q${60 + o - 4} 42 ${60 + o} 47L${60 + o - 4} 62Q${60 + ci} 70 ${60 + ci} 76L${60 + q} 91H${60 - q}L${60 - ci} 76Q${60 - ci} 70 ${60 - o + 4} 62Z`;
  const perna = (x: number, l: -1 | 1) => `M${x - l * pn / 2} 88H${x + l * pn / 2}L${x + l * (pn / 2 + 2)} 106L${x + l * (pn / 2 + 1)} 119L${x + l * (pn / 2 + 1)} 136H${x + l * (1.5 - pn / 2)}L${x + l * (2 - pn / 2)} 119Z`;
  const bota = (x: number, l: -1 | 1, topo: number) => `M${x + l * (1 - pn / 2)} ${topo}L${x + l * (pn / 2 + 2.5)} ${topo - 3}L${x + l * (pn / 2 + 1.5)} 136L${x + l * (pn / 2 + 5)} 145H${x + l * (1 - pn / 2)}Z`;
  const lado = (x: number, l: -1 | 1, cls: string) => (
    <g className={cls}><path d={perna(x, l)} fill={l < 0 ? c.trajeSombra : c.traje} /><path d={bota(x, l, 120)} fill={COURO} />
      {n("botas") > 0 ? <><path d={bota(x, l, 115)} fill={cor("botas")} /><path d={`M${x + l * 2} 117L${x + l * 2.5} 144`} stroke={esc("botas")} strokeWidth="2" /><path d={`M${x - 5} 112L${x + l} 106L${x + 6} 112L${x + l} 118Z`} fill={cor("botas")} stroke={esc("botas")} strokeWidth="1.200" />
        {n("botas") > 2 && <path d={`M${x + l * 8} 122q${l * 9}-3 ${l * 11}-11q${l * 2} 12 ${-l * 8} 18Z`} fill="#fff3c9" />}</> : <path d={`M${x + l * (1 - pn / 2)} 121L${x + l * (pn / 2 + 2)} 118`} stroke={c.detalhe} strokeWidth="2" />}</g>
  );
  return (
    <svg viewBox="0 0 120 150" role={rotulo ? "img" : undefined} aria-label={rotulo} aria-hidden={rotulo ? undefined : true} className={cn("heroi overflow-visible", andando && "heroi-anda", className)}>
      <defs><clipPath id={`t${uid}`}><path d={tronco} /></clipPath>{forma >= 5 && <radialGradient id={`h${uid}`}><stop offset=".35" stopColor={OURO} stopOpacity=".5" /><stop offset="1" stopColor={OURO} stopOpacity="0" /></radialGradient>}</defs>
      {forma >= 5 && <><circle className="heroi-halo" cx="60" cy="62" r="66" fill={`url(#h${uid})`} /><g className="heroi-raios" stroke={OURO} strokeWidth="2" strokeLinecap="round" opacity=".75"><path d="M60-8v-8M26 2l-5-7M94 2l5-7M6 30l-8-4M114 30l8-4" /></g></>}
      <ellipse cx="60" cy="146" rx={25 + forma} ry="3.500" fill="#000" opacity=".28" />
      <g className="heroi-corpo">
        {n("lanterna") > 0 && <circle className="heroi-luz" cx={74 + o} cy="30" r={12 + n("lanterna") * 7} fill={OURO} opacity=".24" />}
        {n("capa") > 0 && <g className="heroi-capa"><path d={n("capa") > 1 ? `M${62 - o} 45C30 66 20 100 10 133c9-4 15 2 23 3 8-5 13 1 22 0 8 2 14-3 22-1 7-6 11-2 19-5C92 104 86 70 ${58 + o} 45Z` : `M${62 - o} 45C34 62 28 84 24 106c8-3 13 2 21 1 8 3 17-2 25 0 8-3 12 0 20-2C88 84 84 62 ${58 + o} 45Z`} fill={c.trajeSombra} stroke={cor("capa")} strokeWidth={n("capa") > 1 ? 3 : 2} strokeLinejoin="round" />
          <path d={n("capa") > 1 ? "M40 60C32 86 28 108 24 132M50 70C46 96 44 116 43 134M78 62c4 24 8 48 9 69" : "M40 58c-4 18-7 32-9 47M78 58c3 16 5 32 6 46"} stroke={c.traje} strokeWidth="2.500" fill="none" /></g>}
        {v?.atras}
        {lado(ela ? 52 : 51.5, -1, "heroi-perna-a")}{lado(ela ? 68 : 68.5, 1, "heroi-perna-b")}
        {/* braço de apoio: punho na cintura, atrás do escudo */}
        <path d={`M${62 - o} 49L${52 - o} 66L${61 - q} 82`} stroke={c.trajeSombra} strokeWidth={br} strokeLinecap="round" strokeLinejoin="round" fill="none" /><path d={`M${52 - o} 67L${59 - q} 80`} stroke={COURO} strokeWidth={br} strokeLinecap="round" /><path d={`M${50.5 - o} 63.500l6 5`} stroke={c.detalhe} strokeWidth="2" />
        {/* tronco */}
        <path d={tronco} fill={c.traje} />
        <g clipPath={`url(#t${uid})`}><path d={`M30 38H51Q46 60 52 78L50 95H30Z`} fill={c.trajeSombra} />
          {ela ? <path d="M44 62Q52 69 60 62Q68 69 76 62" stroke={c.trajeSombra} strokeWidth="1.800" fill="none" /> : <path d="M41 60Q51 66 60 61Q69 66 79 60M60 61V80M53 70h14M54 76h12" stroke={c.trajeSombra} strokeWidth="1.600" fill="none" />}
          <path d={`M${60 - o} 45L60 58L${60 + o} 45V39H${60 - o}Z`} fill={c.detalhe} opacity={v ? 1 : 0.6} /><path d="M52 38H68L60 49Z" fill={c.traje} />
        </g>
        {n("armadura") > 0 ? <g><path d={`M${63 - o} 48Q60 43 ${57 + o} 48L${55 + o} 63Q70 73 60 75Q50 73 ${65 - o} 63Z`} fill={cor("armadura")} /><path d={`M${63 - o} 48Q54 45 56 45L55 73Q50 72 ${65 - o} 63Z`} fill={esc("armadura")} opacity=".75" />
          {n("armadura") > 1 && <path d={`M${66 - o} 62Q52 67 60 62Q68 67 ${54 + o} 62`} stroke={esc("armadura")} strokeWidth="1.800" fill="none" />}</g> : null}
        {/* o símbolo no peito: a encomenda */}
        <g transform="translate(60 56)"><path d="M0-7 6.500-3.500V4L0 7.500-6.500 4V-3.500Z" fill={TINTA} /><path d="M0-4.500 4-2.300 0 0-4-2.300ZM-4-.6-.8 1.200V5L-4 3.200ZM4-.6.8 1.200V5L4 3.200Z" fill={forma >= 4 ? OURO : c.detalhe} /></g>
        {/* cinto e bússola */}
        <path d={`M${60 - ci - 1.5} 79H${60 + ci + 1.5}L${60 + q} 86H${60 - q}Z`} fill={TINTA} />
        {n("bussola") > 0 ? <g><circle cx="60" cy="82.500" r="7" fill={cor("bussola")} stroke={TINTA} strokeWidth="1.600" /><circle cx="60" cy="82.500" r="4.600" fill="#fdf6e0" /><g className="heroi-agulha"><path d="m60 78.500 1.700 4h-3.400z" fill="#c2343a" /><path d="m60 86.500 1.700-4h-3.400z" fill={TINTA} /></g></g> : <rect x="56.500" y="79.500" width="7" height="6" rx="1" fill={c.detalhe} />}
        {/* ombreiras: do traje, depois de ouro */}
        {(forma >= 2 || n("armadura") > 1) && ([-1, 1] as const).map((l) => { const x = 60 + l * (o - 1); return <g key={l}><path d={`M${x - l * 9} 44Q${x} 37 ${x + l * 7} 46Q${x + l * 8} 52 ${x + l * 5} 55Q${x - l * 3} 50 ${x - l * 8} 51Z`} fill={forma >= 4 ? OURO : c.detalhe} />{forma >= 4 && <path d={`M${x - l * 7} 48Q${x} 43 ${x + l * 6} 50`} stroke="#c98a1c" strokeWidth="1.500" fill="none" />}{forma >= 5 && <path d={`M${x + l * 1} 41L${x + l * 8} 33L${x + l * 7} 46Z`} fill={OURO} />}</g>; })}
        {/* pescoço, cabeça e cabelo */}
        {v ? <><path d={ela ? "M56 34h8v6l-4 5-4-5Z" : "M54 33h12v8l-6 5-6-5Z"} fill={v.peleSombra} />
          <path d={ela ? "M48.500 21C48.500 9 71.500 9 71.500 21 71.500 31 66 39 60 39S48.500 31 48.500 21Z" : "M48 21C48 8 72 8 72 21L71.500 31 65 39.500Q60 41 55 39.500L48.500 31Z"} fill={v.pele} /><path d={ela ? "M48.500 21C48.500 14 52 12 54 12 51 22 53 33 58 38.900 52 37.500 48.500 30 48.500 21Z" : "M48 21C48 13 52 11 54 11 50 22 51 33 56 39.700L55 39.500 48.500 31Z"} fill={v.peleSombra} opacity=".55" />
          {v.barba}
          <g className="heroi-olhos">{[54.8, 65.2].map((x) => <g key={x}><ellipse cx={x} cy="25.500" rx="2.900" ry={ela ? 2.3 : 1.9} fill="#fff" /><circle cx={x + 0.3} cy="25.600" r="1.700" fill={v.iris} /><circle cx={x + 0.9} cy="24.900" r=".6" fill="#fff" /></g>)}
            <path d={ela ? "M51 25.200Q54 21.800 58 24.600M69 25.200Q66 21.800 62 24.600M51 25.200l-1.200-1M69 25.200l1.200-1" : "M51.500 24.600Q54.500 22.800 58 24.600M68.500 24.600Q65.500 22.800 62 24.600"} stroke={TINTA} strokeWidth="1.200" fill="none" strokeLinecap="round" /></g>
          <path d={ela ? "M50.800 21.200 56.800 22M69.200 21.200 63.200 22" : "M50.500 20.600 57.300 22.300M69.500 20.600 62.700 22.300"} stroke={v.cabelo} strokeWidth={ela ? 1.4 : 2.1} strokeLinecap="round" />
          <path d="M60.300 27.500 61.200 30.500H59.500" stroke={v.peleSombra} strokeWidth="1.100" fill="none" strokeLinecap="round" strokeLinejoin="round" />
          {ela ? <path d="M57 33.600Q60 32.800 63.400 33.200 60.500 36 57 33.600Z" fill="#a83b3f" /> : avatar !== "dante" && <path d="M56.800 34.600Q60.500 35.400 63.800 33.800" stroke="#5a2f22" strokeWidth="1.300" fill="none" strokeLinecap="round" />}
          {v.frente}{v.sobre}
        </> : <><path d="M60 3C45 3 40 18 43 33 45 41 52 44 60 45 68 44 75 41 77 33 80 18 75 3 60 3Z" fill={c.traje} /><path d="M60 3C45 3 40 18 43 33 45 41 52 44 60 45 48 36 47 16 60 3Z" fill={c.trajeSombra} /><path d="M60 11C50 12 48 22 50 30 52 37 56 40 60 41 64 40 68 37 70 30 72 22 70 12 60 11Z" fill={TINTA} /><g className="heroi-olhos" fill={forma >= 3 ? "#ffe7a6" : "#e8f1f7"}><path d="M52 24.500 58.500 27.500Q54 30 52 24.500ZM68 24.500 61.500 27.500Q66 30 68 24.500Z" /></g></>}
        {forma >= 3 && <path d="m60 8.500 3.500 5-3.500 5.500-3.500-5.500z" fill={OURO} stroke="#c98a1c" strokeWidth=".8" />}
        {n("capa") > 0 && <g fill={OURO} stroke="#c98a1c" strokeWidth=".8"><circle cx={66 - o} cy="46.500" r="3" /><circle cx={54 + o} cy="46.500" r="3" /></g>}
        {n("escudo") > 0 && <g><path d="M30 60Q38 62 45 66 48 88 30 101 12 88 15 66 22 62 30 60Z" fill={esc("escudo")} stroke={TINTA} strokeWidth="1.800" /><path d="M30 65Q36 66.500 41 69.500 43 86 30 95Z" fill={cor("escudo")} /><path d="M30 65Q24 66.500 19 69.500 17 86 30 95Z" fill={cor("escudo")} opacity=".72" />{n("escudo") > 1 && <path d="m23 80 5.500 5.500L38 74" fill="none" stroke={TINTA} strokeWidth="3.200" strokeLinecap="round" strokeLinejoin="round" />}</g>}
        {/* braço erguido: de punho fechado, depois com a lanterna */}
        <g className="heroi-braco">
          <path d={`M${58 + o} 49L${70 + o} 64`} stroke={c.traje} strokeWidth={br} strokeLinecap="round" /><path d={`M${70 + o} 64L${73 + o} 49`} stroke={COURO} strokeWidth={br - 0.5} strokeLinecap="round" /><path d={`M${69 + o} 55.500l8 1.200`} stroke={c.detalhe} strokeWidth="2" />
          <circle cx={73.5 + o} cy="45" r={ela ? 4 : 5} fill={c.pele} /><path d={`M${71 + o} 44.500h5.500`} stroke={c.peleSombra} strokeWidth="1.100" />
          {n("lanterna") > 0 && <g transform={`translate(${74 + o} 0)`}><path d="M0 49V39" stroke={esc("lanterna")} strokeWidth="3" strokeLinecap="round" /><path d="M-5 38H5L6.500 24Q0 14-6.500 24Z" fill={cor("lanterna")} stroke={TINTA} strokeWidth="1.200" /><path d="M-2.800 35H2.800L3.800 25.500Q0 20-3.800 25.500Z" fill="#fff6d6" />{n("lanterna") > 2 && <path d="M0 13V9M-8 17l-3-3M8 17l3-3" stroke={OURO} strokeWidth="1.800" strokeLinecap="round" />}</g>}
        </g>
      </g>
    </svg>
  );
}
