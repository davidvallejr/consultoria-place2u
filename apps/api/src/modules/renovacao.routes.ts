/**
 * /api/saude/renovacoes: contratos perto do fim, registros da ficha (problemas da operação e benefícios) e o kit da conversa.
 * Alcance e quem escreve são os mesmos da saúde do cliente: diretoria, heads e CS veem todos; os demais, os clientes que atendem;
 * consultor, CS e head registram. Benefício com custo abre um pedido na Central de Decisões. O cliente nunca chega aqui.
 */
import { Hono, type Context } from "hono";
import { z } from "zod";
import { renovacao as R, todaySP } from "@place2u/domain";
import { sql } from "../db.ts";
import type { Viewer } from "../lib/auth.ts";
import { audit } from "../lib/audit.ts";
import { AppError, body, forbidden, notFound } from "../lib/http.ts";
import { abrir } from "./decisoes.service.ts";
import { contratosPerto, kitDoContrato, registrosDoCliente } from "./renovacao.service.ts";
import { meusClientes, muda } from "./saude.routes.ts";

export const renovacaoRoutes = new Hono();
type Row = Record<string, any>;
renovacaoRoutes.use("*", async (c, next) => {
  if (!["admin", "head", "especialista"].includes(c.get("viewer").papel)) throw forbidden("A renovação é da equipe que atende.");
  await next();
});

renovacaoRoutes.get("/", async (c) => {
  const v = c.get("viewer"), hoje = todaySP(), meus = await meusClientes(v);
  return c.json({ hoje, muda: muda(v), contratos: await contratosPerto(hoje, meus && [...meus]) });
});

async function alcanca(c: Context, escreve = false) {
  const v = c.get("viewer") as Viewer, id = c.req.param("id") ?? "";
  const meus = z.string().uuid().safeParse(id).success ? await meusClientes(v) : new Set<string>();
  const ks = meus && !meus.has(id) ? [] : await sql<Row[]>`SELECT k.id, k.tipo, to_char(k.fim, 'YYYY-MM-DD') AS fim, e.nome AS consultor, coalesce(nullif(cl.empresa, ''), cl.nome) AS cliente
    FROM contratos k JOIN clientes cl ON cl.id = k.cliente_id JOIN especialistas e ON e.id = k.especialista_id WHERE k.cliente_id = ${id} AND k.status = 'ativo' ORDER BY k.fim`;
  if (!ks.length) throw notFound("Cliente sem contrato ativo ou fora da sua carteira.");
  if (escreve && !muda(v)) throw forbidden("Quem registra é o consultor, o Sucesso do cliente ou o head.");
  return { v, id, ks };
}
const ficha = async (c: Context) => {
  const { v, id, ks } = await alcanca(c), hoje = todaySP();
  return { cliente_id: id, cliente: ks[0]!.cliente as string, muda: muda(v), registros: await registrosDoCliente(id),
    contratos: ks.map((k) => ({ id: k.id as string, tipo: k.tipo as string, fim: k.fim as string, consultor: k.consultor as string, dias: R.diasAte(k.fim, hoje), marco: R.marcoDe(k.fim, hoje) })) };
};
renovacaoRoutes.get("/:id", async (c) => c.json(await ficha(c)));
renovacaoRoutes.get("/:id/kit/:contrato", async (c) => {
  const { ks } = await alcanca(c), k = ks.find((x) => x.id === c.req.param("contrato"));
  if (!k) throw notFound("Contrato não encontrado.");
  return c.json(await kitDoContrato(k.id));
});

renovacaoRoutes.post("/:id/registros", async (c) => {
  const { v, id, ks } = await alcanca(c, true);
  const b = await body(c, z.object({ tipo: z.enum(R.TIPOS_REGISTRO), texto: z.string().trim().min(5, "Escreva o registro.").max(600), tem_custo: z.boolean().default(false),
    /** por que vale a pena: vai para quem aprova */ justificativa: z.string().trim().max(1000).default("") }));
  if (b.tem_custo && b.tipo === "problema") throw new AppError(422, "Só benefício tem custo.");
  if (b.tem_custo && b.justificativa.length < 10) throw new AppError(422, "Explique quanto custa e por que vale a pena: a diretoria ou o head vai decidir.");
  const decisao = b.tem_custo ? await abrir({ tipo: "renegociacao", titulo: `Benefício na renovação de ${ks[0]!.cliente}`.slice(0, 160), cliente_id: id, motivo: null, relato: b.texto, recomendacao: b.justificativa, risco: "medio", prazo_dias: 2 }, ks[0]!.id, { id: v.userId, nome: v.nome }) : null;
  const [r] = await sql<{ id: string }[]>`INSERT INTO renovacao_registros ${sql({ cliente_id: id, tipo: b.tipo, texto: b.texto, tem_custo: b.tem_custo, decisao_id: decisao, por: v.userId, por_nome: v.nome })} RETURNING id`;
  await audit(sql, { userId: v.userId, entidade: "cliente", entidadeId: id, acao: "renovacao_registro", depois: { id: r!.id, ...b } });
  return c.json(await ficha(c), 201);
});
/** resolvido, entregue ou não vale mais: sai do kit e fica no histórico */
renovacaoRoutes.post("/:id/registros/:reg/encerrar", async (c) => {
  const { v, id } = await alcanca(c, true), reg = c.req.param("reg");
  const [r] = z.string().uuid().safeParse(reg).success ? await sql`UPDATE renovacao_registros SET encerrado_em = now(), encerrado_por = ${v.nome} WHERE id = ${reg} AND cliente_id = ${id} AND encerrado_em IS NULL RETURNING id` : [];
  if (!r) throw notFound("Registro não encontrado ou já encerrado.");
  await audit(sql, { userId: v.userId, entidade: "cliente", entidadeId: id, acao: "renovacao_encerrar", depois: { id: reg } });
  return c.json(await ficha(c));
});
