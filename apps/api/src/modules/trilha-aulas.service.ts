/**
 * Trilha de aulas pelo perfil (regras em domain/trilha-aulas.ts). A IA barata (OpenAI) marca para quem cada aula serve, lendo
 * título, curso, módulo, descrição, passo a passo e a transcrição quando existe; a equipe corrige; o consultor tira ou põe.
 */
import { jogo as J, jornada as Jn, trilhaAulas as T } from "@place2u/domain";
import { sql } from "../db.ts";
import { env } from "../env.ts";
import { pedirOpenAI } from "../lib/openai.ts";
import { chaveOpenAI, gastoIAHoje, somarGasto } from "./ao-vivo.service.ts";

type Row = Record<string, any>;
const POR_PEDIDO = 15;

/** o negócio do cliente: o que ele respondeu na entrada; senão o personagem do jogo; senão os canais do contrato */
export async function perfilDoCliente(clienteId: string): Promise<{ perfil: T.PerfilAulas; fonte: "onboarding" | "jogo" | "contrato" | null }> {
  const [o] = await sql<Row[]>`SELECT respostas FROM onboarding_clientes WHERE cliente_id = ${clienteId}`;
  const [g] = await sql<Row[]>`SELECT j.personagem FROM jogos j JOIN contratos k ON k.id = j.contrato_id WHERE k.cliente_id = ${clienteId} ORDER BY (k.status = 'ativo') DESC, k.inicio DESC LIMIT 1`;
  const [k] = await sql<Row[]>`SELECT array_cat(coalesce((SELECT array_agg(x) FROM contratos kk, unnest(kk.produtos) x WHERE kk.cliente_id = ${clienteId} AND kk.status = 'ativo'), '{}'), coalesce(cl.produtos, '{}')) AS produtos FROM clientes cl WHERE cl.id = ${clienteId}`;
  const r = (o?.respostas ?? {}) as Row, pg = (g?.personagem ?? {}) as Row;
  const de = (x: Row) => ({ base: (x.base && x.base in J.BASES ? x.base : null) as T.PerfilAulas["base"], momento: (x.momento && x.momento in J.MOMENTOS_JOGO ? x.momento : null) as T.PerfilAulas["momento"], canais: Array.isArray(x.canais) ? (x.canais as string[]) : [] });
  const a = de(r), b = de(pg), c = T.canaisDosProdutos(k?.produtos);
  const perfil = { base: a.base ?? b.base, momento: a.momento ?? b.momento, canais: a.canais.length ? a.canais : b.canais.length ? b.canais : c };
  const fonte = a.base || a.momento || a.canais.length ? "onboarding" : b.base || b.momento || b.canais.length ? "jogo" : c.length ? "contrato" : null;
  return { perfil, fonte };
}

/** a trilha do cliente dentro do que ele já pode ver (cursos e aulas na ordem da biblioteca) */
export async function trilhaDe(clienteId: string, cursos: Row[], aulas: Row[], feitas: Set<string>) {
  if (!aulas.length) return [];
  const { perfil } = await perfilDoCliente(clienteId);
  const marcas = new Map((await sql<Row[]>`SELECT * FROM aula_marcas WHERE treino_id = ANY(${aulas.map((a) => a.treino_id)})`).map((m) => [m.treino_id as string, T.normalizarTags(m)]));
  const aj = await sql<Row[]>`SELECT treino_id, acao FROM trilha_aulas_ajustes WHERE cliente_id = ${clienteId}`;
  const ajustes = { tirar: new Set(aj.filter((x) => x.acao === "tirar").map((x) => x.treino_id as string)), por: new Set(aj.filter((x) => x.acao === "por").map((x) => x.treino_id as string)) };
  const ordemEtapa = (e: string) => { const i = Jn.ETAPAS.findIndex((x: { id: string }) => x.id === e); return i < 0 ? 99 : i; };
  const ordemCurso = new Map(cursos.map((k, i) => [k.id as string, i]));
  const etapa = (cursoId: string) => (cursos.find((k) => k.id === cursoId)?.etapa as string | null) ?? "kickoff";
  const lista = aulas.map((a, i) => ({ a, i, e: etapa(a.curso_id) }))
    .sort((x, y) => ordemEtapa(x.e) - ordemEtapa(y.e) || (ordemCurso.get(x.a.curso_id) ?? 0) - (ordemCurso.get(y.a.curso_id) ?? 0) || x.i - y.i)
    .map(({ a, e }) => ({ id: a.id as string, treino_id: a.treino_id as string, etapa: e, tags: marcas.get(a.treino_id) ?? null, titulo: a.titulo as string, curso_id: a.curso_id as string }));
  return T.trilha(lista, perfil, ajustes).map(({ tags, ...a }) => ({ aula_id: a.id, treino_id: a.treino_id, curso_id: a.curso_id, titulo: a.titulo, etapa: a.etapa,
    curso: (cursos.find((k) => k.id === a.curso_id)?.titulo as string) ?? "", motivo: a.motivo, posta: a.posta, concluida: feitas.has(a.id) }));
}

