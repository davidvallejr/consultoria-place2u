/**
 * "Jarvis": a leitura da reunião como uma rede neural viva (canvas). Substitui a transcrição na tela — o texto continua
 * sendo captado e alimentando o termômetro/pilares/IA, mas o que se vê é a IA absorvendo e conectando:
 *  - cada frase nova (pulso++) dispara partículas das bordas que são absorvidas pelo núcleo;
 *  - o núcleo pulsa na cor do termômetro, com anéis de HUD girando;
 *  - os conceitos lidos (pilares, gatilhos, objeções, sinais) viram nós em órbita, ligados ao núcleo por sinapses com impulsos;
 *  - uma malha de neurônios ao fundo se reconecta o tempo todo.
 * Leve: um canvas, ~60 nós, sem bibliotecas. Respeita "reduzir movimento" (menos partículas, giro lento).
 */
import { useEffect, useRef } from "react";

export interface Conceito { t: string; tom: "bom" | "ruim" | "neutro" }
interface Props { pulso: number; conceitos: Conceito[]; nota: number | null; ouvindo: boolean; pensando: boolean; altura?: number }

const CIANO = [34, 211, 238];
const TOM: Record<Conceito["tom"], number[]> = { bom: [52, 211, 153], ruim: [251, 113, 133], neutro: [125, 211, 252] };
const corNota = (n: number | null) => (n == null ? CIANO : n >= 60 ? [52, 211, 153] : n >= 40 ? [251, 191, 36] : [251, 113, 133]);
const rgba = (c: number[], a: number) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;

interface No { x: number; y: number; vx: number; vy: number; r: number; brilho: number }
interface Particula { x: number; y: number; sx: number; sy: number; t: number; vel: number; curva: number }
interface Impulso { de: number; t: number; vel: number; conceito: boolean }

