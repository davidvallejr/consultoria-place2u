/**
 * MFIT da consultoria: ficha do cliente (GET /clientes/:id/ficha), diagnóstico por canal a cada reunião
 * (GET /contratos/:id/diagnosticos, POST /eventos/:id/diagnostico) e carteira do consultor (GET /especialistas/:id/carteira).
 */
import { Hono } from "hono";
import { z } from "zod";
import { diaSP } from "@place2u/domain";
import { sql } from "../db.ts";
import { checklistDoContrato } from "./entregaveis.service.ts";
import { body, notFound, AppError } from "../lib/http.ts";
import { hashPassword, type Viewer } from "../lib/auth.ts";
import { randomBytes } from "node:crypto";
import { env } from "../env.ts";
import { linkPublico } from "./clientes.routes.ts";
import { linkSala } from "./sala.service.ts";
import { pagamentosDoCliente, situacaoPagamento } from "./cobrancas.service.ts";
import { videosDoCliente } from "./video.service.ts";
import { urlBase } from "../plataforma/consultorias.service.ts";
import { audit } from "../lib/audit.ts";
import { whatsappConectado } from "./whatsapp.service.ts";

export const fichaClientesRoutes = new Hono();
export const diagnosticosContratoRoutes = new Hono();
export const diagnosticoEventoRoutes = new Hono();
export const carteiraRoutes = new Hono();
type Row = Record<string, any>;

const CANAIS = ["ML", "SHO", "AMZ", "TTK", "Legacy"] as const;
const diagnosticoSchema = z.object({
  canal: z.enum(CANAIS),
  vendas: z.number().min(0).max(1e9).nullable().optional(),
  reputacao: z.number().int().min(0).max(100).nullable().optional(),
  anuncios: z.number().int().min(0).max(1e6).nullable().optional(),
  acos: z.number().min(0).max(1000).nullable().optional(),
  nota: z.number().int().min(0).max(10).nullable().optional(),
  observacao: z.string().trim().max(2000).nullable().optional(),
});

/** progresso do plano de ação: tarefas feitas / (feitas + abertas); atrasadas = abertas com prazo vencido */
const PROGRESSO = sql`(SELECT count(*)::int FROM eventos ev WHERE ev.contrato_id = k.id AND ev.tipo IN ('reuniao_cliente','encontro_consultoria','assessoria') AND ev.status = 'realizado') AS reunioes_feitas,
  (SELECT count(*)::int FROM eventos ev WHERE ev.contrato_id = k.id AND ev.tipo IN ('reuniao_cliente','encontro_consultoria','assessoria') AND ev.status = 'marcado') AS reunioes_marcadas, (SELECT count(*) FILTER (WHERE t.status = 'feita')::int FROM tarefas t WHERE t.contrato_id = k.id AND t.status <> 'cancelada') AS tarefas_feitas,
  (SELECT count(*)::int FROM tarefas t WHERE t.contrato_id = k.id AND t.status <> 'cancelada') AS tarefas_total,
  (SELECT count(*)::int FROM tarefas t WHERE t.contrato_id = k.id AND t.status = 'aberta' AND t.prazo < (now() AT TIME ZONE 'America/Sao_Paulo')::date) AS tarefas_atrasadas,
  (SELECT count(*)::int FROM eventos ev WHERE ev.contrato_id = k.id AND ev.tipo IN ('reuniao_cliente','encontro_consultoria','assessoria') AND ev.status <> 'cancelado'
     AND date_trunc('month', ev.inicio AT TIME ZONE 'America/Sao_Paulo') = date_trunc('month', now() AT TIME ZONE 'America/Sao_Paulo')) AS reunioes_mes`;

function soDele(v: Viewer, especialistaId: string) {
  if (v.papel === "marketing") throw new AppError(403, "Sem acesso.");
  if ((v.papel === "especialista" && !v.agendaDeTodos) && v.especialistaId !== especialistaId) throw new AppError(403, "Cliente de outro consultor.");
}