// ── marcar com IA
let rodando = false;
const pendentes = () => sql<Row[]>`SELECT DISTINCT ON (t.id) t.id, t.titulo, t.descricao, t.passos, t.blocos, k.titulo AS curso, m.titulo AS modulo
  FROM curso_aulas a JOIN curso_modulos m ON m.id = a.modulo_id JOIN cursos k ON k.id = m.curso_id JOIN treinos t ON t.id = a.treino_id
  WHERE NOT EXISTS (SELECT 1 FROM aula_marcas x WHERE x.treino_id = t.id) ORDER BY t.id`;
const textoDa = (t: Row) => {
  const transcricao = ((t.blocos ?? []) as Row[]).map((b) => b.transcricao).filter(Boolean).join(" ").slice(0, 1500);
  const passos = Array.isArray(t.passos) ? (t.passos as unknown[]).map(String).join("; ") : "";
  return [`id: ${t.id}`, `curso: ${t.curso} › ${t.modulo}`, `aula: ${t.titulo}`, t.descricao ? `descrição: ${String(t.descricao).slice(0, 700)}` : "", passos ? `passos: ${passos.slice(0, 500)}` : "", transcricao ? `transcrição (trecho): ${transcricao}` : ""].filter(Boolean).join("\n");
};
/** quanto custaria marcar o que falta (estimativa pelo tamanho do texto: ~4 letras por token) */
export async function estimativa() {
  const p = await pendentes(), letras = p.reduce((s, t) => s + textoDa(t).length, 0), pedidos = Math.ceil(p.length / POR_PEDIDO);
  const entrada = letras / 4 + pedidos * (T.INSTRUCAO_IA.length / 4), saida = p.length * 60;
  return { faltam: p.length, usd: +((entrada * env.OPENAI_PRECO_ENTRADA + saida * env.OPENAI_PRECO_SAIDA) / 1e6).toFixed(3) };
}
/** marca até `limite` aulas sem marca, de 15 em 15, respeitando o teto diário de IA. A marca da equipe nunca é trocada. */
export async function marcarComIA(limite = 1000): Promise<{ marcadas: number; parou: string | null }> {
  if (rodando) return { marcadas: 0, parou: "já está marcando" };
  const chave = await chaveOpenAI();
  if (!chave) return { marcadas: 0, parou: "sem a chave da OpenAI em Integrações" };
  rodando = true;
  let marcadas = 0, parou: string | null = null;
  try {
    const p = (await pendentes()).slice(0, limite);
    for (let i = 0; i < p.length; i += POR_PEDIDO) {
      const g = await gastoIAHoje();
      if (g.usd >= g.teto) { parou = "limite diário de IA atingido; continua amanhã"; break; }
      const lote = p.slice(i, i + POR_PEDIDO);
      const r = await pedirOpenAI(chave, { reasoning_effort: "low", max_completion_tokens: 4000, messages: [{ role: "system", content: T.INSTRUCAO_IA }, { role: "user", content: lote.map(textoDa).join("\n\n---\n\n") }] }, 90_000).catch(() => null);
      if (!r?.ok) { parou = "a OpenAI recusou o pedido (detalhe no log)"; break; }
      const j = (await r.json()) as Row, u = j.usage ?? {}, cache = Number(u.prompt_tokens_details?.cached_tokens ?? 0);
      await somarGasto(((Number(u.prompt_tokens ?? 0) - cache) * env.OPENAI_PRECO_ENTRADA + cache * env.OPENAI_PRECO_CACHE + Number(u.completion_tokens ?? 0) * env.OPENAI_PRECO_SAIDA) / 1e6);
      let o: Row = {};
      try { o = JSON.parse(String(j.choices?.[0]?.message?.content ?? "").match(/\{[\s\S]*\}/)?.[0] ?? "{}"); } catch { o = {}; }
      const ids = new Set(lote.map((t) => t.id as string));
      for (const x of (Array.isArray(o.aulas) ? o.aulas : []) as Row[]) {
        if (!ids.has(String(x.id))) continue;
        ids.delete(String(x.id));
        const t = T.normalizarTags(x);
        await sql`INSERT INTO aula_marcas (treino_id, canais, bases, momentos, nivel, origem) VALUES (${String(x.id)}, ${t.canais}, ${t.bases}, ${t.momentos}, ${t.nivel}, 'ia') ON CONFLICT (treino_id) DO NOTHING`;
        marcadas++;
      }
    }
  } finally { rodando = false; }
  return { marcadas, parou };
}
export const marcando = () => rodando;
/** aula nova entra marcada sozinha (de hora em hora, poucas por vez) */
export async function rodadaMarcas() {
  if ((await estimativa()).faltam) { const r = await marcarComIA(45); if (r.parou && r.parou !== "já está marcando") console.error("[trilha-aulas]", r.parou); }
}

