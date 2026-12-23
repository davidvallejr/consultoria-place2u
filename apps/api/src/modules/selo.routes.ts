/**
 * /api/selo — casos do método S.E.L.O. (Segurar → Encontrar a causa → Lacrar → Observar).
 *  - quem vê: a gestão (diretoria e heads) vê todos os casos: o head precisa saber de todo problema;
 *    a equipe vê os casos dos clientes da própria carteira (contrato ou equipe do cliente) e os que conduz;
 *  - a etapa sai da ficha (domain selo.etapa); o caso só avança com o que o método exige;
 *  - voltou antes do lacre soma ocorrência; voltou depois do lacre quebra o lacre e reabre na causa;
 *  - a liderança confere os selados (prova ok = selo válido; sem prova = reabre na causa). Liderança não preenche a ficha:
 *    direciona (orientação no histórico) e quem conduz resolve.
 */
import { Hono } from "hono";
import { z } from "zod";
import { selo as S, todaySP } from "@place2u/domain";
import { sql } from "../db.ts";
import { soOrienta, type Viewer } from "../lib/auth.ts";
import { audit } from "../lib/audit.ts";
import { AppError, body, conflict, notFound, query } from "../lib/http.ts";

type Row = Record<string, any>;
export const seloRoutes = new Hono<{ Variables: { viewer: Viewer } }>();
const r = seloRoutes;
r.use("*", async (c, next) => {
  const v = c.get("viewer");
  if (!["admin", "head", "especialista"].includes(v.papel)) throw new AppError(403, "Os casos S.E.L.O. são da equipe que atende os clientes.");
  if (c.req.method !== "GET" && v.verComo) throw new AppError(403, "Vendo como outra pessoa: só leitura.");
  await next();
});

const gestao = (v: Viewer) => v.isAdmin || v.papel === "head";
/** clientes que a pessoa atende: consultor de contrato dela ou na equipe do cliente */
const MEUS = (eid: string | null) => sql`(SELECT k.cliente_id FROM contratos k WHERE k.especialista_id = ${eid} UNION SELECT ce.cliente_id FROM cliente_equipe ce WHERE ce.especialista_id = ${eid})`;
const ESCOPO = (v: Viewer) => gestao(v) ? sql`` : sql`AND (c.consultor_id = ${v.especialistaId} OR c.analista_id = ${v.especialistaId} OR c.cliente_id IN ${MEUS(v.especialistaId)})`;
const COLS = sql`c.*, cl.nome AS cliente_nome, cl.empresa AS cliente_empresa, ec.nome AS consultor_nome, ea.nome AS analista_nome, ua.nome AS aberto_por_nome, ur.nome AS revisado_por_nome`;
const FROM = sql`selo_casos c LEFT JOIN clientes cl ON cl.id = c.cliente_id LEFT JOIN especialistas ec ON ec.id = c.consultor_id LEFT JOIN especialistas ea ON ea.id = c.analista_id LEFT JOIN usuarios ua ON ua.id = c.aberto_por LEFT JOIN usuarios ur ON ur.id = c.revisado_por`;

/** o caso com a leitura do método: etapa, o que falta, prazo, atraso */
export function lerCaso(c: Row, hoje = todaySP()): Row {
  const caso: S.Caso = { ficha: c.ficha ?? {}, ocorrencias: (c.ocorrencias ?? []).length, quebras: c.quebras ?? 0, inicio: typeof c.inicio === "string" ? c.inicio : new Date(c.inicio).toISOString().slice(0, 10), conta: c.conta };
  const e = S.etapa(caso, hoje), p = S.prazo(caso, hoje);
  return { ...c, inicio: caso.inicio, estado: e.estado, etapa: e.etapa, indice: e.indice, falta: e.falta, prazo: p, atrasado: !!p && p < hoje, repetiu: caso.ocorrencias > 1 || caso.quebras > 0,
    liderar: caso.quebras > 1 || c.nivel === 3, conduz: S.QUEM_CONDUZ[e.etapa ?? "Selado"], pergunta: S.PERGUNTA[e.etapa ?? "Selado"], texto_cliente: S.textoCliente(caso, hoje) };
}
async function casoVisivel(v: Viewer, id: string) {
  const [c] = await sql<Row[]>`SELECT ${COLS} FROM ${FROM} WHERE c.id = ${id} ${ESCOPO(v)}`;
  if (!c) throw notFound("Caso não encontrado.");
  return c;
}
const histo = (v: Viewer, t: string) => ({ d: todaySP(), t, por: v.nome });

