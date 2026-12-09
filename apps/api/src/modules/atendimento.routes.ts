/** Fila de atendimento (PR-04): o que os clientes mandaram, com dono e prazo; vínculo grupo → cliente; contador do sino. */
import { Hono } from "hono";
import { z } from "zod";
import { atendimento as A, permissoes as PM, placepay as PP } from "@place2u/domain";
import { sql } from "../db.ts";
import { body, AppError } from "../lib/http.ts";
import type { Viewer } from "../lib/auth.ts";
import { chaveIA } from "./plano.service.ts";
import { contadorDoSino, itensDaFila, metricasDaFila } from "./atendimento.service.ts";
import { implantacoesAbertas } from "./implantacao.service.ts";

type Row = Record<string, any>;
export const atendimentoRoutes = new Hono();
/** quem vê só a carteira recebe o id do especialista; quem vê a área toda, null */
const escopo = (v: Viewer) => (v.isAdmin || PM.veTudo(v.papel, "whatsapp") ? null : v.especialistaId ?? "00000000-0000-0000-0000-000000000000");
atendimentoRoutes.use("*", async (c, next) => { const v = c.get("viewer"); if (!v.isAdmin && !PM.ve(v.papel, "whatsapp")) throw new AppError(403, "Sem acesso."); await next(); });

atendimentoRoutes.get("/", async (c) => {
  const v = c.get("viewer"), esp = escopo(v);
  const grupos = esp ? [] : await sql<Row[]>`SELECT jid, nome FROM whatsapp_grupos WHERE cliente_id IS NULL ORDER BY nome`;
  // PR-05: rascunhos do relatório semanal esperando revisão (da carteira, ou todos para quem vê a área)
  const relatorios = await sql<Row[]>`SELECT r.id, r.semana, k.cliente_id, coalesce(cl.empresa, cl.nome) AS cliente FROM relatorios_semanais r JOIN contratos k ON k.id = r.contrato_id JOIN clientes cl ON cl.id = k.cliente_id
    WHERE r.status = 'rascunho' AND k.status = 'ativo' AND r.semana >= current_date - 13 ${esp ? sql`AND k.especialista_id = ${esp}` : sql``} ORDER BY r.semana, cliente LIMIT 100`;
  // PR-08: pergunta de cobrança ganha a resposta pronta com os dados do PlacePay (o consultor confere e envia)
  const itens = await itensDaFila(esp);
  const { linkPedido } = await import("./placepay.service.ts");
  for (const i of itens) if (i.tipo === "financeiro" && i.cliente_id && i.status === "aberto") {
    const abertas = await sql<Row[]>`SELECT p.produto, cb.centavos, cb.vencimento, p.token, cb.nf_url FROM pp_cobrancas cb JOIN pp_pedidos p ON p.id = cb.pedido_id
      WHERE p.cliente_id = ${i.cliente_id} AND cb.status IN ('pendente','em_analise') AND p.status <> 'cancelado' ORDER BY cb.vencimento LIMIT 5`;
    (i as Row).resposta_financeira = PP.textoSituacao(String(i.cliente ?? "").split(" ")[0] || "tudo bem", abertas.map((a) => ({ produto: a.produto, centavos: a.centavos, vencimento: String(a.vencimento).slice(0, 10), link: linkPedido(a.token), nf_url: a.nf_url })));
  }
  return c.json({ itens, metricas: await metricasDaFila(esp), grupos_sem_cliente: grupos, ia: !!(await chaveIA()), relatorios, implantacoes: await implantacoesAbertas(esp) });
});
atendimentoRoutes.get("/sino", async (c) => c.json({ n: await contadorDoSino(c.get("viewer")) }));

/** PR-06/PR-10: responder pelo sistema com o texto do roteiro (ou o de senha), editado pelo consultor. Conta como resposta da equipe. */
atendimentoRoutes.post("/:id/responder", async (c) => {
  const v = c.get("viewer"), esp = escopo(v);
  const b = await body(c, z.object({ texto: z.string().trim().min(5).max(2000) }));
  const [i] = await sql<Row[]>`SELECT a.*, EXISTS (SELECT 1 FROM contratos k WHERE k.cliente_id = a.cliente_id AND k.especialista_id = ${esp}) AS da_carteira FROM atendimentos a WHERE a.id = ${c.req.param("id")}`;
  if (!i) throw new AppError(404, "Item não encontrado.");
  if (esp && i.dono_id !== esp && !i.da_carteira) throw new AppError(403, "Este cliente não é da sua carteira.");
  const { enviarWhatsApp } = await import("./whatsapp.service.ts");
  const { aoRespostaEquipe } = await import("./atendimento.service.ts");
  if (i.origem === "grupo") {
    try { await enviarWhatsApp(i.chat, b.texto); } catch (e) { throw new AppError(409, (e as Error).message); }
  } else {
    const [cv] = await sql<Row[]>`SELECT * FROM conversas WHERE id = ${i.chat}`;
    if (!cv) throw new AppError(404, "Conversa não encontrada.");
    let waId: string | null = null;
    try { waId = await enviarWhatsApp(cv.telefone, b.texto); } catch (e) { throw new AppError(409, (e as Error).message); }
    const { registrarMensagem } = await import("./conversas.service.ts");
    await registrarMensagem(cv.id, { direcao: "saida", conteudo: b.texto, status: "enviada", autor_nome: v.nome, wa_id: waId });
  }
  await aoRespostaEquipe(i.chat, v.nome);
  return c.json({ ok: true });
});

atendimentoRoutes.patch("/:id", async (c) => {
  const v = c.get("viewer"), esp = escopo(v);
  const b = await body(c, z.object({ status: z.enum(["resolvido", "ignorado"]).optional(), tipo: z.enum(A.TIPOS).optional() }));
  const [i] = await sql<Row[]>`SELECT a.*, EXISTS (SELECT 1 FROM contratos k WHERE k.cliente_id = a.cliente_id AND k.especialista_id = ${esp}) AS da_carteira FROM atendimentos a WHERE a.id = ${c.req.param("id")}`;
  if (!i) throw new AppError(404, "Item não encontrado.");
  if (esp && i.dono_id !== esp && !i.da_carteira) throw new AppError(403, "Este cliente não é da sua carteira.");
  if (b.tipo) { const s = A.SLA_MIN[b.tipo]; await sql`UPDATE atendimentos SET tipo = ${b.tipo}, prazo_em = ${s === null ? null : A.somarMinutosUteis(new Date(i.recebida_em), s)}, status = ${A.entraNaFila(b.tipo) ? i.status : "ignorado"} WHERE id = ${i.id}`; }
  if (b.status) await sql`UPDATE atendimentos SET status = ${b.status}, resolvida_em = ${b.status === "resolvido" ? new Date() : null} WHERE id = ${i.id}`;
  return c.json({ ok: true });
});

/** Liga um grupo do WhatsApp a um cliente: a partir daí as mensagens dele entram na fila. */
atendimentoRoutes.patch("/grupos/:jid", async (c) => {
  const v = c.get("viewer");
  if (escopo(v)) throw new AppError(403, "Só quem vê a área toda vincula grupos.");
  const b = await body(c, z.object({ cliente_id: z.string().uuid().nullable() }));
  const [g] = await sql<Row[]>`UPDATE whatsapp_grupos SET cliente_id = ${b.cliente_id}, atualizado_em = now() WHERE jid = ${c.req.param("jid")} RETURNING jid`;
  if (!g) throw new AppError(404, "Grupo não encontrado.");
  return c.json({ ok: true });
});
