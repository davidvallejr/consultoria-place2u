/** Depois da reunião: gravação, plano e tarefas (GET /eventos/:id/pos, POST /eventos/:id/gravacao, POST /eventos/:id/plano, PATCH /planos/:id, POST /planos/:id/aprovar, /tarefas). */
import { receberParte, finalizarGravacao } from "./gravacao-partes.service.ts";
import { Hono } from "hono";
import { z } from "zod";
import { addDaysIso, crm as CRM, historico as H, isIsoDate, reuniao as reuniaoD, todaySP } from "@place2u/domain";
import { sql } from "../db.ts";
import { body, query, notFound, AppError } from "../lib/http.ts";
import { podeNoContrato, type Viewer, exigirConduzPlano } from "../lib/auth.ts";
import { audit, auditMudanca } from "../lib/audit.ts";
import { subirGravacao, transcreverAudio } from "./gravacoes.service.ts";
import { join } from "node:path";
import { stat } from "node:fs/promises";
import { pastaUploads } from "../plataforma/consultorias.service.ts";
import { transcricaoDisponivel } from "../lib/transcricao.ts";
import { aprovarPlano, gerarPlano } from "./plano.service.ts";
import { gastoIAHoje, lerAoVivoPorObjetivo, MAX_IA_POR_REUNIAO, provedorVivo } from "./ao-vivo.service.ts";
import { guiaDaReuniao } from "./guia.service.ts";
import { autorDe, registrarSemFalhar } from "./evidencias.service.ts";
import { aplicarTreino } from "./treinos.routes.ts";
import { crmConfigurado, enviarPendentes, enviosDoEvento, etapasCRM, fecharReuniao } from "./crm.service.ts";
import { env } from "../env.ts";

export const posReuniaoRoutes = new Hono();
export const planosRoutes = new Hono();
export const tarefasRoutes = new Hono();
type Row = Record<string, any>;

async function eventoDe(v: Viewer, id: string) {
  const [ev] = await sql<Row[]>`SELECT * FROM eventos WHERE id = ${id}`;
  if (!ev) throw notFound("Evento não encontrado.");
  if (v.papel === "marketing") throw new AppError(403, "Sem acesso.");
  if (!podeNoContrato(v, ev.especialista_id)) throw new AppError(403, "Reunião de outro especialista.");
  return ev;
}

posReuniaoRoutes.get("/:id/pos", async (c) => {
  const ev = await eventoDe(c.get("viewer"), c.req.param("id"));
  const [gravacao] = await sql<Row[]>`SELECT id, fonte, arquivo_url, drive_file_id, drive_link, status, erro, transcricao_em, left(transcricao, 4000) AS transcricao, length(transcricao) AS transcricao_len FROM gravacoes WHERE evento_id = ${ev.id}`;
  const [plano] = await sql<Row[]>`SELECT * FROM planos WHERE evento_id = ${ev.id}`;
  const tarefas = ev.contrato_id ? await sql<Row[]>`SELECT * FROM tarefas WHERE contrato_id = ${ev.contrato_id} AND status <> 'cancelada' ORDER BY status = 'aberta' DESC, prazo NULLS LAST, criado_em` : [];
  return c.json({ contrato_id: ev.contrato_id, gravacao: gravacao ?? null, plano: plano ?? null, tarefas });
});

/**
 * Liga a reunião ao cliente (as que vêm do Google chegam sem ele). Sem isso não há plano: é o único passo que faltava.
 * Só reunião que já começou: a futura se marca pelo sistema, com convite. Com transcrição, o plano já sai montado.
 */