r.get("/", async (c) => {
  const v = c.get("viewer");
  const q = query(c, z.object({ cliente: z.string().uuid().optional(), consultor: z.string().uuid().optional(), arquivados: z.enum(["0", "1"]).default("0") }));
  const rows = await sql<Row[]>`SELECT ${COLS} FROM ${FROM} WHERE c.arquivado = ${q.arquivados === "1"} ${ESCOPO(v)}
    ${q.cliente ? sql`AND c.cliente_id = ${q.cliente}` : sql``} ${q.consultor ? sql`AND c.consultor_id = ${q.consultor}` : sql``} ORDER BY c.criado_em DESC LIMIT 500`;
  const hoje = todaySP();
  const items = rows.map((x) => lerCaso(x, hoje)).sort((a, b) => (a.prazo ?? "9").localeCompare(b.prazo ?? "9") || b.ocorrencias.length - a.ocorrencias.length);
  // painel do head: por consultor (abertos, atrasados, já voltaram, lacres quebrados, selados, a conferir)
  const por = new Map<string, Row>();
  for (const x of items) {
    const k = x.consultor_nome ?? "Sem consultor definido", p = por.get(k) ?? { consultor: k, consultor_id: x.consultor_id, abertos: 0, atrasados: 0, voltaram: 0, quebras: 0, selados: 0, conferir: 0, proximo: null as string | null };
    if (x.indice < 4) { p.abertos++; if (x.atrasado) p.atrasados++; if (x.prazo && (!p.proximo || x.prazo < p.proximo)) p.proximo = x.prazo; }
    else { p.selados++; if (!x.revisado_em) p.conferir++; }
    if (x.repetiu) p.voltaram++;
    p.quebras += x.quebras;
    por.set(k, p);
  }
  return c.json({ hoje, gestao: gestao(v), items, consultores: [...por.values()].sort((a, b) => b.atrasados - a.atrasados || b.abertos - a.abertos), tipos: S.TIPOS, linhas: S.LINHAS, niveis: S.NIVEIS });
});

r.get("/:id", async (c) => c.json(lerCaso(await casoVisivel(c.get("viewer"), c.req.param("id")))));

const fichaSchema = z.object({
  titulo: z.string().max(300).optional(), volta: z.string().max(2000).optional(), tipo: z.number().int().min(0).optional(), fato: z.string().max(2000).optional(), cont: z.string().max(2000).optional(), avisou: z.boolean().optional(),
  pqs: z.string().max(4000).optional(), causa: z.string().max(1000).optional(), marca: z.enum(["", "Fato", "Dito pelo cliente", "Hipótese"]).optional(), falta: z.string().max(2000).optional(), prova: z.string().max(2000).optional(),
  t1: z.boolean().optional(), t2: z.boolean().optional(), t3: z.boolean().optional(), corr: z.string().max(2000).optional(), iguais: z.string().max(2000).optional(), trava: z.string().max(2000).optional(),
  forca: z.enum(["", "Elimina", "Bloqueia", "Avisa antes", "x"]).optional(), teste: z.string().max(2000).optional(), data: z.string().regex(/^(\d{4}-\d{2}-\d{2})?$/).optional(), num: z.string().max(1000).optional(),
  d7: z.boolean().optional(), d15: z.boolean().optional(), d30: z.boolean().optional(),
}).strict();

