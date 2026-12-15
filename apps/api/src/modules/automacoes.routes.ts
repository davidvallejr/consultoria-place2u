/** Automações (gestor): fluxos, fila e teste; Conversas (equipe): caixa de mensagens e resposta pelo painel. */
import { Hono } from "hono";
import { z } from "zod";
import { DESTINOS, EVENTOS, preencher } from "@place2u/domain";
import { sql } from "../db.ts";
import { body, query, notFound, AppError } from "../lib/http.ts";
import { requireAdmin } from "../lib/auth.ts";
import { automacoes, contexto, definirModo, modoAutomacoes, processarFila } from "./automacao.service.ts";
import { enviarWhatsApp } from "./whatsapp.service.ts";
import { telefoneWhats } from "./avisos.service.ts";
import { conversaDoContato, registrarMensagem } from "./conversas.service.ts";

export const automacoesRoutes = new Hono();
export const conversasRoutes = new Hono();
type Row = Record<string, any>;

automacoesRoutes.get("/", async (c) => {
  requireAdmin(c.get("viewer"));
  const fila = await sql<Row[]>`SELECT automacao_id, status, count(*)::int n FROM fila WHERE criado_em > now() - interval '30 days' GROUP BY 1, 2`;
  return c.json({ modo: await modoAutomacoes(), eventos: EVENTOS, destinos: DESTINOS, items: (await automacoes()).map((a) => ({ ...a, contagem: Object.fromEntries(fila.filter((f) => f.automacao_id === a.id).map((f) => [f.status, f.n])) })) });
});
automacoesRoutes.post("/modo", async (c) => {
  requireAdmin(c.get("viewer"));
  const b = await body(c, z.object({ modo: z.enum(["simulacao", "real"]) }));
  await definirModo(b.modo);
  return c.json({ modo: b.modo });
});
automacoesRoutes.patch("/:id", async (c) => {
  const v = c.get("viewer"); requireAdmin(v);
  const b = await body(c, z.object({ ativo: z.boolean().optional(), mensagem: z.string().trim().min(1).max(2000).optional(), deslocamento_horas: z.number().min(-720).max(720).nullable().optional(), para: z.enum(["cliente", "consultor", "participantes", "gestor", "discord"]).optional(), respeita_janela: z.boolean().optional(), nome: z.string().trim().min(2).max(120).optional() }));
  const [r] = await sql`UPDATE automacoes SET ${sql({ ...b, editado_em: sql`now()` } as Row)} WHERE id = ${c.req.param("id")} RETURNING id`;
  if (!r) throw notFound("Automação não encontrada.");
  return c.json({ ok: true });
});
/** Prévia com um compromisso real (o mais próximo) ou envio de teste para um telefone. */
automacoesRoutes.post("/:id/testar", async (c) => {
  requireAdmin(c.get("viewer"));
  const b = await body(c, z.object({ telefone: z.string().trim().optional(), evento_id: z.string().uuid().optional() }));
  const [a] = await automacoes().then((l) => l.filter((x) => x.id === c.req.param("id")));
  if (!a) throw notFound("Automação não encontrada.");
  const [ev] = b.evento_id ? [{ id: b.evento_id }] : await sql<Row[]>`SELECT id FROM eventos WHERE status = 'marcado' AND inicio > now() AND cliente_id IS NOT NULL ORDER BY inicio LIMIT 1`;
  const ctx = ev ? await contexto(ev.id) : null;
  const texto = preencher(a.mensagem, ctx?.vars ?? { cliente: "Ana", empresa: "Loja Exemplo", consultor: "Consultor", data: "seg., 09/03", hora: "10:00", link_sala: "https://…/sala/abc", link_cliente: "https://…/c/token", titulo: "Reunião · Loja Exemplo" });
  if (!b.telefone) return c.json({ texto });
  const d = telefoneWhats(b.telefone); if (!d) throw new AppError(422, "Telefone inválido.");
  try { const waId = await enviarWhatsApp(d, texto); const cv = await conversaDoContato(d, "Teste"); await registrarMensagem(cv.id, { direcao: "saida", conteudo: texto, status: "enviada", autor_nome: "Teste de automação", wa_id: waId }); }
  catch (e) { throw new AppError(409, (e as Error).message); }
  return c.json({ texto, enviado: true });
});
automacoesRoutes.get("/fila", async (c) => {
  requireAdmin(c.get("viewer"));
  const q = query(c, z.object({ status: z.enum(["agendado", "enviado", "erro", "cancelado"]).optional() }));
  const rows = await sql<Row[]>`SELECT f.*, a.nome FROM fila f JOIN automacoes a ON a.id = f.automacao_id ${q.status ? sql`WHERE f.status = ${q.status}` : sql``} ORDER BY CASE f.status WHEN 'agendado' THEN 0 ELSE 1 END, f.agendado_para DESC LIMIT 200`;
  return c.json({ items: rows });
});
automacoesRoutes.post("/fila/processar", async (c) => { requireAdmin(c.get("viewer")); return c.json(await processarFila(50)); });

