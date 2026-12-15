/**
 * Link da proposta para mandar ao cliente: https://<sistema>/proposta/<token> abre a página visual da proposta
 * (a mesma do Gerador e da sala), sem login.
 *  - da reunião: um link por reunião; mostra sempre a versão atual da proposta salva nela (ajustou, o link já mostra);
 *  - avulso (Gerador de proposta): os dados ficam no próprio link; "atualizar" regrava o mesmo token.
 * Painel (/api/propostas):
 *  POST /link        { evento_id?, token?, dados? }  cria ou atualiza; devolve { token, url }
 *  GET  /links       os últimos links (cliente, aberturas)
 *  POST /links/:token/desativar
 *  GET  /produtos    os quatro produtos da casa · PUT /produtos/:id (gestão) · GET /produtos/:id/historico
 * Público: GET /proposta/:token  (HTML)
 */
import { randomBytes } from "node:crypto";
import { Hono, type Context } from "hono";
import { z } from "zod";
import { proposta as PR } from "@place2u/domain";
import { sql } from "../db.ts";
import { auditMudanca, historicoDe } from "../lib/audit.ts";
import { pessoaDe } from "../lib/auth.ts";
import { AppError, body, forbidden, notFound } from "../lib/http.ts";
import { urlBase } from "../plataforma/consultorias.service.ts";

export const propostasRoutes = new Hono();
type Row = Record<string, any>;
const url = (token: string) => `${urlBase()}/proposta/${token}`;

function conferir(dados: unknown): PR.DadosProposta {
  if (!dados || typeof dados !== "object") throw new AppError(422, "Proposta vazia.");
  if (JSON.stringify(dados).length > 60_000) throw new AppError(400, "Proposta grande demais.");
  const d = dados as PR.DadosProposta;
  const erros = PR.validar(d);
  if (erros.length) throw new AppError(422, erros[0]);
  return d;
}

propostasRoutes.post("/link", async (c) => {
  const v = c.get("viewer");
  const b = await body(c, z.object({ evento_id: z.string().uuid().optional(), token: z.string().max(60).optional(), dados: z.record(z.string(), z.unknown()).optional() }));
  if (b.evento_id) {
    const [ev] = await sql<Row[]>`SELECT id, especialista_id, criado_por, participantes, proposta FROM eventos WHERE id = ${b.evento_id} AND status <> 'cancelado'`;
    if (!ev) throw notFound("Reunião não encontrada.");
    const meu = v.agendaDeTodos || v.papel === "closer" || ev.especialista_id === v.especialistaId || ev.criado_por === v.userId || (ev.participantes ?? []).includes(v.especialistaId);
    if (!meu) throw forbidden("Só quem conduz a reunião, o closer ou a gestão.");
    const d = conferir(b.dados ?? ev.proposta);
    await sql`UPDATE eventos SET proposta = ${sql.json(d as never)}, proposta_em = now() WHERE id = ${ev.id}`;
    // proposta gerada: o PDF vai ao negócio no CRM (mesmo conteúdo não duplica)
    void import("./crm-reunioes.service.ts").then(async (m) => m.mandarAoCRM(ev.id, "proposta", (await import("@place2u/domain")).crmReunioes.hashCurto(d))).catch((e) => console.error("[crm-reunioes]", (e as Error).message));
    const token = randomBytes(12).toString("base64url");
    const [l] = await sql<Row[]>`INSERT INTO propostas_links (token, evento_id, cliente, criado_por) VALUES (${token}, ${ev.id}, ${d.cliente.nome}, ${v.userId})
      ON CONFLICT (evento_id) DO UPDATE SET cliente = EXCLUDED.cliente, atualizado_em = now(), desativado = false RETURNING token`;
    return c.json({ token: l.token, url: url(l.token) });
  }
  const d = conferir(b.dados);
  if (b.token) {
    const [l] = await sql<Row[]>`UPDATE propostas_links SET dados = ${sql.json(d as never)}, cliente = ${d.cliente.nome}, atualizado_em = now(), desativado = false
      WHERE token = ${b.token} AND evento_id IS NULL AND (criado_por = ${v.userId} OR ${!!v.agendaDeTodos}) RETURNING token`;
    if (l) return c.json({ token: l.token, url: url(l.token) });
  }
  const token = randomBytes(12).toString("base64url");
  await sql`INSERT INTO propostas_links (token, dados, cliente, criado_por) VALUES (${token}, ${sql.json(d as never)}, ${d.cliente.nome}, ${v.userId})`;
  return c.json({ token, url: url(token) });
});

propostasRoutes.get("/links", async (c) => {
  const v = c.get("viewer");
  const rs = await sql<Row[]>`SELECT l.token, l.evento_id, l.cliente, l.criado_em, l.atualizado_em, l.vistas, l.visto_em, l.desativado, u.nome AS por
    FROM propostas_links l LEFT JOIN usuarios u ON u.id = l.criado_por
    WHERE (${!!v.agendaDeTodos} OR l.criado_por = ${v.userId}) ORDER BY l.atualizado_em DESC LIMIT 100`;
  return c.json({ itens: rs.map((r) => ({ ...r, url: url(r.token) })) });
});