/** abrir: o mesmo problema (cliente + tipo) já aberto não vira caso novo: soma ocorrência */
r.post("/", async (c) => {
  const v = c.get("viewer");
  if (!v.especialistaId && !gestao(v)) throw new AppError(403, "Casos S.E.L.O. são da equipe de atendimento e consultoria.");
  const b = await body(c, z.object({ cliente_id: z.string().uuid().nullish(), conta: z.string().trim().max(200).optional(), tipo: z.number().int().min(0).max(S.TIPOS.length - 1).default(0), titulo: z.string().trim().max(300).optional(), fato: z.string().trim().max(2000).optional(), nivel: z.number().int().min(1).max(3).default(1), atendimento_id: z.string().uuid().nullish(), consultor_id: z.string().uuid().nullish() }));
  let conta = b.conta ?? "", consultor = b.consultor_id ?? null;
  if (b.atendimento_id && !b.cliente_id) {
    const [at] = await sql<Row[]>`SELECT cliente_id, resumo FROM atendimentos WHERE id = ${b.atendimento_id}`;
    if (!at) throw notFound("Item da fila não encontrado.");
    b.cliente_id = at.cliente_id; b.fato = b.fato || at.resumo || undefined;
  }
  if (b.cliente_id) {
    const [cl] = await sql<Row[]>`SELECT cl.id, coalesce(cl.empresa, cl.nome) AS conta, (SELECT k.especialista_id FROM contratos k WHERE k.cliente_id = cl.id ORDER BY k.status = 'ativo' DESC, k.inicio DESC LIMIT 1) AS consultor FROM clientes cl WHERE cl.id = ${b.cliente_id}`;
    if (!cl) throw notFound("Cliente não encontrado.");
    if (!gestao(v)) { const [meu] = await sql`SELECT 1 FROM ${MEUS(v.especialistaId)} m(cliente_id) WHERE m.cliente_id = ${cl.id}`; if (!meu) throw new AppError(403, "Este cliente não está na sua carteira."); }
    conta = conta || cl.conta; consultor = consultor ?? cl.consultor;
  }
  if (!conta) throw new AppError(422, "Diga de qual conta é o problema.");
  const { id, somado } = await registrarCaso(v, b, conta, consultor);
  return somado ? c.json({ id, somado, ...lerCaso(await casoVisivel(v, id)) }, 200) : c.json(lerCaso(await casoVisivel(v, id)), 201);
});

/** grava o caso (ou soma ao igual já aberto) e avisa o head. Quem chama já conferiu o acesso ao cliente */
export async function registrarCaso(v: Viewer, b: { cliente_id?: string | null; tipo: number; titulo?: string; fato?: string; nivel: number; atendimento_id?: string | null }, conta: string, consultor: string | null) {
  const hoje = todaySP();
  const [igual] = b.cliente_id ? await sql<Row[]>`SELECT * FROM selo_casos WHERE cliente_id = ${b.cliente_id} AND tipo = ${b.tipo} AND NOT arquivado ORDER BY criado_em DESC LIMIT 1` : [];
  if (igual) {
    const oc = [...igual.ocorrencias, { d: hoje, t: b.titulo || b.fato || S.TIPOS[b.tipo]![0] }];
    await voltou(igual, oc, v);
    return { id: igual.id as string, somado: true };
  }
  const ficha: S.Ficha = { tipo: b.tipo, ...(b.titulo ? { titulo: b.titulo } : {}), ...(b.fato ? { fato: b.fato } : {}) };
  const [n] = await sql<Row[]>`INSERT INTO selo_casos ${sql({ cliente_id: b.cliente_id ?? null, conta, tipo: b.tipo, ficha: sql.json(ficha as any), ocorrencias: sql.json([{ d: hoje, t: b.titulo || b.fato || S.TIPOS[b.tipo]![0] }]), historico: sql.json([histo(v, "Caso aberto.")]), nivel: b.nivel, consultor_id: consultor, atendimento_id: b.atendimento_id ?? null, aberto_por: v.userId })} RETURNING id`;
  await audit(sql, { userId: v.userId, entidade: "selo_caso", entidadeId: n!.id, acao: "abrir", depois: b });
  await avisarHead(n!.id, `Caso S.E.L.O. aberto: ${conta}`, `${S.TIPOS[b.tipo]![0]}${b.nivel === 3 ? " · nível 3: a liderança decide" : ""}`);
  return { id: n!.id as string, somado: false };
}

