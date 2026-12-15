/**
 * Trilha de aulas pelo perfil: cada aula ganha marcas (para quem ela serve) e cada cliente recebe, por etapa aberta, as aulas
 * que mais combinam com o negócio dele. A IA barata marca; a equipe corrige a marca; o consultor tira ou põe aula por cliente.
 * Sem marca, a aula serve a todos (entra depois das marcadas).
 */
import { BASES, CANAIS_JOGO, MOMENTOS_JOGO, type Base, type MomentoJogo } from "./jogo.ts";

export const NIVEIS = { basico: "Básico", intermediario: "Intermediário", avancado: "Avançado" } as const;
export type Nivel = keyof typeof NIVEIS;
export const NOME_CANAL: Record<string, string> = { ML: "Mercado Livre", SHO: "Shopee", AMZ: "Amazon", TTK: "TikTok Shop" };
/** quantas aulas a trilha sugere por etapa */
export const AULAS_POR_ETAPA = 6;

export interface TagsAula { canais: string[]; bases: Base[]; momentos: MomentoJogo[]; nivel: Nivel | null }
export interface PerfilAulas { canais: string[]; base: Base | null; momento: MomentoJogo | null }

const lista = <T extends string>(x: unknown, validos: readonly string[]): T[] => [...new Set(Array.isArray(x) ? x.map(String) : [])].filter((v) => validos.includes(v)) as T[];
/** o que a IA (ou a tela) devolveu, só com valores conhecidos. "todos" marcado = lista vazia (serve a todos). */
export function normalizarTags(x: unknown): TagsAula {
  const o = (x && typeof x === "object" ? x : {}) as Record<string, unknown>;
  const todas = <T extends string>(v: T[], total: number) => (v.length >= total ? [] : v);
  return {
    canais: todas(lista(o.canais, CANAIS_JOGO), CANAIS_JOGO.length),
    bases: todas(lista<Base>(o.bases, Object.keys(BASES)), Object.keys(BASES).length),
    momentos: todas(lista<MomentoJogo>(o.momentos, Object.keys(MOMENTOS_JOGO)), Object.keys(MOMENTOS_JOGO).length),
    nivel: (Object.keys(NIVEIS) as string[]).includes(String(o.nivel)) ? (o.nivel as Nivel) : null,
  };
}

/** canais que o contrato já diz ("Consultoria Mercado Livre" → ML), para quem não respondeu o onboarding */
export function canaisDosProdutos(produtos: string[] | null | undefined): string[] {
  const t = (produtos ?? []).join(" ").toLowerCase(), r: string[] = [];
  if (/mercado ?livre|\bmeli\b/.test(t)) r.push("ML"); if (/shopee/.test(t)) r.push("SHO"); if (/amazon/.test(t)) r.push("AMZ"); if (/tik ?tok/.test(t)) r.push("TTK");
  return r;
}

/** a aula serve? Não marcada ou sem saber do cliente = serve. Canal: precisa cruzar. Onde funciona e momento: precisa bater. */
export function serve(t: TagsAula | null, p: PerfilAulas): boolean {
  if (!t) return true;
  if (t.canais.length && p.canais.length && !t.canais.some((c) => p.canais.includes(c))) return false;
  if (t.bases.length && p.base && !t.bases.includes(p.base)) return false;
  if (t.momentos.length && p.momento && !t.momentos.includes(p.momento)) return false;
  return true;
}
/** o quanto é dele: marca específica que bate vale mais que aula genérica */
export function pontos(t: TagsAula | null, p: PerfilAulas): number {
  if (!t) return 0;
  let n = 1;
  if (t.canais.length && t.canais.some((c) => p.canais.includes(c))) n += 3;
  if (t.bases.length && p.base && t.bases.includes(p.base)) n += 2;
  if (t.momentos.length && p.momento && t.momentos.includes(p.momento)) n += 2;
  if (p.momento === "zero" && t.nivel === "avancado") n -= 3;
  if (p.momento === "vende" && t.nivel === "basico") n -= 1;
  if (p.momento !== "vende" && t.nivel === "basico") n += 1;
  return n;
}
/** por que esta aula está na trilha dele (aparece para o cliente e para o consultor) */
export function motivo(t: TagsAula | null, p: PerfilAulas): string | null {
  if (!t) return null;
  const c = t.canais.filter((x) => p.canais.includes(x));
  if (c.length) return `Para quem vende no ${c.map((x) => NOME_CANAL[x] ?? x).join(" e ")}`;
  if (t.bases.length && p.base && t.bases.includes(p.base)) return `Para quem trabalha ${BASES[p.base].toLowerCase()}`;
  if (t.momentos.length && p.momento && t.momentos.includes(p.momento)) return p.momento === "zero" ? "Para quem ainda vai começar a vender" : p.momento === "comecando" ? "Para quem está começando a vender" : "Para quem já vende todo mês";
  return null;
}

