/**
 * Processo de treinamento por contrato (montado em /contratos): a biblioteca inteira organizada nas fases da jornada
 * (kickoff → implantação → mês 1 → mês 2 → contínuo · renovação · reativação), filtrada pelo perfil do cliente
 * (nicho · UF/região · faixa de faturamento · canais), e o botão que transforma os treinos da fase em tarefas
 * (deveres de casa do cliente e rotina da equipe). Tudo que já virou tarefa aparece marcado.
 */
import { Hono } from "hono";
import { z } from "zod";
import { FASES, addDaysIso, faixaFaturamento, faseDoContrato, normalizarNicho, regiaoDe, todaySP, treinoServe, type Fase } from "@place2u/domain";
import { sql } from "../db.ts";
import { body, notFound, AppError } from "../lib/http.ts";
import { podeNoContrato, exigirConduzPlano } from "../lib/auth.ts";
import { aplicarTreino } from "./treinos.routes.ts";
import { autorDe, relatorio } from "./evidencias.service.ts";
import { enviarLicoes } from "./licoes.service.ts";
import { salvarItem } from "./jornada.service.ts";
import { isIsoDate } from "@place2u/domain";

export const processoRoutes = new Hono();
type Row = Record<string, any>;
const RESP = ["especialista", "cliente", "equipe", "sistema"] as const;

async function contratoDoViewer(c: any) {
  const v = c.get("viewer");
  if (v.papel === "marketing") throw new AppError(403, "Sem acesso.");
  const [k] = await sql<Row[]>`SELECT k.id, k.inicio, k.canais, k.especialista_id, cl.nicho, cl.uf, cl.faturamento_medio, cl.nivel FROM contratos k JOIN clientes cl ON cl.id = k.cliente_id WHERE k.id = ${c.req.param("id")}`;
  if (!k) throw notFound("Contrato não encontrado.");
  if (!podeNoContrato(v, k.especialista_id)) throw new AppError(403, "Contrato de outro consultor.");
  return k;
}
const perfilDe = (k: Row) => ({ nicho: k.nicho, nicho_canonico: normalizarNicho(k.nicho), uf: k.uf, regiao: regiaoDe(k.uf), faturamento_medio: k.faturamento_medio == null ? null : Number(k.faturamento_medio), faixa: faixaFaturamento(k.faturamento_medio == null ? null : Number(k.faturamento_medio)), nivel: k.nivel, canais: (k.canais ?? []) as string[] });

processoRoutes.get("/:id/processo", async (c) => {
  const k = await contratoDoViewer(c);
  const perfil = perfilDe(k);
  const treinos = await sql<Row[]>`SELECT id, titulo, frente, descricao, responsavel, prazo_dias, canal, nivel, fase, semana, nichos, ufs, faixas, fonte, jsonb_array_length(passos) AS passos, jsonb_array_length(midias) AS midias FROM treinos WHERE ativo ORDER BY semana NULLS LAST, responsavel = 'cliente' DESC, titulo`;
  const feitas = await sql<Row[]>`SELECT id, treino_id, status FROM tarefas WHERE contrato_id = ${k.id} AND treino_id IS NOT NULL AND status <> 'cancelada'`;
  const porTreino = new Map(feitas.map((t) => [t.treino_id, t]));
  const inicio = String(k.inicio).slice(0, 10), hoje = todaySP();
  const fases = FASES.map((f) => {
    const itens = treinos.filter((t) => t.fase === f.id).map((t) => ({ ...t, serve: treinoServe(t, perfil), tarefa_id: porTreino.get(t.id)?.id ?? null, tarefa_status: porTreino.get(t.id)?.status ?? null }));
    return { ...f, treinos: itens, servem: itens.filter((t) => t.serve).length, aplicados: itens.filter((t) => t.tarefa_id).length, feitos: itens.filter((t) => t.tarefa_status === "feita").length };
  });
  const soltos = treinos.filter((t) => !t.fase).map((t) => ({ ...t, serve: treinoServe(t, perfil), tarefa_id: porTreino.get(t.id)?.id ?? null, tarefa_status: porTreino.get(t.id)?.status ?? null }));
  return c.json({ perfil, fase_atual: faseDoContrato(inicio, hoje), dia: Math.max(1, Math.round((Date.parse(hoje) - Date.parse(inicio)) / 86400_000) + 1), fases, sem_fase: soltos });
});

