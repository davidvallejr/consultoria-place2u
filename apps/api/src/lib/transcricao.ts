/**
 * Transcrição de áudio (serviço local Whisper em /opt/place2u-whisper; nada sai do servidor).
 *   transcrever(arquivo) → texto | null
 * Executa `/opt/place2u-whisper/transcrever.sh <arquivo>` com timeout de 120 s. Uma transcrição por vez (fila em série:
 * cada uma usa ~650 MB de RAM). Script ausente, erro, timeout ou texto vazio → null. Nos testes, mocke este módulo.
 */
import { execFile } from "node:child_process";
import { access, constants } from "node:fs/promises";

export const SCRIPT_TRANSCRICAO = "/opt/place2u-whisper/transcrever.sh";
const TIMEOUT_MS = 120_000;

let fila: Promise<unknown> = Promise.resolve();

export async function transcricaoDisponivel(): Promise<boolean> {
  try { await access(SCRIPT_TRANSCRICAO, constants.X_OK); return true; } catch { return false; }
}

function rodar(arquivo: string): Promise<string | null> {
  return new Promise((ok) => {
    execFile(SCRIPT_TRANSCRICAO, [arquivo], { timeout: TIMEOUT_MS, killSignal: "SIGKILL", maxBuffer: 1024 * 1024, encoding: "utf8" }, (err, stdout) => {
      if (err) { console.error("[transcricao]", err.message?.slice(0, 200)); return ok(null); }
      const t = String(stdout ?? "").replace(/\s+/g, " ").trim();
      ok(t || null);
    });
  });
}

export async function transcrever(arquivo: string): Promise<string | null> {
  if (!(await transcricaoDisponivel())) return null;
  const p = fila.catch(() => undefined).then(() => rodar(arquivo));
  fila = p;
  return p;
}
