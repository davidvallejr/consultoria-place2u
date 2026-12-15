/** Clientes e contratos (CRUD simples). Criar contrato gera as tarefas de entregaveis_padrao; o link público é o token do cliente. */
import { Hono, type Context } from "hono";
import { z } from "zod";
import { entregaveis as E, implantacao as IM, liberacao as L, isIsoDate, todaySP, permissoes as PM, relatorio as RS } from "@place2u/domain";
import { sql } from "../db.ts";
import { env } from "../env.ts";
import { body, notFound, AppError } from "../lib/http.ts";
import { requirePode, type Viewer } from "../lib/auth.ts";
import { audit } from "../lib/audit.ts";
import { acertarUsuario } from "./acesso-cliente.service.ts";
import { alvoDoCliente, mudarLiberacao, podeMarcar } from "./onboarding.service.ts";
import { gere } from "./onboarding.routes.ts";
import { preAgendarEncontros } from "./pre-agenda.service.ts";
import { conferirLimite, urlBase } from "../plataforma/consultorias.service.ts";
import { configContrato } from "./contrato.service.ts";
import { checklistDoContrato, lerEntregaveisDoContrato, pendenciasDoCliente } from "./entregaveis.service.ts";
import { exigirDecisao } from "./decisoes.service.ts";
import { gerarRelatorio, grupoDoCliente } from "./relatorio.service.ts";
import { abrirImplantacao, estadoImplantacao, preSchema, salvarPreRequisitos } from "./implantacao.service.ts";

export const clientesRoutes = new Hono();
export const contratosRoutes = new Hono();
type Row = Record<string, any>;
const date = z.string().refine(isIsoDate, "data inválida (AAAA-MM-DD)");

export const linkPublico = (token: string) => `${urlBase()}/c/${token}`;

// ── clientes
const clienteSchema = z.object({
  nome: z.string().trim().min(2).max(120),
  empresa: z.string().trim().max(120).nullable().optional(),
  email: z.string().trim().toLowerCase().email("E-mail inválido.").nullable().optional(),
  telefone: z.string().trim().max(30).nullable().optional(),
});

/** vê o cadastro de todos os clientes; os demais, só os da própria carteira */
export const veTodosClientes = (v: Viewer) => v.agendaDeTodos || PM.veTudo(v.papel, "clientes");
/** quem vende escolhe qualquer cliente da base para marcar reunião ou cobrar, e quem coordena setor, para liberar curso: fora da carteira recebe só o nome */
const escolheCliente = (v: Viewer) => v.coordena.length > 0 || v.papel === "especialista" && ["/placepay", "/reunioes-realizadas"].some((t) => (v.telas?.[t] ?? "nao") !== "nao");

clientesRoutes.get("/", async (c) => {
  const v = c.get("viewer");
  const dele = veTodosClientes(v) ? sql`true` : v.papel === "especialista" ? sql`(EXISTS (SELECT 1 FROM contratos k WHERE k.cliente_id = cl.id AND k.especialista_id = ${v.especialistaId}) OR EXISTS (SELECT 1 FROM cliente_equipe ce WHERE ce.cliente_id = cl.id AND ce.especialista_id = ${v.especialistaId}))` : sql`false`;
  const rows = await sql<Row[]>`SELECT cl.*, ${dele} AS dele, (SELECT count(*)::int FROM contratos k WHERE k.cliente_id = cl.id AND k.status = 'ativo') AS contratos_ativos,
    (SELECT CASE WHEN NOT u.ativo THEN 'desligado' WHEN u.ultimo_login IS NULL THEN 'nunca entrou' ELSE 'já entrou' END FROM usuarios u WHERE u.cliente_id = cl.id AND u.vinculo = 'dono') AS usuario FROM clientes cl ${escolheCliente(v) ? sql`` : sql`WHERE ${dele}`} ORDER BY cl.nome`;
  return c.json({ items: rows.map(({ dele, ...r }) => (dele ? { ...r, link: linkPublico(r.token_publico) } : { id: r.id, nome: r.nome, empresa: r.empresa })) });
});

/** Troca o link do painel do cliente (vazou, mudou o contato…): o antigo para de abrir na hora. */
clientesRoutes.post("/:id/novo-link", async (c) => {
  const v = c.get("viewer"); requirePode(v, "clientes");
  const [r] = await sql<Row[]>`UPDATE clientes SET token_publico = DEFAULT WHERE id = ${c.req.param("id")} RETURNING id, token_publico`;
  if (!r) throw notFound("Cliente não encontrado.");
  await audit(sql, { userId: v.userId, entidade: "cliente", entidadeId: r.id, acao: "trocar_link" });
  return c.json({ link: linkPublico(r.token_publico) });
});

