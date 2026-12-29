/**
 * Agendador interno (copiado do Litoral v2). Cada job usa advisory lock no Postgres, então rodar dois processos
 * da API nunca executa o mesmo job em paralelo. Jobs: sync do Google (5 min) e busca de gravações (15 min).
 */
import postgres from "postgres";
import { comTenant, sql, type Tenant } from "../db.ts";
import { consultoriasEmUso } from "../plataforma/consultorias.service.ts";
import { env } from "../env.ts";
import { syncGoogle } from "../modules/sync.service.ts";
import { buscarGravacoes } from "../modules/gravacoes.service.ts";
import { rodadaComunicacoes } from "../modules/comunicacao.service.ts";
import { rodadaAvisos } from "../modules/avisos.service.ts";
import { gerarRituais } from "../modules/rituais.service.ts";
import { processarFila } from "../modules/automacao.service.ts";
import { apagarVencidas } from "../modules/duvidas.service.ts";
import { rodadaPlacePay } from "../modules/placepay.service.ts";
import { rodadaIntegracoes } from "../modules/fechamento.service.ts";
import { rodadaAgendasExternas } from "../modules/agenda-ical.service.ts";
import { rodadaCalendariosImportados, rodadaLembretesDatas } from "../modules/datas-importantes.service.ts";
import { rodadaAprovacoes } from "../modules/cobrancas.service.ts";
import { finalizarAbandonadas } from "../modules/gravacao-partes.service.ts";
import { rodarArquivamento } from "../modules/app-place2u.service.ts";
import { rodadaPrestadoresPJ } from "../modules/prestadores-pj.service.ts";
import { rodadaPedidosVencidos } from "../modules/canais.service.ts";
import { rodadaOnboarding } from "../modules/onboarding.service.ts";
import { rodadaExperiencia } from "../modules/experiencia.service.ts";
import { rodadaMarcas } from "../modules/trilha-aulas.service.ts";
import { rodadaImplantacao } from "../modules/implantacao.service.ts";
import { retomarPausados } from "../modules/contrato.service.ts";
import { avisarRenovacoes } from "../modules/renovacao.service.ts";
import { rodadaAguardando, rodadaRelatorios, rodadaRenovacao } from "../modules/relatorio.service.ts";

interface Job { name: string; everyMs: number; run: () => Promise<unknown> }

const JOBS: Job[] = [
  { name: "sync-google", everyMs: 5 * 60_000, run: () => syncGoogle() }, // o que foi criado/movido direto no hub do Google vira evento aqui
  { name: "agendas-ical", everyMs: 10 * 60_000, run: () => rodadaAgendasExternas() }, // agendas de fora (iCal) de cada pessoa → ocupado no agendador
  { name: "calendarios-importados", everyMs: 60 * 60_000, run: () => rodadaCalendariosImportados() }, // calendários iCal de datas importantes (1x por hora)
  { name: "lembretes-datas", everyMs: 60 * 60_000, run: () => rodadaLembretesDatas() }, // datas importantes: sininho na antecedência escolhida (7h–21h)
  { name: "gravacoes", everyMs: 15 * 60_000, run: () => buscarGravacoes() }, // reunião passada → gravação/transcrição do Meet, ou "aguardando" (upload manual)
  { name: "automacoes", everyMs: 30_000, run: () => processarFila(30) }, // fila de envios (WhatsApp/Discord) das automações
  { name: "avisos", everyMs: 5 * 60_000, run: () => rodadaAvisos() }, // WhatsApp/Discord: lembretes 24 h e 1 h, gravação pendente, atrasos (9h), cota parada, job com erro
  { name: "placepay", everyMs: 10 * 60_000, run: () => rodadaPlacePay() }, // PlacePay: régua de cobrança (lembrete, no dia, atraso) pelo WhatsApp, 9h–20h
  { name: "aprovacoes", everyMs: 30_000, run: () => rodadaAprovacoes() }, // PlacePay: entrada abaixo do mínimo → 1º aprovador; sem resposta em N min, o próximo
  { name: "integracoes", everyMs: 60_000, run: () => rodadaIntegracoes() }, // fechamento: fila do CRM (contrato → Autentique) e do Conta Azul, com novas tentativas
  { name: "gravacoes-app", everyMs: 15 * 60_000, run: () => rodarArquivamento() }, // APP Place2u: leva as gravações para o Drive (reenvia falhas, limpa o disco se configurado)
  { name: "gravacoes-sala", everyMs: 5 * 60_000, run: () => finalizarAbandonadas() }, // gravação da sala que ficou sem "Parar e salvar" (navegador caiu) → finaliza sozinha
  { name: "prestadores-pj", everyMs: 5 * 60_000, run: () => rodadaPrestadoresPJ() }, // NFS-e em processamento no gateway → autorizada/rejeitada; certificado A1 vencido desliga a emissão automática
  { name: "relatorio-semanal", everyMs: 30 * 60_000, run: () => rodadaRelatorios() }, // sexta 9h+: rascunho do relatório semanal por contrato ativo (o consultor revisa e envia)
  { name: "comunicacoes", everyMs: 60_000, run: () => rodadaComunicacoes() }, // Enviar para o cliente: os agendados que chegaram na hora
  { name: "onboarding", everyMs: 60 * 60_000, run: () => rodadaOnboarding() },
  { name: "trilha-aulas", everyMs: 60 * 60_000, run: () => rodadaMarcas() }, // aula nova ganha as marcas de para quem serve (IA barata, até 45 por hora)
  { name: "experiencia", everyMs: 60 * 60_000, run: () => rodadaExperiencia() }, // cliente sumido, travado numa tela, com erros ou que achou difícil: avisa o CS e o consultor // cliente novo parado há 24 h na entrada: avisa o CS no sino
  { name: "implantacao", everyMs: 30 * 60_000, run: () => rodadaImplantacao() }, // D0–D7: fecha as concluídas, cobra pré-requisitos em D2/D4 (9h+), avisa D7 vencido
  { name: "aguardando-cliente", everyMs: 60 * 60_000, run: () => rodadaAguardando() }, // PR-09: pendência do cliente parada 3/5 (cliente) e 7 dias úteis (decisor)
  { name: "renovacao", everyMs: 6 * 60 * 60_000, run: async () => { await avisarRenovacoes(); return rodadaRenovacao(); } }, // sininho em 60, 30, 15 dias e vencido; o WhatsApp de D-30 nasce desligado
  { name: "pedidos-equipe", everyMs: 15 * 60_000, run: () => rodadaPedidosVencidos() }, // conversa da equipe: pedido vencido → dono e autor; parado 1 dia útil → gestão
  { name: "pausas", everyMs: 60 * 60_000, run: () => retomarPausados() }, // PR-08: pausa programada chegou na data de retorno → ativo + aviso a quem conduz
  { name: "rituais", everyMs: 60 * 60_000, run: () => gerarRituais() }, // rituais recorrentes: materializa as próximas semanas
  { name: "limpeza-diaria", everyMs: 6 * 3600_000, run: async () => { await sql`DELETE FROM sessoes WHERE expira_em < now()`; await apagarVencidas(); } }, // + retenção das mensagens dos grupos (LGPD),
];

