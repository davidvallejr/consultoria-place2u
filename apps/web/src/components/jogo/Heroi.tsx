/**
 * O personagem, gente de verdade. O corpo é um só (feminino ou masculino); rosto, cabelo e cor da roupa vêm de quem o cliente
 * escolheu. A roupa e o que ele leva na mão contam em que ponto da carreira está: vendedor com a encomenda, analista com o
 * gráfico, consultor com a prancheta, gestor com o notebook e empresário com a pasta. Quem não escolheu aparece sem rosto.
 */
import "./jogo.css";
import { useId, type ReactNode } from "react";
import { cn } from "@/lib/cn";

const TINTA = "#141d29", ESCOLA = "var(--escola, #ff6f21)", CAMISA = "#f6f3ee", CAMISA_SOMBRA = "#d9d5cd";
/** por fase, de 1 a 5: calça, sombra da calça, sapato */
const CALCA = ["#3f5f8a", "#55606f", "#4a4038", "#39424f", "#243044"], CALCA_SOMBRA = ["#2f4a6d", "#424b58", "#372f29", "#2a313c", "#182131"], SAPATO = ["#eef1f4", "#eef1f4", "#6b4428", "#4a2f1d", "#1b1512"];
interface Visual { ela: boolean; pele: string; peleSombra: string; traje: string; trajeSombra: string; cabelo: string; mecha: string; iris: string; atras?: ReactNode; frente: ReactNode; barba?: ReactNode; sobre?: ReactNode; /** corpo mais largo, em unidades do desenho */ largo?: number }