clientesRoutes.post("/", async (c) => {
  await conferirLimite("clientes"); // limite do plano da consultoria
  const v = c.get("viewer"); requirePode(v, "clientes");
  const b = await body(c, clienteSchema);
  const [r] = await sql<Row[]>`INSERT INTO clientes ${sql(b as Row)} RETURNING id, token_publico`;
  await audit(sql, { userId: v.userId, entidade: "cliente", entidadeId: r.id, acao: "criar", depois: b });
  return c.json({ id: r.id, link: linkPublico(r.token_publico), aviso: await acertarUsuario(r.id) }, 201);
});

clientesRoutes.patch("/:id", async (c) => {
  const v = c.get("viewer"); requirePode(v, "clientes");
  const b = await body(c, clienteSchema.partial());
  if (!Object.keys(b).length) throw new AppError(400, "Nada para alterar.");
  const [antes] = await sql<Row[]>`SELECT email FROM clientes WHERE id = ${c.req.param("id")}`;
  const [r] = await sql`UPDATE clientes SET ${sql(b as Row)} WHERE id = ${c.req.param("id")} RETURNING id`;
  if (!r) throw notFound("Cliente não encontrado.");
  await audit(sql, { userId: v.userId, entidade: "cliente", entidadeId: r.id, acao: "editar", depois: b });
  return c.json({ ok: true, aviso: b.email === undefined ? null : await acertarUsuario(r.id, antes?.email) });
});

// ── contratos
/** o cadastro do cliente reúne os produtos dos contratos dele (é o que a escola usa para liberar curso por produto) */
async function sincronizarProdutos(clienteId: string) {
  await sql`UPDATE clientes SET produtos = (SELECT coalesce(array_agg(DISTINCT p ORDER BY p), '{}') FROM contratos k, unnest(k.produtos) p WHERE k.cliente_id = ${clienteId} AND k.status <> 'cancelado')
    WHERE id = ${clienteId} AND EXISTS (SELECT 1 FROM contratos k WHERE k.cliente_id = ${clienteId} AND cardinality(k.produtos) > 0)`;
}
const contratoSchema = z.object({
  cliente_id: z.string().uuid(),
  especialista_id: z.string().uuid(),
  tipo: z.enum(["consultoria", "assessoria"]),
  inicio: date, fim: date,
  /** negociado no contrato; vazio = 1 na assessoria, 2 na consultoria */
  reunioes_por_mes: z.number().int().min(0).max(31).optional(),
  duracao_min: z.number().int().min(15).max(480).default(60),
  entregaveis_padrao: z.array(z.string().trim().min(1).max(200)).max(50).default([]),
  /** já marcar os encontros do período com o cliente convidado (padrão: sim na consultoria) */
  pre_agendar: z.boolean().optional(),
  /** produtos contratados (ex.: Assessoria Performance Mercado Livre) e o total de reuniões do contrato (vazio = por mês × meses) */
  produtos: z.array(z.string().trim().min(1).max(120)).max(20).default([]),
  reunioes_total: z.number().int().min(0).max(1000).nullable().optional(),
  /** renovação com entrega faltando no contrato anterior: o acordo por escrito (o que vira bônus, o que se troca) */
  pendencias_acordadas: z.string().trim().max(2000).optional(),
}).refine((k) => k.fim >= k.inicio, "o fim precisa ser depois do início");

const CONTRATO = sql`k.*, cl.nome AS cliente_nome, cl.empresa AS cliente_empresa, cl.token_publico, e.nome AS especialista_nome, e.cor AS especialista_cor,
  (SELECT count(*)::int FROM eventos ev WHERE ev.contrato_id = k.id AND ev.tipo IN ('reuniao_cliente','encontro_consultoria','assessoria') AND ev.status <> 'cancelado'
     AND date_trunc('month', ev.inicio AT TIME ZONE 'America/Sao_Paulo') = date_trunc('month', now() AT TIME ZONE 'America/Sao_Paulo')) AS reunioes_mes,
  (SELECT count(*)::int FROM tarefas t WHERE t.contrato_id = k.id AND t.status = 'aberta') AS tarefas_abertas`;
const FROM = sql`contratos k JOIN clientes cl ON cl.id = k.cliente_id JOIN especialistas e ON e.id = k.especialista_id`;

