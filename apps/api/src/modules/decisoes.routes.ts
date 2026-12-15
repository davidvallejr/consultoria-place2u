/** Central de Decisões: quem cuida do cliente abre o pedido; a diretoria e o head decidem. Regras em domain/decisoes.ts. */
import { Hono, type Context } from "hono";
import { z } from "zod";
import { decisoes as D } from "@place2u/domain";
import { sql } from "../db.ts";
import { AppError, body, notFound } from "../lib/http.ts";
import { podeNoContrato, type Viewer } from "../lib/auth.ts";
import { lerCliente } from "./comportamento.service.ts";
import { abrir, analisar, complementar, concluir, contratoDoCliente, decidir, lerComIA, precedentes, type Pedido } from "./decisoes.service.ts";

type Row = Record<string, any>;
const chaves = <T extends object>(o: T) => Object.keys(o) as [keyof T & string, ...(keyof T & string)[]];
const aprova = (v: Viewer) => v.isAdmin || v.papel === "head";
const eu = (c: Context) => { const v = c.get("viewer"); return { id: v.userId, nome: v.nome }; };

export const decisoesRoutes = new Hono();
decisoesRoutes.use("*", async (c, next) => { if (!["admin", "head", "especialista"].includes(c.get("viewer").papel)) throw new AppError(403, "Sem acesso."); await next(); });

const texto = (min: number, aviso: string) => z.string().trim().min(min, aviso).max(2000);
const PEDIDO = z.object({
  tipo: z.enum(chaves(D.TIPOS)), titulo: z.string().trim().max(160).default(""), cliente_id: z.string().uuid().nullish(), motivo: z.enum(chaves(D.MOTIVOS)).nullish(), relato: texto(10, "Conte o que aconteceu, em uma frase ou mais."),
  recomendacao: z.string().trim().max(1000).default(""), risco: z.enum(chaves(D.RISCOS)).default("medio"), prazo_dias: z.number().int().min(1).max(30).default(2),
});
/** confere o pedido e o acesso ao cliente. Simular pode ser sem cliente; registrar cancelamento, não. */
async function lerPedido(c: Context, simular: boolean): Promise<{ p: Pedido; contrato: string | null }> {
  const v = c.get("viewer"), b = await body(c, PEDIDO), cancela = b.tipo === "cancelamento";
  if (cancela && !b.motivo) throw new AppError(422, "Escolha o motivo que o cliente deu.");
  if (cancela && !b.cliente_id && !simular) throw new AppError(422, "Escolha o cliente.");
  if (!cancela && (b.titulo.length < 3 || b.recomendacao.length < 10)) throw new AppError(422, "Dê um título e escreva o que você recomenda.");
  const k = b.cliente_id ? await contratoDoCliente(b.cliente_id) : null;
  if (b.cliente_id && !k) throw notFound("Cliente não encontrado.");
  if (k && !podeNoContrato(v, k.especialista_id)) throw new AppError(403, "Este cliente não é da sua carteira.");
  return { p: { ...b, titulo: cancela ? `Cancelamento de ${k?.cliente ?? "exemplo"}` : b.titulo, cliente_id: b.cliente_id ?? null, motivo: cancela ? b.motivo! : null }, contrato: k?.id ?? null };
}
/** quem decide vê tudo; os outros, o que abriram e o dos próprios clientes */
const visiveis = (v: Viewer, id: string | null = null) => sql<Row[]>`SELECT d.*, to_char(d.prazo, 'YYYY-MM-DD') AS prazo, coalesce(cl.empresa, cl.nome) AS cliente FROM decisoes d LEFT JOIN clientes cl ON cl.id = d.cliente_id LEFT JOIN contratos k ON k.id = d.contrato_id
  WHERE (${id}::uuid IS NULL OR d.id = ${id}) AND (${aprova(v) || v.agendaDeTodos} OR d.por = ${v.userId} OR k.especialista_id = ${v.especialistaId})
  ORDER BY (d.status IN ('aberta','revisao')) DESC, d.prazo, d.criado_em DESC LIMIT 500`;
