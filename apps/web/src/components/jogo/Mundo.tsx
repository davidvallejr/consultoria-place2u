/**
 * O mundo do jogo: a rua do negócio, do amanhecer ao dia cheio. Cada tarefa é uma encomenda no caminho e cada etapa termina na
 * fachada do próximo endereço, que só levanta a porta quando ela está completa. O cenário rola na horizontal e as caixas são botões.
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Check, Lock } from "lucide-react";
import { cn } from "@/lib/cn";
import { Heroi } from "./Heroi";
import type { JogoC } from "./tipos";

const ALT = 340, PASSO = 96, MARGEM = 92;
const CEU = [["#7f93b8", "#f3c3a4"], ["#86a5cb", "#f8d3ae"], ["#8dbbdc", "#fbe2bf"], ["#84c1e4", "#eef1dd"], ["#6fbbe8", "#e2f3f7"]];
const SERRA = [["#8796b0", "#6f7d98"], ["#8fa3bb", "#7489a6"], ["#93afc4", "#7b98b3"], ["#97bccb", "#7da5ba"], ["#9cc8cf", "#82b3c0"]];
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
  // abre já com o personagem na tela e só depois ele caminha até a próxima tarefa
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
          <path d={`${linha(mapa.larg, (x) => 172 + Math.sin(x / 118) * 30 + Math.sin(x / 47) * 11)}V${ALT}H0Z`} fill={`url(#serra0-${id})`} opacity=".75" />
          <path d={`M0 ${ALT}${Array.from({ length: Math.ceil(mapa.larg / 46) + 1 }, (_, k) => `V${236 - ((k * 37) % 5) * 13 - (k / (mapa.larg / 46)) * 34}H${k * 46 + 46}`).join("")}V${ALT}Z`} fill={`url(#serra1-${id})`} opacity=".7" />
          <path d={`${linha(mapa.larg, chao)}V${ALT}H0Z`} fill="#5d6470" /><path d={linha(mapa.larg, chao)} fill="none" stroke="#c3c9d1" strokeWidth="9" /><path d={linha(mapa.larg, (x) => chao(x) + 44)} fill="none" stroke="#f4d58a" strokeWidth="4" strokeDasharray="26 22" />
          {/* cada tarefa é uma encomenda: fechada, da vez ou entregue */}
          {pontos.map(({ m, x }) => { const y = chao(x), acesa = m.estado === "feita", vez = m.chave === jogo.proxima?.chave; return (
            <g key={m.chave} transform={`translate(${x} ${y})`}>
              {(acesa || vez) && <circle cy="-62" r={acesa ? 40 : 26} fill="#fff" opacity={acesa ? 0.28 : 0.5} className={vez ? "lampiao-vez" : undefined} />}
              <path d="M-17 -79H17V-45H-17Z" fill={acesa ? "#2f8f6b" : vez ? "#d99a55" : m.estado === "trancada" ? "#75808f" : "#b98a5c"} stroke="#1d2733" strokeWidth="3" strokeLinejoin="round" /><path d="M-17 -79H17V-73H-17Z" fill="#fff" opacity=".22" />{!acesa && <path d="M-4 -79H4V-72H-4Z" fill={vez ? "#ffe3a6" : "#dfe4ea"} opacity={vez ? 1 : 0.7} />}
            </g>); })}
          {/* no fim de cada etapa, a fachada do próximo endereço: porta baixada até resolver */}
          {mapa.blocos.slice(0, -1).map((b, i) => { const aberto = mapa.blocos[i + 1]!.e.estado !== "trancada", x = b.ate - 18, y = chao(x); return (
            <g key={b.e.id} transform={`translate(${x} ${y})`}><path d={`M-36 6V${-92 - i * 16}H36V6Z`} fill={aberto ? "#f6e9d8" : "#8a93a0"} stroke="#1d2733" strokeWidth="3" />
              {Array.from({ length: i + 1 }, (_, l) => [-24, -6, 12].map((wx) => <rect key={`${l}${wx}`} x={wx} y={-86 - l * 16} width="12" height="9" fill={aberto ? "#ffc857" : "#5f6976"} />))}
              <path d="M-40 -68H40L36 -54H-36Z" fill={aberto ? "var(--escola,#ff6f21)" : "#6b7582"} stroke="#1d2733" strokeWidth="2" /><rect x="-22" y="-50" width="44" height="54" fill={aberto ? "#ffe9b0" : "#a3abb6"} stroke="#1d2733" strokeWidth="2" />
              {!aberto && <path d="M-22 -40H22M-22 -30H22M-22 -20H22M-22 -10H22" stroke="#6b7582" strokeWidth="2" />}</g>); })}
          {/* o que ainda não abriu fica na neblina da manhã */}
          {mapa.blocos.filter((b) => b.e.estado === "trancada").map((b) => <rect key={b.e.id} x={b.de} width={b.ate - b.de} height={ALT} fill="#e6ebf1" opacity=".38" />)}
        </svg>
        {mapa.blocos.map((b) => (
          <div key={b.e.id} className="absolute top-4 flex items-center gap-2 rounded-full bg-[#092933]/85 px-3.5 py-1.5 text-sm font-semibold text-white" style={{ left: b.de + 20 }}>
            {b.e.estado === "trancada" ? <Lock className="h-3.5 w-3.5" aria-hidden /> : b.e.estado === "vencida" ? <Check className="h-4 w-4 text-[#ffc857]" aria-hidden /> : null}{b.e.nome}
            <span className="font-normal text-white/75">{b.e.estado === "trancada" ? "trancada" : b.e.estado === "vencida" ? "concluída" : `${b.e.feitas} de ${b.e.total}`}</span>
          </div>
        ))}
        {pontos.map(({ m, x }) => (
          <button key={m.chave} type="button" aria-pressed={escolhida === m.chave} onClick={() => onEscolher(m.chave)} title={m.titulo}
            aria-label={`${m.titulo}: ${m.estado === "feita" ? "concluída" : m.estado === "trancada" ? "trancada" : m.atrasada ? "atrasada" : m.estado === "aberta" ? "em andamento" : "pronta para começar"}`}
            className={cn("absolute grid h-[92px] w-[68px] place-items-start justify-center rounded-2xl", escolhida === m.chave && "bg-white/25 ring-2 ring-[#1d2733]")} style={{ left: x - 34, top: chao(x) - 92 }}>
            <span className={"mt-[22px] grid h-6 w-6 place-items-center text-white"}>{m.estado === "feita" ? <Check className="h-4 w-4" strokeWidth={3} /> : m.estado === "trancada" ? <Lock className="h-3.5 w-3.5 opacity-80" /> : m.atrasada ? <span className="h-2.5 w-2.5 rounded-full bg-[#ff7d6b]" /> : null}</span>
          </button>
        ))}
        <div className="heroi-lugar" style={{ transform: `translate(${pos - 42}px, ${chao(pos) - 100}px)` }}><Heroi avatar={jogo.avatar} forma={jogo.forma} andando={anda} className="h-[105px] w-[84px]" /></div>
      </div>
    </div>
  );
}