contratosRoutes.get("/", async (c) => {
  const v = c.get("viewer");
  if (!v.agendaDeTodos && !PM.ve(v.papel, "contratos")) return c.json({ items: [] }); // Marketing não vê contrato nem link de cliente
  const so = (v.papel === "especialista" && !v.agendaDeTodos) ? sql`WHERE (k.especialista_id = ${v.especialistaId} OR k.cliente_id IN (SELECT ce.cliente_id FROM cliente_equipe ce WHERE ce.especialista_id = ${v.especialistaId}))` : sql``;
  const rows = await sql<Row[]>`SELECT ${CONTRATO} FROM ${FROM} ${so} ORDER BY k.status = 'ativo' DESC, cl.nome`;
  return c.json({ items: rows.map((r) => ({ ...r, link: linkPublico(r.token_publico) })) });
});

/** o contrato e o que nasce com ele: entregáveis com quantidade, implantação D0–D7 e as tarefas do especialista */
export async function gravarContrato(tx: any, dados: Row, entregaveis: string[], userId: string | null): Promise<string> {
  const [k] = await tx`INSERT INTO contratos ${tx({ ...dados, entregaveis_padrao: tx.json(entregaveis) })} RETURNING *`;
  await lerEntregaveisDoContrato(k, tx); // as linhas viram o checklist com quantidade e período
  await abrirImplantacao(k.id, String(k.inicio).slice(0, 10), tx); // PR-01: checklist D0–D7 nasce com o contrato
  for (const t of entregaveis) await tx`INSERT INTO tarefas (contrato_id, titulo, responsavel, prazo) VALUES (${k.id}, ${t}, 'especialista', ${dados.fim})`;
  await audit(tx, { userId, entidade: "contrato", entidadeId: k.id, acao: "criar", depois: dados });
  return k.id;
}

contratosRoutes.post("/", async (c) => {
  const v = c.get("viewer"); requirePode(v, "contratos");
  const b = await body(c, contratoSchema);
  // PR-02: promessa de garantia de vendas não entra em contrato
  const proibida = [...b.entregaveis_padrao, ...b.produtos].find(E.promessaProibida);
  if (proibida) throw new AppError(422, `"${proibida}" promete garantia de resultado, e isso não se vende. Escreva o que será entregue (ex.: "10 cadastros", "1 pesquisa de mercado").`);
  // PR-02: o que ficou faltando no contrato anterior trava a renovação até ser entregue ou acordado por escrito
  const pend = await pendenciasDoCliente(b.cliente_id);
  if (pend.length && (b.pendencias_acordadas ?? "").length < 10)
    throw new AppError(409, `O contrato anterior deste cliente tem entrega faltando: ${pend.map((p) => `${p.faltam} × ${p.titulo}`).join(", ")}. Entregue antes ou escreva o acordo com o cliente no campo "Pendências do contrato anterior".`, "pendencias");
  // com assinatura exigida (config do contrato), nasce "pendente" e vira ativo quando o cliente assina
  const { pre_agendar, ...dados } = { ...b, reunioes_por_mes: b.reunioes_por_mes ?? (b.tipo === "consultoria" ? 2 : 1), status: (await configContrato()).exigir ? "pendente" : "ativo" };
  const id = await sql.begin((tx) => gravarContrato(tx, { ...dados, pendencias_acordadas: pend.length ? b.pendencias_acordadas! : null }, b.entregaveis_padrao, v.userId));
  const [cl] = await sql<Row[]>`SELECT token_publico FROM clientes WHERE id = ${b.cliente_id}`;
  // cliente novo: os encontros esperam a entrada e a conta pronta. Ele mesmo marca no painel dele, ou o CS em /onboarding
  const alvo = await alvoDoCliente(b.cliente_id), espera = !!alvo && !(await podeMarcar(alvo));
  const pre = !espera && (pre_agendar ?? b.tipo === "consultoria") ? await preAgendarEncontros(id, v.userId) : null;
  await sincronizarProdutos(b.cliente_id);
  return c.json({ id, link: linkPublico(cl.token_publico), pre_agenda: pre, espera_onboarding: espera && (pre_agendar ?? b.tipo === "consultoria") }, 201);
});

