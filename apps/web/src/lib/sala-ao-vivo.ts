/**
 * Estado compartilhado da sala ao vivo (só no navegador do consultor): a sala P2P registra as mídias e as falas do cliente;
 * o copiloto lê daqui os SINAIS NÃO VERBAIS agregados (números) a cada leitura. Nada de imagem ou áudio sai do navegador.
 *
 * Voz (Web Audio): a cada 100 ms, volume (RMS) e tom (autocorrelação) de cada lado → quem fala quanto, maior monólogo,
 * interrupções, silêncios longos, energia e a tendência dela, variação do tom (monótono × expressivo).
 * Rosto (MediaPipe, em LeituraExpressao): amostras de sorriso, testa franzida, olhar fora, piscadas, lábios pressionados e a
 * inclinação da cabeça (acenos = "sim", balanços = "não").
 */
import type { reuniao } from "@place2u/domain";

type Quem = "consultor" | "cliente";
interface AmostraVoz { t: number; falando: boolean; rms: number; tom: number | null }
export interface AmostraRosto { t: number; presente: boolean; sorriso: number; tensao: number; fora: boolean; piscando: boolean; labios: number; pitch: number; yaw: number }
const JANELA_MS = 120_000;

const vozes: Record<Quem, AmostraVoz[]> = { consultor: [], cliente: [] };
const rosto: AmostraRosto[] = [];
const momentos: { t: number; sinal: string; trecho: string }[] = [];
let ultimoTrecho = "";
let recente = "";
const falasCliente: ((nome: string, texto: string) => void)[] = [];

export const salaAoVivo = {
  /** o copiloto mantém aqui o fim da transcrição, para marcar "o que se falava" quando um sinal muda */
  trecho(t: string) { ultimoTrecho = t.slice(-160); recente = t.slice(-8000); },
  /** os últimos minutos da conversa (para a IA sugerir itens do plano ao vivo) */
  recente: () => recente,
  marcarMomento(sinal: string) { const agora = Date.now(); if (momentos.some((m) => m.sinal === sinal && agora - m.t < 30_000)) return; momentos.push({ t: agora, sinal, trecho: ultimoTrecho }); if (momentos.length > 20) momentos.shift(); },
  rosto(a: AmostraRosto) { rosto.push(a); podar(rosto); },
  ouvirFalaCliente(fn: (nome: string, texto: string) => void) { falasCliente.push(fn); return () => { const i = falasCliente.indexOf(fn); if (i >= 0) falasCliente.splice(i, 1); }; },
  falaCliente(nome: string, texto: string) { for (const f of falasCliente) f(nome, texto); },
  temSinais: () => vozes.consultor.length + vozes.cliente.length + rosto.length > 20,
  agregar,
};
function podar(l: { t: number }[]) { const corte = Date.now() - JANELA_MS; while (l.length && l[0].t < corte) l.shift(); }

/** Mede a voz de uma faixa (local = consultor, remota = cliente). Devolve a função que para. */
export function medirVoz(stream: MediaStream, quem: Quem): () => void {
  const faixa = stream.getAudioTracks()[0]; if (!faixa) return () => {};
  const ctx = new AudioContext();
  const src = ctx.createMediaStreamSource(new MediaStream([faixa]));
  const an = ctx.createAnalyser(); an.fftSize = 2048; src.connect(an);
  const buf = new Float32Array(an.fftSize);
  let piso = 0.008;
  const id = setInterval(() => {
    an.getFloatTimeDomainData(buf);
    let s = 0; for (let i = 0; i < buf.length; i++) s += buf[i] * buf[i];
    const rms = Math.sqrt(s / buf.length);
    piso = Math.min(Math.max(0.003, piso * 0.995 + (rms < piso * 2 ? rms * 0.005 : 0)), 0.05); // piso de ruído se adapta devagar
    const falando = faixa.enabled && rms > Math.max(0.012, piso * 3);
    vozes[quem].push({ t: Date.now(), falando, rms, tom: falando ? tomHz(buf, ctx.sampleRate) : null });
    podar(vozes[quem]);
  }, 100);
  return () => { clearInterval(id); void ctx.close(); };
}
/** tom fundamental por autocorrelação (70–400 Hz, faixa da voz falada) */
function tomHz(b: Float32Array, sr: number): number | null {
  const min = Math.floor(sr / 400), max = Math.floor(sr / 70);
  let melhor = 0, lag = -1;
  for (let l = min; l <= max; l++) { let c = 0; for (let i = 0; i + l < b.length; i += 2) c += b[i] * b[i + l]; if (c > melhor) { melhor = c; lag = l; } }
  return lag > 0 && melhor > 0.01 ? sr / lag : null;
}

