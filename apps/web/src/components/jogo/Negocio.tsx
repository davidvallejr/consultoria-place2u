/**
 * O negócio do cliente, que é o cenário do jogo. Começa do jeito que muito empresário começa (a sala de casa, a lojinha, o depósito
 * bagunçado, a oficina sem processo) e se arruma a cada fase. Cada pilar põe um equipamento no lugar e ele melhora em três níveis.
 */
import { jogo as J } from "@place2u/domain";
import { cn } from "@/lib/cn";
import { Heroi } from "./Heroi";
import type { PecaResumo } from "./tipos";

const T = "#1d2733", CX = "#cf9657", CX2 = "#e6b87d", LJ = "var(--escola,#ff6f21)";
const PAREDE: Record<J.Base, [string, string]> = { casa: ["#8f8377", "#f3e7d8"], loja: ["#7c8583", "#e3efea"], distribuidora: ["#727a84", "#e2e8ee"], fabrica: ["#7d7a78", "#ebe7e2"] };
const PISO: Record<J.Base, [string, string]> = { casa: ["#6e4d37", "#b98558"], loja: ["#6b6660", "#c9bfb2"], distribuidora: ["#565b62", "#aab2ba"], fabrica: ["#55524f", "#a9a39b"] };
export const TODOS_NO_MAXIMO: PecaResumo[] = J.PECAS.map((p) => ({ id: p.id, nivel: 3 }));