contratosRoutes.patch("/:id", async (c) => {
  const v = c.get("viewer"); requirePode(v, "contratos");
  const b = await body(c, z.object({ status: z.enum(["pendente", "ativo", "pausado", "encerrado", "cancelado"]).optional(), retorno_em: date.nullable().optional(), fim: date.optional(), reunioes_por_mes: z.number().int().min(0).max(31).optional(), duracao_min: z.number().int().min(15).max(480).optional(), especialista_id: z.string().uuid().optional(), produtos: z.array(z.string().trim().min(1).max(120)).max(20).optional(), reunioes_total: z.number().int().min(0).max(1000).nullable().optional(),
    meta_texto: z.string().trim().max(500).nullable().optional(), meta_vendas: z.number().min(0).max(1e9).nullable().optional(), meta_ressalvas: z.string().trim().max(1000).nullable().optional() })); // PR-07
  if (!Object.keys(b).length) throw new AppError(400, "Nada para alterar.");
  // PR-08/C2: pausa sempre com data de retorno (dezembro, férias, caixa: pausa programada, não churn)
  if (b.status === "pausado" && !b.retorno_em) throw new AppError(422, "Pausa precisa da data de retorno.", "retorno");
  if (b.status && b.status !== "pausado") b.retorno_em = null;
  if (b.status === "pausado" || b.status === "encerrado" || b.status === "cancelado") await exigirDecisao(c.req.param("id"));
  const [r] = await sql`UPDATE contratos SET ${sql(b as Row)} WHERE id = ${c.req.param("id")} RETURNING id, cliente_id`;
  if (!r) throw notFound("Contrato não encontrado.");
  if (b.produtos || b.status) await sincronizarProdutos(r.cliente_id);
  await audit(sql, { userId: v.userId, entidade: "contrato", entidadeId: r.id, acao: "editar", depois: b });
  // PR-08: encerrou/cancelou → a cobrança futura para no mesmo dia (se o cliente não tem outro contrato ativo). O que já venceu continua.
  let cobrancas_canceladas = 0;
  if (b.status === "encerrado" || b.status === "cancelado") {
    const [outro] = await sql<Row[]>`SELECT 1 FROM contratos WHERE cliente_id = ${r.cliente_id} AND status = 'ativo' AND id <> ${r.id} LIMIT 1`;
    if (!outro) {
      const { cancelarCobranca } = await import("./cobrancas.service.ts");
      const futuras = await sql<Row[]>`SELECT cb.id FROM pp_cobrancas cb JOIN pp_pedidos p ON p.id = cb.pedido_id
        WHERE p.cliente_id = ${r.cliente_id} AND cb.status IN ('pendente','em_analise') AND cb.vencimento > ${todaySP()}::date`;
      for (const f of futuras) { await cancelarCobranca(f.id); cobrancas_canceladas++; }
      if (futuras.length) await audit(sql, { userId: v.userId, entidade: "contrato", entidadeId: r.id, acao: "cobrancas_paradas", depois: { quantidade: futuras.length } });
    }
  }
  return c.json({ ok: true, cobrancas_canceladas });
});

