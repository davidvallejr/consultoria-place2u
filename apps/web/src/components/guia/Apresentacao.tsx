/**
 * A explicação do painel em vídeo: David do Valle, sem fundo, ao lado da tela que ele explica, com a fala escrita embaixo.
 * É uma das duas formas de ver o guia do cliente; a outra é o passo a passo na própria tela (Passeio.tsx). Só existe na casa,
 * porque quem aparece é o fundador da Place2u (a mesma regra de jogo/Guia.tsx). No primeiro acesso do cliente ela é a tela
 * inteira (`abertura`): começa sozinha e, no fim, dá lugar ao painel.
 *
 * O vídeo de cada cena traz a imagem na metade de cima e a máscara na de baixo. Um canvas junta as duas a cada quadro: é por
 * isso que ele aparece recortado, e não dentro de um retângulo. As cenas e os cortes das falas moram em lib/guia-video.ts.
 */
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Pause, Play, SkipBack, SkipForward, X } from "lucide-react";
import { cn } from "@/lib/cn";
import { CENAS_GUIA, DURACAO_GUIA, type TelaGuia } from "@/lib/guia-video";

export const mmss = (s: number) => { s = Math.max(0, Math.round(s)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; };
export const DURACAO_TEXTO = `${Math.floor(DURACAO_GUIA / 60)} min ${Math.round(DURACAO_GUIA % 60)} s`;
/** o quadro do vídeo tem 672 por 752 e ocupa 97% da altura do palco; ele fica a 45% (ou 55%) da largura do quadro */
const PROP = 672 / 752, ALT = 0.97;

/** as duas telas que não são captura, desenhadas em 800 por 600 como as outras: a abertura e a conversa no WhatsApp */
const Cartaz = () => (
  <div className="grid h-[600px] w-[800px] content-center gap-[26px] bg-white px-16 py-14 text-[#1d1d1f]">
    <p className="text-[42px] font-bold leading-[1.12] tracking-tight">O painel em quatro partes</p>
    <ol className="grid gap-5">
      {[["Entrada", "Quem é você e como é o seu negócio"], ["Conta pronta", "O acesso que libera a agenda"], ["Encontros", "Dois por mês, uma hora cada"], ["Trilha", "As tarefas que organizam a empresa"]].map(([nome, oque], n) => (
        <li key={nome} className="grid h-[58px] grid-cols-[auto_1fr] items-center gap-x-5">
          <span className="row-span-2 grid h-[58px] w-[58px] place-items-center rounded-full bg-[var(--escola,#ff6f21)] text-2xl font-bold text-white">{n + 1}</span>
          <b className="text-[26px] leading-[1.15]">{nome}</b><span className="text-[19px] leading-[1.2] text-[#6e6e73]">{oque}</span>
        </li>
      ))}
    </ol>
  </div>
);
const balao = "absolute overflow-hidden rounded-[14px] px-[18px] py-3.5 shadow-sm";
const Zap = () => (
  <div className="relative h-[600px] w-[800px] bg-[#efeae2] text-[21px] leading-[1.4] text-[#111b21]">
    <p className="absolute inset-x-0 top-0 flex h-[68px] items-center gap-2.5 bg-[#0b6156] px-7 text-[22px] font-bold text-white">Place2u <span className="text-base font-normal opacity-85">conta comercial</span></p>
    <p className={cn(balao, "left-8 top-[92px] h-[150px] w-[540px] bg-white")}>Clara, falta pouco para o seu primeiro encontro. Ainda está pendente:<br />• Acesso da equipe à conta<br />Leva poucos minutos: o link do seu painel</p>
    <p className={cn(balao, "right-8 top-[270px] h-14 w-[330px] bg-[#d9fdd3]")}>Como eu dou esse acesso?</p>
    <p className={cn(balao, "left-8 top-[350px] h-[124px] w-[540px] bg-white")}>É por convite, sem senha. No Mercado Livre: Minha conta, Colaboradores, Convidar colaborador. Depois toque em Já fiz no painel.</p>
    <p className="absolute bottom-[22px] left-8 text-[15px] text-[#54656f]">Exemplo de conversa</p>
  </div>
);
const conteudo = (t: TelaGuia) => (t.tipo === "img" ? <img src={t.src} alt={t.alt} width={800} height={600} className="block h-[600px] w-[800px] max-w-none" /> : t.tipo === "zap" ? <Zap /> : <Cartaz />);

export function Apresentacao({ onFechar, onPassos, abertura = false }: {
  onFechar: () => void;
  /** troca para o passo a passo na tela; sem ele, o atalho não aparece */
  onPassos?: () => void;
  /** primeira tela do cliente: só o vídeo, que começa sozinho e, quando a última parte termina, fecha (o painel aparece) */
  abertura?: boolean;
}) {
  const [i, setI] = useState(0), [k, setK] = useState(0), [tocando, setTocando] = useState(false), [t, setT] = useState(0), [dim, setDim] = useState({ w: 960, h: 540 });
  const [semRecorte, setSemRecorte] = useState(false), [aviso, setAviso] = useState("");
  const caixa = useRef<HTMLDivElement>(null), palco = useRef<HTMLDivElement>(null), video = useRef<HTMLVideoElement>(null), quadro = useRef<HTMLCanvasElement>(null), botao = useRef<HTMLButtonElement>(null);
  // parado, a cena mostra um quadro de capa (ele já no lugar) e o relógio marca zero
  const naCapa = useRef(true), viva = useRef({ i, k, tocando }); viva.current = { i, k, tocando };
  const cena = CENAS_GUIA[i]!, v = cena.video, ultima = i === CENAS_GUIA.length - 1;

  // o navegador só deixa tocar depois de um toque; se recusar, o botão volta para Tocar
  const tocar = () => { const el = video.current; if (!el) return; setAviso(""); if (naCapa.current) { naCapa.current = false; el.currentTime = 0; } el.play().then(() => setTocando(true)).catch(() => setTocando(false)); };
  const pausar = () => { video.current?.pause(); setTocando(false); };
  const ir = (n: number) => { if (n >= 0 && n < CENAS_GUIA.length && n !== viva.current.i) setI(n); };

  // trocou de cena: se estava tocando, continua; parado, vai para a capa. O navegador só aceita o salto depois de baixar aquele
  // trecho, então tenta de novo a cada avanço do carregamento, até tocar
  useEffect(() => {
    const el = video.current, c = quadro.current; if (!el) return;
    setK(0); setT(0); c?.getContext("2d")?.clearRect(0, 0, c.width, c.height);
    naCapa.current = !viva.current.tocando;
    if (viva.current.tocando) { el.play().catch(() => setTocando(false)); return; }
    const capa = () => { if (naCapa.current && Math.abs(el.currentTime - v.capa) > 0.05) el.currentTime = v.capa; };
    const quando = ["loadedmetadata", "progress", "canplaythrough"];
    quando.forEach((e) => el.addEventListener(e, capa)); capa();
    return () => quando.forEach((e) => el.removeEventListener(e, capa));
  }, [i]); // eslint-disable-line react-hooks/exhaustive-deps

  // na abertura ele tenta começar sozinho. Sem um toque antes, o navegador recusa: volta a capa, com o botão Tocar em foco
  useEffect(() => {
    const el = video.current; if (!abertura || !el) return;
    naCapa.current = false; el.currentTime = 0;
    el.play().then(() => setTocando(true)).catch(() => { if (viva.current.i === 0 && !viva.current.tocando) { naCapa.current = true; el.currentTime = v.capa; } });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // a cada quadro novo do vídeo: a máscara vira a transparência da imagem, e a fala da vez acompanha o relógio
  useEffect(() => {
    const el = video.current, c = quadro.current; if (!el || !c) return;
    const x = c.getContext("2d")!, aux = document.createElement("canvas"), g = aux.getContext("2d", { willReadFrequently: true })!;
    let vivo = true, recorta = true, ultimo = "";
    const passo = () => {
      if (!vivo) return;
      const cortes = CENAS_GUIA[viva.current.i]!.video.cortes, fr = naCapa.current ? 0 : el.currentTime / (el.duration || 1), n = cortes.findIndex((f) => fr < f), fala = n < 0 ? cortes.length - 1 : n;
      if (fala !== viva.current.k) setK(fala);
      const chave = `${el.currentSrc}|${el.currentTime}`;
      if (recorta && el.videoWidth && el.readyState >= 2 && chave !== ultimo) {
        const W = el.videoWidth, H = el.videoHeight >> 1;
        if (aux.width !== W || aux.height !== 2 * H) { aux.width = W; aux.height = 2 * H; c.width = W; c.height = H; }
        try {
          g.drawImage(el, 0, 0);
          const cor = g.getImageData(0, 0, W, H), m = g.getImageData(0, H, W, H).data, d = cor.data;
          for (let p = 3; p < d.length; p += 4) d[p] = m[p - 3]!;
          d.fill(0, 0, W * 8); // as duas linhas de cima pegam um resto da emenda entre as metades
          x.putImageData(cor, 0, 0); ultimo = chave;
        } catch { recorta = false; setSemRecorte(true); } // o navegador não deixou ler os quadros: o vídeo aparece com o fundo
      }
      requestAnimationFrame(passo);
    };
    requestAnimationFrame(passo);
    return () => { vivo = false; };
  }, []);

  useEffect(() => {
    const el = palco.current; if (!el) return;
    const medir = () => setDim({ w: el.clientWidth, h: el.clientHeight });
    medir(); const o = new ResizeObserver(medir); o.observe(el); return () => o.disconnect();
  }, []);
  // janela por cima do painel: trava a rolagem de trás e começa com o foco no botão de tocar
  useEffect(() => {
    const rolagem = document.documentElement.style.overflow;
    document.documentElement.style.overflow = "hidden"; botao.current?.focus({ preventScroll: true });
    return () => { document.documentElement.style.overflow = rolagem; };
  }, []);
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      if (e.key === "Escape") { e.stopPropagation(); onFechar(); }
      if (e.key === "Tab") { const bs = [...(caixa.current?.querySelectorAll<HTMLElement>("button:not(:disabled)") ?? [])], n = bs.indexOf(document.activeElement as HTMLElement); e.preventDefault(); bs[(n + (e.shiftKey ? -1 : 1) + bs.length) % bs.length]?.focus(); }
      if (e.key === "ArrowRight") ir(viva.current.i + 1);
      if (e.key === "ArrowLeft") ir(viva.current.i - 1);
    };
    addEventListener("keydown", tecla); return () => removeEventListener("keydown", tecla);
  }, [onFechar]);

  const fala = cena.falas[k] ?? cena.falas[0]!, tela = cena.telas[fala.tela]!, foco = fala.foco ? tela.focos?.[fala.foco] : undefined;
  // a tela é desenhada em 800 por 600 e encolhida para caber; parte pequena ganha um leve zoom
  const z = foco && foco[2] * foco[3] < 800 * 600 * 0.2 ? 1.28 : 1, direita = v.lado === "dir";
  const largTela = Math.min(dim.w * 0.56, dim.h * 0.78 * (4 / 3)), xTela = direita ? dim.w * 0.03 : dim.w * 0.97 - largTela;
  // ele do lado oposto ao da tela: o ponto em que fica no quadro (45% ou 55%) vai para 21% ou 79% do palco
  const altV = dim.h * ALT, largV = altV * PROP, xV = Math.round(direita ? dim.w * 0.79 - largV * 0.55 : dim.w * 0.21 - largV * 0.45), dur = v.dur;
  const redondo = "grid h-11 w-11 shrink-0 place-items-center rounded-full";

  return createPortal(
    // na abertura o fundo é fechado (nada do painel aparece) e tocar fora não fecha: só o Pular ou o fim do vídeo
    <div className={cn("fixed inset-0 z-[95] flex items-center justify-center p-2 sm:p-6 print:hidden", abertura ? "bg-canvas" : "bg-black/70 backdrop-blur-sm")} role="dialog" aria-modal="true" aria-labelledby="apresentacao-titulo" data-apresentacao onClick={(e) => { if (!abertura && e.target === e.currentTarget) onFechar(); }}>
      <div ref={caixa} className="flex max-h-full w-full max-w-5xl flex-col overflow-hidden rounded-3xl bg-surface text-ink shadow-2xl">
        <div className="flex flex-wrap items-center gap-x-3 pl-5 pr-3 pt-3 sm:pl-6">
          <h2 id="apresentacao-titulo" className="min-w-0 text-lg font-semibold leading-tight">David do Valle explica o painel</h2>
          <span className="hidden whitespace-nowrap text-sm text-ink-muted sm:inline">{DURACAO_TEXTO}</span>
          {abertura ? <button type="button" onClick={onFechar} className="ml-auto min-h-11 rounded-full px-4 text-sm font-medium text-ink-muted hover:bg-canvas hover:text-ink">Pular</button>
            : <button type="button" aria-label="Fechar" onClick={onFechar} className={cn(redondo, "ml-auto text-ink-muted hover:bg-canvas hover:text-ink")}><X className="h-5 w-5" /></button>}
          {abertura && <p className="w-full pr-2 text-sm text-ink-muted">Quando o vídeo terminar, o seu painel abre sozinho.</p>}
        </div>
        <div className="min-h-0 overflow-y-auto overscroll-contain px-3 pb-4 sm:px-6 sm:pb-5">
          {/* o palco é sempre claro, também no tema escuro: de camiseta preta, ele sumiria num fundo preto */}
          <div ref={palco} className="relative mt-2 aspect-[4/3] overflow-hidden rounded-2xl bg-gradient-to-b from-[#f3f4f7] to-[#e9ebf0] sm:aspect-video">
            <div aria-hidden className="absolute inset-x-0 bottom-0 top-[86%] bg-gradient-to-b from-[#d8dbe2] to-[#e8eaef]"><span className="absolute inset-x-[22%] top-0 h-[3px] rounded-full bg-[var(--escola,#ff6f21)]" /></div>
            <div className="absolute top-[5%] overflow-hidden rounded-xl bg-white shadow-[0_0_0_1px_rgb(0_0_0/.08),0_26px_50px_-26px_rgb(0_0_0/.4)] transition-[left] duration-700 motion-reduce:transition-none" style={{ width: largTela, height: largTela * 0.75, left: xTela }}>
              <div className="h-[600px] w-[800px] origin-top-left" style={{ transform: `scale(${largTela / 800})` }}>
                <div className="relative h-[600px] w-[800px] transition-transform duration-500 motion-reduce:transition-none" style={{ transform: `scale(${z})`, transformOrigin: foco ? `${foco[0] + foco[2] / 2}px ${foco[1] + foco[3] / 2}px` : "400px 300px" }}>
                  {conteudo(tela)}
                  <div aria-hidden className="pointer-events-none absolute rounded-xl border-4 border-[var(--escola,#ff6f21)] transition-all duration-300 motion-reduce:transition-none" style={foco ? { left: foco[0], top: foco[1], width: foco[2], height: foco[3], opacity: 1, boxShadow: "0 0 0 2000px rgb(29 29 31 / .34)" } : { left: 0, top: 0, width: 800, height: 600, opacity: 0 }} />
                </div>
              </div>
            </div>
            <canvas ref={quadro} width={672} height={752} role="img" aria-label="David do Valle explicando esta parte do painel" hidden={semRecorte} className="pointer-events-none absolute left-0 top-0 z-[3] max-w-none drop-shadow-[0_10px_18px_rgb(0_0_0/.18)]" style={{ width: largV, height: altV, transform: `translate(${xV}px, ${Math.round(dim.h - altV)}px)` }} />
            <video ref={video} src={v.src} playsInline preload="auto" aria-hidden={!semRecorte} tabIndex={-1}
              className={semRecorte ? "absolute bottom-0 z-[3] max-w-none rounded-xl object-cover object-top" : "pointer-events-none absolute left-0 top-0 h-0.5 w-0.5 opacity-0"} style={semRecorte ? { height: altV, width: largV, left: xV } : undefined}
              onTimeUpdate={(e) => setT(naCapa.current ? 0 : e.currentTarget.currentTime)}
              onEnded={() => { if (viva.current.i < CENAS_GUIA.length - 1) setI(viva.current.i + 1); else { setTocando(false); if (abertura) onFechar(); } }}
              onError={() => { setTocando(false); setAviso(`Não consegui abrir o vídeo desta parte. Tente a próxima ou ${abertura ? "toque em Pular para ir ao painel" : "veja o passo a passo na tela"}.`); }} />
            <p className="absolute left-1/2 top-2.5 z-[4] -translate-x-1/2 whitespace-nowrap rounded-full bg-white/85 px-3 py-1 text-[13px] font-semibold text-[#6e6e73]">Parte {i + 1} de {CENAS_GUIA.length} · {cena.titulo}</p>
          </div>

          <p className="mt-3 min-h-[4.2em] text-lg font-semibold leading-snug sm:text-xl">{cena.falas.map((f, n) => <span key={n} className={cn("transition-colors", n === k ? "text-ink" : "text-ink-soft")}>{f.t} </span>)}</p>
          {aviso && <p role="status" className="mt-1 text-sm text-ink-muted">{aviso}</p>}

          <div className="mt-2 flex flex-wrap items-center gap-2 sm:gap-3">
            <button type="button" aria-label="Parte anterior" disabled={i === 0} onClick={() => ir(i - 1)} className={cn(redondo, "btn-leve bg-canvas disabled:opacity-40")}><SkipBack className="h-[18px] w-[18px]" /></button>
            <button ref={botao} type="button" onClick={() => (tocando ? pausar() : tocar())} className="btn-escuro inline-flex min-h-11 min-w-[128px] items-center justify-center gap-2 rounded-full bg-ink px-6 text-sm font-semibold text-canvas">
              {tocando ? <Pause className="h-[18px] w-[18px]" /> : <Play className="h-[18px] w-[18px]" />}{tocando ? "Pausar" : "Tocar"}
            </button>
            <button type="button" aria-label="Próxima parte" disabled={ultima} onClick={() => ir(i + 1)} className={cn(redondo, "btn-leve bg-canvas disabled:opacity-40")}><SkipForward className="h-[18px] w-[18px]" /></button>
            <div aria-hidden className="h-1.5 min-w-[96px] flex-1 overflow-hidden rounded-full bg-line"><div className="h-full bg-[var(--escola,#ff6f21)]" style={{ width: `${Math.min(100, (100 * t) / dur)}%` }} /></div>
            <span className="min-w-[84px] text-sm tabular-nums text-ink-muted">{mmss(t)} / {mmss(dur)}</span>
          </div>
          <ol aria-label="Partes" className="mt-3 flex flex-wrap gap-2">
            {CENAS_GUIA.map((c, n) => <li key={c.id}><button type="button" aria-current={n === i} onClick={() => ir(n)} className={cn("chip min-h-10 !px-3 !py-1.5", n === i && "chip-on")}><span className="tabular-nums opacity-70">{n + 1}</span>{c.titulo}</button></li>)}
          </ol>
          {onPassos && <button type="button" onClick={onPassos} className="mt-3 min-h-11 text-sm font-medium text-ink-muted underline underline-offset-4 hover:text-ink">Prefiro o passo a passo na tela</button>}
        </div>
      </div>
    </div>, document.querySelector(".area-cliente") ?? document.body); // dentro da área do cliente para herdar a letra e as cores dela
}