// ── conversas
conversasRoutes.get("/", async (c) => {
  if (c.get("viewer").papel === "marketing") throw new AppError(403, "Sem acesso.");
  const rows = await sql<Row[]>`SELECT c.*, cl.empresa FROM conversas c LEFT JOIN clientes cl ON cl.id = c.cliente_id ORDER BY c.ultima_em DESC NULLS LAST LIMIT 300`;
  return c.json({ items: rows });
});
conversasRoutes.get("/:id/mensagens", async (c) => {
  const [cv] = await sql<Row[]>`SELECT * FROM conversas WHERE id = ${c.req.param("id")}`;
  if (!cv) throw notFound("Conversa não encontrada.");
  await sql`UPDATE conversas SET nao_lidas = 0 WHERE id = ${cv.id}`;
  const rows = await sql<Row[]>`SELECT * FROM mensagens WHERE conversa_id = ${cv.id} ORDER BY criado_em DESC LIMIT 200`;
  // consultor do cliente (contrato ativo): a lateral mostra os horários livres dele enquanto a conversa acontece
  const [k] = cv.cliente_id ? await sql<Row[]>`SELECT k.especialista_id, k.duracao_min, e.nome FROM contratos k JOIN especialistas e ON e.id = k.especialista_id WHERE k.cliente_id = ${cv.cliente_id} AND k.status = 'ativo' ORDER BY k.inicio DESC LIMIT 1` : [];
  return c.json({ conversa: cv, items: rows.reverse(), consultor: k ? { id: k.especialista_id as string, nome: k.nome as string, duracao_min: Number(k.duracao_min) || 60 } : null });
});
conversasRoutes.post("/:id/mensagens", async (c) => {
  const v = c.get("viewer");
  const b = await body(c, z.object({ texto: z.string().trim().min(1).max(4000) }));
  const [cv] = await sql<Row[]>`SELECT * FROM conversas WHERE id = ${c.req.param("id")}`;
  if (!cv) throw notFound("Conversa não encontrada.");
  let waId: string | null = null;
  try { waId = await enviarWhatsApp(cv.telefone, b.texto); } catch (e) { throw new AppError(409, (e as Error).message); }
  await registrarMensagem(cv.id, { direcao: "saida", conteudo: b.texto, status: "enviada", autor_nome: v.nome, wa_id: waId });
  await (await import("./atendimento.service.ts")).aoRespostaEquipe(cv.id, v.nome);
  return c.json({ ok: true }, 201);
});
/** Nova conversa a partir de um telefone de cadastro (cliente ou pessoa da equipe). */
conversasRoutes.post("/", async (c) => {
  const b = await body(c, z.object({ telefone: z.string().trim().min(8) }));
  const d = telefoneWhats(b.telefone); if (!d) throw new AppError(422, "Telefone inválido.");
  return c.json(await conversaDoContato(d), 201);
});