propostasRoutes.post("/links/:token/desativar", async (c) => {
  const v = c.get("viewer");
  await sql`UPDATE propostas_links SET desativado = true WHERE token = ${c.req.param("token")} AND (criado_por = ${v.userId} OR ${!!v.agendaDeTodos})`;
  return c.json({ ok: true });
});

// ── os produtos da casa: padrão em packages/domain, o que a gestão editou em config
type Edicoes = Partial<Record<PR.LinhaProduto, Partial<PR.ProdutoVenda>>>;
const edicoes = async () => ((await sql<{ valor: Edicoes }[]>`SELECT valor FROM config WHERE chave = 'produtos_venda'`)[0]?.valor ?? {}) as Edicoes;
/** o histórico mostra em português: dinheiro como dinheiro, lista como texto */
const paraHistorico = (p: PR.ProdutoVenda) => ({ nome: p.nome, resumo: p.resumo, meses: p.meses || null, tabela: p.tabela_centavos ? PR.moeda(p.tabela_centavos) : null, condicao: p.final_centavos ? PR.moeda(p.final_centavos) : null, entrada: p.entrada_centavos ? PR.moeda(p.entrada_centavos) : null, parcelas: p.parcelas, inclui: p.inclui.map((i) => i.titulo).join(", ") });
propostasRoutes.get("/produtos", async (c) => c.json({ itens: PR.juntarProdutos(await edicoes()), edita: pessoaDe(c.get("viewer")).gestao }));
propostasRoutes.put("/produtos/:id", async (c) => {
  const v = c.get("viewer"), id = c.req.param("id") as PR.LinhaProduto;
  if (!pessoaDe(v).gestao) throw forbidden("Só a gestão muda os produtos da casa.");
  if (!PR.PRODUTOS_VENDA.some((p) => p.id === id)) throw notFound("Produto não encontrado.");
  const cent = z.number().int().min(0).max(100_000_000);
  const b = await body(c, z.object({ nome: z.string().trim().min(2).max(60), resumo: z.string().trim().max(200), meses: z.number().int().min(0).max(24), tabela_centavos: cent, final_centavos: cent, entrada_centavos: cent, parcelas: z.number().int().min(1).max(24),
    inclui: z.array(z.object({ titulo: z.string().trim().min(1).max(80), texto: z.string().trim().max(240) })).max(20) }));
  if (b.tabela_centavos && b.tabela_centavos < b.final_centavos) throw new AppError(422, "O valor de tabela está menor que a condição.");
  if (b.entrada_centavos > b.final_centavos) throw new AppError(422, "A entrada não pode passar do valor da condição.");
  await sql.begin(async (tx) => {
    await tx`SELECT pg_advisory_xact_lock(hashtext('produtos_venda'))`;
    const [r] = await tx<{ valor: Edicoes }[]>`SELECT valor FROM config WHERE chave = 'produtos_venda'`;
    const antes = PR.juntarProdutos(r?.valor).find((p) => p.id === id)!;
    await tx`INSERT INTO config (chave, valor) VALUES ('produtos_venda', ${tx.json({ [id]: b } as never)}) ON CONFLICT (chave) DO UPDATE SET valor = config.valor || EXCLUDED.valor`;
    await auditMudanca(tx, { userId: v.userId, entidade: "produto_venda", entidadeId: id, antes: paraHistorico(antes), depois: paraHistorico({ ...b, id }), titulo: b.nome, juntar: false });
  });
  return c.json({ ok: true });
});
propostasRoutes.get("/produtos/:id/historico", async (c) => c.json({ items: await historicoDe([{ entidade: "produto_venda", ids: [c.req.param("id")] }]) }));

/** público: a página da proposta */
export async function paginaProposta(c: Context) {
  const token = c.req.param("token") ?? "";
  const [l] = /^[\w-]{8,60}$/.test(token) ? await sql<Row[]>`SELECT l.*, ev.proposta FROM propostas_links l LEFT JOIN eventos ev ON ev.id = l.evento_id WHERE l.token = ${token}` : [];
  const d = l && !l.desativado ? ((l.evento_id ? l.proposta : l.dados) as PR.DadosProposta | null) : null;
  c.header("Cache-Control", "no-store");
  c.header("X-Robots-Tag", "noindex");
  if (!d) return c.html(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Proposta</title><body style="font-family:system-ui;background:#0b1020;color:#e8ecf5;display:grid;place-items:center;min-height:100vh;margin:0;text-align:center;padding:24px"><div><h2>Esta proposta não está mais disponível.</h2><p style="color:#9aa4bf">Fale com quem te enviou o link para receber a versão atual.</p></div>`, 404);
  void sql`UPDATE propostas_links SET vistas = vistas + 1, visto_em = now() WHERE token = ${token}`.catch(() => undefined);
  return c.html(PR.renderPropostaHTML(d));
}