const VISUAL: Record<string, Visual> = {
  aurora: { ela: true, pele: "#8a5233", peleSombra: "#6b3c23", traje: "#7444b4", trajeSombra: "#4f2b82", cabelo: "#3a2628", mecha: "#5f4340", iris: "#5a3214",
    atras: <g fill="#3a2628"><circle cx="60" cy="13" r="16" /><circle cx="46" cy="19" r="10" /><circle cx="74" cy="19" r="10" /><circle cx="45" cy="28" r="7" /><circle cx="75" cy="28" r="7" /><path d="M50 4q9-6 19-1M44 14q2-6 6-8" stroke="#5f4340" strokeWidth="2" fill="none" strokeLinecap="round" /></g>,
    frente: <><path d="M48 22C48 10 54 8 60 8s12 2 12 14c-3-5-7-7-12-7s-9 2-12 7Z" fill="#3a2628" /></> },
  valentina: { ela: true, pele: "#f1c7a8", peleSombra: "#d69f7e", traje: "#128262", trajeSombra: "#0a5742", cabelo: "#b23e1d", mecha: "#e0683a", iris: "#1f7a4d",
    atras: <g><path d="M62 5C46 3 43 17 44 27c1 10-6 15-17 17 5 3 9 3 12 2-3 4-8 6-13 6 8 5 20 3 26-5l22-2c6-6 4-16 3-24C76 10 71 6 62 5Z" fill="#8f2f14" /><path d="M46 24c0 12-6 18-14 21M50 30c-1 9-5 15-11 19" stroke="#e0683a" strokeWidth="1.600" fill="none" strokeLinecap="round" /></g>,
    frente: <><path d="M47.500 27C45 11 53 4 62 5c9 .5 13 8 11 22-1-6-3-10-8-13-4 5-12 6-15 7-1 2-2 4-2.500 6Z" fill="#b23e1d" /><path d="M64 8c-4 5-9 7-14 9M67 9c3 3 4 6 4.500 10" stroke="#e0683a" strokeWidth="1.500" fill="none" strokeLinecap="round" /></> },
  yara: { ela: true, pele: "#bd7c50", peleSombra: "#995c36", traje: "#1487a6", trajeSombra: "#0b5a72", cabelo: "#272b3a", mecha: "#4d566e", iris: "#3a2415",
    atras: <path d="M60 6C46 6 45 18 46 30c0 6-1 9-3 12h34c-2-3-3-6-3-12 1-12 0-24-14-24Z" fill="#272b3a" />,
    frente: <><path d="M60 6.500C49 6 46 15 47.500 30c1-8 4-14 12.500-18.500C68.500 16 71.500 22 72.500 30 74 15 71 6 60 6.500Z" fill="#272b3a" /><path d="M56 9.500c-4 2-6 5-7 10M64 9.500c4 2 6 5 7 10" stroke="#4d566e" strokeWidth="1.400" fill="none" strokeLinecap="round" /></>,
    sobre: <g><path d="M72 33c5 3 6 7 5 11s1 7 0 11-1 6-2 10l-5-1c0-5-2-7-1-11s-1-7-1-11 1-6 4-9Z" fill="#272b3a" /><path d="m69 43 8 3m-8 5 8 2m-7 6 6 1" stroke="#4d566e" strokeWidth="1.500" /><rect x="69.500" y="62" width="6.500" height="3" rx="1" fill="#ff9a63" /></g> },
  dante: { ela: false, pele: "#e6b48f", peleSombra: "#c58d67", traje: "#2d5cb3", trajeSombra: "#1b3a7a", cabelo: "#8d969f", mecha: "#cfd6dc", iris: "#2d5c8f",
    frente: <><path d="M47.500 25C45 10 51 4 61 4.500 71 4 75 11 72.500 25l-2-7c-5-3-9-4-13-3.500-4 .5-6 2-8 4.500Z" fill="#8d969f" /><path d="M51 13c4-5 10-6 17-4M50 17c5-5 12-6 20-3" stroke="#cfd6dc" strokeWidth="1.500" fill="none" strokeLinecap="round" /></>,
    barba: <><path d="M48 26c0 9 4 16 12 16s12-7 12-16c-1 4-3 5.500-5 5.500-2-1.500-12-1.500-14 0-2 0-4-1.500-5-5.500Z" fill="#8d969f" /><path d="M56 34.800q4 1.600 8 0" stroke="#6b4a3a" strokeWidth="1.400" fill="none" strokeLinecap="round" /><path d="M57 38.500v2M63 38.500v2M60 39v2.500" stroke="#cfd6dc" strokeWidth="1" strokeLinecap="round" /></> },
  malik: { ela: false, pele: "#6b3f28", peleSombra: "#4e2b19", traje: "#4d566b", trajeSombra: "#31384a", cabelo: "#2c2833", mecha: "#3a343f", iris: "#3a1f0f",
    frente: <><path d="M48 24c-1-7 0-11 3-13h18c3 2 4 6 3 13l-2-7H50Z" fill="#3a3542" /><g stroke="#2c2833" strokeWidth="4.400" strokeLinecap="round" fill="none"><path d="M51 13q-5-3-5-8M55 11q-2-5-5-8M60 10q0-5-1-9M65 11q2-5 4-8M69 13q5-2 6-7M53 15q8-4 15 0" /></g><path d="M47 6q1 3 3 5M60 3v5M74 7q-1 3-3 5" stroke="#ff8a3c" strokeWidth="1.300" strokeLinecap="round" fill="none" /></>,
    barba: <path d="M55 37.500q5-2 10 0-1 5-5 5t-5-5Z" fill="#2c2833" /> },
  kenji: { ela: false, pele: "#f0cba2", peleSombra: "#d3a273", traje: "#c2343a", trajeSombra: "#861f26", cabelo: "#2a2e3d", mecha: "#565f78", iris: "#2e1d12",
    frente: <><path d="M47.500 26C43 12 48 8 50 8c0-4 5-6 8-5 4-3 10-1 11 2 5 1 8 8 3.500 21l-2-9-4 2-1-4-5 4-2-4-5 5-1-3Z" fill="#2a2e3d" /><path d="M52 9q4-4 9-3M50 14q3-3 6-4M66 7q4 2 5 7" stroke="#565f78" strokeWidth="1.500" fill="none" strokeLinecap="round" /></> },
  helena: { ela: true, pele: "#f6d3b8", peleSombra: "#dcaa88", traje: "#c9486a", trajeSombra: "#96304d", cabelo: "#b98a3e", mecha: "#f6dc98", iris: "#3a78a8",
    atras: <path d="M60 5C44 5 44 18 45 29c.5 8-2 13-5 18 7 3 12 1 15-2h10c3 3 8 5 15 2-3-5-5.500-10-5-18 1-11 1-24-15-24Z" fill="#d9ad55" />,
    frente: <><path d="M60 6C49 6 46 15 47.500 29c2-6 4-11 8-15 4 3 10 5 14 5 2 3 2.500 6 3 10C74 15 71 6 60 6Z" fill="#e8c26d" /><path d="M56 9c-4 2-6 5-7 10M64 9c4 2 6 5 7 9" stroke="#f9e6b2" strokeWidth="1.400" fill="none" strokeLinecap="round" /></> },
  caio: { ela: false, largo: 4, pele: "#c98c62", peleSombra: "#a56c45", traje: "#2f8f6b", trajeSombra: "#1f664b", cabelo: "#33231c", mecha: "#5c4234", iris: "#3a2415",
    frente: <g fill="#33231c"><path d="M48 25c-2-9 0-15 12-16 12 1 14 7 12 16l-2-7H50Z" /><circle cx="50" cy="12" r="4.500" /><circle cx="56" cy="8" r="4.800" /><circle cx="63" cy="7.500" r="5" /><circle cx="69" cy="11" r="4.500" /><circle cx="72" cy="16" r="3" /><circle cx="48" cy="17" r="3" /></g>,
    barba: <path d="M48.200 26c0 9 4 15 11.800 15.500 7.800-.5 11.800-6.500 11.800-15.500-1 4-2.500 5-4.500 5.300-2-1.300-12.600-1.300-14.600 0-2-.3-3.500-1.300-4.500-5.300Zm8 8.500q3.800 1.600 7.600 0-1 2.500-3.800 2.500t-3.800-2.500Z" fill="#33231c" />,
    sobre: <g fill="#fff" fillOpacity=".15" stroke="#141d29" strokeWidth="1.100"><rect x="50.500" y="22.500" width="8" height="6.500" rx="2" /><rect x="61.500" y="22.500" width="8" height="6.500" rx="2" /><path d="M58.500 25h3" /></g> },
  naomi: { ela: true, pele: "#f3d2ae", peleSombra: "#d8ad80", traje: "#3d63b8", trajeSombra: "#29468a", cabelo: "#20222c", mecha: "#474c60", iris: "#2e1d12",
    atras: <path d="M60 5C45 5 43.500 17 44 28l.5 10h31l.5-10C76.500 17 75 5 60 5Z" fill="#20222c" />,
    frente: <><path d="M60 6C48 6 45.500 15 47 27l1-6.500q12-4 24 0l1 6.500C74.500 15 72 6 60 6Z" fill="#20222c" /><path d="M54 9q6-3 12 0" stroke="#474c60" strokeWidth="1.600" fill="none" strokeLinecap="round" /></>,
    sobre: <g fill="#fff" fillOpacity=".15" stroke="#8a3b2a" strokeWidth="1.100"><circle cx="54.800" cy="25.500" r="4.200" /><circle cx="65.200" cy="25.500" r="4.200" /><path d="M59 25.200h2" /></g> },
  heitor: { ela: false, pele: "#f4cdb0", peleSombra: "#d9a280", traje: "#e07b2f", trajeSombra: "#a9551a", cabelo: "#c99a45", mecha: "#f3d58a", iris: "#2f7fae",
    frente: <><path d="M47.500 25C45 12 50 5 60 4.500c9-.5 14 5 12.500 20.500l-2-8c-6 1-13 0-17-3-3 2-5 6-6 11Z" fill="#dcb05a" /><path d="M54 9c5-3 10-3 14 1M52 13c5-3 8-4 12-3" stroke="#f3d58a" strokeWidth="1.500" fill="none" strokeLinecap="round" /></>,
    barba: <path d="M49.500 31q2 8 10.500 8.800 8.500-.8 10.500-8.800" stroke="#dcb05a" strokeWidth="1.600" fill="none" opacity=".7" /> },
  ivone: { ela: true, largo: 3, pele: "#744228", peleSombra: "#562e1a", traje: "#b8562f", trajeSombra: "#863a1c", cabelo: "#a9a6a6", mecha: "#dcdada", iris: "#2e1a0f",
    frente: <g fill="#b9b6b6"><path d="M48 23C46 11 51 6 60 6s14 5 12 17c-2-5-6-7-12-7s-10 2-12 7Z" /><circle cx="49" cy="14" r="4" /><circle cx="54" cy="9" r="4.500" /><circle cx="61" cy="7" r="4.800" /><circle cx="68" cy="9.500" r="4.500" /><circle cx="72" cy="15" r="3.800" /></g>,
    sobre: <><circle cx="48.500" cy="32" r="1.500" fill="#e9b949" /><circle cx="71.500" cy="32" r="1.500" fill="#e9b949" /></> },
  raoni: { ela: false, pele: "#b06f45", peleSombra: "#8b5231", traje: "#7a8b3a", trajeSombra: "#566325", cabelo: "#17181d", mecha: "#3b3e4a", iris: "#22130b",
    atras: <path d="M60 4.500C45 4.500 44 17 45 29l-2 17q8 3 12-3h10q4 6 12 3l-2-17C76 17 75 4.500 60 4.500Z" fill="#17181d" />,
    frente: <><path d="M60 5.500C48 5.500 45.500 15 47.500 29c0-8 5-12 12.500-16 7.500 4 12.500 8 12.500 16C74.500 15 72 5.500 60 5.500Z" fill="#17181d" /><path d="M55 9c-4 2-5 5-6 9M65 9c4 2 5 5 6 9" stroke="#3b3e4a" strokeWidth="1.400" fill="none" strokeLinecap="round" /></> },
};
const SEM_ROSTO = { pele: "#8a97a6", peleSombra: "#6f7c8b", traje: "#50647c", trajeSombra: "#34465b" };