// ── PR-02: checklist de entregáveis do contrato (feito/combinado)
async function contratoVisivel(c: Context, id: string, mexer: boolean) {
  const v = c.get("viewer");
  const [k] = await sql<Row[]>`SELECT id, especialista_id, cliente_id FROM contratos WHERE id = ${id}`;
  if (!k) throw notFound("Contrato não encontrado.");
  const dele = v.especialistaId && k.especialista_id === v.especialistaId;
  if (!v.isAdmin && !dele && !(mexer ? PM.gere(v.papel, "contratos") : PM.veTudo(v.papel, "contratos"))) throw new AppError(403, "Este contrato não é da sua carteira.");
  return k;
}
contratosRoutes.get("/:id/entregaveis", async (c) => {
  await contratoVisivel(c, c.req.param("id"), false);
  return c.json(await checklistDoContrato(c.req.param("id")));
});
contratosRoutes.post("/:id/entregaveis", async (c) => {
  requirePode(c.get("viewer"), "contratos");
  const b = await body(c, z.object({ linha: z.string().trim().min(2).max(200) }));
  if (E.promessaProibida(b.linha)) throw new AppError(422, "Garantia de resultado não é entregável. Escreva o que será feito.");
  const e = E.lerEntregavel(b.linha);
  const [r] = await sql<Row[]>`INSERT INTO contrato_entregaveis (contrato_id, titulo, quantidade, periodo, ordem)
    SELECT ${c.req.param("id")}, ${e.titulo}, ${e.quantidade}, ${e.periodo}, coalesce(max(ordem) + 1, 0) FROM contrato_entregaveis WHERE contrato_id = ${c.req.param("id")} RETURNING id`;
  return c.json({ id: r!.id, ...e }, 201);
});
contratosRoutes.delete("/:id/entregaveis/:eid", async (c) => {
  requirePode(c.get("viewer"), "contratos");
  await sql`DELETE FROM contrato_entregaveis WHERE id = ${c.req.param("eid")} AND contrato_id = ${c.req.param("id")}`;
  return c.json({ ok: true });
});
/** Registrar uma entrega (o consultor do contrato ou quem gere contratos). O link vira a prova no portal do cliente. */
contratosRoutes.post("/:id/entregaveis/:eid/entregas", async (c) => {
  await contratoVisivel(c, c.req.param("id"), true);
  const b = await body(c, z.object({ quantidade: z.number().int().min(1).max(1000).default(1), nota: z.string().trim().max(500).optional(), link: z.string().trim().url().max(500).optional().or(z.literal("")), checklist: z.array(z.string().max(120)).max(20).optional() }));
  const [ce] = await sql<Row[]>`SELECT id, titulo FROM contrato_entregaveis WHERE id = ${c.req.param("eid")} AND contrato_id = ${c.req.param("id")}`;
  if (!ce) throw notFound("Entregável não encontrado.");
  // PR-03: publicação só entra com o checklist inteiro marcado por quem fez
  const pub = E.ehPublicacao(ce.titulo);
  if (pub && !E.CHECK_PUBLICACAO.every((x) => b.checklist?.includes(x))) throw new AppError(422, "Antes de publicar, marque o checklist inteiro.", "checklist");
  const [r] = await sql<Row[]>`INSERT INTO entregas (entregavel_id, quantidade, por, por_id, nota, link, checklist)
    VALUES (${ce.id}, ${b.quantidade}, ${c.get("viewer").nome}, ${c.get("viewer").userId}, ${b.nota || null}, ${b.link || null}, ${pub ? sql.array([...E.CHECK_PUBLICACAO]) : null}) RETURNING id`;
  return c.json({ id: r.id }, 201);
});
/** PR-03: outra pessoa confere a publicação (quem fez não valida a própria). */
contratosRoutes.post("/:id/entregas/:enid/validar", async (c) => {
  await contratoVisivel(c, c.req.param("id"), true);
  const v = c.get("viewer");
  const [en] = await sql<Row[]>`SELECT en.id, en.por_id FROM entregas en JOIN contrato_entregaveis ce ON ce.id = en.entregavel_id WHERE en.id = ${c.req.param("enid")} AND ce.contrato_id = ${c.req.param("id")}`;
  if (!en) throw notFound("Entrega não encontrada.");
  if (en.por_id === v.userId) throw new AppError(409, "A dupla checagem é de outra pessoa: peça para alguém da equipe validar.");
  await sql`UPDATE entregas SET validado_por = ${v.nome}, validado_em = now() WHERE id = ${en.id}`;
  await audit(sql, { userId: v.userId, entidade: "entrega", entidadeId: en.id, acao: "validar" });
  return c.json({ ok: true });
});
/** PR-07: meta combinada × realizado (último diagnóstico de cada canal). PR-11: relatório do ciclo para a renovação. */
contratosRoutes.get("/:id/meta", async (c) => {
  await contratoVisivel(c, c.req.param("id"), false);
  const [k] = await sql<Row[]>`SELECT meta_texto, meta_vendas, meta_ressalvas FROM contratos WHERE id = ${c.req.param("id")}`;
  const realizado = await sql<Row[]>`SELECT DISTINCT ON (canal) canal, vendas, registrado_em::text FROM diagnosticos WHERE contrato_id = ${c.req.param("id")} ORDER BY canal, registrado_em DESC, criado_em DESC`;
  return c.json({ ...k, realizado });
});
contratosRoutes.get("/:id/ciclo", async (c) => {
  await contratoVisivel(c, c.req.param("id"), false);
  const { relatorioCiclo } = await import("./relatorio.service.ts");
  return c.json({ texto: await relatorioCiclo(c.req.param("id")) });
});
contratosRoutes.delete("/:id/entregas/:enid", async (c) => {
  await contratoVisivel(c, c.req.param("id"), true);
  await sql`DELETE FROM entregas WHERE id = ${c.req.param("enid")} AND entregavel_id IN (SELECT id FROM contrato_entregaveis WHERE contrato_id = ${c.req.param("id")})`;
  return c.json({ ok: true });
});