// ── ficha do cliente
fichaClientesRoutes.get("/:id/ficha", async (c) => {
  const v = c.get("viewer");
  if (v.papel === "marketing") throw new AppError(403, "Sem acesso.");
  const [cl] = await sql<Row[]>`SELECT * FROM clientes WHERE id = ${c.req.param("id")}`;
  if (!cl) throw notFound("Cliente não encontrado.");
  const contratos = await sql<Row[]>`SELECT k.*, e.nome AS especialista_nome, e.cor AS especialista_cor, e.foto_url AS especialista_foto, ${PROGRESSO} FROM contratos k JOIN especialistas e ON e.id = k.especialista_id
    WHERE k.cliente_id = ${cl.id} ${(v.papel === "especialista" && !v.agendaDeTodos) ? sql`AND k.especialista_id = ${v.especialistaId}` : sql``} ORDER BY k.status = 'ativo' DESC, k.inicio DESC`;
  if ((v.papel === "especialista" && !v.agendaDeTodos) && !contratos.length) throw new AppError(403, "Cliente de outro consultor.");
  const ids = contratos.map((k) => k.id);
  const reunioes = await sql<Row[]>`SELECT ev.id, ev.contrato_id, ev.titulo, ev.inicio, ev.fim, ev.status, ev.confirmacao, ev.meet_link, ev.sala, ev.tipo, g.status AS gravacao_status, g.arquivo_url, g.drive_link, g.drive_file_id, p.id AS plano_id, p.aprovado_em AS plano_aprovado_em, p.termometro
    FROM eventos ev LEFT JOIN gravacoes g ON g.evento_id = ev.id LEFT JOIN planos p ON p.evento_id = ev.id WHERE ev.contrato_id = ANY(${ids}) AND ev.status <> 'cancelado' ORDER BY ev.inicio DESC LIMIT 100`;
  const tarefas = await sql<Row[]>`SELECT id, contrato_id, titulo, descricao, responsavel, prazo, status, andamento, concluida_em, passos, frente, prioridade, tema_id, jsonb_array_length(blocos) AS n_blocos,
    (SELECT jsonb_build_object('resultado', g.dados->>'resultado', 'observacao', g.dados->>'observacao', 'em', g.em) FROM tarefa_registros g WHERE g.tarefa_id = tarefas.id AND g.tipo = 'revisada' ORDER BY g.seq DESC LIMIT 1) AS ultima_revisao
    FROM tarefas WHERE contrato_id = ANY(${ids}) AND status <> 'cancelada' ORDER BY status = 'aberta' DESC, prioridade, prazo NULLS LAST, criado_em`;
  const midias = tarefas.length ? await sql<Row[]>`SELECT id, tarefa_id, tipo, url, legenda FROM tarefa_midias WHERE tarefa_id = ANY(${tarefas.map((t) => t.id)}) ORDER BY ordem, criado_em` : [];
  for (const t of tarefas) t.midias = midias.filter((m) => m.tarefa_id === t.id);
  const diagnosticos = await sql<Row[]>`SELECT * FROM diagnosticos WHERE contrato_id = ANY(${ids}) ORDER BY registrado_em, criado_em`;
  const [acesso] = await sql<Row[]>`SELECT email, ativo, ultimo_login, senha_hash IS NOT NULL AS tem_senha FROM usuarios WHERE cliente_id = ${cl.id} AND vinculo = 'dono'`;
  const funcionarios = await sql<Row[]>`SELECT id, nome, email, ativo, ultimo_login FROM usuarios WHERE cliente_id = ${cl.id} AND vinculo = 'funcionario' ORDER BY nome`;
  return c.json({
    cliente: { ...cl, link: linkPublico(cl.token_publico) }, acesso: acesso ?? null, codigo_whatsapp: whatsappConectado(), funcionarios,
    contratos, tarefas, diagnosticos,
    // PR-02: mês acabando com entrega faltando (contratos ativos)
    entregas_alerta: (await Promise.all(contratos.filter((k) => k.status === "ativo").map(async (k) => (await checklistDoContrato(k.id))?.alerta))).find(Boolean) ?? null,
    reunioes: reunioes.map((r) => ({ ...r, link_sala: linkSala(r.sala), drive_link: r.drive_link ?? (r.drive_file_id ? `https://drive.google.com/file/d/${r.drive_file_id}/view` : null) })),
  });
});