// ── a tela da equipe
export async function painelMarcas() {
  const aulas = await sql<Row[]>`SELECT DISTINCT ON (t.id) t.id AS treino_id, t.titulo, k.titulo AS curso, k.id AS curso_id, coalesce(k.etapa, 'kickoff') AS etapa, x.canais, x.bases, x.momentos, x.nivel, x.origem
    FROM curso_aulas a JOIN curso_modulos m ON m.id = a.modulo_id JOIN cursos k ON k.id = m.curso_id JOIN treinos t ON t.id = a.treino_id LEFT JOIN aula_marcas x ON x.treino_id = t.id
    ORDER BY t.id, k.ordem`;
  const g = await gastoIAHoje(), e = await estimativa();
  return { aulas: aulas.map((a) => ({ treino_id: a.treino_id, titulo: a.titulo, curso: a.curso, curso_id: a.curso_id, etapa: a.etapa, origem: a.origem ?? null, tags: a.origem ? T.normalizarTags(a) : null }))
      .sort((a, b) => a.curso.localeCompare(b.curso) || a.titulo.localeCompare(b.titulo)),
    estimativa: e, marcando: rodando, gasto_hoje: g.usd, teto: g.teto, tem_chave: !!(await chaveOpenAI()) };
}
export async function salvarMarcas(treinoId: string, tags: unknown, quem: string) {
  const t = T.normalizarTags(tags);
  const [r] = await sql`INSERT INTO aula_marcas (treino_id, canais, bases, momentos, nivel, origem, marcado_por) SELECT id, ${t.canais}, ${t.bases}, ${t.momentos}, ${t.nivel}, 'equipe', ${quem} FROM treinos WHERE id = ${treinoId}
    ON CONFLICT (treino_id) DO UPDATE SET canais = EXCLUDED.canais, bases = EXCLUDED.bases, momentos = EXCLUDED.momentos, nivel = EXCLUDED.nivel, origem = 'equipe', marcado_por = EXCLUDED.marcado_por, em = now() RETURNING treino_id`;
  return !!r;
}
export async function ajustar(clienteId: string, treinoId: string, acao: "tirar" | "por" | null, quem: string) {
  if (!acao) await sql`DELETE FROM trilha_aulas_ajustes WHERE cliente_id = ${clienteId} AND treino_id = ${treinoId}`;
  else await sql`INSERT INTO trilha_aulas_ajustes (cliente_id, treino_id, acao, por) VALUES (${clienteId}, ${treinoId}, ${acao}, ${quem}) ON CONFLICT (cliente_id, treino_id) DO UPDATE SET acao = EXCLUDED.acao, por = EXCLUDED.por, em = now()`;
}