const Caixa = ({ x, y, w = 24, g = 0 }: { x: number; y: number; w?: number; g?: number }) => <g transform={`translate(${x} ${y}) rotate(${g} ${w / 2} ${-w * 0.35})`}><rect y={-w * 0.75} width={w} height={w * 0.75} rx="1" fill={CX} /><rect y={-w * 0.75} width={w} height={w * 0.14} fill={CX2} /><rect x={w * 0.42} y={-w * 0.75} width={w * 0.16} height={w * 0.4} fill="#f2dcb8" /></g>;
/** o que identifica o lugar, ao fundo */
function Lugar({ base, bom }: { base: J.Base; bom: boolean }) {
  if (base === "casa") return <g><rect x="24" y="30" width="70" height="58" rx="2" fill="#bfe0f0" stroke="#fff" strokeWidth="4" /><path d="M59 30v58M24 59h70" stroke="#fff" strokeWidth="3" /><path d={bom ? "M18 24h16q2 36-8 70h-8ZM100 24H84q-2 36 8 70h8Z" : "M18 24h24q-2 36-16 70h-8ZM100 24H82q-2 30 8 58h10Z"} fill="#c96b52" /><path d="M14 24h90" stroke={T} strokeWidth="3" strokeLinecap="round" />
    <path d="M18 138q0-12 10-12h66q10 0 10 12v26H18Z" fill="#4f7c83" /><rect x="10" y="140" width="16" height="30" rx="6" fill="#3f666c" /><rect x="96" y="140" width="16" height="30" rx="6" fill="#3f666c" /><rect x="26" y="146" width="70" height="14" rx="5" fill="#629199" /></g>;
  if (base === "loja") return <g><path d="M12 22h96v14H12Z" fill={bom ? LJ : "#a9674a"} />{[0, 1, 2, 3, 4, 5].map((i) => <path key={i} d={`M${12 + i * 16} 36h16v6a8 8 0 0 1-16 0Z`} fill={i % 2 ? "#fff" : bom ? LJ : "#a9674a"} />)}<rect x="18" y="52" width="84" height="64" fill="#bfe0f0" stroke={T} strokeWidth="3" />
    <path d="M28 62h64" stroke={T} strokeWidth="2.500" />{["#c9486a", "#3d63b8", "#e6b23f", "#2f8f6b"].map((c, i) => <path key={c} d={`M${32 + i * 15} 65l5-3 5 3 3 5-3 2v18H${33 + i * 15}V72l-3-2Z`} fill={c} />)}<rect x="10" y="130" width="102" height="40" rx="2" fill="#8c6242" /><rect x="6" y="124" width="110" height="8" rx="2" fill="#6d4a30" /></g>;
  if (base === "distribuidora") return <g><path d="M12 26v144M112 26v144M62 26v144" stroke="#2f5f9e" strokeWidth="5" />{[62, 108, 152].map((y, l) => <g key={y}><rect x="8" y={y} width="108" height="5" fill={LJ} />{[0, 1, 2, 3].map((i) => (bom || (i + l) % 3 ? <Caixa key={i} x={16 + i * 24 + (bom ? 0 : ((i * 7 + l * 5) % 6) - 3)} y={y} w={bom ? 21 : 17 + ((i * 5 + l * 3) % 8)} g={bom ? 0 : ((i * 11 + l * 7) % 15) - 7} /> : null))}</g>)}</g>;
  return <g><path d="M10 44 34 24v20l24-20v20l24-20v20l24-20v34H10Z" fill="#bfe0f0" stroke={T} strokeWidth="3" strokeLinejoin="round" /><rect x="14" y="98" width="46" height="72" rx="4" fill={bom ? "#2f8f6b" : "#7c8a86"} /><rect x="22" y="106" width="30" height="20" rx="2" fill={T} />{bom ? <path d="M26 121l6-7 5 4 9-9" stroke="#7ee0a8" strokeWidth="2.500" fill="none" /> : <path d="M30 111l14 10M44 111l-14 10" stroke="#ff7d6b" strokeWidth="2.500" />}
    <circle cx="30" cy="146" r="9" fill="none" stroke="#f2f4f6" strokeWidth="5" strokeDasharray="4 3" /><rect x="60" y="140" width="58" height="9" rx="4" fill={T} /><path d="M66 149v21M112 149v21" stroke={T} strokeWidth="4" /><Caixa x={68} y={140} w={18} /><Caixa x={93} y={140} w={18} g={bom ? 0 : 14} /></g>;
}
export function Negocio({ base, fase, pecas, avatar, className, rotulo }: { base: J.Base; /** de 1 a 5, o estágio dele */ fase: number; pecas: PecaResumo[]; avatar?: string | null; className?: string; rotulo?: string }) {
  const n = (id: J.PecaId) => pecas.find((p) => p.id === id)?.nivel ?? 0, f = Math.max(1, Math.min(5, fase)), bom = f >= 3, luz = (f - 1) / 4;
  const ajudantes = f >= 5 ? ["naomi", "malik"] : f >= 4 ? ["naomi"] : [];
  return (
    <div className={cn("relative overflow-hidden", className)} style={{ aspectRatio: "420 / 220" }} role={rotulo ? "img" : undefined} aria-label={rotulo} aria-hidden={rotulo ? undefined : true} data-negocio={`${base}-${f}`}>
      <svg viewBox="0 0 420 220" className="absolute inset-0 h-full w-full" aria-hidden>
        <rect width="420" height="170" fill={PAREDE[base][0]} /><rect width="420" height="170" fill={PAREDE[base][1]} opacity={0.25 + luz * 0.75} /><rect y="170" width="420" height="50" fill={PISO[base][0]} /><rect y="170" width="420" height="50" fill={PISO[base][1]} opacity={0.2 + luz * 0.8} /><path d="M0 170h420" stroke={T} strokeOpacity=".35" strokeWidth="3" />
        {f < 3 && <g fill="none" stroke={T} strokeOpacity=".28" strokeWidth="1.500"><path d="M150 0q4 12-3 20t5 18M330 0q-6 10 2 18t-5 16" /></g>}
        {[150, 290].map((x) => <g key={x}><path d={`M${x} 0v12`} stroke={T} strokeWidth="2" /><path d={`M${x - 11} 20q11-16 22 0Z`} fill={T} />{f > 1 && <path d={`M${x - 9} 21h18l26 149h-70Z`} fill="#fff3c4" opacity={0.05 + luz * 0.13} />}<circle cx={x} cy="21" r="3.500" fill={f > 1 ? "#ffe08a" : "#8b8b80"} /></g>)}
        <Lugar base={base} bom={bom} />
        {/* estratégia: o quadro */}
        {n("capa") > 0 && <g data-equipamento="capa"><rect x="130" y="44" width="62" height="42" rx="2" fill="#fff" stroke={T} strokeWidth="2.500" /><path d="M137 78l12-10 9 5 12-15 13-6" stroke="#2f8f6b" strokeWidth="3" fill="none" strokeLinecap="round" strokeLinejoin="round" />{n("capa") > 1 && <path d="M137 52h16M137 57h11" stroke="#93a0ad" strokeWidth="2" />}{n("capa") > 2 && <path d="m181 37 3 6 6 1-4.500 4.500 1 6.500-5.500-3-5.500 3 1-6.500L172 44l6-1Z" fill="#ffc857" stroke={T} />}</g>}
        {/* preço: o painel de margem */}
        {n("bussola") > 0 && <g data-equipamento="bussola"><rect x="204" y="48" width="44" height="34" rx="3" fill={T} /><text x="226" y="62" textAnchor="middle" fontSize="11" fontWeight="700" fill="#7ee0a8">R$</text>{Array.from({ length: n("bussola") }, (_, i) => <rect key={i} x={211 + i * 11} y={76 - i * 3} width="8" height={3 + i * 3} fill={LJ} />)}</g>}
        {/* anúncios: fundo, luz e câmera */}
        {n("lanterna") > 0 && <g data-equipamento="lanterna"><path d="M262 96h44v62q0 8 8 12h-60q8-4 8-12Z" fill="#fff" stroke="#b9c2cb" strokeWidth="1.500" /><Caixa x={274} y={164} w={20} />{n("lanterna") > 1 && <g><path d="M316 170l6-44 7 44" stroke={T} strokeWidth="2.500" fill="none" /><path d="m306 108 24-8 4 24-25 2Z" fill="#fff6d6" stroke={T} strokeWidth="2" /></g>}{n("lanterna") > 2 && <g><path d="M251 178l-5-28-6 28" stroke={T} strokeWidth="2.500" fill="none" /><rect x="236" y="137" width="20" height="13" rx="2" fill={T} /><circle cx="247" cy="143.500" r="4" fill="#8fd0ff" /></g>}</g>}
        {/* envio: estante ou bancada com pacote pronto */}
        {n("botas") > 0 && <g data-equipamento="botas">{n("botas") > 1 && <><path d="M346 60v110M406 60v110" stroke="#56616d" strokeWidth="4" />{(n("botas") > 2 ? [86, 114, 142] : [100, 136]).map((y) => <g key={y}><rect x="343" y={y} width="66" height="4" fill="#56616d" />{[0, 1, 2].map((i) => <Caixa key={i} x={349 + i * 18} y={y} w={16} />)}</g>)}</>}<rect x="340" y="158" width="72" height="6" rx="2" fill="#8c6242" /><path d="M346 164v22M406 164v22" stroke="#6d4a30" strokeWidth="4" /><Caixa x={352} y={158} w={22} /><Caixa x={380} y={158} w={18} /></g>}
        {/* gestão: mesa e computador; atendimento: fone e balões */}
        {(n("armadura") > 0 || n("escudo") > 0) && <g><rect x="126" y="140" width="76" height="6" rx="2" fill="#8c6242" /><path d="M132 146v36M196 146v36" stroke="#6d4a30" strokeWidth="4" /></g>}
        {n("armadura") > 0 && <g data-equipamento="armadura"><rect x="134" y="116" width="32" height="20" rx="2" fill={T} /><rect x="136.500" y="118.500" width="27" height="15" fill="#d7eefa" /><path d="M140 129l5-4 4 2 8-6" stroke={LJ} strokeWidth="2" fill="none" /><path d="M150 136v4" stroke={T} strokeWidth="4" />{n("armadura") > 1 && <path d="M137 146h26v20h-26ZM137 156h26" fill="#aab4bf" stroke={T} strokeWidth="1.500" />}{n("armadura") > 2 && <g><rect x="134" y="92" width="26" height="18" fill="#fff" stroke="#c98a1c" strokeWidth="2.500" /><path d="M139 99h16M139 103h10" stroke="#93a0ad" strokeWidth="1.500" /></g>}</g>}
        {n("escudo") > 0 && <g data-equipamento="escudo"><path d="M176 136v-7a8 8 0 0 1 16 0v7" fill="none" stroke={T} strokeWidth="2.500" /><rect x="173" y="130" width="6" height="9" rx="2" fill={LJ} /><rect x="189" y="130" width="6" height="9" rx="2" fill={LJ} />{n("escudo") > 1 && <path d="M172 98h26q3 0 3 3v10q0 3-3 3h-14l-6 5v-5h-6q-3 0-3-3v-10q0-3 3-3Z" fill="#fff" stroke={T} strokeWidth="1.500" />}{n("escudo") > 2 && <path d="m178 106 3 3.500 7-7" stroke="#2f8f6b" strokeWidth="2.500" fill="none" />}</g>}
        {/* a bagunça some a cada fase */}
        {f < 4 && <g data-bagunca><Caixa x={300} y={208} w={30} g={f === 1 ? 12 : 0} />{f < 3 && <><Caixa x={328} y={206} w={24} g={-16} /><Caixa x={306} y={186} w={22} g={9} /><path d="m120 196 16-4 4 8-17 4ZM262 200l14 3-3 8-14-4Z" fill="#fff" stroke="#b9c2cb" /></>}{f < 2 && <><Caixa x={352} y={212} w={32} g={6} /><Caixa x={360} y={190} w={26} g={-11} /><Caixa x={388} y={210} w={22} g={20} /><Caixa x={268} y={188} w={20} g={-22} /><path d="m152 206 15 2-2 8-15-2ZM96 202l13-5 4 8-13 5ZM226 184l12 5-4 7-12-5Z" fill="#fff" stroke="#b9c2cb" /><path d="M30 206q14-12 26-2t24-3" stroke={T} strokeWidth="2" fill="none" /></>}</g>}
        {f >= 5 && <g><path d="M8 196q0-18 8-26 8 8 8 26ZM2 186q8 0 14 12M30 186q-8 0-14 12" fill="#2f8f6b" stroke="#1f664b" /><path d="M7 196h18l-3 16H10Z" fill={LJ} /></g>}
      </svg>
      {ajudantes.filter((a) => a !== avatar).map((a, i) => <div key={a} className="absolute" style={{ left: i ? "8%" : "70%", bottom: "5%", height: "47%", aspectRatio: "120 / 150" }}><Heroi avatar={a} forma={2 - i} className="h-full w-full" /></div>)}
      <div className="absolute" style={{ left: "46%", bottom: "1%", height: "58%", aspectRatio: "120 / 150" }}><Heroi avatar={avatar} forma={f} className="h-full w-full" /></div>
    </div>
  );
}