// ── PR-10: cofre de acessos do cliente. Segredo cifrado (AES-256-GCM), nunca na listagem; ver a senha fica no histórico.
async function clienteVisivel(c: Context, id: string) {
  const v = c.get("viewer");
  if (v.isAdmin || PM.veTudo(v.papel, "contratos")) return;
  const [k] = await sql<Row[]>`SELECT 1 FROM contratos WHERE cliente_id = ${id} AND especialista_id = ${v.especialistaId ?? null} LIMIT 1`;
  if (!k) throw new AppError(403, "Este cliente não é da sua carteira.");
}
clientesRoutes.get("/:id/acessos", async (c) => {
  await clienteVisivel(c, c.req.param("id"));
  return c.json({ itens: await sql<Row[]>`SELECT id, canal, usuario, obs, segredo IS NOT NULL AS tem_segredo, criado_por, atualizado_em FROM cliente_acessos WHERE cliente_id = ${c.req.param("id")} ORDER BY canal` });
});
clientesRoutes.post("/:id/acessos", async (c) => {
  await clienteVisivel(c, c.req.param("id"));
  const b = await body(c, z.object({ canal: z.string().trim().min(2).max(60), usuario: z.string().trim().max(200).optional(), segredo: z.string().max(500).optional(), obs: z.string().trim().max(500).optional() }));
  const { cifrar } = await import("./integracoes.service.ts");
  const [r] = await sql<Row[]>`INSERT INTO cliente_acessos (cliente_id, canal, usuario, segredo, obs, criado_por)
    VALUES (${c.req.param("id")}, ${b.canal}, ${b.usuario || null}, ${b.segredo ? await cifrar(b.segredo) : null}, ${b.obs || null}, ${c.get("viewer").nome}) RETURNING id`;
  await audit(sql, { userId: c.get("viewer").userId, entidade: "cliente", entidadeId: c.req.param("id"), acao: "acesso_cofre_criar", depois: { canal: b.canal } });
  return c.json({ id: r!.id }, 201);
});
clientesRoutes.post("/:id/acessos/:aid/revelar", async (c) => {
  await clienteVisivel(c, c.req.param("id"));
  const [r] = await sql<Row[]>`SELECT canal, segredo FROM cliente_acessos WHERE id = ${c.req.param("aid")} AND cliente_id = ${c.req.param("id")}`;
  if (!r?.segredo) throw notFound("Sem senha guardada.");
  const { decifrar } = await import("./integracoes.service.ts");
  const segredo = await decifrar(r.segredo);
  if (segredo === null) throw new AppError(500, "Não foi possível abrir este segredo (chave do cofre trocada?).");
  await audit(sql, { userId: c.get("viewer").userId, entidade: "cliente", entidadeId: c.req.param("id"), acao: "acesso_cofre_ver", depois: { canal: r.canal } });
  return c.json({ segredo });
});
clientesRoutes.delete("/:id/acessos/:aid", async (c) => {
  await clienteVisivel(c, c.req.param("id"));
  await sql`DELETE FROM cliente_acessos WHERE id = ${c.req.param("aid")} AND cliente_id = ${c.req.param("id")}`;
  await audit(sql, { userId: c.get("viewer").userId, entidade: "cliente", entidadeId: c.req.param("id"), acao: "acesso_cofre_apagar" });
  return c.json({ ok: true });
});

