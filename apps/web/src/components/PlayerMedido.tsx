/**
 * Player medido (vídeo ou áudio enviado, YouTube, Vimeo). Uma máscara cobre o vídeo (o áudio não tem controle nativo na tela): dá para dar play, pausar, acelerar até 1,5x
 * e ir a qualquer ponto já visto pela barra; pular o que falta, não. Quem chegou ao fim já viu tudo, então anda livre. A cada 10 s (e ao pausar/sair) manda os trechos realmente
 * assistidos; o servidor confere contra o relógio e só deixa concluir com 85%.
 *  ponytail: Loom, Drive, Panda e Bunny abrem sem medição (sem API de player aqui); Panda/Bunny têm API — ligar quando usarem.
 */
import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Headphones, Maximize, Pause, Play } from "lucide-react";
import { video as V } from "@place2u/domain";
import { api } from "@/lib/api";
import { cn } from "@/lib/cn";

export interface Medir { base: string; fonte: "tarefa" | "aula"; ref_id: string }
interface Estado { bloco_id: string; trechos: V.Trecho[]; assistido_s: number; duracao_s: number; posicao_s: number; percentual: number; concluido: boolean }
interface Ctl { tempo(): number; duracao(): number; tocando(): boolean; play(): void; pause(): void; ir(t: number): void; vel(r: number): void; fim(): void }

// ── carregadores das APIs de player (uma vez por página)
const scripts: Record<string, Promise<void>> = {};
const carregar = (src: string, pronto?: (ok: () => void) => void) => (scripts[src] ??= new Promise<void>((ok, erro) => {
  const s = document.createElement("script"); s.src = src; s.async = true; s.onerror = () => erro(new Error(`não carregou ${src}`));
  if (pronto) pronto(ok); else s.onload = () => ok();
  document.head.appendChild(s);
}));
const ytPronto = () => carregar("https://www.youtube.com/iframe_api", (ok) => { const w = window as any; const ant = w.onYouTubeIframeAPIReady; w.onYouTubeIframeAPIReady = () => { ant?.(); ok(); }; });
const vimeoPronto = () => carregar("https://player.vimeo.com/api/player.js");

async function montar(fonte: V.FonteVideo, alvo: HTMLDivElement, inicio: number, onFim: () => void): Promise<Ctl> {
  if (fonte.tipo === "arquivo") {
    const v = document.createElement(fonte.audio ? "audio" : "video");
    Object.assign(v, { src: fonte.url, preload: "auto", playsInline: true, disablePictureInPicture: true }); v.setAttribute("controlsList", "nodownload noplaybackrate");
    v.className = fonte.audio ? "hidden" : "h-full w-full bg-black"; v.oncontextmenu = (e) => e.preventDefault(); v.onended = onFim; alvo.appendChild(v);
    await new Promise<void>((ok, erro) => { if (v.readyState >= 1) ok(); else { v.onloadedmetadata = () => ok(); v.onerror = () => erro(new Error(`Não foi possível carregar este ${fonte.audio ? "áudio" : "vídeo"}.`)); } });
    if (inicio) v.currentTime = inicio;
    return { tempo: () => v.currentTime, duracao: () => (Number.isFinite(v.duration) ? v.duration : 0), tocando: () => !v.paused && !v.ended, play: () => void v.play().catch(() => undefined), pause: () => v.pause(), ir: (t) => { v.currentTime = t; }, vel: (r) => { v.playbackRate = r; }, fim: () => { v.pause(); v.remove(); } };
  }
  const div = document.createElement("div"); div.className = "h-full w-full"; alvo.appendChild(div);
  if (fonte.tipo === "youtube") {
    await ytPronto();
    const YT = (window as any).YT;
    const p: any = await new Promise((ok) => { const x = new YT.Player(div, { videoId: fonte.id, width: "100%", height: "100%", playerVars: { controls: 0, disablekb: 1, rel: 0, fs: 0, modestbranding: 1, playsinline: 1, iv_load_policy: 3, start: Math.floor(inicio) }, events: { onReady: () => ok(x), onStateChange: (e: any) => { if (e.data === 0) onFim(); } } }); });
    return { tempo: () => p.getCurrentTime?.() ?? 0, duracao: () => p.getDuration?.() ?? 0, tocando: () => p.getPlayerState?.() === 1, play: () => p.playVideo(), pause: () => p.pauseVideo(), ir: (t) => p.seekTo(t, true), vel: (r) => p.setPlaybackRate(r), fim: () => p.destroy() };
  }
  await vimeoPronto();
  const p = new (window as any).Vimeo.Player(div, { id: Number(fonte.id), controls: false, keyboard: false, playsinline: true, responsive: true, dnt: true });
  const st = { t: inicio, d: 0, tocando: false };
  p.on("timeupdate", (e: { seconds: number; duration: number }) => { st.t = e.seconds; st.d = e.duration; });
  p.on("play", () => { st.tocando = true; }); p.on("pause", () => { st.tocando = false; }); p.on("ended", () => { st.tocando = false; onFim(); });
  await p.ready(); st.d = await p.getDuration().catch(() => 0); if (inicio) await p.setCurrentTime(inicio).catch(() => undefined);
  return { tempo: () => st.t, duracao: () => st.d, tocando: () => st.tocando, play: () => void p.play().catch(() => undefined), pause: () => void p.pause(), ir: (t) => { st.t = t; void p.setCurrentTime(t); }, vel: (r) => void p.setPlaybackRate(r).catch(() => toast.error("Este vídeo do Vimeo não deixa mudar a velocidade.")), fim: () => void p.destroy() };
}

