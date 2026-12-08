/**
 * Vídeo medido (tarefas do plano e aulas): batimentos do player → video_views. O servidor é quem decide quanto foi assistido
 * (trechos únicos, teto de 1,5x o relógio), quem pode concluir (85%) e quando avisar o dono do cliente que alguém não assistiu.
 * Os avisos saem pelos fluxos "video.incompleto" de Automações (WhatsApp, e-mail, Discord) — nascem desligados.
 */
import { todaySP, video as V } from "@place2u/domain";
import { sql } from "../db.ts";
import { env } from "../env.ts";
import { AppError, notFound } from "../lib/http.ts";
import { emitirRotina } from "./automacao.service.ts";
import { telefoneWhats } from "./avisos.service.ts";
import { urlBase } from "../plataforma/consultorias.service.ts";
import { registrarSemFalhar, type Autor } from "./evidencias.service.ts";

type Row = Record<string, any>;
export type Fonte = "tarefa" | "aula";
/** quem está assistindo: o login (dono/funcionário/equipe) ou o link público do cliente, sem login */
export interface Quem { quem: string; usuario_id: string | null; nome: string }
type Bloco = { id: string; tipo: string; url?: string | null; legenda?: string | null };
const autor = (q: Quem): Autor => ({ tipo: "cliente", nome: q.nome });
const SESSAO_MS = 30 * 60_000, JANELA_MS = 60_000;

const estado = (r: Row) => ({ bloco_id: r.bloco_id, trechos: r.trechos, assistido_s: Number(r.assistido_s), duracao_s: Number(r.duracao_s), posicao_s: Number(r.posicao_s),
  percentual: V.percentual(Number(r.assistido_s), Number(r.duracao_s)), concluido: !!r.concluido_em });

export async function estadosDe(fonte: Fonte, refId: string, q: Quem) {
  return (await sql<Row[]>`SELECT * FROM video_views WHERE fonte = ${fonte} AND ref_id = ${refId} AND quem = ${q.quem}`).map(estado);
}

export interface Batimento { bloco_id: string; duracao: number; trechos: V.Trecho[]; posicao: number; velocidade: number }
export async function batimento(clienteId: string | null, q: Quem, fonte: Fonte, refId: string, blocos: Bloco[], b: Batimento) {
  const vid = V.videosDosBlocos(blocos).find((x) => x.bloco_id === b.bloco_id);
  if (!vid) throw notFound("Vídeo não encontrado nesta página.");
  const r = await sql.begin(async (tx) => {
    await tx`INSERT INTO video_views ${tx({ fonte, ref_id: refId, bloco_id: b.bloco_id, quem: q.quem, usuario_id: q.usuario_id, cliente_id: clienteId, titulo: vid.titulo, url: vid.url })} ON CONFLICT (fonte, ref_id, bloco_id, quem) DO NOTHING`;
    const [v] = await tx<Row[]>`SELECT * FROM video_views WHERE fonte = ${fonte} AND ref_id = ${refId} AND bloco_id = ${b.bloco_id} AND quem = ${q.quem} FOR UPDATE`;
    const agora = Date.now(), ultimo = new Date(v!.ultimo_em).getTime();
    // ponytail: a duração vem do player (YouTube/Vimeo não dão para conferir daqui); só cresce, nunca encolhe
    const duracao = Math.max(Number(v!.duracao_s), Math.min(b.duracao || 0, 6 * 3600));
    // teto por batimento: no máximo 60 s de relógio × 1,5 (o player bate a cada 10 s e na pausa) — barra arrastada ou request forjado é recusado
    const a = V.aceitarBatimento(v!.trechos, b.trechos, { duracao, ultimoEm: Math.max(ultimo, agora - JANELA_MS), agora });
    const concluiuAgora = !v!.concluido_em && V.podeConcluir(a.assistido, duracao);
    const [n] = await tx<Row[]>`UPDATE video_views SET duracao_s = ${duracao}, trechos = ${tx.json(a.trechos as never)}, assistido_s = ${a.assistido},
      posicao_s = ${Math.max(0, Math.min(b.posicao || 0, duracao || b.posicao || 0))}, velocidade_max = greatest(velocidade_max, ${Math.min(b.velocidade || 1, V.VEL_MAX)}),
      sessoes = sessoes + ${agora - ultimo > SESSAO_MS ? 1 : 0}, batimentos_recusados = batimentos_recusados + ${a.recusado ? 1 : 0},
      ultimo_em = now(), usuario_id = coalesce(${q.usuario_id}, usuario_id), cliente_id = coalesce(${clienteId}, cliente_id), titulo = ${vid.titulo}, url = ${vid.url},
      concluido_em = CASE WHEN concluido_em IS NULL AND ${concluiuAgora} THEN now() ELSE concluido_em END
      WHERE id = ${v!.id} RETURNING *`;
    return { n: n!, concluiuAgora };
  });
  if (r.concluiuAgora && fonte === "tarefa") void registrarSemFalhar(refId, "video_assistido", autor(q), { video: vid.titulo, percentual: V.percentual(Number(r.n.assistido_s), Number(r.n.duracao_s)), assistido: V.mmss(Number(r.n.assistido_s)), duracao: V.mmss(Number(r.n.duracao_s)) });
  return estado(r.n);
}