// ── PR-01: implantação D0–D7
/** quem cuida do onboarding (Sucesso do cliente) faz os procedimentos internos de qualquer carteira */
async function implantacaoVisivel(c: Context, id: string, mexer: boolean) {
  const v = c.get("viewer");
  if (v.papel === "cliente" || v.telas?.["/onboarding"] !== "editar") return contratoVisivel(c, id, mexer);
  const [k] = await sql<Row[]>`SELECT id, especialista_id, cliente_id FROM contratos WHERE id = ${id}`;
  if (!k) throw notFound("Contrato não encontrado.");
  return k;
}
contratosRoutes.get("/:id/implantacao", async (c) => {
  const k = await implantacaoVisivel(c, c.req.param("id"), false);
  return c.json(await estadoImplantacao(k.id));
});
/** contratos antigos: abrir a implantação na mão (D0 = hoje) */
contratosRoutes.post("/:id/implantacao", async (c) => {
  const k = await implantacaoVisivel(c, c.req.param("id"), true);
  await abrirImplantacao(k.id, "0000-01-01");
  return c.json(await estadoImplantacao(k.id), 201);
});
contratosRoutes.patch("/:id/implantacao/passos/:chave", async (c) => {
  const k = await implantacaoVisivel(c, c.req.param("id"), true);
  const chave = c.req.param("chave") as IM.Chave;
  if (!IM.PASSOS.some((p) => p.chave === chave)) throw notFound("Passo não encontrado.");
  const b = await body(c, z.object({ feito: z.boolean(), link: z.string().trim().url().max(500).optional().or(z.literal("")) }));
  if (b.feito && chave === "diagnostico" && !b.link) throw new AppError(422, "O diagnóstico conta quando está em documento: cole o link.");
  const marca = { em: new Date().toISOString(), por: c.get("viewer").nome, link: b.link || null };
  await (b.feito ? sql`UPDATE implantacoes SET passos = jsonb_set(passos, ${[chave]}, ${sql.json(marca as never)}) WHERE contrato_id = ${k.id}`
    : sql`UPDATE implantacoes SET passos = passos - ${chave}, concluida_em = NULL WHERE contrato_id = ${k.id}`);
  return c.json(await estadoImplantacao(k.id));
});
/** liberação da agenda: conferir um item, dizer se há bônus de cadastro ou abrir por exceção */
async function liberacaoDe(c: Context) {
  const k = await implantacaoVisivel(c, c.req.param("id")!, true), v = c.get("viewer") as Viewer;
  return { v, mudar: async (patch: L.Marcas, acao: string) => {
    await mudarLiberacao((await alvoDoCliente(k.cliente_id))!, k.id, patch);
    await audit(sql, { userId: v.userId, entidade: "contrato", entidadeId: k.id, acao, depois: patch });
    return c.json(await estadoImplantacao(k.id));
  } };
}
contratosRoutes.patch("/:id/implantacao/liberacao/:chave", async (c) => {
  const { v, mudar } = await liberacaoDe(c), chave = c.req.param("chave") as L.Chave;
  if (!L.CHAVES.includes(chave)) throw notFound("Item não encontrado.");
  const b = await body(c, z.object({ estado: z.enum(["aprovado", "devolvido", "pendente"]), nota: z.string().trim().max(500).nullish() }));
  if (b.estado === "devolvido" && !b.nota) throw new AppError(422, "Diga ao cliente o que ajustar.");
  if (b.estado === "aprovado" && chave === "prazo" && !b.nota) throw new AppError(422, "Escreva o prazo combinado.");
  if (chave === "contrato") {
    if (!gere(v)) throw new AppError(403, "Contrato assinado fora do sistema quem confirma é o Sucesso do cliente ou a gestão.");
    if (b.estado === "aprovado" && !b.nota) throw new AppError(422, "Diga onde está o contrato assinado.");
  }
  const atual = (await estadoImplantacao(c.req.param("id")))?.liberacao?.itens.find((i) => i.chave === chave);
  return mudar({ [chave]: { estado: b.estado, nota: b.nota || null, link: atual?.link ?? null, por: v.nome, em: new Date().toISOString() } }, `liberacao_${b.estado}`);
});
contratosRoutes.put("/:id/implantacao/bonus", async (c) => {
  const { mudar } = await liberacaoDe(c), b = await body(c, z.object({ bonus: z.boolean() }));
  return mudar(b, "liberacao_bonus");
});
contratosRoutes.post("/:id/implantacao/excecao", async (c) => {
  const { v, mudar } = await liberacaoDe(c), b = await body(c, z.object({ motivo: z.string().trim().min(5, "Escreva o motivo.").max(500) }));
  if (!gere(v)) throw new AppError(403, "Liberar por exceção é do Sucesso do cliente e da gestão.");
  return mudar({ excecao: { motivo: b.motivo, por: v.nome, em: new Date().toISOString() } }, "liberacao_excecao");
});
contratosRoutes.put("/:id/implantacao/prerequisitos", async (c) => {
  const k = await implantacaoVisivel(c, c.req.param("id"), true);
  await salvarPreRequisitos(k.id, await body(c, preSchema));
  return c.json(await estadoImplantacao(k.id));
});