/** voltou: antes do lacre soma; depois do lacre quebra e volta para a causa */
async function voltou(c: Row, oc: unknown[], v: Viewer) {
  const lido = lerCaso(c);
  if (lido.indice > 2) {
    const ficha: Row = { ...S.reabrir(c.ficha), volta: "" };
    await sql`UPDATE selo_casos SET ficha = ${sql.json(ficha)}, ocorrencias = ${sql.json(oc as any)}, quebras = quebras + 1, inicio = ${todaySP()}, revisado_em = NULL, revisado_por = NULL,
      historico = ${sql.json([...c.historico, histo(v, S.textoReabertura(c.ficha, "Lacre quebrado."))])}, atualizado_em = now() WHERE id = ${c.id}`;
    await avisarHead(c.id, `Lacre quebrado: ${c.conta}`, c.quebras + 1 > 1 ? "Segundo lacre quebrado: o consultor leva à liderança com recomendação." : "O caso voltou para a causa.");
  } else await sql`UPDATE selo_casos SET ocorrencias = ${sql.json(oc as any)}, historico = ${sql.json([...c.historico, histo(v, "O problema voltou: ocorrência somada.")])}, atualizado_em = now() WHERE id = ${c.id}`;
}
async function avisarHead(id: string, titulo: string, texto: string) {
  await sql`INSERT INTO notificacoes (especialista_id, tipo, titulo, texto, link)
    SELECT e.id, 'selo', ${titulo.slice(0, 200)}, ${texto.slice(0, 1000)}, ${`/selo?caso=${id}`} FROM especialistas e JOIN usuarios u ON u.id = e.usuario_id WHERE e.ativo AND u.ativo AND u.papel IN ('admin', 'head')`;
}

r.patch("/:id", async (c) => {
  const v = c.get("viewer");
  const b = await body(c, z.object({ ficha: fichaSchema.optional(), consultor_id: z.string().uuid().nullish(), analista_id: z.string().uuid().nullish(), nivel: z.number().int().min(1).max(3).optional(), arquivado: z.boolean().optional() }));
  const atual = await casoVisivel(v, c.req.param("id"));
  // a liderança não preenche a ficha: direciona (orientação) e quem conduz resolve
  if (b.ficha && soOrienta(v, atual.consultor_id) && atual.analista_id !== v.especialistaId) throw new AppError(403, "A liderança não preenche a ficha: deixe a orientação no caso e quem conduz resolve.");
  const antes = lerCaso(atual);
  const campos: Row = { atualizado_em: sql`now()` };
  let ficha = atual.ficha;
  if (b.ficha) { ficha = { ...atual.ficha, ...b.ficha }; campos.ficha = sql.json(ficha); if (b.ficha.tipo !== undefined) campos.tipo = b.ficha.tipo; }
  for (const k of ["consultor_id", "analista_id", "nivel", "arquivado"] as const) if (b[k] !== undefined) campos[k] = b[k];
  const depois = lerCaso({ ...atual, ficha, ...b });
  const hist = [...atual.historico];
  if (depois.indice !== antes.indice) hist.push(histo(v, depois.indice > antes.indice ? `Avançou: ${depois.estado}.` : `Voltou para: ${depois.estado}.`));
  if (b.nivel === 3 && atual.nivel !== 3) hist.push(histo(v, "Subiu para a liderança (nível 3)."));
  if (b.arquivado !== undefined) hist.push(histo(v, b.arquivado ? "Arquivado." : "Desarquivado."));
  campos.historico = sql.json(hist);
  await sql`UPDATE selo_casos SET ${sql(campos)} WHERE id = ${atual.id}`;
  if (b.nivel === 3 && atual.nivel !== 3) await avisarHead(atual.id, `Nível 3: ${atual.conta}`, "A liderança decide. O consultor leva a decisão pronta.");
  if (depois.indice === 4 && antes.indice < 4) await avisarHead(atual.id, `Selado: ${atual.conta}`, "Confira a prova do selo.");
  await audit(sql, { userId: v.userId, entidade: "selo_caso", entidadeId: atual.id, acao: "editar", depois: b });
  return c.json(lerCaso(await casoVisivel(v, atual.id)));
});

