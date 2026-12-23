/** Pendências do dia (o que o assistente — hoje o Merovíngio — aponta): reunião hoje → preparar, reunião sem transcrição, cliente sem contato, lição de casa atrasada, diagnóstico velho. */
import { SEM_HISTORICO } from "./historico.service.ts";
import { Hono } from "hono";
import { sql } from "../db.ts";
import { EVENTO_DO_CONTRATO } from "./encontros.sql.ts";
import { AppError } from "../lib/http.ts";

export const hojeRoutes = new Hono();
type Row = Record<string, any>;

hojeRoutes.get("/pendencias", async (c) => {
  const v = c.get("viewer");
  if (v.papel === "marketing") throw new AppError(403, "Sem acesso.");
  const so = v.papel === "especialista" ? sql`AND k.especialista_id = ${v.especialistaId}` : sql``;
  const soEv = v.papel === "especialista" ? sql`AND ev.especialista_id = ${v.especialistaId}` : sql``;
  const sem_transcricao = await sql<Row[]>`SELECT ev.id, ev.cliente_id, ev.titulo, ev.inicio, ev.especialista_id, cl.empresa, cl.nome AS cliente_nome FROM eventos ev JOIN clientes cl ON cl.id = ev.cliente_id LEFT JOIN gravacoes g ON g.evento_id = ev.id LEFT JOIN planos p ON p.evento_id = ev.id
    WHERE ev.tipo IN ('reuniao_cliente','encontro_consultoria','assessoria') AND ev.status IN ('marcado','realizado') AND ev.fim < now() AND ev.fim > now() - interval '14 days' AND p.aprovado_em IS NULL AND ${SEM_HISTORICO} AND NOT EXISTS (SELECT 1 FROM tarefas t WHERE t.evento_id = ev.id) ${soEv} ORDER BY ev.inicio DESC LIMIT 20`;
  // reunião que veio do Google sem dizer de quem é: sem isso não dá para montar o plano (só as da própria pessoa)
  const sem_cliente = v.especialistaId ? await sql<Row[]>`SELECT ev.id, ev.titulo, ev.inicio FROM eventos ev WHERE ev.especialista_id = ${v.especialistaId} AND ev.contrato_id IS NULL AND ev.tipo IN ('reuniao_cliente','encontro_consultoria','assessoria')
    AND ev.status IN ('marcado','realizado') AND ev.fim < now() AND ev.fim > now() - interval '7 days' AND EXISTS (SELECT 1 FROM contratos k WHERE k.especialista_id = ev.especialista_id AND k.status = 'ativo') ORDER BY ev.inicio DESC LIMIT 10` : [];
  const sem_contato = await sql<Row[]>`SELECT k.id AS contrato_id, k.cliente_id, k.especialista_id, cl.empresa, cl.nome AS cliente_nome, e.nome AS consultor,
      (SELECT max(ev.inicio) FROM eventos ev WHERE ${EVENTO_DO_CONTRATO} AND ev.status IN ('marcado','realizado') AND ev.inicio <= now()) AS ultima
    FROM contratos k JOIN clientes cl ON cl.id = k.cliente_id JOIN especialistas e ON e.id = k.especialista_id
    WHERE k.status = 'ativo' AND k.reunioes_por_mes > 0 ${so} AND NOT EXISTS (SELECT 1 FROM eventos ev WHERE ${EVENTO_DO_CONTRATO} AND ev.status = 'marcado' AND ev.inicio > now())
      AND NOT EXISTS (SELECT 1 FROM eventos ev WHERE ${EVENTO_DO_CONTRATO} AND ev.status IN ('marcado','realizado') AND ev.inicio > now() - interval '10 days') ORDER BY ultima NULLS FIRST LIMIT 30`;
  const licao_atrasada = await sql<Row[]>`SELECT t.id, t.titulo, t.prazo, k.cliente_id, cl.empresa, cl.nome AS cliente_nome FROM tarefas t JOIN contratos k ON k.id = t.contrato_id JOIN clientes cl ON cl.id = k.cliente_id
    WHERE t.responsavel = 'cliente' AND t.status = 'aberta' AND t.prazo < (now() AT TIME ZONE 'America/Sao_Paulo')::date ${so} ORDER BY t.prazo LIMIT 30`;
  const diagnostico_velho = await sql<Row[]>`SELECT k.id AS contrato_id, k.cliente_id, cl.empresa, cl.nome AS cliente_nome, (SELECT max(d.registrado_em) FROM diagnosticos d WHERE d.contrato_id = k.id) AS ultimo
    FROM contratos k JOIN clientes cl ON cl.id = k.cliente_id WHERE k.status = 'ativo' ${so} AND NOT EXISTS (SELECT 1 FROM diagnosticos d WHERE d.contrato_id = k.id AND d.registrado_em > (now() AT TIME ZONE 'America/Sao_Paulo')::date - 30) ORDER BY ultimo NULLS FIRST LIMIT 30`;
  // reunião acontecendo agora cuja leitura ao vivo (copiloto) está em "perdendo" ou abaixo de 40
  const reuniao_perdendo = await sql<Row[]>`SELECT ev.id, ev.sala, ev.titulo, ev.inicio, ev.especialista_id, ev.leitura_ao_vivo, ev.leitura_em, cl.empresa, cl.nome AS cliente_nome, e.nome AS consultor
    FROM eventos ev LEFT JOIN clientes cl ON cl.id = ev.cliente_id JOIN especialistas e ON e.id = ev.especialista_id
    WHERE ev.status = 'marcado' AND ev.inicio <= now() AND ev.fim > now() - interval '15 minutes' AND ev.leitura_em > now() - interval '20 minutes'
      AND (ev.leitura_ao_vivo->>'leitura' = 'perdendo' OR (ev.leitura_ao_vivo->>'nota')::int < 40) ${soEv} ORDER BY ev.leitura_em DESC LIMIT 10`;
  return c.json({ sem_cliente, sem_transcricao, sem_contato, licao_atrasada, diagnostico_velho, reuniao_perdendo });
});

/** Início: capacidade operacional por canal (como o app.place2u.com.br) — clientes e consultores do canal, contratos por tipo
 * e a capacidade de carteira (especialistas.capacidade) dos consultores que atendem o canal. */
hojeRoutes.get("/canais", async (c) => {
  const itens = await sql<Row[]>`SELECT x AS canal, count(DISTINCT k.cliente_id)::int AS clientes, count(DISTINCT k.especialista_id)::int AS consultores,
      count(*) FILTER (WHERE k.tipo = 'assessoria')::int AS assessoria, count(*) FILTER (WHERE k.tipo = 'consultoria')::int AS consultoria,
      (SELECT coalesce(sum(cap), 0)::int FROM (SELECT DISTINCT k2.especialista_id, e.capacidade AS cap FROM contratos k2 JOIN especialistas e ON e.id = k2.especialista_id, unnest(k2.canais) y WHERE k2.status = 'ativo' AND y = x) s) AS capacidade
    FROM contratos k, unnest(k.canais) x WHERE k.status = 'ativo' GROUP BY x ORDER BY clientes DESC`;
  const [t] = await sql<Row[]>`SELECT (SELECT count(*)::int FROM clientes) AS clientes, (SELECT count(*)::int FROM clientes cl WHERE NOT EXISTS (SELECT 1 FROM contratos k WHERE k.cliente_id = cl.id AND k.status = 'ativo')) AS sem_contrato`;
  return c.json({ items: itens, ...t });
});