/** Nível e "onde paramos" do cliente (o consultor do contrato também edita). */
fichaClientesRoutes.patch("/:id/mfit", async (c) => {
  const v = c.get("viewer");
  if (v.papel === "marketing") throw new AppError(403, "Sem acesso.");
  if ((v.papel === "especialista" && !v.agendaDeTodos)) { const [k] = await sql`SELECT 1 FROM contratos WHERE cliente_id = ${c.req.param("id")} AND especialista_id = ${v.especialistaId}`; if (!k) throw new AppError(403, "Cliente de outro consultor."); }
  const b = await body(c, z.object({ nivel: z.enum(["iniciante", "intermediario", "avancado"]).nullable().optional(), onde_paramos: z.string().trim().max(600).nullable().optional(),
    // perfil que segmenta os treinos (como no Notion/CRM)
    cnpj: z.string().trim().max(20).nullable().optional(), nicho: z.string().trim().max(80).nullable().optional(), uf: z.string().trim().toUpperCase().length(2).nullable().optional(), faturamento_medio: z.number().min(0).max(1e9).nullable().optional() }));
  const campos: Row = {}; if (b.nivel !== undefined) campos.nivel = b.nivel; if (b.onde_paramos !== undefined) campos.onde_paramos = b.onde_paramos || null;
  if (b.cnpj !== undefined) campos.cnpj = b.cnpj?.replace(/\D/g, "") || null; if (b.nicho !== undefined) campos.nicho = b.nicho || null; if (b.uf !== undefined) campos.uf = b.uf || null; if (b.faturamento_medio !== undefined) campos.faturamento_medio = b.faturamento_medio;
  if (!Object.keys(campos).length) throw new AppError(400, "Nada para alterar.");
  await sql`UPDATE clientes SET ${sql(campos)} WHERE id = ${c.req.param("id")}`;
  return c.json({ ok: true });
});

/** Acesso do cliente ao painel dele (/meu): usuário com papel cliente preso a este cliente. Senha temporária volta uma vez só. */
async function podeMexerNoCliente(v: Viewer, clienteId: string) {
  if (v.papel === "marketing") throw new AppError(403, "Sem acesso.");
  if ((v.papel === "especialista" && !v.agendaDeTodos)) { const [k] = await sql`SELECT 1 FROM contratos WHERE cliente_id = ${clienteId} AND especialista_id = ${v.especialistaId}`; if (!k) throw new AppError(403, "Cliente de outro consultor."); }
}
fichaClientesRoutes.post("/:id/acesso", async (c) => {
  const v = c.get("viewer"); const id = c.req.param("id");
  await podeMexerNoCliente(v, id);
  const b = await body(c, z.object({ email: z.string().trim().toLowerCase().email().optional() }));
  const [cl] = await sql<Row[]>`SELECT id, nome, email FROM clientes WHERE id = ${id}`;
  if (!cl) throw notFound("Cliente não encontrado.");
  const email = b.email ?? cl.email;
  if (!email) throw new AppError(422, "Cliente sem e-mail: informe um e-mail para o acesso.");
  const [outro] = await sql<Row[]>`SELECT id FROM usuarios WHERE email = ${email} AND cliente_id IS DISTINCT FROM ${id}`;
  if (outro) throw new AppError(409, "Este e-mail já é de outro usuário.");
  const senha = randomBytes(6).toString("base64url"); // 8 caracteres; o cliente troca depois ou entra pelo código no WhatsApp
  await sql`INSERT INTO usuarios (email, nome, senha_hash, papel, cliente_id, vinculo) VALUES (${email}, ${cl.nome}, ${await hashPassword(senha)}, 'cliente', ${id}, 'dono')
    ON CONFLICT (cliente_id) WHERE vinculo = 'dono' DO UPDATE SET email = EXCLUDED.email, senha_hash = EXCLUDED.senha_hash, ativo = true, tentativas_erradas = 0, bloqueado_ate = NULL`;
  return c.json({ email, senha, link: `${urlBase()}/entrar` }, 201);
});
/** Manda pelo WhatsApp do cliente um link de uso único para ele criar a própria senha. */
fichaClientesRoutes.post("/:id/acesso/convite", async (c) => {
  const v = c.get("viewer"); const id = c.req.param("id");
  await podeMexerNoCliente(v, id);
  if (v.verComo) throw new AppError(403, "Você está vendo como outra pessoa.");
  const b = await body(c, z.object({ email: z.string().trim().toLowerCase().email().optional() }));
  const { enviarConviteSenha } = await import("./convite-senha.service.ts");
  return c.json(await enviarConviteSenha(id, v.userId, b.email));
});
/** O que o cliente precificou na calculadora (a equipe acompanha e baixa a mesma planilha). */
fichaClientesRoutes.get("/:id/precos", async (c) => {
  const id = c.req.param("id"); await podeMexerNoCliente(c.get("viewer"), id);
  const P = await import("./precificacao.service.ts");
  return c.json({ canais: await P.canaisDoCliente(id), itens: await P.listar(id) });
});
fichaClientesRoutes.get("/:id/precos/planilha", async (c) => {
  const id = c.req.param("id"); await podeMexerNoCliente(c.get("viewer"), id);
  const P = await import("./precificacao.service.ts");
  return P.planilhaResposta(c, await P.planilhaDoCliente(id));
});
/** Religa o usuário que foi desligado, sem mexer na senha. */
fichaClientesRoutes.post("/:id/acesso/ligar", async (c) => {
  const v = c.get("viewer"); const id = c.req.param("id");
  await podeMexerNoCliente(v, id);
  const [u] = await sql`UPDATE usuarios SET ativo = true, tentativas_erradas = 0, bloqueado_ate = NULL WHERE cliente_id = ${id} AND vinculo = 'dono' RETURNING id`;
  if (!u) throw notFound("Este cliente ainda não tem usuário.");
  return c.json({ ok: true });
});
fichaClientesRoutes.delete("/:id/acesso", async (c) => {
  const v = c.get("viewer"); const id = c.req.param("id");
  await podeMexerNoCliente(v, id);
  await sql`UPDATE usuarios SET ativo = false WHERE cliente_id = ${id}`;
  await sql`DELETE FROM sessoes WHERE usuario_id IN (SELECT id FROM usuarios WHERE cliente_id = ${id})`;
  return c.json({ ok: true });
});

