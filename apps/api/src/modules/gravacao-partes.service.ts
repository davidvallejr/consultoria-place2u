/**
 * Gravação da sala à prova de queda: o navegador manda um pedaço a cada 5 s (POST …/gravacao/parte) e o servidor vai
 * colando no arquivo da sessão, em ordem (n = 0, 1, 2…; repetido = ok; buraco = devolve o próximo esperado e o navegador
 * reenvia do que guardou no IndexedDB). Nada fica só na memória do navegador, e nenhum upload passa de ~100 KB.
 *
 * Finalizar ("Parar e salvar"): junta todas as sessões do evento — se a página recarregou no meio, a gravação continuou
 * numa sessão nova — com ffmpeg num .webm só, e segue o caminho normal (Drive, transcrição, plano).
 * Sessão sem pedaço novo há 15 min e não finalizada (navegador fechou, máquina caiu) = o job finaliza sozinho.
 */
import { execFile } from "node:child_process";
import { createReadStream, createWriteStream } from "node:fs";
import { appendFile, mkdir, readdir, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { sql } from "../db.ts";
import { AppError } from "../lib/http.ts";
import { pastaUploads } from "../plataforma/consultorias.service.ts";
import { registrarGravacao } from "./gravacoes.service.ts";

type Row = Record<string, any>;
const exec = promisify(execFile);
interface Meta { evento: string; sessao: string; n: number; bytes: number; criada: string; atualizada: string }

const pasta = () => join(pastaUploads(), "gravacoes", "partes");
const ok = (s: string) => /^[A-Za-z0-9-]{6,40}$/.test(s);
const arq = (ev: string, ses: string) => join(pasta(), `${ev}__${ses}`);

async function lerMeta(ev: string, ses: string): Promise<Meta | null> {
  try { return JSON.parse(await readFile(`${arq(ev, ses)}.json`, "utf8")) as Meta; } catch { return null; }
}
const gravarMeta = (m: Meta) => writeFile(`${arq(m.evento, m.sessao)}.json`, JSON.stringify(m));

/** Recebe o pedaço n da sessão. Devolve até onde o servidor já tem (o navegador apaga do IndexedDB o que já subiu). */
export async function receberParte(eventoId: string, sessao: string, n: number, dados: Buffer) {
  if (!ok(eventoId) || !ok(sessao) || !Number.isInteger(n) || n < 0) throw new AppError(422, "Parte inválida.");
  if (dados.length > 5 * 1024 * 1024) throw new AppError(422, "Parte grande demais.");
  await mkdir(pasta(), { recursive: true });
  const agora = new Date().toISOString();
  const m = (await lerMeta(eventoId, sessao)) ?? { evento: eventoId, sessao, n: -1, bytes: 0, criada: agora, atualizada: agora };
  if (n <= m.n) return { ate: m.n }; // repetido (reenvio depois de queda): já está
  if (n !== m.n + 1) return { ate: m.n, esperado: m.n + 1 }; // buraco: o navegador reenvia a partir daqui
  if (m.bytes + dados.length > 2 * 1024 * 1024 * 1024) throw new AppError(422, "Gravação acima de 2 GB.");
  await appendFile(`${arq(eventoId, sessao)}.webm`, dados);
  m.n = n; m.bytes += dados.length; m.atualizada = agora;
  await gravarMeta(m);
  return { ate: m.n };
}

/** Sessões ainda não finalizadas de um evento (na ordem em que começaram). */
async function sessoesDo(eventoId: string): Promise<Meta[]> {
  const nomes = await readdir(pasta()).catch(() => [] as string[]);
  const metas = await Promise.all(nomes.filter((x) => x.startsWith(`${eventoId}__`) && x.endsWith(".json")).map((x) => lerMeta(eventoId, x.slice(eventoId.length + 2, -5))));
  return metas.filter((m): m is Meta => !!m && m.bytes > 0).sort((a, b) => a.criada.localeCompare(b.criada));
}

/** Junta as sessões (e a gravação anterior do evento, se houver) num .webm e registra. */
export async function finalizarGravacao(eventoId: string) {
  if (!ok(eventoId)) throw new AppError(422, "Evento inválido.");
  const [ev] = await sql<Row[]>`SELECT id, tipo FROM eventos WHERE id = ${eventoId}`;
  if (!ev) throw new AppError(404, "Evento não encontrado.");
  const sessoes = await sessoesDo(eventoId);
  if (!sessoes.length) throw new AppError(409, "Nenhum pedaço de gravação recebido para esta reunião.");
  const dir = join(pastaUploads(), "gravacoes");
  const final = join(dir, `${eventoId}.webm`);
  const anterior = await stat(final).then(() => true).catch(() => false);
  const entradas = [...(anterior ? [final] : []), ...sessoes.map((m) => `${arq(eventoId, m.sessao)}.webm`)];
  const tmp = join(dir, `${eventoId}.montando.webm`);
  if (entradas.length === 1) await rename(entradas[0], tmp);
  else {
    // várias sessões (a página recarregou no meio): ffmpeg concatena e regrava o áudio num arquivo só
    try {
      await exec("ffmpeg", ["-y", "-loglevel", "error", ...entradas.flatMap((e) => ["-i", e]), "-filter_complex", `${entradas.map((_, i) => `[${i}:a]`).join("")}concat=n=${entradas.length}:v=0:a=1[a]`, "-map", "[a]", "-c:a", "libopus", "-b:a", "48k", tmp], { timeout: 20 * 60_000 });
    } catch (e) {
      // sem ffmpeg ou arquivo estranho: guarda a sessão mais longa (nunca perde tudo) e deixa as outras na pasta
      console.error("[gravação] ffmpeg:", (e as Error).message);
      const maior = sessoes.reduce((a, b) => (b.bytes > a.bytes ? b : a));
      await copiar(`${arq(eventoId, maior.sessao)}.webm`, tmp);
    }
  }
  await rename(tmp, final);
  for (const m of sessoes) await rm(`${arq(eventoId, m.sessao)}.webm`, { force: true }).then(() => rm(`${arq(eventoId, m.sessao)}.json`, { force: true }));
  const minutos = Math.round(sessoes.reduce((t, m) => t + (m.n + 1) * 5, 0) / 60);
  const r = await registrarGravacao(ev, final, `/files/gravacoes/${eventoId}.webm`, "audio/webm", null);
  return { ...r, minutos, sessoes: sessoes.length };
}
const copiar = (de: string, para: string) => new Promise<void>((ok, erro) => { const w = createWriteStream(para); createReadStream(de).on("error", erro).pipe(w).on("finish", () => ok()).on("error", erro); });

/** Job: sessão parada há 15 min e não finalizada (o navegador fechou/caiu) → finaliza sozinha. */
export async function finalizarAbandonadas() {
  const nomes = await readdir(pasta()).catch(() => [] as string[]);
  const eventos = new Set<string>();
  for (const x of nomes.filter((y) => y.endsWith(".json"))) {
    const [ev, ses] = x.slice(0, -5).split("__");
    const m = ev && ses ? await lerMeta(ev, ses) : null;
    if (m && Date.now() - Date.parse(m.atualizada) > 15 * 60_000) eventos.add(m.evento);
  }
  for (const ev of eventos) {
    // só se nenhuma sessão do evento ainda estiver recebendo
    const ativas = (await sessoesDo(ev)).some((m) => Date.now() - Date.parse(m.atualizada) < 15 * 60_000);
    if (!ativas) await finalizarGravacao(ev).then((r) => console.log(`[gravação] ${ev} finalizada sozinha (${r.minutos} min)`)).catch((e) => console.error("[gravação] auto:", ev, (e as Error).message));
  }
}
