/** Painel do gestor (/api/dinamica?de=&ate=): por especialista, horas por tipo no período, reuniões × cota dos contratos ativos, tarefas atrasadas e próximos 7 dias sem janela. */
import { Hono } from "hono";
import { z } from "zod";
import { DIAS_SEMANA, addDaysIso, diaSemanaDe, horaSP, isIsoDate, todaySP, type Janelas } from "@place2u/domain";
import { sql } from "../db.ts";
import { query, AppError } from "../lib/http.ts";

export const dinamicaRoutes = new Hono();
type Row = Record<string, any>;
const date = z.string().refine(isIsoDate, "data inválida (AAAA-MM-DD)");

dinamicaRoutes.get("/", async (c) => {
  const v = c.get("viewer");
  if (v.papel === "marketing") throw new AppError(403, "Sem acesso.");
  const hoje = todaySP();
  const q = query(c, z.object({ de: date.default(hoje.slice(0, 8) + "01"), ate: date.default(addDaysIso(hoje.slice(0, 8) + "01", 31)) }));
  const deIso = horaSP(q.de, "00:00"), ateIso = horaSP(addDaysIso(q.ate, 1), "00:00");
  const so = v.papel === "especialista" ? sql`AND e.id = ${v.especialistaId}` : sql``;
  const especialistas = await sql<Row[]>`SELECT e.id, e.nome, e.cor, e.funcao, e.janelas FROM especialistas e WHERE e.ativo ${so} ORDER BY e.funcao = 'especialista' DESC, e.ordem, e.nome`;
  // horas por tipo: na linha do dono E na de cada participante (escalação conta para o especialista e para o consultor)
  const horas = await sql<Row[]>`SELECT p.pessoa AS especialista_id, ev.tipo, round(sum(extract(epoch FROM (ev.fim - ev.inicio)) / 3600)::numeric, 1)::float AS horas, count(*)::int AS n
    FROM eventos ev CROSS JOIN LATERAL (SELECT ev.especialista_id AS pessoa UNION SELECT unnest(ev.participantes)) p
    WHERE ev.status <> 'cancelado' AND ev.inicio < ${ateIso} AND ev.fim > ${deIso} GROUP BY 1, 2`;
  const contratos = await sql<Row[]>`SELECT k.id, k.especialista_id, k.reunioes_por_mes, cl.empresa, cl.nome AS cliente_nome,
      (SELECT count(*)::int FROM eventos ev WHERE ev.contrato_id = k.id AND ev.tipo IN ('reuniao_cliente','encontro_consultoria','assessoria') AND ev.status <> 'cancelado' AND ev.inicio < ${ateIso} AND ev.fim > ${deIso}) AS marcadas
    FROM contratos k JOIN clientes cl ON cl.id = k.cliente_id WHERE k.status = 'ativo' ORDER BY cl.nome`;
  const atrasadas = await sql<Row[]>`SELECT k.especialista_id, t.id, t.titulo, t.prazo, t.responsavel, cl.empresa, cl.nome AS cliente_nome FROM tarefas t JOIN contratos k ON k.id = t.contrato_id JOIN clientes cl ON cl.id = k.cliente_id
    WHERE t.status = 'aberta' AND t.prazo < ${hoje} ORDER BY t.prazo`;
  const proximos7 = Array.from({ length: 7 }, (_, i) => addDaysIso(hoje, i + 1));
  return c.json({
    de: q.de, ate: q.ate, hoje,
    especialistas: especialistas.map((e) => ({
      id: e.id, nome: e.nome, cor: e.cor, funcao: e.funcao,
      horas: Object.fromEntries(horas.filter((h) => h.especialista_id === e.id).map((h) => [h.tipo, { horas: h.horas, n: h.n }])),
      contratos: contratos.filter((k) => k.especialista_id === e.id).map((k) => ({ id: k.id, cliente: k.empresa || k.cliente_nome, marcadas: k.marcadas, cota: k.reunioes_por_mes })),
      tarefas_atrasadas: atrasadas.filter((t) => t.especialista_id === e.id).map((t) => ({ id: t.id, titulo: t.titulo, prazo: t.prazo, responsavel: t.responsavel, cliente: t.empresa || t.cliente_nome })),
      // dias dos próximos 7 em que não há nenhuma faixa aberta (fim de semana conta só se nunca houver janela)
      dias_sem_janela: proximos7.filter((d) => !((e.janelas as Janelas)?.[diaSemanaDe(d)] ?? []).length && DIAS_SEMANA.indexOf(diaSemanaDe(d)) % 6 !== 0),
    })),
  });
});