export interface AulaDaTrilha { id: string; treino_id: string; etapa: string; tags: TagsAula | null }
export interface Ajustes { tirar: Set<string>; por: Set<string> }
/**
 * Por etapa (na ordem em que as aulas aparecem nos cursos): as que servem, as mais dele primeiro, até AULAS_POR_ETAPA.
 * "Tirar" do consultor sai sempre; "pôr" entra sempre, mesmo sem combinar com o perfil. Mesma entrada, mesma trilha.
 */
export function trilha<A extends AulaDaTrilha>(aulas: A[], p: PerfilAulas, aj: Ajustes, porEtapa = AULAS_POR_ETAPA): (A & { motivo: string | null; posta: boolean })[] {
  const ja = new Set<string>(), unicas = aulas.filter((a) => !ja.has(a.treino_id) && ja.add(a.treino_id));
  const etapas = [...new Set(unicas.map((a) => a.etapa))], fora: (A & { motivo: string | null; posta: boolean })[] = [];
  for (const e of etapas) {
    const daqui = unicas.map((a, i) => ({ a, i })).filter(({ a }) => a.etapa === e && !aj.tirar.has(a.treino_id));
    const postas = daqui.filter(({ a }) => aj.por.has(a.treino_id));
    const resto = daqui.filter(({ a }) => !aj.por.has(a.treino_id) && serve(a.tags, p)).sort((x, y) => pontos(y.a.tags, p) - pontos(x.a.tags, p) || x.i - y.i);
    const escolhidas = [...postas, ...resto.slice(0, Math.max(0, porEtapa - postas.length))].sort((x, y) => x.i - y.i);
    fora.push(...escolhidas.map(({ a }) => ({ ...a, motivo: aj.por.has(a.treino_id) ? "Escolhida pelo seu consultor" : motivo(a.tags, p), posta: aj.por.has(a.treino_id) })));
  }
  return fora;
}
/** o pedido para a IA: uma aula por linha, devolve só as marcas */
export const INSTRUCAO_IA = `Você classifica aulas de uma consultoria de e-commerce para marketplaces brasileiros (Mercado Livre, Shopee, Amazon, TikTok Shop).
Para cada aula, diga para quem ela serve. Responda só JSON: {"aulas":[{"id":"...","canais":[],"bases":[],"momentos":[],"nivel":"..."}]}
- canais: os marketplaces de que a aula trata, entre ML, SHO, AMZ, TTK. Vazio se serve a qualquer canal (gestão, preço, finanças, ERP).
- bases: onde a operação do seller funciona, entre casa, loja (loja física), distribuidora (distribuidora ou depósito), fabrica (fábrica ou oficina). Vazio se serve a todos; só marque quando a aula for claramente mais útil para esse tipo.
- momentos: zero (ainda não vende), comecando (já vendeu, mas não todo mês), vende (vende todo mês). Vazio se serve a todos.
- nivel: basico, intermediario ou avancado.
Na dúvida, deixe vazio: lista vazia significa "serve a todos".`;
