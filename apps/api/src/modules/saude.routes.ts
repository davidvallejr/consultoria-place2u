/**
 * /api/saude — Acompanhamento › Clientes: a cor de cada cliente (sistema + equipe), o quadro e a mudança de situação.
 *  - vê tudo: diretoria, heads e Sucesso do cliente; os demais, só os clientes que atendem (contrato ou equipe do cliente);
 *  - muda: diretoria, head, consultor e CS, sempre com motivo. Vale 14 dias e fica no histórico;
 *  - marcar Crítico abre um caso S.E.L.O. quando o cliente ainda não tem um aberto.
 * O cliente nunca chega aqui, e a nota que ele deu só aparece para a gestão.
 */
import { Hono, type Context } from "hono";
import { z } from "zod";
import { addDaysIso, saude as S, selo, todaySP } from "@place2u/domain";
import { sql } from "../db.ts";
import type { Viewer } from "../lib/auth.ts";
import { audit } from "../lib/audit.ts";
import { AppError, body, forbidden, notFound } from "../lib/http.ts";
import { leiturasDaCarteira } from "./merovingio.routes.ts";
import { lerCaso, registrarCaso } from "./selo.routes.ts";

export const saudeRoutes = new Hono();
type Row = Record<string, any>;
export const gestao = (v: Viewer) => v.isAdmin || v.papel === "head";
const veTodos = (v: Viewer) => gestao(v) || v.tipo === "cs";
export const muda = (v: Viewer) => !v.verComo && (v.telas?.["/acompanhamento"] ?? "editar") === "editar" && (gestao(v) || v.tipo === "cs" || v.tipo === "consultor");

saudeRoutes.use("*", async (c, next) => {
  if (!["admin", "head", "especialista"].includes(c.get("viewer").papel)) throw forbidden("A saúde dos clientes é da equipe que atende.");
  await next();
});

/** null = todos; senão, os clientes que a pessoa atende (contrato ativo ou equipe do cliente) */
export const meusClientes = async (v: Viewer): Promise<Set<string> | null> => veTodos(v) ? null
  : new Set((await sql<Row[]>`SELECT cliente_id FROM contratos WHERE especialista_id = ${v.especialistaId} AND status = 'ativo' UNION SELECT cliente_id FROM cliente_equipe WHERE especialista_id = ${v.especialistaId}`).map((r) => r.cliente_id as string));

/** os clientes ativos que a pessoa acompanha, um por cliente (com dois contratos, vale o que está pior) */
async function clientes(v: Viewer) {
  const { hoje, leituras } = await leiturasDaCarteira();
  const meus = await meusClientes(v);
  const peso = { vermelho: 2, amarelo: 1, verde: 0 }, por = new Map<string, (typeof leituras)[number]>();
  for (const l of leituras) {
    if (meus && !meus.has(l.cliente_id)) continue;
    const a = por.get(l.cliente_id);
    if (!a || peso[l.saude.cor] > peso[a.saude.cor]) por.set(l.cliente_id, l);
  }
  const items = [...por.values()].map((l) => {
    const s = gestao(v) ? l.saude : S.semReservado(l.saude);
    return {
      cliente_id: l.cliente_id as string, cliente: l.cliente as string, especialista_id: l.especialista_id as string, consultor: l.consultor as string, saude: s, motivo: S.motivoDaCor(s),
      proxima_acao: s.situacao?.proxima_acao ?? l.caminho.jogadas[0]?.titulo ?? null, ultimo_encontro: l.ultimo_encontro, proximo_encontro: l.proximo_encontro,
    };
  }).sort((a, b) => peso[b.saude.cor] - peso[a.saude.cor] || b.saude.motivos.length - a.saude.motivos.length || a.cliente.localeCompare(b.cliente));
  return { hoje, items };
}

saudeRoutes.get("/", async (c) => {
  const v = c.get("viewer"), { hoje, items } = await clientes(v);
  return c.json({ hoje, muda: muda(v), time: veTodos(v), clientes: items, decisoes: S.decisoesDoDia(items, hoje, gestao(v)) });
});