export function Jarvis({ pulso, conceitos, nota, ouvindo, pensando, altura = 230 }: Props) {
  const ref = useRef<HTMLCanvasElement>(null);
  const estado = useRef({ particulas: [] as Particula[], impulsos: [] as Impulso[], flash: 0, absorvidos: 0, conceitos, nota, ouvindo, pensando });
  estado.current.conceitos = conceitos; estado.current.nota = nota; estado.current.ouvindo = ouvindo; estado.current.pensando = pensando;
  const ultimoPulso = useRef(pulso);

  // frase nova → um feixe de partículas vindo das bordas
  useEffect(() => {
    const novos = pulso - ultimoPulso.current; ultimoPulso.current = pulso;
    if (novos <= 0) return;
    const c = ref.current; if (!c) return;
    const w = c.clientWidth, h = c.clientHeight, calmo = matchMedia("(prefers-reduced-motion: reduce)").matches;
    for (let k = 0; k < Math.min(30, novos * (calmo ? 3 : 9)); k++) {
      const ang = Math.random() * Math.PI * 2, raio = Math.hypot(w, h) / 2;
      estado.current.particulas.push({ x: 0, y: 0, sx: w / 2 + Math.cos(ang) * raio, sy: h / 2 + Math.sin(ang) * raio, t: -Math.random() * 0.4, vel: 0.007 + Math.random() * 0.01, curva: (Math.random() - 0.5) * 1.4 });
    }
  }, [pulso]);

  useEffect(() => {
    const c = ref.current!; const ctx = c.getContext("2d")!;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    let w = 0, h = 0, raf = 0, giro = 0;
    const calmo = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const nos: No[] = [];
    const medir = () => { w = c.clientWidth; h = c.clientHeight; c.width = w * dpr; c.height = h * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0); };
    medir();
    const ro = new ResizeObserver(medir); ro.observe(c);
    for (let i = 0; i < 58; i++) nos.push({ x: Math.random() * w, y: Math.random() * h, vx: (Math.random() - 0.5) * 0.25, vy: (Math.random() - 0.5) * 0.25, r: 0.8 + Math.random() * 1.6, brilho: 0 });

    const quadro = () => {
      const s = estado.current, cx = w / 2, cy = h / 2, cor = corNota(s.nota);
      const vel = s.pensando ? 2.4 : s.ouvindo ? 1 : 0.35;
      giro += (calmo ? 0.002 : 0.006) * vel;
      ctx.clearRect(0, 0, w, h);
      // fundo: brilho radial
      const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, Math.max(w, h) * 0.7);
      g.addColorStop(0, rgba(cor, 0.16)); g.addColorStop(0.5, "rgba(8,12,24,.6)"); g.addColorStop(1, "rgba(3,5,12,1)");
      ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);

      // malha de neurônios
      for (const n of nos) {
        n.x += n.vx * vel; n.y += n.vy * vel;
        if (n.x < 0 || n.x > w) n.vx *= -1; if (n.y < 0 || n.y > h) n.vy *= -1;
        n.brilho = Math.max(0, n.brilho - 0.02);
      }
      ctx.lineWidth = 0.6;
      for (let i = 0; i < nos.length; i++) for (let j = i + 1; j < nos.length; j++) {
        const a = nos[i], b = nos[j], d = Math.hypot(a.x - b.x, a.y - b.y);
        if (d < 90) { ctx.strokeStyle = rgba(CIANO, (1 - d / 90) * (0.18 + Math.max(a.brilho, b.brilho) * 0.6)); ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); }
      }
      for (const n of nos) { ctx.fillStyle = rgba(CIANO, 0.35 + n.brilho * 0.65); ctx.beginPath(); ctx.arc(n.x, n.y, n.r + n.brilho * 2, 0, Math.PI * 2); ctx.fill(); }

      // conceitos em órbita, ligados ao núcleo
      const rx = Math.min(w * 0.38, 190), ry = Math.min(h * 0.36, 90);
      const pos = s.conceitos.slice(0, 9).map((k, i, l) => { const a = giro * 0.6 + (i / l.length) * Math.PI * 2; return { k, x: cx + Math.cos(a) * rx, y: cy + Math.sin(a) * ry }; });
      for (const p of pos) {
        const cc = TOM[p.k.tom];
        const lg = ctx.createLinearGradient(cx, cy, p.x, p.y); lg.addColorStop(0, rgba(cor, 0.55)); lg.addColorStop(1, rgba(cc, 0.55));
        ctx.strokeStyle = lg; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(cx, cy); ctx.quadraticCurveTo((cx + p.x) / 2, (cy + p.y) / 2 - 18, p.x, p.y); ctx.stroke();
        // vizinhos ligados entre si (a "teia")
      }
      ctx.lineWidth = 0.5;
      for (let i = 0; i < pos.length; i++) { const a = pos[i], b = pos[(i + 1) % pos.length]; if (pos.length > 2) { ctx.strokeStyle = rgba(CIANO, 0.22); ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); } }

      // impulsos pelas sinapses
      if (Math.random() < (s.pensando ? 0.35 : s.ouvindo ? 0.12 : 0.03) && pos.length) s.impulsos.push({ de: Math.floor(Math.random() * pos.length), t: 0, vel: 0.02 + Math.random() * 0.02, conceito: true });
      s.impulsos = s.impulsos.filter((im) => {
        const p = pos[im.de]; if (!p) return false;
        im.t += im.vel * vel;
        const t = im.t, mx = (cx + p.x) / 2, my = (cy + p.y) / 2 - 18;
        const x = (1 - t) ** 2 * p.x + 2 * (1 - t) * t * mx + t * t * cx, y = (1 - t) ** 2 * p.y + 2 * (1 - t) * t * my + t * t * cy;
        ctx.fillStyle = rgba(TOM[p.k.tom], 0.95); ctx.shadowColor = rgba(TOM[p.k.tom], 1); ctx.shadowBlur = 10;
        ctx.beginPath(); ctx.arc(x, y, 2.2, 0, Math.PI * 2); ctx.fill(); ctx.shadowBlur = 0;
        return t < 1;
      });

      // partículas absorvidas (fala nova)
      s.particulas = s.particulas.filter((p) => {
        p.t += p.vel * (calmo ? 0.6 : 1.4);
        if (p.t < 0) return true;
        const e = 1 - (1 - Math.min(1, p.t)) ** 3, ox = -(p.sy - cy) * p.curva * 0.25 * (1 - e), oy = (p.sx - cx) * p.curva * 0.25 * (1 - e);
        p.x = p.sx + (cx - p.sx) * e + ox; p.y = p.sy + (cy - p.sy) * e + oy;
        ctx.strokeStyle = rgba(CIANO, 0.5 * (1 - e) + 0.2); ctx.lineWidth = 1.2;
        ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x + (p.sx - cx) * 0.03, p.y + (p.sy - cy) * 0.03); ctx.stroke();
        ctx.fillStyle = "rgba(220,250,255,.95)"; ctx.beginPath(); ctx.arc(p.x, p.y, 1.6, 0, Math.PI * 2); ctx.fill();
        if (p.t >= 1) { s.flash = Math.min(1, s.flash + 0.12); s.absorvidos++; const n = nos[Math.floor(Math.random() * nos.length)]; n.brilho = 1; return false; }
        return true;
      });

      // núcleo + anéis de HUD
      s.flash = Math.max(0, s.flash - 0.015);
      const bat = 1 + Math.sin(performance.now() / (s.pensando ? 180 : 520)) * 0.06 + s.flash * 0.25;
      const R = Math.min(w, h) * 0.12 * bat;
      const ng = ctx.createRadialGradient(cx, cy, 0, cx, cy, R * 2.4);
      ng.addColorStop(0, "rgba(255,255,255,.95)"); ng.addColorStop(0.18, rgba(cor, 0.95)); ng.addColorStop(0.5, rgba(cor, 0.25)); ng.addColorStop(1, rgba(cor, 0));
      ctx.fillStyle = ng; ctx.beginPath(); ctx.arc(cx, cy, R * 2.4, 0, Math.PI * 2); ctx.fill();
      const anel = (r: number, ini: number, arco: number, larg: number, a: number) => { ctx.strokeStyle = rgba(cor, a); ctx.lineWidth = larg; ctx.beginPath(); ctx.arc(cx, cy, r, ini, ini + arco); ctx.stroke(); };
      anel(R * 1.55, giro * 3, Math.PI * 1.3, 1.5, 0.8); anel(R * 1.55, giro * 3 + Math.PI * 1.45, Math.PI * 0.35, 1.5, 0.8);
      anel(R * 1.9, -giro * 2, Math.PI * 0.5, 3, 0.5); anel(R * 1.9, -giro * 2 + Math.PI, Math.PI * 0.5, 3, 0.5);
      for (let i = 0; i < 48; i++) { const a = (i / 48) * Math.PI * 2 + giro, r1 = R * 2.25, r2 = r1 + (i % 4 === 0 ? 6 : 3); ctx.strokeStyle = rgba(cor, i % 4 === 0 ? 0.6 : 0.25); ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1); ctx.lineTo(cx + Math.cos(a) * r2, cy + Math.sin(a) * r2); ctx.stroke(); }

      // rótulos dos conceitos
      ctx.font = "600 10.5px ui-sans-serif, system-ui"; ctx.textBaseline = "middle";
      for (const p of pos) {
        const cc = TOM[p.k.tom], txt = p.k.t.length > 22 ? p.k.t.slice(0, 21) + "…" : p.k.t, tw = ctx.measureText(txt).width;
        ctx.fillStyle = "rgba(5,8,18,.82)"; ctx.strokeStyle = rgba(cc, 0.7); ctx.lineWidth = 1;
        const bx = Math.max(4, Math.min(w - tw - 16, p.x - tw / 2 - 6)), by = p.y - 9;
        ctx.beginPath(); ctx.roundRect(bx, by, tw + 12, 18, 9); ctx.fill(); ctx.stroke();
        ctx.fillStyle = rgba(cc, 1); ctx.fillText(txt, bx + 6, p.y);
      }
      // HUD de texto
      ctx.font = "600 9.5px ui-monospace, SFMono-Regular, monospace"; ctx.fillStyle = rgba(CIANO, 0.75);
      ctx.fillText(s.pensando ? "◉ CONECTANDO OS PONTOS…" : s.ouvindo ? "◉ ABSORVENDO A CONVERSA" : "○ EM ESPERA", 10, 14);
      ctx.textAlign = "right"; ctx.fillText(`${s.absorvidos.toString().padStart(4, "0")} SINAPSES · ${s.conceitos.length} CONEXÕES`, w - 10, 14); ctx.textAlign = "left";
      if (s.nota != null) { ctx.font = "800 15px ui-sans-serif, system-ui"; ctx.textAlign = "center"; ctx.fillStyle = "#04111a"; ctx.fillText(String(s.nota), cx, cy + 1); ctx.textAlign = "left"; }

      raf = requestAnimationFrame(quadro);
    };
    raf = requestAnimationFrame(quadro);
    return () => { cancelAnimationFrame(raf); ro.disconnect(); };
  }, []);

  return <canvas ref={ref} className="block w-full rounded-2xl ring-1 ring-cyan-400/20" style={{ height: altura, background: "#03050c" }} aria-label="Leitura ao vivo da reunião" />;
}