r.post("/:id/voltou", async (c) => {
  const v = c.get("viewer");
  const b = await body(c, z.object({ dia: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), texto: z.string().trim().min(1).max(500) }));
  if (b.dia > todaySP()) throw new AppError(422, "Informe uma data até hoje.");
  const atual = await casoVisivel(v, c.req.param("id"));
  await voltou(atual, [...atual.ocorrencias, { d: b.dia, t: b.texto }], v);
  return c.json(lerCaso(await casoVisivel(v, atual.id)));
});

/** a liderança direciona: deixa a orientação de como resolver; quem conduz é avisado */
r.post("/:id/orientar", async (c) => {
  const v = c.get("viewer");
  if (!gestao(v) && !v.lider) throw new AppError(403, "Orientar o caso é da liderança.");
  const b = await body(c, z.object({ texto: z.string().trim().min(3).max(2000) }));
  const atual = await casoVisivel(v, c.req.param("id"));
  await sql`UPDATE selo_casos SET historico = ${sql.json([...atual.historico, { ...histo(v, b.texto), orientacao: true }])}, atualizado_em = now() WHERE id = ${atual.id}`;
  const quem = [atual.consultor_id, atual.analista_id].filter(Boolean);
  if (quem.length) await sql`INSERT INTO notificacoes (especialista_id, tipo, titulo, texto, link) SELECT id, 'selo_orientacao', ${`Orientação no caso ${atual.conta}`.slice(0, 200)}, ${`${v.nome.split(" ")[0]}: ${b.texto}`.slice(0, 1000)}, ${`/selo?caso=${atual.id}`} FROM especialistas WHERE id = ANY(${quem})`;
  return c.json(lerCaso(await casoVisivel(v, atual.id)));
});

/** conferência do selo pela liderança: prova ok = selo válido; sem prova = reabre na causa */
r.post("/:id/conferir", async (c) => {
  const v = c.get("viewer");
  if (!gestao(v)) throw new AppError(403, "Quem confere o selo é a liderança.");
  const b = await body(c, z.object({ valido: z.boolean() }));
  const atual = await casoVisivel(v, c.req.param("id"));
  if (lerCaso(atual).indice !== 4) throw conflict("Só se confere caso selado.");
  if (b.valido) await sql`UPDATE selo_casos SET revisado_em = ${todaySP()}, revisado_por = ${v.userId}, historico = ${sql.json([...atual.historico, histo(v, "Prova conferida. Selo válido.")])}, atualizado_em = now() WHERE id = ${atual.id}`;
  else await sql`UPDATE selo_casos SET ficha = ${sql.json(S.reabrir(atual.ficha) as any)}, inicio = ${todaySP()}, revisado_em = NULL, revisado_por = NULL,
    historico = ${sql.json([...atual.historico, histo(v, S.textoReabertura(atual.ficha, "Selo reaberto na conferência: prova insuficiente."))])}, atualizado_em = now() WHERE id = ${atual.id}`;
  await audit(sql, { userId: v.userId, entidade: "selo_caso", entidadeId: atual.id, acao: b.valido ? "selo_valido" : "selo_reaberto" });
  return c.json(lerCaso(await casoVisivel(v, atual.id)));
});