posReuniaoRoutes.post("/:id/cliente", async (c) => {
  const v = c.get("viewer"), ev = await eventoDe(v, c.req.param("id"));
  const b = await body(c, z.object({ contrato_id: z.string().uuid() }));
  if (!["reuniao_cliente", "encontro_consultoria", "assessoria"].includes(ev.tipo)) throw new AppError(422, "Só reunião com cliente recebe plano.");
  if (new Date(ev.inicio) > new Date()) throw new AppError(422, "A reunião ainda não aconteceu. Escolha o cliente depois que ela começar.");
  if (ev.status === "cancelado") throw new AppError(409, "Esta reunião foi cancelada.");
  const [k] = await sql<Row[]>`SELECT id, cliente_id, especialista_id FROM contratos WHERE id = ${b.contrato_id}`;
  if (!k) throw notFound("Contrato não encontrado.");
  if (!podeNoContrato(v, k.especialista_id)) throw new AppError(403, "Cliente de outro consultor.");
  const [usada] = await sql`SELECT 1 FROM planos WHERE evento_id = ${ev.id} UNION ALL SELECT 1 FROM tarefas WHERE evento_id = ${ev.id}`;
  if (ev.contrato_id && ev.contrato_id !== k.id && usada) throw new AppError(409, "Esta reunião já gerou plano para outro cliente.");
  await sql`UPDATE eventos SET contrato_id = ${k.id}, cliente_id = ${k.cliente_id}, status = CASE WHEN status = 'marcado' AND fim < now() THEN 'realizado' ELSE status END, atualizado_em = now() WHERE id = ${ev.id}`;
  await audit(sql, { userId: v.userId, entidade: "evento", entidadeId: ev.id, acao: "ligar_cliente", antes: { contrato_id: ev.contrato_id }, depois: { contrato_id: k.id } });
  const [g] = await sql<Row[]>`SELECT 1 FROM gravacoes WHERE evento_id = ${ev.id} AND status = 'pronta' AND length(coalesce(transcricao, '')) > 40`;
  if (!g) return c.json({ plano: false });
  return c.json({ plano: await gerarPlano(ev.id).then(() => true, (e) => { console.error("[plano]", ev.id, (e as Error).message); return false; }) });
});

/** Guia da reunião (briefing + ao vivo) e o que o consultor edita nele: anotações da reunião, "onde paramos" e nível do cliente. */
posReuniaoRoutes.get("/:id/guia", async (c) => { const ev = await eventoDe(c.get("viewer"), c.req.param("id")); return c.json(await guiaDaReuniao(ev.id)); });
posReuniaoRoutes.patch("/:id/guia", async (c) => {
  const ev = await eventoDe(c.get("viewer"), c.req.param("id"));
  const b = await body(c, z.object({ anotacoes: z.string().trim().max(2000).nullable().optional(), onde_paramos: z.string().trim().max(600).nullable().optional(), nivel: z.enum(["iniciante", "intermediario", "avancado"]).nullable().optional() }));
  if (b.anotacoes !== undefined) await sql`UPDATE eventos SET anotacoes = ${b.anotacoes || null} WHERE id = ${ev.id}`;
  if (ev.cliente_id && (b.onde_paramos !== undefined || b.nivel !== undefined)) await sql`UPDATE clientes SET ${sql({ ...(b.onde_paramos !== undefined ? { onde_paramos: b.onde_paramos || null } : {}), ...(b.nivel !== undefined ? { nivel: b.nivel } : {}) } as Row)} WHERE id = ${ev.cliente_id}`;
  return c.json({ ok: true });
});

