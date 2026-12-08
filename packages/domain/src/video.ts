/**
 * Vídeo medido: o player manda "batimentos" com os trechos realmente assistidos; aqui ficam as regras puras —
 * juntar trechos, segundos únicos assistidos (rever o mesmo trecho não conta duas vezes), o limite anti-trapaça
 * (ninguém assiste mais rápido que 1,5x o tempo de relógio) e a regra de conclusão (85% do vídeo).
 */
export type Trecho = [number, number];
export const PCT_CONCLUIR = 0.85;
export const VELOCIDADES = [1, 1.2, 1.3, 1.5] as const;
export const VEL_MAX = 1.5;

/** ordena e junta trechos que se tocam (folga de 1 s entre batidas do player) */
export function juntar(ts: Trecho[], folga = 1): Trecho[] {
  const ok = ts.filter(([a, b]) => Number.isFinite(a) && Number.isFinite(b) && b > a).map(([a, b]) => [a, b] as Trecho).sort((x, y) => x[0] - y[0]);
  const out: Trecho[] = [];
  for (const t of ok) { const u = out[out.length - 1]; if (u && t[0] <= u[1] + folga) u[1] = Math.max(u[1], t[1]); else out.push([...t]); }
  return out;
}
export const cobertos = (ts: Trecho[]) => ts.reduce((s, [a, b]) => s + (b - a), 0);
/** até onde a pessoa já chegou assistindo: pode voltar e rever até aqui, nunca pular além */
export const alcance = (ts: Trecho[]) => ts.reduce((m, [, b]) => Math.max(m, b), 0);

/**
 * Aceita um batimento. Os trechos novos são cortados a [0, duração]; se somarem mais tempo assistido do que o relógio
 * permite desde o último batimento (× 1,5 + 5 s de folga), o batimento é recusado inteiro — barrinha arrastada ou request forjado.
 */
export function aceitarBatimento(anteriores: Trecho[], novos: Trecho[], o: { duracao: number; ultimoEm: number | null; agora: number }) {
  const d = Math.max(0, o.duracao || 0);
  const cortados = novos.map(([a, b]) => [Math.max(0, a), d ? Math.min(d, b) : b] as Trecho);
  const antes = juntar(anteriores), depois = juntar([...antes, ...cortados]);
  const ganho = cobertos(depois) - cobertos(antes);
  const permitido = o.ultimoEm == null ? 30 : ((o.agora - o.ultimoEm) / 1000) * VEL_MAX + 5;
  if (ganho > permitido) return { trechos: antes, assistido: cobertos(antes), recusado: true };
  return { trechos: depois, assistido: cobertos(depois), recusado: false };
}
export const percentual = (assistido: number, duracao: number) => (duracao > 0 ? Math.min(100, Math.round((100 * assistido) / duracao)) : 0);
export const podeConcluir = (assistido: number, duracao: number) => duracao > 0 && assistido >= PCT_CONCLUIR * duracao;
export const mmss = (s: number) => { const t = Math.max(0, Math.round(s)); const h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), x = t % 60; return `${h ? `${h}:${String(m).padStart(2, "0")}` : m}:${String(x).padStart(2, "0")}`; };

export type FonteVideo = { tipo: "arquivo"; url: string; audio?: true } | { tipo: "youtube"; id: string } | { tipo: "vimeo"; id: string };
export const AUDIO_EXT = /\.(mp3|m4a|ogg|oga|wav|aac)(\?|$)/i;
/** O que dá para medir: arquivo enviado à plataforma (vídeo ou áudio), YouTube e Vimeo. Loom, Drive, Panda e Bunny abrem sem medição. */
export function fonteDoVideo(url: string | null | undefined, tipoBloco?: string): FonteVideo | null {
  if (!url || tipoBloco === "arquivo" || tipoBloco === "imagem") return null;
  if (tipoBloco === "audio" || AUDIO_EXT.test(url)) return /^(\/files\/|https?:\/\/)/.test(url) ? { tipo: "arquivo", url, audio: true } : null;
  const yt = url.match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?v=|shorts\/|embed\/|live\/))([\w-]{6,})/);
  if (yt) return { tipo: "youtube", id: yt[1]! };
  const vm = url.match(/vimeo\.com\/(?:video\/)?(\d+)/);
  if (vm) return { tipo: "vimeo", id: vm[1]! };
  if (/^\/files\//.test(url) || (tipoBloco === "video" && /\.(mp4|webm|mov|m4v)(\?|$)/i.test(url))) return { tipo: "arquivo", url };
  return null;
}
export const MEDIDOS = ["video", "audio", "link"];
/** vídeos e áudios medidos de uma página em blocos (tarefa ou aula) */
export function videosDosBlocos(blocos: { id: string; tipo: string; url?: string | null; legenda?: string | null }[] | null | undefined) {
  return (blocos ?? []).filter((b) => MEDIDOS.includes(b.tipo) && fonteDoVideo(b.url, b.tipo)).map((b) => ({ bloco_id: b.id, url: b.url!, titulo: b.legenda || (b.tipo === "audio" ? "áudio" : "vídeo") }));
}
