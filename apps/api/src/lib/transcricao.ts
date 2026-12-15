/**
 * Transcrição de áudio das reuniões gravadas.
 *   transcrever(arquivo) → texto | null
 * 1) Whisper local em /opt/place2u-whisper (se instalado: nada sai do servidor).
 * 2) Senão, a OpenAI (modelo barato de transcrição, OPENAI_TRANSCRICAO_MODELO): o ffmpeg converte para mono 16 kHz em
 *    pedaços de 10 min (limite de 25 MB por envio), cada pedaço vai em série e os textos são juntados. Conta no gasto diário de IA.
 * Uma transcrição por vez (fila em série). Erro, teto do dia ou texto vazio → null. Nos testes, mocke este módulo.
 */
import { execFile } from "node:child_process";
import { access, constants, mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { env } from "../env.ts";

export const SCRIPT_TRANSCRICAO = "/opt/place2u-whisper/transcrever.sh";
const TIMEOUT_MS = 120_000;
const PEDACO_S = 600;
let fila: Promise<unknown> = Promise.resolve();

const local = () => access(SCRIPT_TRANSCRICAO, constants.X_OK).then(() => true, () => false);
const chave = async () => (await import("../modules/ao-vivo.service.ts")).chaveOpenAI().catch(() => null);

export async function transcricaoDisponivel(): Promise<boolean> {
  return (await local()) || !!(await chave());
}

const exec = (cmd: string, args: string[], timeout = 600_000) => new Promise<string>((ok, erro) =>
  execFile(cmd, args, { timeout, killSignal: "SIGKILL", maxBuffer: 4 * 1024 * 1024, encoding: "utf8" }, (e, out) => e ? erro(e) : ok(String(out ?? ""))));

function rodarLocal(arquivo: string): Promise<string | null> {
  return exec(SCRIPT_TRANSCRICAO, [arquivo], TIMEOUT_MS).then((t) => t.replace(/\s+/g, " ").trim() || null, (e) => { console.error("[transcricao]", String(e?.message).slice(0, 200)); return null; });
}

/** áudio → pedaços mono 16 kHz (opus 24 kbps: 10 min ≈ 2 MB) → OpenAI, um por vez; o fim do pedaço anterior vai como contexto */
async function rodarOpenAI(arquivo: string): Promise<string | null> {
  const k = await chave(); if (!k) return null;
  const ia = await import("../modules/ao-vivo.service.ts");
  const g = await ia.gastoIAHoje();
  if (g.usd >= g.teto) { console.error("[transcricao] teto diário de IA atingido: fica para amanhã ou cole a transcrição"); return null; }
  const dir = await mkdtemp(join(tmpdir(), "transc-"));
  try {
    await exec("ffmpeg", ["-y", "-loglevel", "error", "-i", arquivo, "-vn", "-ac", "1", "-ar", "16000", "-c:a", "libopus", "-b:a", "24k", "-f", "segment", "-segment_time", String(PEDACO_S), "-reset_timestamps", "1", join(dir, "p%03d.ogg")]);
    const pedacos = (await readdir(dir)).filter((f) => f.endsWith(".ogg")).sort();
    const textos: string[] = [];
    // Gravação do navegador não traz duração no cabeçalho: mede cada pedaço já convertido.
    const duracao = async (f: string) => Number((await exec("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", f], 60_000).catch(() => "")).trim()) || PEDACO_S;
    for (const p of pedacos) {
      const form = new FormData();
      form.append("file", new Blob([await readFile(join(dir, p))], { type: "audio/ogg" }), p);
      form.append("model", env.OPENAI_TRANSCRICAO_MODELO);
      form.append("language", "pt");
      form.append("response_format", "text");
      const ctx = textos.join(" ").slice(-600);
      if (ctx) form.append("prompt", ctx);
      let r: Response | null = null;
      for (let tentativa = 0; tentativa < 3; tentativa++) {
        r = await fetch(`${env.OPENAI_BASE_URL}/audio/transcriptions`, { method: "POST", headers: { authorization: `Bearer ${k}` }, body: form, signal: AbortSignal.timeout(300_000) }).catch(() => null);
        if (r?.ok || (r && r.status < 500 && r.status !== 429)) break;
        await new Promise((ok) => setTimeout(ok, 5000 * (tentativa + 1)));
      }
      if (!r?.ok) { console.error("[transcricao] OpenAI", r?.status, (await r?.text().catch(() => ""))?.slice(0, 200)); return null; }
      textos.push((await r.text()).replace(/\s+/g, " ").trim());
      // Conta o gasto de cada pedaço enviado, mesmo se um pedaço depois falhar.
      await ia.somarGasto(((await duracao(join(dir, p))) / 60) * env.OPENAI_PRECO_TRANSCRICAO_MIN);
    }
    return textos.filter(Boolean).join("\n\n") || null;
  } catch (e) { console.error("[transcricao]", String((e as Error).message).slice(0, 200)); return null; }
  finally { await rm(dir, { recursive: true, force: true }); }
}

export async function transcrever(arquivo: string): Promise<string | null> {
  const p = fila.catch(() => undefined).then(async () => (await local()) ? rodarLocal(arquivo) : rodarOpenAI(arquivo));
  fila = p;
  return p;
}