/** Upload multipart: campo `arquivo` (áudio/vídeo) e/ou `transcricao` (texto colado). */
/** "+" da pauta da reunião: puxa um treino da biblioteca ou cria uma tarefa nova no contrato (nasce ligada à reunião, o cliente já vê). */
posReuniaoRoutes.post("/:id/pauta", async (c) => {
  const v = c.get("viewer");
  const ev = await eventoDe(v, c.req.param("id"));
  exigirConduzPlano(v, ev.especialista_id);
  if (!ev.contrato_id) throw new AppError(422, "Reunião sem contrato: ligue a um cliente com contrato para montar o plano.");
  const b = await body(c, z.object({ treino_id: z.string().max(80).optional(), titulo: z.string().trim().min(2).max(200).optional(), responsavel: z.enum(RESP).default("cliente"), prazo: date.nullable().optional(), frente: z.string().trim().max(40).nullable().optional() }));
  if (b.treino_id) {
    const [t] = await sql<Row[]>`SELECT * FROM treinos WHERE id = ${b.treino_id} AND ativo`;
    if (!t) throw notFound("Treino não encontrado.");
    return c.json({ id: await aplicarTreino(t, ev.contrato_id, { responsavel: b.responsavel, prazo: b.prazo ?? undefined, evento_id: ev.id, por: autorDe(v) }) }, 201);
  }
  if (!b.titulo) throw new AppError(422, "Dê um título ao treino novo.");
  const [t] = await sql<Row[]>`INSERT INTO tarefas (contrato_id, titulo, responsavel, prazo, frente, evento_id) VALUES (${ev.contrato_id}, ${b.titulo}, ${b.responsavel}, ${b.prazo ?? addDaysIso(todaySP(), 7)}, ${b.frente ?? null}, ${ev.id}) RETURNING id`;
  await registrarSemFalhar(t.id, "criada", autorDe(v), { responsavel: b.responsavel }, ev.id);
  return c.json({ id: t.id }, 201);
});
posReuniaoRoutes.post("/:id/gravacao", async (c) => {
  const v = c.get("viewer");
  const ev = await eventoDe(v, c.req.param("id"));
  const form = await c.req.formData().catch(() => { throw new AppError(400, "Envie como multipart/form-data."); });
  const arquivo = form.get("arquivo");
  const texto = String(form.get("transcricao") ?? "").trim();
  const f = arquivo instanceof File && arquivo.size > 0 ? arquivo : null;
  if (f && f.size > 2 * 1024 * 1024 * 1024) throw new AppError(422, "Arquivo acima de 2 GB.");
  const r = await subirGravacao(ev.id, f, texto || null);
  await audit(sql, { userId: v.userId, entidade: "gravacao", entidadeId: ev.id, acao: "subir", depois: { arquivo: f?.name ?? null, colada: !!texto } });
  return c.json(r, 201);
});

