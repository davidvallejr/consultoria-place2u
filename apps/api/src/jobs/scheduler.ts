/**
 * Agendador interno (copiado do Litoral v2). Cada job usa advisory lock no Postgres, então rodar dois processos
 * da API nunca executa o mesmo job em paralelo. Jobs: sync do Google (5 min) e busca de gravações (15 min).
 */
import postgres from "postgres";
import { sql } from "../db.ts";
import { env } from "../env.ts";
import { syncGoogle } from "../modules/sync.service.ts";
import { buscarGravacoes } from "../modules/gravacoes.service.ts";
import { rodadaAvisos } from "../modules/avisos.service.ts";
import { gerarRituais } from "../modules/rituais.service.ts";
import { processarFila } from "../modules/automacao.service.ts";
import { apagarVencidas } from "../modules/duvidas.service.ts";

interface Job { name: string; everyMs: number; run: () => Promise<unknown> }

const JOBS: Job[] = [
  { name: "sync-google", everyMs: 5 * 60_000, run: () => syncGoogle() }, // o que foi criado/movido direto no hub do Google vira evento aqui
  { name: "gravacoes", everyMs: 15 * 60_000, run: () => buscarGravacoes() }, // reunião passada → gravação/transcrição do Meet, ou "aguardando" (upload manual)
  { name: "automacoes", everyMs: 30_000, run: () => processarFila(30) }, // fila de envios (WhatsApp/Discord) das automações
  { name: "avisos", everyMs: 5 * 60_000, run: () => rodadaAvisos() }, // WhatsApp/Discord: lembretes 24 h e 1 h, gravação pendente, atrasos (9h), cota parada, job com erro
  { name: "rituais", everyMs: 60 * 60_000, run: () => gerarRituais() }, // rituais recorrentes: materializa as próximas semanas
  { name: "limpeza-diaria", everyMs: 6 * 3600_000, run: async () => { await sql`DELETE FROM sessoes WHERE expira_em < now()`; await apagarVencidas(); } }, // + retenção das mensagens dos grupos (LGPD),
];

const lockKey = (name: string) => { let h = 0; for (const c of name) h = (h * 31 + c.charCodeAt(0)) | 0; return h; };

/** As travas (advisory lock de sessão) ficam numa conexão PRÓPRIA, fora do pool da API. */
let travas: ReturnType<typeof postgres> | null = null;
const conexaoTravas = () => (travas ??= postgres(env.DATABASE_URL, { max: 1, idle_timeout: 0, max_lifetime: null as unknown as number, onnotice: () => undefined }));
const rodando = new Set<string>();

export async function runJob(job: Job) {
  if (rodando.has(job.name)) return;
  rodando.add(job.name);
  const lk = conexaoTravas();
  try {
    const [{ ok }] = await lk<{ ok: boolean }[]>`SELECT pg_try_advisory_lock(${lockKey(job.name)}) AS ok`;
    if (!ok) return;
    try {
      await sql`INSERT INTO job_runs (job, iniciado_em) VALUES (${job.name}, now()) ON CONFLICT (job) DO UPDATE SET iniciado_em = now()`;
      await job.run();
      await sql`UPDATE job_runs SET terminado_em = now(), status = 'ok', erro = NULL WHERE job = ${job.name}`;
    } catch (e: any) {
      console.error(`[job ${job.name}]`, e);
      await sql`UPDATE job_runs SET terminado_em = now(), status = 'erro', erro = ${String(e?.message || e).slice(0, 1000)} WHERE job = ${job.name}`.catch(() => undefined);
    } finally {
      await lk`SELECT pg_advisory_unlock(${lockKey(job.name)})`.catch(() => undefined);
    }
  } finally { rodando.delete(job.name); }
}

export function startScheduler() {
  JOBS.forEach((job, i) => {
    setTimeout(() => void runJob(job), 15_000 + i * 3_000 + Math.random() * 2_000);
    setInterval(() => void runJob(job), job.everyMs).unref();
  });
  console.log(`[jobs] ${JOBS.map((j) => j.name).join(", ")}`);
}