// ── PR-05: relatório semanal (rascunho na sexta → o consultor revisa → grupo do cliente ou só portal)
contratosRoutes.get("/:id/relatorios", async (c) => {
  const k = await contratoVisivel(c, c.req.param("id"), false);
  const itens = await sql<Row[]>`SELECT * FROM relatorios_semanais WHERE contrato_id = ${k.id} ORDER BY semana DESC LIMIT 12`;
  return c.json({ itens, grupo: !!(await grupoDoCliente(k.cliente_id)) });
});
contratosRoutes.post("/:id/relatorios/gerar", async (c) => {
  const k = await contratoVisivel(c, c.req.param("id"), true);
  return c.json(await gerarRelatorio(k.id), 201);
});
contratosRoutes.patch("/:id/relatorios/:rid", async (c) => {
  const k = await contratoVisivel(c, c.req.param("id"), true);
  const b = await body(c, z.object({ texto: z.string().trim().min(20).max(6000) }));
  const [r] = await sql<Row[]>`UPDATE relatorios_semanais SET texto = ${b.texto}, editado_em = now() WHERE id = ${c.req.param("rid")} AND contrato_id = ${k.id} AND status = 'rascunho' RETURNING *`;
  if (!r) throw new AppError(409, "Este relatório já foi enviado.");
  return c.json(r);
});
contratosRoutes.post("/:id/relatorios/:rid/enviar", async (c) => {
  const k = await contratoVisivel(c, c.req.param("id"), true);
  const b = await body(c, z.object({ canal: z.enum(["grupo", "portal"]) }));
  const [r] = await sql<Row[]>`SELECT * FROM relatorios_semanais WHERE id = ${c.req.param("rid")} AND contrato_id = ${k.id}`;
  if (!r) throw notFound("Relatório não encontrado.");
  if (r.status !== "rascunho") throw new AppError(409, "Este relatório já foi enviado.");
  if (RS.pendenteDeRevisao(r.texto)) throw new AppError(422, "Complete os trechos marcados \"antes de enviar\" no texto.");
  if (b.canal === "grupo") {
    const jid = await grupoDoCliente(k.cliente_id);
    if (!jid) throw new AppError(422, "O cliente não tem grupo de WhatsApp ligado. Ligue o grupo na Fila de atendimento ou publique só no portal.");
    const { enviarWhatsApp } = await import("./whatsapp.service.ts");
    await enviarWhatsApp(jid, r.texto);
  }
  const [x] = await sql<Row[]>`UPDATE relatorios_semanais SET status = ${b.canal === "grupo" ? "enviado" : "publicado"}, enviado_em = now(), enviado_por = ${c.get("viewer").nome}, canal = ${b.canal}
    WHERE id = ${r.id} RETURNING *`;
  await audit(sql, { userId: c.get("viewer").userId, entidade: "contrato", entidadeId: k.id, acao: "relatorio_enviado", depois: { semana: r.semana, canal: b.canal } });
  return c.json(x);
});

// ── equipe do cliente: além do consultor do contrato, quem cuida dele (Sucesso do cliente, atendimento, suporte, analista)
const FUNCOES_EQUIPE = ["consultor", "cs", "atendimento", "suporte", "analista"] as const;
clientesRoutes.get("/:id/equipe", async (c) => {
  const v = c.get("viewer"), id = c.req.param("id");
  if (!veTodosClientes(v)) {
    const [meu] = await sql`SELECT 1 FROM contratos WHERE cliente_id = ${id} AND especialista_id = ${v.especialistaId} UNION SELECT 1 FROM cliente_equipe WHERE cliente_id = ${id} AND especialista_id = ${v.especialistaId}`;
    if (!meu) throw new AppError(403, "Este cliente não está na sua carteira.");
  }
  const contrato = await sql<Row[]>`SELECT DISTINCT e.id, e.nome, e.cargo FROM contratos k JOIN especialistas e ON e.id = k.especialista_id WHERE k.cliente_id = ${id} AND k.status = 'ativo'`;
  const items = await sql<Row[]>`SELECT ce.funcao, e.id, e.nome, e.cargo FROM cliente_equipe ce JOIN especialistas e ON e.id = ce.especialista_id WHERE ce.cliente_id = ${id} ORDER BY ce.funcao, e.nome`;
  return c.json({ contrato, items, pode: veTodosClientes(v) });
});
/** troca a equipe inteira de uma vez: [{ funcao, especialista_id }] */
clientesRoutes.put("/:id/equipe", async (c) => {
  const v = c.get("viewer"), id = c.req.param("id");
  if (!veTodosClientes(v) || v.verComo) throw new AppError(403, "Quem liga a equipe do cliente é a gestão ou o Sucesso do cliente.");
  const b = await body(c, z.object({ items: z.array(z.object({ funcao: z.enum(FUNCOES_EQUIPE), especialista_id: z.string().uuid() })).max(20) }));
  const [cl] = await sql`SELECT id FROM clientes WHERE id = ${id}`;
  if (!cl) throw notFound("Cliente não encontrado.");
  const antes = await sql<Row[]>`SELECT funcao, especialista_id FROM cliente_equipe WHERE cliente_id = ${id}`;
  await sql.begin(async (tx) => {
    await tx`DELETE FROM cliente_equipe WHERE cliente_id = ${id}`;
    for (const it of b.items) await tx`INSERT INTO cliente_equipe (cliente_id, especialista_id, funcao, criado_por) VALUES (${id}, ${it.especialista_id}, ${it.funcao}, ${v.userId}) ON CONFLICT DO NOTHING`;
    await audit(tx, { userId: v.userId, entidade: "cliente", entidadeId: id, acao: "equipe", antes, depois: b.items });
  });
  return c.json({ ok: true });
});