/** transcrever de novo o áudio já gravado (falhou, ou só ficou a legenda ao vivo): substitui o texto; o plano só é gerado se ainda não existe */
posReuniaoRoutes.post("/:id/gravacao/retranscrever", async (c) => {
  const v = c.get("viewer");
  const ev = await eventoDe(v, c.req.param("id"));
  const [g] = await sql<Row[]>`SELECT arquivo_url, transcricao, status FROM gravacoes WHERE evento_id = ${ev.id}`;
  if (!g?.arquivo_url?.startsWith("/files/")) throw new AppError(422, "Esta reunião não tem áudio gravado no sistema.");
  if (g.status === "transcrevendo") throw new AppError(409, "Já está transcrevendo: aguarde alguns minutos.");
  if (!(await transcricaoDisponivel())) throw new AppError(422, "A transcrição automática não está configurada (chave da OpenAI em Integrações › IA).");
  const caminho = join(pastaUploads(), g.arquivo_url.replace(/^\/files\//, ""));
  if (!(await stat(caminho).then(() => true, () => false))) throw new AppError(422, "O arquivo de áudio não está mais no servidor.");
  const [plano] = await sql<Row[]>`SELECT 1 FROM planos WHERE evento_id = ${ev.id}`;
  await sql`UPDATE gravacoes SET status = 'transcrevendo', erro = NULL WHERE evento_id = ${ev.id}`;
  void transcreverAudio(ev, caminho, (g.transcricao as string | null) || null, !plano);
  await audit(sql, { userId: v.userId, entidade: "gravacao", entidadeId: ev.id, acao: "retranscrever" });
  return c.json({ status: "transcrevendo" }, 202);
});

/** Gravação da sala em pedaços de 5 s (à prova de queda): ?sessao=&n= no form. Ver gravacao-partes.service.ts. */
posReuniaoRoutes.post("/:id/gravacao/parte", async (c) => {
  const ev = await eventoDe(c.get("viewer"), c.req.param("id"));
  const form = await c.req.formData().catch(() => { throw new AppError(400, "Envie como multipart/form-data."); });
  const f = form.get("arquivo");
  if (!(f instanceof File)) throw new AppError(422, "Falta o pedaço da gravação.");
  return c.json(await receberParte(ev.id, String(form.get("sessao") ?? ""), Number(form.get("n")), Buffer.from(await f.arrayBuffer())));
});
posReuniaoRoutes.post("/:id/gravacao/finalizar", async (c) => {
  const v = c.get("viewer");
  const ev = await eventoDe(v, c.req.param("id"));
  const r = await finalizarGravacao(ev.id);
  await audit(sql, { userId: v.userId, entidade: "gravacao", entidadeId: ev.id, acao: "finalizar_sala", depois: { minutos: r.minutos, sessoes: r.sessoes } });
  return c.json(r, 201);
});

posReuniaoRoutes.post("/:id/plano", async (c) => {
  const ev = await eventoDe(c.get("viewer"), c.req.param("id"));
  return c.json(await gerarPlano(ev.id), 201);
});

/** Copiloto ao vivo: transcrição parcial → termômetro + sugestão (nada é gravado; o "Encerrar" da tela manda a transcrição inteira para /gravacao). */
const voz = z.object({ fala_pct: z.number(), maior_monologo_s: z.number(), energia: z.number(), energia_tendencia: z.number(), tom_variacao: z.number() });
const naoVerbal = z.object({
  janela_s: z.number(), consultor: voz.optional(), cliente: voz.optional(), interrupcoes: z.number().optional(), silencios_longos: z.number().optional(),
  rosto: z.object({ presente_pct: z.number(), sorriso_pct: z.number(), tensao_pct: z.number(), fora_pct: z.number(), acenos: z.number(), negacoes: z.number(), piscadas_min: z.number(), labios_pct: z.number() }).optional(),
  momentos: z.array(z.object({ sinal: z.string().max(120), trecho: z.string().max(300) })).max(6).optional(),
}).nullable().optional();
posReuniaoRoutes.post("/:id/copiloto", async (c) => {
  const ev = await eventoDe(c.get("viewer"), c.req.param("id"));
  const b = await body(c, z.object({ texto: z.string().trim().max(200_000).default(""), nao_verbal: naoVerbal }));
  if (b.texto.length < 40 && !b.nao_verbal) throw new AppError(422, "Ainda há pouca fala para ler.");
  return c.json(await lerAoVivoPorObjetivo(ev.id, b.texto, b.nao_verbal ?? null));
});
/** O objetivo da reunião ANTES de começar: o que ela tem de entregar (pilares) e como a IA está ligada (custo do dia). */
posReuniaoRoutes.get("/:id/objetivo", async (c) => {
  const ev = await eventoDe(c.get("viewer"), c.req.param("id"));
  const [x] = await sql<Record<string, any>[]>`SELECT ev.objetivo, ev.tipo, ev.titulo, k.tipo AS contrato_tipo FROM eventos ev LEFT JOIN contratos k ON k.id = ev.contrato_id WHERE ev.id = ${ev.id}`;
  const o = reuniaoD.objetivoDaReuniao({ objetivo: x?.objetivo, evento_tipo: x?.tipo, contrato_tipo: x?.contrato_tipo, titulo: x?.titulo });
  const d = reuniaoD.OBJETIVOS[o], p = await provedorVivo(), g = await gastoIAHoje();
  return c.json({ objetivo: o, escolhido: !!x?.objetivo, rotulo: d.rotulo, formula: d.formula, nota: d.nota, pilares: d.pilares.map((p) => ({ k: p.k, rotulo: p.rotulo, garantir: p.garantir })),
    opcoes: reuniaoD.OBJETIVOS_LISTA.map((k) => ({ k, rotulo: reuniaoD.OBJETIVOS[k].rotulo, formula: reuniaoD.OBJETIVOS[k].formula })),
    ia: { provedor: p?.tipo ?? null, max_por_reuniao: MAX_IA_POR_REUNIAO, gasto_hoje_usd: g.usd, teto_usd: g.teto } });
});
/** Trocar o objetivo (consultor da reunião ou gestor). null = volta a deduzir pelo tipo/contrato. */
posReuniaoRoutes.put("/:id/objetivo", async (c) => {
  const ev = await eventoDe(c.get("viewer"), c.req.param("id"));
  const b = await body(c, z.object({ objetivo: z.enum(["assessoria", "consultoria", "venda", "sucesso"]).nullable() }));
  await sql`UPDATE eventos SET objetivo = ${b.objetivo} WHERE id = ${ev.id}`;
  return c.json({ ok: true });
});

// ── fechamento (closer × lead) → CRM
/** O que já foi decidido e o que vai (ou foi) para o CRM nesta reunião. */
posReuniaoRoutes.get("/:id/crm", async (c) => {
  const ev = await eventoDe(c.get("viewer"), c.req.param("id"));
  return c.json({ configurado: crmConfigurado(), crm: ev.crm, envios: await enviosDoEvento(ev.id) });
});
posReuniaoRoutes.get("/:id/crm/etapas", async (c) => {
  await eventoDe(c.get("viewer"), c.req.param("id"));
  return c.json(crmConfigurado() ? await etapasCRM() : { funnels: [] });
});
const fechar = z.object({
  resultado: z.enum(Object.keys(CRM.RESULTADOS_FECHAMENTO) as [CRM.ResultadoFechamento, ...CRM.ResultadoFechamento[]]),
  motivo: z.string().trim().max(500).nullable().optional(),
  proximo_passo: z.string().trim().max(300).nullable().optional(),
  retorno_em: z.string().datetime({ offset: true }).nullable().optional(),
  stage_id: z.string().uuid().nullable().optional(),
  valor: z.number().min(0).max(100_000_000).nullable().optional(),
  /** colar o link do CRM na hora de encerrar, se não foi colado ao marcar */
  crm_link: z.string().trim().max(300).optional(),
  enviar: z.boolean().default(false),
});
posReuniaoRoutes.post("/:id/fechamento", async (c) => {
  const v = c.get("viewer");
  const ev = await eventoDe(v, c.req.param("id"));
  const { crm_link, enviar, ...f } = await body(c, fechar);
  if (f.resultado === "perdido" && !f.motivo) throw new AppError(422, "Diga o motivo da perda: é o que o time comercial usa para ajustar a abordagem.");
  if (crm_link) {
    const alvo = CRM.alvoDoLinkCRM(crm_link);
    if (!alvo) throw new AppError(422, "Cole o link do negócio ou do lead no CRM (…/deal/<id> ou …/lead/<id>).");
    await sql`UPDATE eventos SET crm = ${sql.json({ ...(ev.crm ?? {}), deal_id: undefined, lead_id: undefined, ...alvo, link: CRM.linkCRM(env.CRM_URL, alvo) } as never)} WHERE id = ${ev.id}`;
  }
  const r = await fecharReuniao(ev.id, f, v.nome);
  await audit(sql, { userId: v.userId, entidade: "evento", entidadeId: ev.id, acao: "fechamento", depois: r.fechamento });
  const envios = enviar && crmConfigurado() ? await enviarPendentes(ev.id) : await enviosDoEvento(ev.id);
  return c.json({ ...r, configurado: crmConfigurado(), envios }, 201);
});
posReuniaoRoutes.post("/:id/crm/enviar", async (c) => {
  const v = c.get("viewer");
  const ev = await eventoDe(v, c.req.param("id"));
  const envios = await enviarPendentes(ev.id);
  await audit(sql, { userId: v.userId, entidade: "evento", entidadeId: ev.id, acao: "crm_enviar", depois: { status: envios.map((x) => `${x.acao}:${x.status}`) } });
  return c.json({ envios });
});

const RESP = ["especialista", "cliente", "equipe", "sistema"] as const;
const passo = z.object({ titulo: z.string().trim().min(1).max(120), responsavel: z.enum(RESP), prazo_dias: z.number().int().min(1).max(90).default(7), frente: z.string().max(40).nullable().optional(), passos: z.array(z.string().trim().min(1).max(200)).max(5).optional() });
planosRoutes.patch("/:id", async (c) => {
  const v = c.get("viewer");
  const b = await body(c, z.object({ resumo: z.string().trim().min(1).max(4000).optional(), decisoes: z.array(z.string().trim().min(1).max(300)).max(20).optional(), proximos_passos: z.array(passo).max(30).optional(), licao_de_casa: z.array(z.union([z.string().trim().min(1).max(160), z.object({ titulo: z.string().trim().min(1).max(160), frente: z.string().max(40).nullable().optional(), passos: z.array(z.string().trim().min(1).max(200)).max(5).optional() })])).max(12).optional(), onde_paramos: z.string().trim().max(600).nullable().optional(), pontos_positivos: z.array(z.string().trim().min(1).max(300)).max(12).optional(), pontos_atencao: z.array(z.string().trim().min(1).max(300)).max(12).optional() }));
  const [p] = await sql<Row[]>`SELECT p.*, ev.especialista_id FROM planos p JOIN eventos ev ON ev.id = p.evento_id WHERE p.id = ${c.req.param("id")}`;
  if (!p) throw notFound("Plano não encontrado.");
  if (!podeNoContrato(v, p.especialista_id)) throw new AppError(403, "Plano de outro especialista.");
  exigirConduzPlano(v, p.especialista_id);
  // depois de aprovado, o texto do registro continua editável; o que virou tarefa se edita na tarefa
  if (p.aprovado_em && (b.proximos_passos || b.licao_de_casa)) throw new AppError(409, "Estas linhas já estão no plano do cliente: edite por lá.");
  const campos: Row = {};
  if (b.resumo) campos.resumo = b.resumo;
  if (b.decisoes) campos.decisoes = sql.json(b.decisoes);
  if (b.proximos_passos) campos.proximos_passos = sql.json(b.proximos_passos as never);
  if (b.licao_de_casa) campos.licao_de_casa = sql.json(b.licao_de_casa.map((x) => (typeof x === "string" ? { titulo: x } : x)) as never);
  if (b.onde_paramos !== undefined) campos.onde_paramos = b.onde_paramos || null;
  if (b.pontos_positivos) campos.pontos_positivos = sql.json(b.pontos_positivos);
  if (b.pontos_atencao) campos.pontos_atencao = sql.json(b.pontos_atencao);
  if (!Object.keys(campos).length) throw new AppError(400, "Nada para alterar.");
  await sql`UPDATE planos SET ${sql(campos)}, versao = versao + 1 WHERE id = ${p.id}`;
  await auditMudanca(sql, { userId: v.userId, entidade: "plano", entidadeId: p.id, antes: p, depois: b });
  return c.json({ ok: true });
});

planosRoutes.post("/:id/aprovar", async (c) => {
  const v = c.get("viewer");
  const [p] = await sql<Row[]>`SELECT p.id, ev.especialista_id FROM planos p JOIN eventos ev ON ev.id = p.evento_id WHERE p.id = ${c.req.param("id")}`;
  if (!p) throw notFound("Plano não encontrado.");
  if (!podeNoContrato(v, p.especialista_id)) throw new AppError(403, "Plano de outro especialista.");
  exigirConduzPlano(v, p.especialista_id);
  const n = await aprovarPlano(p.id, v.userId);
  await audit(sql, { userId: v.userId, entidade: "plano", entidadeId: p.id, acao: "aprovar", depois: { tarefas: n } });
  return c.json({ ok: true, tarefas: n });
});

// ── tarefas (cópia simplificada do plano-acao.routes do Litoral)
const date = z.string().refine(isIsoDate, "data inválida (AAAA-MM-DD)");
tarefasRoutes.get("/", async (c) => {
  const v = c.get("viewer");
  const q = query(c, z.object({ contrato: z.string().uuid().optional(), status: z.enum(["aberta", "feita", "cancelada"]).optional() }));
  const rows = await sql<Row[]>`SELECT t.*, k.especialista_id, cl.empresa AS cliente_empresa, cl.nome AS cliente_nome FROM tarefas t JOIN contratos k ON k.id = t.contrato_id JOIN clientes cl ON cl.id = k.cliente_id
    WHERE true ${q.contrato ? sql`AND t.contrato_id = ${q.contrato}` : sql``} ${q.status ? sql`AND t.status = ${q.status}` : sql``} ${v.papel === "especialista" ? sql`AND k.especialista_id = ${v.especialistaId}` : sql``}
    ORDER BY t.status = 'aberta' DESC, t.prazo NULLS LAST, t.criado_em`;
  return c.json({ items: rows });
});
tarefasRoutes.post("/", async (c) => {
  const v = c.get("viewer");
  const b = await body(c, z.object({ contrato_id: z.string().uuid(), titulo: z.string().trim().min(1).max(200), descricao: z.string().trim().max(2000).nullable().optional(), responsavel: z.enum(RESP).default("especialista"), prazo: date.nullable().optional() }));
  const [k] = await sql<Row[]>`SELECT especialista_id FROM contratos WHERE id = ${b.contrato_id}`;
  if (!k) throw notFound("Contrato não encontrado.");
  if (!podeNoContrato(v, k.especialista_id)) throw new AppError(403, "Contrato de outro especialista.");
  exigirConduzPlano(v, k.especialista_id);
  const [t] = await sql<Row[]>`INSERT INTO tarefas ${sql(b as Row)} RETURNING id`;
  await registrarSemFalhar(t.id, "criada", autorDe(v), { responsavel: b.responsavel, prazo: b.prazo ?? null });
  return c.json({ id: t.id }, 201);
});
tarefasRoutes.patch("/:id", async (c) => {
  const v = c.get("viewer");
  const b = await body(c, z.object({ status: z.enum(["aberta", "feita", "cancelada"]).optional(), titulo: z.string().trim().min(1).max(200).optional(), prazo: date.nullable().optional(), responsavel: z.enum(RESP).optional() }));
  const [t] = await sql<Row[]>`SELECT t.id, t.status, t.passos, t.titulo, t.prazo, t.responsavel, k.especialista_id FROM tarefas t JOIN contratos k ON k.id = t.contrato_id WHERE t.id = ${c.req.param("id")}`;
  if (!t) throw notFound("Tarefa não encontrada.");
  if (!podeNoContrato(v, t.especialista_id)) throw new AppError(403, "Tarefa de outro especialista.");
  exigirConduzPlano(v, t.especialista_id);
  if (!Object.keys(b).length) throw new AppError(400, "Nada para alterar.");
  const campos: Row = { ...b };
  if (b.status) campos.concluida_em = b.status === "feita" ? sql`now()` : null;
  await sql`UPDATE tarefas SET ${sql(campos)} WHERE id = ${t.id}`;
  const mudou = H.mudancas(t, { titulo: b.titulo, prazo: b.prazo, responsavel: b.responsavel });
  if (mudou.length) await registrarSemFalhar(t.id, "editada", autorDe(v), { mudou });
  if (b.status === "cancelada" && t.status !== "cancelada") await registrarSemFalhar(t.id, "excluida", autorDe(v));
  else if (b.status === "aberta" && t.status === "cancelada") await registrarSemFalhar(t.id, "restaurada", autorDe(v));
  else if (b.status && b.status !== t.status) await registrarSemFalhar(t.id, b.status === "feita" ? "concluida" : "reaberta", autorDe(v), { checklist: (t.passos ?? []).map((p: Row) => p.feito) });
  return c.json({ ok: true });
});