function faseVoz(a: AmostraVoz[]): reuniao.FaseVoz | undefined {
  if (a.length < 50) return undefined;
  const falas = a.filter((x) => x.falando);
  let maior = 0, ini = -1, ultimo = -1;
  for (const x of a) { if (x.falando) { if (ini < 0 || x.t - ultimo > 700) ini = x.t; ultimo = x.t; maior = Math.max(maior, x.t - ini); } }
  const media = (l: number[]) => (l.length ? l.reduce((s, v) => s + v, 0) / l.length : 0);
  const meio = a[0].t + (a[a.length - 1].t - a[0].t) * (2 / 3);
  const eAntes = media(falas.filter((x) => x.t < meio).map((x) => x.rms)), eDepois = media(falas.filter((x) => x.t >= meio).map((x) => x.rms));
  const tons = falas.map((x) => x.tom).filter((x): x is number => x != null), mt = media(tons);
  const dp = Math.sqrt(media(tons.map((t) => (t - mt) ** 2)));
  return { fala_pct: Math.round((100 * falas.length) / a.length), maior_monologo_s: Math.round(maior / 1000), energia: +Math.min(1, media(falas.map((x) => x.rms)) * 10).toFixed(2),
    energia_tendencia: eAntes > 0 && eDepois > 0 ? +((eDepois - eAntes) / eAntes).toFixed(2) : 0, tom_variacao: mt ? +(dp / mt).toFixed(2) : 0.3 };
}

/** O pacote de números que vai junto com a transcrição a cada leitura. */
function agregar(): reuniao.NaoVerbal | null {
  podar(vozes.consultor); podar(vozes.cliente); podar(rosto);
  const consultor = faseVoz(vozes.consultor), cliente = faseVoz(vozes.cliente);
  // interrupções: um lado começa a falar enquanto o outro fala há 0,5 s+ · silêncios: os dois calados 4 s+
  let interrupcoes = 0, silencios = 0;
  if (consultor && cliente) {
    const porT = new Map<number, { c?: boolean; k?: boolean }>();
    for (const x of vozes.consultor) porT.set(Math.round(x.t / 100), { ...porT.get(Math.round(x.t / 100)), c: x.falando });
    for (const x of vozes.cliente) porT.set(Math.round(x.t / 100), { ...porT.get(Math.round(x.t / 100)), k: x.falando });
    let cRun = 0, kRun = 0, calado = 0, pc = false, pk = false;
    for (const [, v] of [...porT].sort((a, b) => a[0] - b[0])) {
      const c = !!v.c, k = !!v.k;
      if ((c && !pc && kRun >= 5) || (k && !pk && cRun >= 5)) interrupcoes++;
      cRun = c ? cRun + 1 : 0; kRun = k ? kRun + 1 : 0; pc = c; pk = k;
      calado = !c && !k ? calado + 1 : (calado >= 40 ? (silencios++, 0) : 0);
    }
  }
  let r: reuniao.NaoVerbal["rosto"];
  if (rosto.length >= 20) {
    const n = rosto.length, pres = rosto.filter((x) => x.presente), np = pres.length || 1;
    const pct = (f: (x: AmostraRosto) => boolean) => Math.round((100 * pres.filter(f).length) / np);
    let piscadas = 0; for (let i = 1; i < pres.length; i++) if (pres[i].piscando && !pres[i - 1].piscando) piscadas++;
    const minutos = Math.max(0.25, (rosto[n - 1].t - rosto[0].t) / 60_000);
    r = { presente_pct: Math.round((100 * pres.length) / n), sorriso_pct: pct((x) => x.sorriso > 0.45), tensao_pct: pct((x) => x.tensao > 0.45), fora_pct: pct((x) => x.fora),
      acenos: oscilacoes(pres.map((x) => x.pitch)), negacoes: oscilacoes(pres.map((x) => x.yaw)), piscadas_min: Math.round(piscadas / minutos), labios_pct: pct((x) => x.labios > 0.4) };
  }
  if (!consultor && !cliente && !r) return null;
  const corte = Date.now() - JANELA_MS;
  return { janela_s: JANELA_MS / 1000, consultor, cliente, interrupcoes, silencios_longos: silencios, rosto: r,
    momentos: momentos.filter((m) => m.t >= corte && m.trecho.trim()).slice(-4).map((m) => ({ sinal: m.sinal, trecho: m.trecho.trim() })) };
}
/** conta movimentos de vai-e-volta da cabeça (≥ 7° e volta em até ~1,5 s): acenos no pitch, "não" no yaw */
function oscilacoes(angulos: number[]): number {
  let n = 0;
  for (let i = 0; i + 10 < angulos.length; i++) {
    const base = angulos[i], jan = angulos.slice(i + 1, i + 11);
    const pico = jan.reduce((m, v) => (Math.abs(v - base) > Math.abs(m - base) ? v : m), base);
    const ip = jan.indexOf(pico);
    if (Math.abs(pico - base) >= 7 && jan.slice(ip + 1).some((v) => Math.abs(v - base) < 3)) { n++; i += 10; }
  }
  return n;
}