const lockKey = (name: string) => { let h = 0; for (const c of name) h = (h * 31 + c.charCodeAt(0)) | 0; return h; };

/** As travas (advisory lock de sessão) ficam numa conexão PRÓPRIA, fora do pool da API. */
let travas: ReturnType<typeof postgres> | null = null;
const conexaoTravas = () => (travas ??= postgres(env.DATABASE_URL, { max: 1, idle_timeout: 0, max_lifetime: null as unknown as number, onnotice: () => undefined }));
const rodando = new Set<string>();

/** cada job roda para cada consultoria em uso (Place2u primeiro), no schema dela; a trava é por job × consultoria */
export async function runJob(job: Job) {
  for (const t of await consultoriasEmUso().catch(() => [] as Tenant[])) await comTenant(t, () => runJobDe(job, t.slug));
}
async function runJobDe(job: Job, slug: string) {
  const chave = slug === "place2u" ? job.name : `${job.name}@${slug}`;
  if (rodando.has(chave)) return;
  rodando.add(chave);
  const lk = conexaoTravas();
  try {
    const [{ ok }] = await lk<{ ok: boolean }[]>`SELECT pg_try_advisory_lock(${lockKey(chave)}) AS ok`;
    if (!ok) return;
    try {
      await sql`INSERT INTO job_runs (job, iniciado_em) VALUES (${job.name}, now()) ON CONFLICT (job) DO UPDATE SET iniciado_em = now()`;
      await job.run();
      await sql`UPDATE job_runs SET terminado_em = now(), status = 'ok', erro = NULL WHERE job = ${job.name}`;
    } catch (e: any) {
      console.error(`[job ${job.name}]`, e);
      await sql`UPDATE job_runs SET terminado_em = now(), status = 'erro', erro = ${String(e?.message || e).slice(0, 1000)} WHERE job = ${job.name}`.catch(() => undefined);
    } finally {
      await lk`SELECT pg_advisory_unlock(${lockKey(chave)})`.catch(() => undefined);
    }
  } finally { rodando.delete(chave); }
}

export function startScheduler() {
  JOBS.forEach((job, i) => {
    setTimeout(() => void runJob(job), 15_000 + i * 3_000 + Math.random() * 2_000);
    setInterval(() => void runJob(job), job.everyMs).unref();
  });
  console.log(`[jobs] ${JOBS.map((j) => j.name).join(", ")}`);
}