export function Heroi({ avatar, forma, className, andando, rotulo }: { avatar?: string | null; forma: number; className?: string; andando?: boolean; rotulo?: string }) {
  const uid = useId().replace(/:/g, ""), v = avatar ? VISUAL[avatar] : undefined, c = v ?? SEM_ROSTO, ela = v?.ela ?? false, f = Math.max(1, Math.min(5, forma));
  // paletó do consultor na cor dele; gestor e empresário, escuro
  const paleto = f >= 3, pano = f === 1 ? c.traje : f === 2 ? CAMISA : f === 3 ? c.traje : CALCA[f - 1]!, sombra = f === 1 ? c.trajeSombra : f === 2 ? CAMISA_SOMBRA : f === 3 ? c.trajeSombra : CALCA_SOMBRA[f - 1]!;
  // ombro, cintura e quadril: a metade da largura de cada um
  const lg = v?.largo ?? 0, o = (ela ? 16 : 20) + lg * 0.6, q = (ela ? 13 : 12.5) + lg, ci = (ela ? 10 : 12.5) + lg * 1.2, br = ela ? 7 : 8.5, pn = (ela ? 10 : 11.5) + lg * 0.6;
  const tronco = `M${60 - o} 48Q${60 - o + 3} 42 54 41H66Q${60 + o - 3} 42 ${60 + o} 48L${60 + o - 3} 63Q${60 + ci} 70 ${60 + ci} 77L${60 + q} ${paleto ? 97 : 92}H${60 - q}L${60 - ci} 77Q${60 - ci} 70 ${60 - o + 3} 63Z`;
  const lado = (x: number, l: -1 | 1, cls: string) => (
    <g className={cls}><path d={`M${x - l * pn / 2} 88H${x + l * pn / 2}L${x + l * (pn / 2 + 0.5)} 139H${x + l * (1 - pn / 2)}Z`} fill={l < 0 ? CALCA_SOMBRA[f - 1] : CALCA[f - 1]} />
      <path d={`M${x + l * (0.5 - pn / 2)} 138H${x + l * (pn / 2 + 0.5)}Q${x + l * (pn / 2 + 6)} 141 ${x + l * (pn / 2 + 5)} 146H${x + l * (0.5 - pn / 2)}Z`} fill={SAPATO[f - 1]} stroke={TINTA} strokeOpacity=".35" strokeWidth=".8" /></g>
  );
  // braço: ombro, cotovelo, mão. Camiseta deixa o antebraço de fora
  const braco = (l: -1 | 1, cx: number, cy: number, mx: number, my: number, cor: string) => { const ox = 60 + l * (o - 3); return (
    <g strokeLinecap="round" strokeLinejoin="round" fill="none"><path d={`M${ox} 49L${cx} ${cy}L${mx} ${my}`} stroke={f === 1 ? c.pele : cor} strokeWidth={br - (f === 1 ? 1.5 : 0)} />
      {f === 1 && <path d={`M${ox} 49L${(ox + cx) / 2} ${(49 + cy) / 2}`} stroke={cor} strokeWidth={br + 0.5} />}{paleto && <path d={`M${cx + (mx - cx) * 0.86} ${cy + (my - cy) * 0.86}L${mx} ${my}`} stroke={CAMISA} strokeWidth={br - 1} />}
      <circle cx={mx} cy={my} r={ela ? 3.6 : 4.3} fill={c.pele} /></g>); };
  const ce = 56 - o, cd = 64 + o;
  return (
    <svg viewBox="0 0 120 150" role={rotulo ? "img" : undefined} aria-label={rotulo} aria-hidden={rotulo ? undefined : true} className={cn("heroi overflow-visible", andando && "heroi-anda", className)}>
      <defs><clipPath id={`t${uid}`}><path d={tronco} /></clipPath></defs>
      <ellipse cx="60" cy="146.500" rx="26" ry="3" fill="#000" opacity=".2" />
      <g className="heroi-corpo">
        {v?.atras}
        {lado((ela ? 53.5 : 53) - lg * 0.4, -1, "heroi-perna-a")}{lado((ela ? 66.5 : 67) + lg * 0.4, 1, "heroi-perna-b")}
        {f === 5 && <g><path d={`M${ce - 5} 92v-3q0-2 2-2h6q2 0 2 2v3`} fill="none" stroke="#4a2f1d" strokeWidth="2" /><rect x={ce - 13} y="92" width="26" height="18" rx="2.500" fill="#7a4a29" /><path d={`M${ce - 13} 99h26`} stroke="#55321b" strokeWidth="1.500" /><rect x={ce - 2} y="97.500" width="4" height="4" rx="1" fill="#d9b46a" /></g>}
        {f !== 1 && braco(-1, ce, 67, ce, 86, sombra)}
        <path d={tronco} fill={pano} />
        <g clipPath={`url(#t${uid})`}><path d="M30 38H51Q46 62 51 80L49 99H30Z" fill={sombra} opacity=".6" />
          {paleto && <><path d="M52 38H68L63 78H57Z" fill={f === 4 ? c.traje : CAMISA} />{f === 5 && (ela ? <path d="M54 44Q60 56 66 44" stroke="#d9b46a" strokeWidth="1.300" fill="none" /> : <path d="M58 44h4l-1 4 2.500 18L60 71l-3.500-5L59 48Z" fill={c.traje} />)}
            <path d="M52 39 46 52l5 2-1.500 3L58 79V99M68 39l6 13-5 2 1.500 3L62 79V99" fill="none" stroke={sombra} strokeWidth="2" strokeLinejoin="round" /><circle cx="60" cy="83" r="1.300" fill={sombra} /></>}
          {f === 2 && <path d="M60 46V92" stroke={CAMISA_SOMBRA} strokeWidth="1.500" />}{f === 1 && <path d="M52 40Q60 50 68 40V36H52Z" fill={c.pele} stroke={c.trajeSombra} strokeWidth="1.500" />}
        </g>
        {f === 2 && <><path d="M53 41 60 48 67 41l3 4-7 7-3-4-3 4-7-7Z" fill="#fff" stroke={CAMISA_SOMBRA} strokeWidth=".8" /><path d="M54 45 60 62 66 45" fill="none" stroke={c.traje} strokeWidth="1.800" /><rect x="55.500" y="61" width="9" height="11" rx="1.500" fill="#fff" stroke={c.traje} strokeWidth="1.200" /><path d="M57.500 68h5" stroke={c.traje} strokeWidth="1.200" /><circle cx="60" cy="64.800" r="1.500" fill={c.peleSombra} /></>}
        {/* pescoço, cabeça e cabelo */}
        {v ? <><path d={ela ? "M56 34h8v6l-4 5-4-5Z" : "M54 33h12v8l-6 5-6-5Z"} fill={v.peleSombra} />
          <path d={ela ? "M48.500 21C48.500 9 71.500 9 71.500 21 71.500 31 66 39 60 39S48.500 31 48.500 21Z" : "M48 21C48 8 72 8 72 21L71.500 31 65 39.500Q60 41 55 39.500L48.500 31Z"} fill={v.pele} /><path d={ela ? "M48.500 21C48.500 14 52 12 54 12 51 22 53 33 58 38.900 52 37.500 48.500 30 48.500 21Z" : "M48 21C48 13 52 11 54 11 50 22 51 33 56 39.700L55 39.500 48.500 31Z"} fill={v.peleSombra} opacity=".55" />
          {v.barba}
          <g className="heroi-olhos">{[54.8, 65.2].map((x) => <g key={x}><ellipse cx={x} cy="25.500" rx="2.900" ry={ela ? 2.3 : 1.9} fill="#fff" /><circle cx={x + 0.3} cy="25.600" r="1.700" fill={v.iris} /><circle cx={x + 0.9} cy="24.900" r=".6" fill="#fff" /></g>)}
            <path d={ela ? "M51 25.200Q54 21.800 58 24.600M69 25.200Q66 21.800 62 24.600M51 25.200l-1.200-1M69 25.200l1.200-1" : "M51.500 24.600Q54.500 22.800 58 24.600M68.500 24.600Q65.500 22.800 62 24.600"} stroke={TINTA} strokeWidth="1.200" fill="none" strokeLinecap="round" /></g>
          <path d={ela ? "M50.800 21.200 56.800 22M69.200 21.200 63.200 22" : "M50.500 20.600 57.300 22.300M69.500 20.600 62.700 22.300"} stroke={v.cabelo} strokeWidth={ela ? 1.4 : 2.1} strokeLinecap="round" />
          <path d="M60.300 27.500 61.200 30.500H59.500" stroke={v.peleSombra} strokeWidth="1.100" fill="none" strokeLinecap="round" strokeLinejoin="round" />
          {ela ? <path d="M57 33.600Q60 32.800 63.400 33.200 60.500 36 57 33.600Z" fill="#a83b3f" /> : avatar !== "dante" && <path d="M56.800 34.600Q60.500 35.400 63.800 33.800" stroke="#5a2f22" strokeWidth="1.300" fill="none" strokeLinecap="round" />}
          {v.frente}{v.sobre}</> : <><path d="M54.500 33h11v8l-5.500 5-5.500-5Z" fill={c.peleSombra} /><path d="M48 21C48 8 72 8 72 21 72 32 66 40 60 40S48 32 48 21Z" fill={c.pele} /><path d="M47.500 24C46 10 51 5 60 5s14 5 12.500 19c-1-7-4-10-12.500-10s-11.500 3-12.500 10Z" fill={c.trajeSombra} /></>}
        {/* o que ele leva na mão */}
        {f === 1 && <g className="heroi-braco">{braco(-1, ce - 1, 66, 45, 76, c.trajeSombra)}{braco(1, cd + 1, 66, 75, 76, c.traje)}
          <rect x="44" y="62" width="32" height="24" rx="1.500" fill="#d39a5b" /><path d="M44 62h32l-3-5H47Z" fill="#e6b479" /><path d="M57 57h6v13h-6Z" fill={ESCOLA} /><path d="M66 81h7M68 78h5" stroke="#8f5f2c" strokeWidth="1.300" />
          <circle cx="44.500" cy="77" r="3.800" fill={c.pele} /><circle cx="75.500" cy="77" r="3.800" fill={c.pele} /></g>}
        {f === 2 && <g className="heroi-braco">{braco(1, cd, 66, 75, 77, CAMISA_SOMBRA)}<g transform="rotate(-8 78 70)"><rect x="66" y="58" width="27" height="20" rx="2.500" fill={TINTA} /><rect x="68" y="60" width="23" height="16" rx="1" fill="#eef6fb" /><path d="M71 73v-4M75.500 73v-7M80 73v-5M84.500 73V64" stroke={ESCOLA} strokeWidth="2.600" /></g><circle cx="75" cy="78" r="3.600" fill={c.pele} /></g>}
        {f === 3 && <g className="heroi-braco">{braco(1, cd, 67, 75, 79, pano)}<g transform="rotate(8 80 68)"><rect x="69" y="53" width="20" height="27" rx="2" fill="#8f5f2c" /><rect x="71" y="56" width="16" height="22" fill="#fff" /><rect x="75" y="51.500" width="8" height="4" rx="1.200" fill="#aab4bf" /><path d="m73 61 1.500 1.500L77 60M73 67l1.500 1.500L77 66M73 73l1.500 1.500L77 72" stroke="#1f8a5b" strokeWidth="1.300" fill="none" /><path d="M79 61.500h6M79 67.500h6M79 73.500h4" stroke="#93a0ad" strokeWidth="1.300" /></g><circle cx="75" cy="80" r="3.600" fill={c.pele} /></g>}
        {f === 4 && <g className="heroi-braco"><g transform="rotate(-6 80 74)"><rect x="66" y="62" width="30" height="20" rx="2" fill="#b8c2cc" /><rect x="66" y="62" width="30" height="20" rx="2" fill="none" stroke="#8794a1" /><circle cx="81" cy="72" r="2.600" fill={ESCOLA} /></g>{braco(1, cd + 2, 67, 80, 82, pano)}</g>}
        {f === 5 && <g className="heroi-braco">{braco(1, cd + 2, 67, 77, 76, pano)}<rect x="73.500" y="66" width="7" height="12" rx="1.500" fill={TINTA} /><path d="M75 69h4" stroke="#8fd0ff" strokeWidth="1.200" /><circle cx="77" cy="77" r="3.600" fill={c.pele} /></g>}
      </g>
    </svg>
  );
}