async function uma(c: Context): Promise<Row> {
  const id = c.req.param("id") ?? ""; if (!z.string().uuid().safeParse(id).success) throw notFound("Decisão não encontrada.");
  const [d] = await visiveis(c.get("viewer"), id); if (!d) throw notFound("Decisão não encontrada.");
  return d;
}
const soQuemAprova = (c: Context) => { if (!aprova(c.get("viewer"))) throw new AppError(403, "Só a diretoria e o head decidem."); };
const ficha = async (c: Context) => { const d = await uma(c); return { ...d, precedentes: aprova(c.get("viewer")) ? await precedentes(d.tipo, d.motivo, d.id) : [] }; };

decisoesRoutes.get("/", async (c) => {
  const v = c.get("viewer"), itens = await visiveis(v);
  const [p] = v.isAdmin ? await sql<{ n: number }[]>`SELECT count(*)::int AS n FROM dna_criterios WHERE status = 'proposta'` : [];
  return c.json({ itens: itens.map(({ analise, historico, leitura_ia, relato, ...d }) => ({ ...d, risco: analise.risco })), decide: aprova(v), criterios: p?.n ?? 0 });
});
/** Mesa (só quem decide): clientes de consultoria que mudaram o jeito de usar o produto e o serviço. O Merovíngio e o onboarding vêm das rotas deles. */
decisoesRoutes.get("/mesa", async (c) => {
  soQuemAprova(c);
  // ponytail: uma leitura por cliente ativo (2 consultas cada); com centenas de contratos, guardar a leitura num job diário
  const ks = await sql<Row[]>`SELECT DISTINCT ON (k.cliente_id) k.cliente_id, coalesce(cl.empresa, cl.nome) AS cliente, e.nome AS consultor FROM contratos k JOIN clientes cl ON cl.id = k.cliente_id JOIN especialistas e ON e.id = k.especialista_id WHERE k.status = 'ativo' ORDER BY k.cliente_id, k.inicio DESC`;
  const clientes = [];
  for (let i = 0; i < ks.length; i += 8) for (const [k, l] of await Promise.all(ks.slice(i, i + 8).map(async (k) => [k, await lerCliente(k.cliente_id)] as const))) if (l.principal) clientes.push({ ...k, observado: l.observado, principal: l.principal, confianca: l.confianca });
  return c.json({ clientes });
});
/** simulação: devolve a análise e não grava nada, não avisa ninguém */
decisoesRoutes.post("/simular", async (c) => { const { p, contrato } = await lerPedido(c, true); return c.json(await analisar(p, contrato)); });
decisoesRoutes.post("/", async (c) => { const { p, contrato } = await lerPedido(c, false); return c.json({ id: await abrir(p, contrato, eu(c)) }, 201); });
decisoesRoutes.get("/:id", async (c) => c.json(await ficha(c)));
decisoesRoutes.post("/:id/decidir", async (c) => {
  soQuemAprova(c); const d = await uma(c);
  const b = await body(c, z.object({ acao: z.enum(chaves(D.ACOES)), escolhida: z.string().trim().max(600).nullish(), justificativa: texto(5, "Escreva a justificativa.") }));
  if (b.acao === "modificar" && (d.tipo === "cancelamento" ? !Object.hasOwn(D.ALTERNATIVAS, b.escolhida ?? "") : (b.escolhida?.length ?? 0) < 5)) throw new AppError(422, "Diga o que fica no lugar.");
  await decidir(d.id, { ...b, escolhida: b.escolhida ?? null }, eu(c)); return c.json(await ficha(c));
});
decisoesRoutes.post("/:id/complementar", async (c) => { const d = await uma(c), b = await body(c, z.object({ texto: texto(5, "Escreva a informação.") })); await complementar(d, b.texto, eu(c)); return c.json(await ficha(c)); });
decisoesRoutes.post("/:id/resultado", async (c) => { const d = await uma(c), b = await body(c, z.object({ resultado: texto(5, "Conte o que aconteceu."), funcionou: z.boolean() })); await concluir(d.id, b, eu(c)); return c.json(await ficha(c)); });
decisoesRoutes.post("/:id/ia", async (c) => { soQuemAprova(c); await lerComIA(await uma(c)); return c.json(await ficha(c)); });