/** Funcionários do cliente: cada um com o próprio login, para medir quem assistiu cada vídeo. Senha temporária volta uma vez. */
fichaClientesRoutes.post("/:id/funcionarios", async (c) => {
  const v = c.get("viewer"); const id = c.req.param("id");
  await podeMexerNoCliente(v, id);
  const b = await body(c, z.object({ nome: z.string().trim().min(2, "Diga o nome.").max(120), email: z.string().trim().toLowerCase().email("E-mail inválido.") }));
  const [cl] = await sql<Row[]>`SELECT id FROM clientes WHERE id = ${id}`;
  if (!cl) throw notFound("Cliente não encontrado.");
  const [outro] = await sql<Row[]>`SELECT id, cliente_id, vinculo FROM usuarios WHERE email = ${b.email}`;
  if (outro && !(outro.cliente_id === id && outro.vinculo === "funcionario")) throw new AppError(409, "Este e-mail já é de outro usuário.");
  const senha = randomBytes(6).toString("base64url");
  if (outro) await sql`UPDATE usuarios SET nome = ${b.nome}, senha_hash = ${await hashPassword(senha)}, ativo = true, tentativas_erradas = 0, bloqueado_ate = NULL WHERE id = ${outro.id}`;
  else await sql`INSERT INTO usuarios (email, nome, senha_hash, papel, cliente_id, vinculo) VALUES (${b.email}, ${b.nome}, ${await hashPassword(senha)}, 'cliente', ${id}, 'funcionario')`;
  await audit(sql, { userId: v.userId, entidade: "cliente", entidadeId: id, acao: "funcionario_acesso", depois: { email: b.email, nome: b.nome } });
  return c.json({ email: b.email, senha, link: `${urlBase()}/entrar` }, 201);
});
fichaClientesRoutes.delete("/:id/funcionarios/:uid", async (c) => {
  const v = c.get("viewer"); const id = c.req.param("id");
  await podeMexerNoCliente(v, id);
  await sql`UPDATE usuarios SET ativo = false WHERE id = ${c.req.param("uid")} AND cliente_id = ${id} AND vinculo = 'funcionario'`;
  await sql`DELETE FROM sessoes WHERE usuario_id = ${c.req.param("uid")}`;
  return c.json({ ok: true });
});
/** Quem do cliente abriu cada vídeo, quando, quanto assistiu de verdade e onde parou. */
fichaClientesRoutes.get("/:id/videos", async (c) => {
  await podeMexerNoCliente(c.get("viewer"), c.req.param("id"));
  return c.json({ items: await videosDoCliente(c.req.param("id")) });
});