/** Aplica os treinos que servem ao perfil (de uma fase, de uma lista de ids, só de certos responsáveis) como tarefas do contrato. */
processoRoutes.post("/:id/processo/aplicar", async (c) => {
  const k = await contratoDoViewer(c);
  exigirConduzPlano(c.get("viewer"), k.especialista_id);
  const b = await body(c, z.object({ fase: z.enum(FASES.map((f) => f.id) as [Fase, ...Fase[]]).optional(), ids: z.array(z.string().max(80)).max(300).optional(), responsaveis: z.array(z.enum(RESP)).min(1).default(["cliente", "especialista", "equipe"]), incluir_fora_do_perfil: z.boolean().default(false) }));
  if (!b.fase && !b.ids?.length) throw new AppError(400, "Diga a fase ou os treinos.");
  const perfil = perfilDe(k);
  const ja = new Set((await sql<Row[]>`SELECT treino_id FROM tarefas WHERE contrato_id = ${k.id} AND treino_id IS NOT NULL AND status <> 'cancelada'`).map((t) => t.treino_id));
  const treinos = await sql<Row[]>`SELECT * FROM treinos WHERE ativo ${b.fase ? sql`AND fase = ${b.fase}` : sql``} ${b.ids?.length ? sql`AND id = ANY(${b.ids})` : sql``} ORDER BY semana NULLS LAST, titulo`;
  const inicio = String(k.inicio).slice(0, 10), hoje = todaySP();
  const ids: string[] = [];
  for (const t of treinos) {
    if (ja.has(t.id) || !b.responsaveis.includes(t.responsavel)) continue;
    if (!b.incluir_fora_do_perfil && !b.ids?.length && !treinoServe(t, perfil)) continue;
    // prazo: a semana do treino contada do início do contrato, nunca antes de hoje + prazo
    const pelaSemana = t.semana ? addDaysIso(inicio, (t.semana - 1) * 7 + t.prazo_dias) : null;
    const prazo = pelaSemana && pelaSemana > addDaysIso(hoje, t.prazo_dias) ? pelaSemana : addDaysIso(hoje, t.prazo_dias);
    const id = await aplicarTreino(t, k.id, { prazo, por: autorDe(c.get("viewer")) });
    // aplicado em lote pelo processo = recomendado na jornada; obrigatório é o que o consultor combina com o cliente
    if (t.responsavel === "cliente") await salvarItem(k.id, { tipo: "tarefa", ref_id: id, obrigatorio: false }, c.get("viewer").userId);
    ids.push(id);
  }
  return c.json({ aplicados: ids.length, tarefa_ids: ids }, 201);
});

/** Relatório do plano (o que foi orientado e entregue no período). `dossie=1`: trilha completa + conferência da corrente de provas. */
processoRoutes.get("/:id/relatorio", async (c) => {
  const k = await contratoDoViewer(c);
  const de = c.req.query("de"), ate = c.req.query("ate");
  if ((de && !isIsoDate(de)) || (ate && !isIsoDate(ate))) throw new AppError(422, "Período inválido (AAAA-MM-DD).");
  const [cl] = await sql<Row[]>`SELECT cl.nome, cl.empresa, cl.cnpj, k.inicio, k.fim, k.tipo, e.nome AS consultor FROM contratos k JOIN clientes cl ON cl.id = k.cliente_id JOIN especialistas e ON e.id = k.especialista_id WHERE k.id = ${k.id}`;
  return c.json({ contrato: { id: k.id, ...cl }, gerado_em: new Date().toISOString(), ...(await relatorio(k.id, { de: de || undefined, ate: ate || undefined, completo: c.req.query("dossie") === "1" })) });
});
/** Botão "Enviar ao cliente": deveres de casa abertos (ou os escolhidos) no WhatsApp dele. */
processoRoutes.post("/:id/enviar-licoes", async (c) => {
  const k = await contratoDoViewer(c);
  const b = await body(c, z.object({ tarefas: z.array(z.string().uuid()).max(50).optional() }));
  const n = await enviarLicoes(k.id, b.tarefas);
  if (n === -1) throw new AppError(422, "Cliente sem WhatsApp cadastrado. Preencha o telefone na ficha.");
  if (!n) throw new AppError(422, "Nenhum dever de casa em aberto para enviar.");
  return c.json({ ok: true, enviados: n });
});