async function umCliente(c: Context) {
  const v = c.get("viewer") as Viewer, id = c.req.param("id") ?? "";
  const x = z.string().uuid().safeParse(id).success ? (await clientes(v)).items.find((i) => i.cliente_id === id) : null;
  if (!x) throw notFound("Cliente sem contrato ativo ou fora da sua carteira.");
  return { v, id, x };
}
const caso = async (id: string) => {
  const cs = await sql<Row[]>`SELECT * FROM selo_casos WHERE cliente_id = ${id} AND NOT arquivado ORDER BY criado_em DESC`;
  return cs.map((k) => lerCaso(k)).find((k) => k.indice < 4)?.id as string | undefined ?? null;
};
const detalhe = async (c: Context) => {
  const { v, id, x } = await umCliente(c);
  const historico = await sql<Row[]>`SELECT id, cor, motivo, proxima_acao, leitura, por_nome, em, to_char(vale_ate, 'YYYY-MM-DD') AS vale_ate, encerrada_em FROM cliente_situacoes WHERE cliente_id = ${id} ORDER BY em DESC LIMIT 30`;
  return { ...x, muda: muda(v), pode_em_dia: S.podeEmDia(x.saude), caso_aberto: await caso(id), historico };
};
saudeRoutes.get("/:id", async (c) => c.json(await detalhe(c)));

saudeRoutes.post("/:id/situacao", async (c) => {
  const { v, id, x } = await umCliente(c);
  if (!muda(v)) throw forbidden("Quem muda a situação é o consultor, o Sucesso do cliente ou o head.");
  const b = await body(c, z.object({
    cor: z.enum(["verde", "amarelo", "vermelho"]), motivo: z.string().trim().min(5, "Escreva o motivo.").max(600), proxima_acao: z.string().trim().max(300).nullish(),
    /** o tipo de problema do caso S.E.L.O., pedido ao marcar Crítico sem caso aberto */ problema: z.number().int().min(0).max(selo.TIPOS.length - 1).optional(),
  }));
  if (b.cor === "verde" && !S.podeEmDia(x.saude)) throw new AppError(422, "Este cliente mostrou insatisfação há pouco tempo. Resolva com ele antes: até lá, o melhor é Acompanhar.");
  if (b.cor !== "verde" && !b.proxima_acao) throw new AppError(422, "Diga qual é a próxima ação.");
  const aberto = b.cor === "vermelho" ? await caso(id) : null;
  if (b.cor === "vermelho" && !aberto && b.problema === undefined) throw new AppError(422, "Escolha o tipo de problema: Crítico abre um caso S.E.L.O.");
  await sql`INSERT INTO cliente_situacoes ${sql({ cliente_id: id, cor: b.cor, motivo: b.motivo, proxima_acao: b.proxima_acao || null, leitura: x.saude.calculada, por: v.userId, por_nome: v.nome, vale_ate: addDaysIso(todaySP(), S.DIAS_SITUACAO) })}`;
  await audit(sql, { userId: v.userId, entidade: "cliente", entidadeId: id, acao: "situacao", depois: b });
  if (b.cor === "vermelho") {
    if (!aberto) await registrarCaso(v, { cliente_id: id, tipo: b.problema!, titulo: b.motivo.slice(0, 300), nivel: 1 }, x.cliente, x.especialista_id); // o head é avisado pelo próprio caso
    if (v.especialistaId !== x.especialista_id) await sql`INSERT INTO notificacoes (especialista_id, tipo, titulo, texto, link) VALUES (${x.especialista_id}, 'situacao', ${`${x.cliente} foi marcado como Crítico`.slice(0, 200)}, ${`${b.motivo} Próxima ação: ${b.proxima_acao}`.slice(0, 1000)}, ${`/clientes/${id}`})`;
  }
  return c.json(await detalhe(c), 201);
});

/** desfaz a marcação: a cor volta a ser a do sistema (o histórico fica) */
saudeRoutes.delete("/:id/situacao", async (c) => {
  const { v, id } = await umCliente(c);
  if (!muda(v)) throw forbidden("Quem muda a situação é o consultor, o Sucesso do cliente ou o head.");
  await sql`UPDATE cliente_situacoes SET encerrada_em = now() WHERE cliente_id = ${id} AND encerrada_em IS NULL AND vale_ate >= ${todaySP()}`;
  await audit(sql, { userId: v.userId, entidade: "cliente", entidadeId: id, acao: "situacao_tirar" });
  return c.json(await detalhe(c));
});