export function PlayerMedido({ bloco, medir }: { bloco: { id: string; url: string; tipo: string; legenda?: string | null; capa?: string | null }; medir: Medir }) {
  const fonte = V.fonteDoVideo(bloco.url, bloco.tipo)!;
  const audio = fonte.tipo === "arquivo" && !!fonte.audio, nome = audio ? "áudio" : "vídeo";
  const qc = useQueryClient();
  const chave = ["video", medir.base, medir.fonte, medir.ref_id];
  const estados = useQuery({ queryKey: chave, queryFn: () => api.get<{ items: Estado[] }>(`${medir.base}/video?fonte=${medir.fonte}&ref_id=${medir.ref_id}`), staleTime: Infinity });
  const salvo = estados.data?.items.find((x) => x.bloco_id === bloco.id);
  const [aberto, setAberto] = useState(false);
  const [ui, setUi] = useState({ t: 0, d: 0, tocando: false, vel: 1 as number, pct: 0, concluido: false });
  const alvo = useRef<HTMLDivElement>(null), caixa = useRef<HTMLDivElement>(null);
  const ctl = useRef<Ctl | null>(null);
  const r = useRef({ ultimo: 0, alcance: 0, pendentes: [] as V.Trecho[], vel: 1, concluido: false });

  useEffect(() => { if (salvo) { r.current.concluido = salvo.concluido; setUi((u) => ({ ...u, pct: salvo.percentual, concluido: salvo.concluido, d: salvo.duracao_s || u.d })); r.current.alcance = Math.max(r.current.alcance, V.alcance(salvo.trechos)); } }, [salvo]);

  async function bater(final = false) {
    const c = ctl.current; if (!c) return;
    const trechos = V.juntar(r.current.pendentes); r.current.pendentes = [];
    const corpo = { fonte: medir.fonte, ref_id: medir.ref_id, bloco_id: bloco.id, duracao: c.duracao(), posicao: c.tempo(), velocidade: r.current.vel, trechos };
    if (final) { void fetch(`${medir.base}/video`, { method: "POST", keepalive: true, credentials: "include", headers: { "content-type": "application/json", "x-requested-with": "place2u" }, body: JSON.stringify(corpo) }).catch(() => undefined); return; }
    try {
      const e = await api.post<Estado>(`${medir.base}/video`, corpo);
      if (e.concluido && !r.current.concluido) toast.success(audio ? "Áudio concluído: você ouviu mais de 85%." : "Vídeo concluído: você assistiu mais de 85%.");
      r.current.concluido = e.concluido;
      setUi((u) => ({ ...u, pct: e.percentual, concluido: e.concluido }));
      qc.setQueryData<{ items: Estado[] }>(chave, (o) => ({ items: [...(o?.items ?? []).filter((x) => x.bloco_id !== bloco.id), e] }));
    } catch { r.current.pendentes.unshift(...trechos); } // sem rede: tenta de novo no próximo batimento
  }

  // monta o player depois do clique (capa → player) e liga o relógio que mede e trava o avanço
  useEffect(() => {
    if (!aberto || !alvo.current) return;
    let vivo = true, avisou = 0;
    const inicio = salvo && salvo.posicao_s > 5 && salvo.posicao_s < (salvo.duracao_s || Infinity) - 5 ? Math.min(salvo.posicao_s, V.alcance(salvo.trechos)) : 0;
    void montar(fonte, alvo.current, inicio, () => void bater()).then((c) => {
      if (!vivo) { c.fim(); return; }
      ctl.current = c; r.current.ultimo = inicio; c.play(); void bater();
      if (inicio) toast(`Continuando de ${V.mmss(inicio)}.`);
    }).catch((e) => toast.error((e as Error).message));
    const tic = setInterval(() => {
      const c = ctl.current; if (!c) return;
      const t = c.tempo(), d = c.duracao(), tocando = c.tocando(), x = r.current;
      if (t > x.alcance + 2 && t - x.ultimo > 2) { // pulou para a frente (teclado, mídia, extensão): volta
        c.ir(x.ultimo);
        if (Date.now() - avisou > 4000) { avisou = Date.now(); toast.error(`Não dá para pular o ${nome}: ele conta só o que foi ${audio ? "ouvido" : "assistido"}.`); }
        return;
      }
      if (tocando && t > x.ultimo && t - x.ultimo <= 2.5) { x.pendentes.push([x.ultimo, t]); x.alcance = Math.max(x.alcance, t); }
      x.ultimo = t;
      setUi((u) => ({ ...u, t, d: d || u.d, tocando }));
    }, 500);
    const beat = setInterval(() => { if (r.current.pendentes.length) void bater(); }, 10_000);
    const sair = () => bater(true);
    window.addEventListener("pagehide", sair);
    return () => { vivo = false; clearInterval(tic); clearInterval(beat); window.removeEventListener("pagehide", sair); if (r.current.pendentes.length) void bater(true); ctl.current?.fim(); ctl.current = null; };
  }, [aberto]); // eslint-disable-line react-hooks/exhaustive-deps

  function alternar() { const c = ctl.current; if (!c) return; if (c.tocando()) { c.pause(); void bater(); } else c.play(); }
  function velocidade(v: number) { ctl.current?.vel(v); r.current.vel = v; setUi((u) => ({ ...u, vel: v })); }
  /** vai a um ponto do que já foi assistido; além disso, para no limite */
  function irPara(t: number) {
    const c = ctl.current; if (!c) return;
    const limite = r.current.alcance, alvoT = Math.max(0, Math.min(t, limite));
    if (t > limite + 2) toast(`Você pode voltar e rever até ${V.mmss(limite)}. O resto libera conforme ${audio ? "ouvir" : "assistir"}.`);
    c.ir(alvoT); r.current.ultimo = alvoT; setUi((u) => ({ ...u, t: alvoT }));
  }
  const pctVisto = ui.d ? Math.min(100, (100 * r.current.alcance) / ui.d) : 0;

  const hv = audio ? "hover:bg-canvas" : "hover:bg-white/10";
  const barra = (
    <div role="slider" tabIndex={0} aria-label={`Posição do ${nome}`} aria-valuemin={0} aria-valuemax={Math.round(r.current.alcance)} aria-valuenow={Math.round(ui.t)} aria-valuetext={`${V.mmss(ui.t)} de ${V.mmss(ui.d)}`}
      title={`Clique para voltar a um trecho que já ${audio ? "ouviu" : "assistiu"}`} data-barra
      onClick={(e) => { e.stopPropagation(); const c = e.currentTarget.getBoundingClientRect(); if (ui.d) irPara(((e.clientX - c.left) / c.width) * ui.d); }}
      onKeyDown={(e) => { if (e.key === "ArrowLeft" || e.key === "ArrowRight") { e.preventDefault(); irPara(Math.min(r.current.alcance, ui.t + (e.key === "ArrowLeft" ? -10 : 10))); } }}
      className="group/barra -my-2 cursor-pointer py-3">
      <div className={cn("relative h-1.5 w-full rounded-full transition-[height] group-hover/barra:h-2.5", audio ? "bg-line" : "bg-white/20")}>
        <div className={cn("absolute inset-y-0 left-0 rounded-full", audio ? "bg-ink-soft/40" : "bg-white/45")} style={{ width: `${pctVisto}%` }} />
        <div className="absolute inset-y-0 left-0 rounded-full bg-brand-500" style={{ width: `${ui.d ? Math.min(100, (100 * ui.t) / ui.d) : 0}%` }} />
      </div>
    </div>
  );
  const controles = (
    <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs">
      {!audio && <button type="button" onClick={alternar} aria-label={ui.tocando ? "Pausar" : "Tocar"} className={cn("rounded p-1", hv)}>{ui.tocando ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}</button>}
      <button type="button" onClick={() => irPara((ctl.current?.tempo() ?? 0) - 10)} className={cn("rounded px-1.5 py-0.5", hv)} title="Voltar 10 segundos">↺ 10s</button>
      <span className="tabular-nums">{V.mmss(ui.t)} / {ui.d ? V.mmss(ui.d) : "--:--"}</span>
      <span className="ml-auto flex gap-0.5">{V.VELOCIDADES.map((v) => <button key={v} type="button" onClick={() => velocidade(v)} className={cn("rounded px-1.5 py-0.5", ui.vel === v ? (audio ? "bg-brand-700 text-white" : "bg-white text-black") : hv)}>{v}x</button>)}</span>
      {!audio && <button type="button" aria-label="Tela cheia" onClick={() => (document.fullscreenElement ? document.exitFullscreen() : caixa.current?.requestFullscreen())} className={cn("rounded p-1", hv)}><Maximize className="h-4 w-4" /></button>}
    </div>
  );
  const rodape = (
    <span className={cn("shrink-0 font-semibold", ui.concluido ? "text-emerald-400" : "text-ink-soft")}>{ui.concluido ? `✓ ${audio ? "ouvido" : "assistido"} ${ui.pct}%` : `${audio ? "ouvido" : "assistido"} ${ui.pct}% · conclui com 85%`}</span>
  );

  // áudio: compacto, sem a caixa 16:9; o <audio> fica escondido e só estes botões o controlam
  if (audio) return (
    <div className="flex items-start gap-3 rounded-xl border border-line bg-surface px-3 py-2.5 select-none">
      <div ref={alvo} className="hidden" />
      <button type="button" onClick={() => (aberto ? alternar() : setAberto(true))} aria-label={ui.tocando ? "Pausar" : "Tocar"} className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-brand-700 text-white shadow-pop">{ui.tocando ? <Pause className="h-5 w-5" /> : <Play className="ml-0.5 h-5 w-5" />}</button>
      <div className="min-w-0 flex-1">
        <p className="mb-1.5 flex items-center gap-2 text-sm"><Headphones className="h-3.5 w-3.5 shrink-0 text-ink-soft" /><span className="min-w-0 flex-1 truncate font-semibold">{bloco.legenda || "Áudio"}</span><span className="text-[11px]">{rodape}</span></p>
        {barra}
        <div className="text-ink-muted">{controles}</div>
      </div>
    </div>
  );

  return (
    <div className="overflow-hidden rounded-xl border border-line bg-black">
      <div ref={caixa} className="relative aspect-video w-full select-none bg-black">
        {aberto ? <>
          <div ref={alvo} className="absolute inset-0 [&_iframe]:h-full [&_iframe]:w-full" />
          {/* a máscara: nada do player de baixo recebe clique (sem barra, sem atalhos, sem "abrir no YouTube") */}
          <div className="absolute inset-0 z-10 cursor-pointer" onClick={alternar} onContextMenu={(e) => e.preventDefault()} />
          {!ui.tocando && <span className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center"><span className="flex h-16 w-16 items-center justify-center rounded-full bg-brand-700/90 text-white shadow-pop"><Play className="ml-1 h-7 w-7" /></span></span>}
          <div className="absolute inset-x-0 bottom-0 z-20 bg-gradient-to-t from-black/85 to-transparent px-3 pb-2 pt-6 text-white">
            {barra}
            {controles}
          </div>
        </> : (
          <button type="button" onClick={() => setAberto(true)} className="group absolute inset-0 block w-full">
            {bloco.capa ? <img src={bloco.capa} alt={bloco.legenda ?? "capa do vídeo"} className="h-full w-full object-cover" /> : fonte.tipo === "youtube" ? <img src={`https://i.ytimg.com/vi/${fonte.id}/hqdefault.jpg`} alt="" className="h-full w-full object-cover opacity-80" /> : null}
            <span className="absolute inset-0 flex items-center justify-center bg-black/25 transition group-hover:bg-black/10"><span className="flex h-16 w-16 items-center justify-center rounded-full bg-brand-700 text-white shadow-pop"><Play className="ml-1 h-7 w-7" /></span></span>
          </button>
        )}
      </div>
      <div className="flex items-center gap-2 bg-surface px-3 py-1.5 text-[11px] text-ink-muted">
        <span className="min-w-0 flex-1 truncate">{bloco.legenda || "Vídeo"}</span>
        {rodape}
      </div>
    </div>
  );
}