// ── diagnóstico por canal
diagnosticosContratoRoutes.get("/:id/diagnosticos", async (c) => {
  const v = c.get("viewer");
  const [k] = await sql<Row[]>`SELECT id, especialista_id, canais FROM contratos WHERE id = ${c.req.param("id")}`;
  if (!k) throw notFound("Contrato não encontrado.");
  soDele(v, k.especialista_id);
  return c.json({ canais: k.canais, items: await sql<Row[]>`SELECT * FROM diagnosticos WHERE contrato_id = ${k.id} ORDER BY registrado_em, criado_em` });
});
/** Registra (ou corrige) o diagnóstico de um canal na reunião: um por reunião+canal. */
diagnosticoEventoRoutes.post("/:id/diagnostico", async (c) => {
  const v = c.get("viewer");
  const [ev] = await sql<Row[]>`SELECT id, contrato_id, especialista_id, inicio FROM eventos WHERE id = ${c.req.param("id")}`;
  if (!ev) throw notFound("Reunião não encontrada.");
  if (!ev.contrato_id) throw new AppError(422, "Esta reunião não é de um contrato.");
  soDele(v, ev.especialista_id);
  const b = await body(c, diagnosticoSchema);
  // a data do diagnóstico é a da reunião (registrar depois não muda a série)
  const dados = { ...b, contrato_id: ev.contrato_id, evento_id: ev.id, criado_por: v.userId, registrado_em: diaSP(new Date(ev.inicio).toISOString()) };
  const [r] = await sql<Row[]>`INSERT INTO diagnosticos ${sql(dados as Row)} ON CONFLICT (evento_id, canal) DO UPDATE SET vendas = EXCLUDED.vendas, reputacao = EXCLUDED.reputacao, anuncios = EXCLUDED.anuncios, acos = EXCLUDED.acos, nota = EXCLUDED.nota, observacao = EXCLUDED.observacao, registrado_em = EXCLUDED.registrado_em RETURNING id`;
  // o canal registrado passa a fazer parte do contrato (os squads do cliente)
  await sql`UPDATE contratos SET canais = array_append(canais, ${b.canal}) WHERE id = ${ev.contrato_id} AND NOT (${b.canal} = ANY(canais))`;
  return c.json({ id: r.id }, 201);
});

// ── carteira do consultor
carteiraRoutes.get("/:id/carteira", async (c) => {
  const v = c.get("viewer");
  const id = c.req.param("id");
  soDele(v, id);
  const contratos = await sql<Row[]>`SELECT k.id, k.cliente_id, k.tipo, k.inicio, k.fim, k.status, k.reunioes_por_mes, k.canais, cl.nome AS cliente_nome, cl.empresa AS cliente_empresa, ${PROGRESSO},
    (SELECT min(ev.inicio) FROM eventos ev WHERE ev.contrato_id = k.id AND ev.status = 'marcado' AND ev.inicio > now()) AS proxima_reuniao,
    (SELECT max(ev.inicio) FROM eventos ev WHERE ev.contrato_id = k.id AND ev.status IN ('marcado','realizado') AND ev.inicio <= now()) AS ultima_reuniao,
    (SELECT count(*)::int FROM curso_progresso cp WHERE cp.cliente_id = k.cliente_id) AS aulas_vistas,
    (SELECT d.nota FROM diagnosticos d WHERE d.contrato_id = k.id ORDER BY d.registrado_em DESC, d.criado_em DESC LIMIT 1) AS ultima_nota
    FROM contratos k JOIN clientes cl ON cl.id = k.cliente_id WHERE k.especialista_id = ${id} AND k.status = 'ativo' ORDER BY cl.nome`;
  // em dia ou atrasado, sem valores. ponytail: duas consultas por cliente; a carteira tem poucas dezenas
  for (const k of contratos) k.pagamento = situacaoPagamento(await pagamentosDoCliente(k.cliente_id).catch(() => []));
  const proximas = await sql<Row[]>`SELECT ev.id, ev.titulo, ev.inicio, ev.fim, ev.tipo, ev.confirmacao, ev.sala, cl.empresa AS cliente_empresa, cl.nome AS cliente_nome FROM eventos ev LEFT JOIN clientes cl ON cl.id = ev.cliente_id
    WHERE (ev.especialista_id = ${id} OR ${id} = ANY(ev.participantes)) AND ev.status = 'marcado' AND ev.inicio > now() AND ev.tipo <> 'pessoal' ORDER BY ev.inicio LIMIT 12`;
  const atrasadas = await sql<Row[]>`SELECT t.id, t.titulo, t.prazo, t.responsavel, t.contrato_id, cl.empresa AS cliente_empresa, cl.nome AS cliente_nome FROM tarefas t JOIN contratos k ON k.id = t.contrato_id JOIN clientes cl ON cl.id = k.cliente_id
    WHERE k.especialista_id = ${id} AND t.status = 'aberta' AND t.prazo < (now() AT TIME ZONE 'America/Sao_Paulo')::date ORDER BY t.prazo LIMIT 50`;
  // aderência: contratos ativos com reunião neste mês (ou cota 0) / contratos ativos — "quantos clientes estão sendo atendidos no ritmo do contrato"
  const comReuniao = contratos.filter((k) => k.reunioes_por_mes === 0 || k.reunioes_mes > 0).length;
  const aderencia = contratos.length ? Math.round((100 * comReuniao) / contratos.length) : null;
  return c.json({ contratos, proximas: proximas.map((r) => ({ ...r, link_sala: linkSala(r.sala) })), atrasadas, aderencia, resumo: { clientes: contratos.length, com_reuniao_no_mes: comReuniao, atrasadas: atrasadas.length, proximas: proximas.length } });
});
