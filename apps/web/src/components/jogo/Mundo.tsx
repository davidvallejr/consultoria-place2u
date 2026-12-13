/**
 * O mundo do jogo: uma caminhada da noite para o dia. Cada missão é um lampião do caminho e acende quando é feita; cada
 * etapa termina num portão que só abre quando ela está completa. O cenário rola na horizontal e os lampiões são botões.
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Check, Lock } from "lucide-react";
import { cn } from "@/lib/cn";
import { Heroi } from "./Heroi";
import type { JogoC } from "./tipos";

const ALT = 340, PASSO = 96, MARGEM = 92;
const CEU = [["#0d1728", "#233a56"], ["#142647", "#3d5a80"], ["#2b3566", "#84709f"], ["#4b4a84", "#e79d88"], ["#6fa6cf", "#ffdca6"]];
const SERRA = [["#162539", "#0b1422"], ["#22385a", "#12213c"], ["#4a4576", "#242a52"], ["#8d6788", "#3d3561"], ["#8fb4c2", "#4c7288"]];
const chao = (x: number) => 252 + Math.sin(x / 150) * 13 + Math.sin(x / 61) * 4;
const linha = (larg: number, f: (x: number) => number) => { let d = `M0 ${f(0).toFixed(1)}`; for (let x = 24; x <= larg + 24; x += 24) d += `L${x} ${f(x).toFixed(1)}`; return d; };
const calmo = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

export function Mundo({ jogo, escolhida, onEscolher, guardar }: { jogo: JogoC; escolhida: string | null; onEscolher: (chave: string) => void; /** lembra onde o personagem estava, para andar até o lugar novo */ guardar?: string }) {
  const caixa = useRef<HTMLDivElement>(null);
  const mapa = useMemo(() => {
    let x = 0; const etapas = jogo.etapas.map((e, i) => ({ e, i })).filter(({ e }) => e.estado !== "anterior");
    const blocos = etapas.map(({ e, i }) => { const de = x, larg = Math.max(330, MARGEM * 2 + Math.max(0, e.missoes.length - 1) * PASSO + 40), folga = (larg - 40 - Math.max(0, e.missoes.length - 1) * PASSO) / 2;
      x += larg; return { e, i, de, ate: x, pontos: e.missoes.map((m, j) => ({ m, x: de + folga + j * PASSO })) }; });
    return { blocos, larg: x };
  }, [jogo.etapas]);
  const pontos = mapa.blocos.flatMap((b) => b.pontos), alvo = jogo.proxima ? pontos.find((p) => p.m.chave === jogo.proxima!.chave) : [...pontos].reverse().find((p) => p.m.estado === "feita");
  const destino = alvo ? alvo.x - 34 : 40;
  const antes = useMemo(() => { try { const v = guardar ? Number(localStorage.getItem(`${guardar}:x`)) : NaN; return v > 0 && v <= mapa.larg ? v : null; } catch { return null; } }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const [pos, setPos] = useState(antes ?? destino), [anda, setAnda] = useState(false);
  // abre já com o personagem na tela e só depois ele caminha até a próxima missão
  useLayoutEffect(() => { const c = caixa.current; if (c) c.scrollLeft = pos - c.clientWidth / 2; }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    try { if (guardar) localStorage.setItem(`${guardar}:x`, String(Math.round(destino))); } catch { /* sem storage: ele só não lembra */ }
    if (Math.abs(destino - pos) < 2) return;
    const t = setTimeout(() => { setAnda(!calmo()); setPos(destino); caixa.current?.scrollTo({ left: destino - caixa.current.clientWidth / 2, behavior: calmo() ? "auto" : "smooth" }); }, 450), f = setTimeout(() => setAnda(false), 2500);
    return () => { clearTimeout(t); clearTimeout(f); };
  }, [destino]); // eslint-disable-line react-hooks/exhaustive-deps
  const parada = (i: number) => { const b = mapa.blocos[i]!; return `${(((b.de + b.ate) / 2) / mapa.larg) * 100}%`; };
  const id = jogo.contrato_id.slice(0, 8);
  const grad = (nome: string, cores: string[][], k: 0 | 1) => <linearGradient id={`${nome}${k}-${id}`}>{mapa.blocos.map((b, i) => <stop key={b.e.id} offset={parada(i)} stopColor={cores[b.i]![k]} />)}</linearGradient>;
  return (
    <div ref={caixa} className="mundo" tabIndex={0} role="group" aria-label="O caminho, da primeira à última etapa. Role para o lado.">
      <div className="relative" style={{ width: mapa.larg, minWidth: "100%", height: ALT }}>
        <svg width={mapa.larg} height={ALT} className="absolute inset-0" aria-hidden>
          <defs>{grad("ceu", CEU, 0)}{grad("ceu", CEU, 1)}{grad("serra", SERRA, 0)}{grad("serra", SERRA, 1)}
            <linearGradient id={`v-${id}`} x2="0" y2="1"><stop offset=".15" stopColor="#000" /><stop offset=".85" stopColor="#fff" /></linearGradient><mask id={`m-${id}`}><rect width={mapa.larg} height={ALT} fill={`url(#v-${id})`} /></mask></defs>
          <rect width={mapa.larg} height={ALT} fill={`url(#ceu0-${id})`} /><rect width={mapa.larg} height={ALT} fill={`url(#ceu1-${id})`} mask={`url(#m-${id})`} />
          {Array.from({ length: Math.round(mapa.larg / 46) }, (_, i) => { const x = (i * 46 + ((i * 37) % 31)), b = mapa.blocos.find((y) => x < y.ate); return b && b.i < 3 ? <circle key={i} cx={x} cy={18 + ((i * 53) % 120)} r={i % 4 ? 1 : 1.7} fill="#fff" opacity={b.i === 2 ? 0.3 : 0.65} /> : null; })}
          <path d={`${linha(mapa.larg, (x) => 172 + Math.sin(x / 118) * 30 + Math.sin(x / 47) * 11)}V${ALT}H0Z`} fill={`url(#serra0-${id})`} opacity=".75" />
          <path d={`${linha(mapa.larg, (x) => 212 + Math.sin(x / 83 + 2) * 18 + Math.sin(x / 29) * 5)}V${ALT}H0Z`} fill={`url(#serra1-${id})`} opacity=".7" />
          <path d={`${linha(mapa.larg, chao)}V${ALT}H0Z`} fill="#0a121d" /><path d={linha(mapa.larg, chao)} fill="none" stroke="#fff" strokeOpacity=".14" strokeWidth="2" />
          {/* lampiões */}
          {pontos.map(({ m, x }) => { const y = chao(x), acesa = m.estado === "feita", vez = m.chave === jogo.proxima?.chave; return (
            <g key={m.chave} transform={`translate(${x} ${y})`}>
              {(acesa || vez) && <circle cy="-62" r={acesa ? 40 : 26} fill="#ffc857" opacity={acesa ? 0.2 : 0.14} className={vez ? "lampiao-vez" : undefined} />}
              <path d="M0 2V-44M-7 2H7" stroke="#0a121d" strokeWidth="5" strokeLinecap="round" />
              <path d="M-11 -46H11L8 -76H-8Z" fill={acesa ? "#ffc857" : vez ? "#7d6a3f" : "#1b2838"} stroke="#0a121d" strokeWidth="3.500" strokeLinejoin="round" /><path d="M-11 -77H11L0 -87Z" fill="#0a121d" />
            </g>); })}
          {/* portões entre as etapas */}
          {mapa.blocos.slice(0, -1).map((b, i) => { const aberto = mapa.blocos[i + 1]!.e.estado !== "trancada", x = b.ate - 18, y = chao(x); return (
            <g key={b.e.id} transform={`translate(${x} ${y})`}><path d="M-25 4V-76Q-25 -112 0 -112T25 -76V4" fill={aberto ? "#ffc857" : "#0a121d"} fillOpacity={aberto ? 0.16 : 0.75} stroke="#0a121d" strokeWidth="9" />
              {!aberto && <path d="M-12 0V-92M0 0V-104M12 0V-92M-24 -54H24" stroke="#4a5d73" strokeWidth="3.500" />}</g>); })}
          {/* o que ainda não abriu fica na neblina */}
          {mapa.blocos.filter((b) => b.e.estado === "trancada").map((b) => <rect key={b.e.id} x={b.de} width={b.ate - b.de} height={ALT} fill="#0a121d" opacity=".42" />)}
        </svg>
        {mapa.blocos.map((b) => (
          <div key={b.e.id} className="absolute top-4 flex items-center gap-2 rounded-full bg-[#0a121d]/75 px-3.5 py-1.5 text-sm font-semibold text-white" style={{ left: b.de + 20 }}>
            {b.e.estado === "trancada" ? <Lock className="h-3.5 w-3.5" aria-hidden /> : b.e.estado === "vencida" ? <Check className="h-4 w-4 text-[#ffc857]" aria-hidden /> : null}{b.e.nome}
            <span className="font-normal text-white/75">{b.e.estado === "trancada" ? "trancada" : b.e.estado === "vencida" ? "vencida" : `${b.e.feitas} de ${b.e.total}`}</span>
          </div>
        ))}
        {pontos.map(({ m, x }) => (
          <button key={m.chave} type="button" aria-pressed={escolhida === m.chave} onClick={() => onEscolher(m.chave)} title={m.titulo}
            aria-label={`${m.titulo}: ${m.estado === "feita" ? "concluída" : m.estado === "trancada" ? "trancada" : m.atrasada ? "atrasada" : m.estado === "aberta" ? "em andamento" : "pronta para começar"}`}
            className={cn("absolute grid h-[92px] w-[68px] place-items-start justify-center rounded-2xl", escolhida === m.chave && "bg-white/10 ring-2 ring-white/80")} style={{ left: x - 34, top: chao(x) - 92 }}>
            <span className={cn("mt-[22px] grid h-6 w-6 place-items-center", m.estado === "feita" ? "text-[#4a3306]" : "text-white")}>{m.estado === "feita" ? <Check className="h-4 w-4" strokeWidth={3} /> : m.estado === "trancada" ? <Lock className="h-3.5 w-3.5 opacity-80" /> : m.atrasada ? <span className="h-2.5 w-2.5 rounded-full bg-[#ff7d6b]" /> : null}</span>
          </button>
        ))}
        <div className="heroi-lugar" style={{ transform: `translate(${pos - 42}px, ${chao(pos) - 100}px)` }}><Heroi avatar={jogo.avatar} forma={jogo.forma} pecas={jogo.pecas} andando={anda} className="h-[105px] w-[84px]" /></div>
      </div>
    </div>
  );
}