/** Antes de concluir a tarefa/aula: quem conclui precisa ter assistido 85% de cada vídeo medido. Se não: registra, avisa e recusa. */
export async function exigirAssistidos(cliente: Row | null, q: Quem, fonte: Fonte, refId: string, blocos: Bloco[]) {
  const vids = V.videosDosBlocos(blocos);
  if (!vids.length) return;
  const vistos = await sql<Row[]>`SELECT * FROM video_views WHERE fonte = ${fonte} AND ref_id = ${refId} AND quem = ${q.quem}`;
  const faltam = vids.filter((x) => !vistos.find((v) => v.bloco_id === x.bloco_id)?.concluido_em);
  if (!faltam.length) return;
  for (const x of faltam) {
    const [v] = await sql<Row[]>`INSERT INTO video_views ${sql({ fonte, ref_id: refId, bloco_id: x.bloco_id, quem: q.quem, usuario_id: q.usuario_id, cliente_id: cliente?.id ?? null, titulo: x.titulo, url: x.url, tentativas_sem_ver: 1 })}
      ON CONFLICT (fonte, ref_id, bloco_id, quem) DO UPDATE SET tentativas_sem_ver = video_views.tentativas_sem_ver + 1 RETURNING *`;
    if (fonte === "tarefa") await registrarSemFalhar(refId, "video_incompleto", autor(q), { video: x.titulo, percentual: V.percentual(Number(v!.assistido_s), Number(v!.duracao_s)), parou_em: V.mmss(Number(v!.posicao_s)) }, null, { umPorDia: true });
    if (cliente) await avisarIncompleto(v!, cliente, q.nome, "Tentou marcar como concluído sem ter assistido o vídeo.");
  }
  const f = faltam[0]!, v = vistos.find((x) => x.bloco_id === f.bloco_id);
  throw new AppError(422, `Assista pelo menos 85% de “${f.titulo}” para concluir${v ? ` (até agora: ${V.percentual(Number(v.assistido_s), Number(v.duracao_s))}%)` : " (ainda não foi assistido)"}. Sem assistir até o fim não dá para absorver o conteúdo — fica registrado.`);
}

/** Um aviso por vídeo × pessoa × dia, pelos fluxos ligados em Automações. */
async function avisarIncompleto(v: Row, cliente: Row, pessoa: string, motivo: string) {
  const [ligado] = await sql`SELECT 1 FROM automacoes WHERE evento = 'video.incompleto' AND ativo LIMIT 1`;
  if (!ligado) return; // nenhum canal ligado: não marca "avisado" (quando ligarem, a rodada das 9h pega os da última semana)
  const [cl] = await sql<Row[]>`SELECT id, nome, empresa, email, telefone, token_publico FROM clientes WHERE id = ${cliente.id}`;
  if (!cl) return;
  const [t] = v.fonte === "tarefa" ? await sql<Row[]>`SELECT contrato_id FROM tarefas WHERE id = ${v.ref_id}` : [];
  const link = cl.token_publico ? `${urlBase()}/c/${cl.token_publico}${v.fonte === "tarefa" ? `/t/${v.ref_id}` : ""}` : `${urlBase()}/meu`;
  await emitirRotina("video.incompleto", `video:${v.id}:${todaySP()}`, {
    cliente: String(cl.nome ?? "").split(" ")[0], empresa: cl.empresa || cl.nome, pessoa, video: v.titulo, motivo,
    percentual: V.percentual(Number(v.assistido_s), Number(v.duracao_s)), assistido: V.mmss(Number(v.assistido_s)), duracao: Number(v.duracao_s) ? V.mmss(Number(v.duracao_s)) : "?", parou_em: V.mmss(Number(v.posicao_s)), link_cliente: link,
  }, { cliente: [{ fone: telefoneWhats(cl.telefone), nome: cl.nome }], cliente_email: [{ fone: cl.email ?? null, nome: cl.nome }] }, t ? { contrato_id: t.contrato_id, tarefas: [v.ref_id] } : null);
  await sql`UPDATE video_views SET avisado_em = now() WHERE id = ${v.id}`;
}

/** 9h: quem abriu um vídeo, parou no meio e não voltou em 24 h → um aviso (uma vez por vídeo × pessoa). */
export async function rodadaVideos() {
  const parados = await sql<Row[]>`SELECT v.*, u.nome AS usuario_nome FROM video_views v LEFT JOIN usuarios u ON u.id = v.usuario_id
    WHERE v.concluido_em IS NULL AND v.avisado_em IS NULL AND v.assistido_s > 0 AND v.cliente_id IS NOT NULL AND v.ultimo_em < now() - interval '24 hours' AND v.ultimo_em > now() - interval '7 days'`;
  for (const v of parados) await avisarIncompleto(v, { id: v.cliente_id }, v.usuario_nome ?? "alguém pelo link do painel", "Abriu o vídeo, parou no meio e não voltou para terminar.");
  return parados.length;
}

/** Para a equipe: quem do cliente abriu cada vídeo, quando, quanto viu de verdade e onde parou. */
export const videosDoCliente = (clienteId: string) => sql<Row[]>`
  SELECT v.id, v.fonte, v.ref_id, v.titulo, v.quem, coalesce(u.nome, CASE WHEN v.quem = 'link' THEN 'Link do painel (sem login)' END) AS pessoa, u.vinculo,
    v.duracao_s, v.assistido_s, v.posicao_s, v.velocidade_max, v.sessoes, v.batimentos_recusados, v.tentativas_sem_ver, v.primeiro_em, v.ultimo_em, v.concluido_em, v.avisado_em,
    coalesce(t.titulo, tr.titulo) AS pagina
  FROM video_views v LEFT JOIN usuarios u ON u.id = v.usuario_id LEFT JOIN tarefas t ON v.fonte = 'tarefa' AND t.id = v.ref_id
    LEFT JOIN curso_aulas ca ON v.fonte = 'aula' AND ca.id = v.ref_id LEFT JOIN treinos tr ON tr.id = ca.treino_id
  WHERE v.cliente_id = ${clienteId} ORDER BY v.ultimo_em DESC LIMIT 300`;
