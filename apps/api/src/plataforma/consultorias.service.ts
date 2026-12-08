/**
 * Consultorias da plataforma (white label): resolver a consultoria pelo host, criar o espaço dela (schema + migrations),
 * a URL base e a pasta de arquivos de cada uma. A Place2u é a "casa" (schema public, domínio atual).
 */
import { join } from "node:path";
import { plataforma as P, todaySP } from "@place2u/domain";
import { comTenant, ehCasa, PLACE2U, sqlPlataforma, tenantAtual, type Tenant } from "../db.ts";
import { env } from "../env.ts";
import { AppError } from "../lib/http.ts";
import { migrate } from "../migrate.ts";

type Row = Record<string, any>;
const dominio = () => (env.PLATAFORMA_DOMINIO || "localhost").toLowerCase();

function paraTenant(r: Row): Tenant {
  return { slug: r.slug, schema: P.schemaDoSlug(r.slug), nome: r.nome, status: r.status, plano: r.plano, segmento: r.segmento,
    modulos: r.modulos ?? [], limites: { equipe: r.limite_equipe ?? null, clientes: r.limite_clientes ?? null },
    usos: r.usos ?? ["clientes", "equipe"], dominio: r.dominio_verificado_em ? r.dominio_proprio : null };
}
const SELECT = `SELECT c.*, p.modulos, p.limite_equipe, p.limite_clientes FROM plataforma.consultorias c LEFT JOIN plataforma.planos p ON p.id = c.plano`;

// ponytail: cache de 30 s por slug (um processo); mudar status/plano chama esquecerCache()
let cache = new Map<string, { em: number; t: (Tenant & { trial_ate: string | null }) | null }>();
export const esquecerCache = () => { cache = new Map(); };
export async function consultoriaPorSlug(slug: string) {
  const c = cache.get(slug);
  if (c && Date.now() - c.em < 30_000) return c.t;
  const [r] = await sqlPlataforma().unsafe(`${SELECT} WHERE c.slug = $1`, [slug]);
  const t = r ? { ...paraTenant(r), trial_ate: r.trial_ate as string | null } : null;
  cache.set(slug, { em: Date.now(), t });
  return t;
}

/** domínio próprio verificado → slug (cache de 30 s, como o resto) */
let cacheDominios: { em: number; mapa: Map<string, string> } | null = null;
async function slugDoDominio(host: string) {
  if (!cacheDominios || Date.now() - cacheDominios.em > 30_000) {
    const rs = await sqlPlataforma().unsafe(`SELECT slug, dominio_proprio FROM plataforma.consultorias WHERE dominio_verificado_em IS NOT NULL AND dominio_proprio IS NOT NULL`);
    cacheDominios = { em: Date.now(), mapa: new Map(rs.map((r) => [r.dominio_proprio as string, r.slug as string])) };
  }
  return cacheDominios.mapa.get(host) ?? null;
}
export const esquecerDominios = () => { cacheDominios = null; };

/**
 * Host → consultoria: primeiro o domínio próprio verificado (host exato), depois `<slug>.DOMINIO` (null se não existe);
 * qualquer outro host é a Place2u.
 */
export async function consultoriaDoHost(host: string | undefined) {
  const h = (host ?? "").split(":")[0]!.toLowerCase();
  const d = dominio();
  const proprio = await slugDoDominio(h);
  if (proprio) return consultoriaPorSlug(proprio);
  if (!h.endsWith(`.${d}`)) return PLACE2U;
  const sub = h.slice(0, -(d.length + 1));
  if (!sub || sub.includes(".") || P.RESERVADOS.has(sub)) return PLACE2U;
  return consultoriaPorSlug(sub);
}
/** a consultoria pode usar o sistema agora? (ativa, ou aguardando dentro do teste grátis) */
export const liberada = (t: Tenant & { trial_ate?: string | null }) => t.schema === "public" || P.podeEntrar(t.status, t.trial_ate ?? null, todaySP());

/** todas as consultorias em uso (para os jobs e as migrations do boot), com a Place2u primeiro */
export async function consultoriasEmUso(): Promise<Tenant[]> {
  const rs = await sqlPlataforma().unsafe(`${SELECT} WHERE c.status IN ('ativa','aguardando') ORDER BY c.criado_em`);
  return [PLACE2U, ...rs.map(paraTenant)];
}

/** URL base da consultoria atual (links do cliente, sala, convites): https://slug.DOMINIO — a Place2u segue em PUBLIC_URL */
export function urlBase(t: Tenant = tenantAtual()): string {
  if (t.schema === "public") return env.PUBLIC_URL;
  const u = new URL(env.PUBLIC_URL);
  if (t.dominio) return `https://${t.dominio}`; // domínio próprio verificado: os links saem com a marca do cliente
  u.hostname = `${t.slug}.${dominio()}`;
  return u.origin;
}
/** pasta de arquivos da consultoria (a Place2u continua na raiz de UPLOAD_DIR) */
export const pastaUploads = (t: Tenant = tenantAtual()) => (t.schema === "public" ? env.UPLOAD_DIR : join(env.UPLOAD_DIR, "t", t.slug));
/** prefixo dos arquivos servidos em /files (a mesma URL para todos; o disco muda por consultoria) */
export const prefixoArquivos = (t: Tenant = tenantAtual()) => (t.schema === "public" ? "" : `/t/${t.slug}`);

/**
 * Cria o espaço da consultoria: o schema t_<slug> com todas as tabelas (vazias) e o que ela precisa para nascer em branco.
 * Idempotente (rodar de novo só aplica migrations novas).
 */
export async function provisionar(slug: string, log = console.log) {
  const t = await consultoriaPorSlug(slug);
  if (!t) throw new Error(`consultoria ${slug} não existe`);
  await sqlPlataforma().unsafe(`CREATE SCHEMA IF NOT EXISTS ${t.schema}`);
  await comTenant(t, async () => {
    await migrate((m) => log(`[${slug}] ${m}`));
    const { garantirPadrao } = await import("../modules/automacao.service.ts");
    await garantirPadrao(); // fluxos de automação (nascem desligados fora da Place2u)
  });
  return t;
}

/**
 * Cria a consultoria (registro na plataforma + espaço em branco) e o login da dona/dono, que entra como admin dela.
 * Usado pelo cadastro (venda), pelo painel da plataforma e pela CLI. A senha chega já com hash.
 */
export async function criarConsultoria(o: { slug: string; nome: string; plano: string | null; segmento?: string | null; usos?: string[] | null; status: "aguardando" | "ativa"; trial_ate?: string | null;
  dono: { nome: string; email: string; telefone?: string | null; senha_hash: string | null } }) {
  const erro = P.problemaNoSlug(o.slug);
  if (erro) throw new Error(erro);
  const [ja] = await sqlPlataforma().unsafe(`SELECT 1 FROM plataforma.consultorias WHERE slug = $1`, [o.slug]);
  if (ja) throw new Error("Este endereço já está em uso. Escolha outro.");
  const [c] = await sqlPlataforma().unsafe(`INSERT INTO plataforma.consultorias (slug, nome, status, plano, segmento, dono_nome, dono_email, dono_telefone, trial_ate, ativada_em, usos)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9, CASE WHEN $3 = 'ativa' THEN now() END, COALESCE($10::text[], '{clientes,equipe}')) RETURNING id`, [o.slug, o.nome, o.status, o.plano, o.segmento ?? null, o.dono.nome, o.dono.email.toLowerCase(), o.dono.telefone ?? null, o.trial_ate ?? null, o.usos?.length ? o.usos : null]);
  esquecerCache();
  const t = await provisionar(o.slug);
  await comTenant(t, async () => {
    const { sql } = await import("../db.ts");
    await sql`INSERT INTO usuarios (email, nome, senha_hash, papel) VALUES (${o.dono.email.toLowerCase()}, ${o.dono.nome}, ${o.dono.senha_hash}, 'admin') ON CONFLICT (email) DO NOTHING`;
    await sql`INSERT INTO config (chave, valor) VALUES ('escola', ${sql.json({ nome: o.nome })}) ON CONFLICT (chave) DO NOTHING`;
  });
  return { id: c!.id as string, slug: o.slug, url: urlBase(t) };
}

/** texto da Place2u (prompt de IA, mensagem) → da consultoria atual: nome dela, sem a metodologia proprietária */
export const adaptar = (texto: string) => { const t = tenantAtual(); return P.adaptarTexto(texto, { nome: t.nome, segmento: t.segmento, casa: ehCasa() }); };
/** prefixo dos títulos dos compromissos no Google ("[Place2u] Reunião — …"); nas outras consultorias, sem prefixo */
export const prefixoTitulo = () => (ehCasa() ? "[Place2u] " : "");

// ── planos e módulos
let planosCache: { em: number; itens: { id: string; nome: string; modulos: string[]; ordem: number; preco_centavos: number; limite_equipe: number | null; limite_clientes: number | null; link_checkout: string | null; oferta_vallepay: string | null; ativo: boolean }[] } | null = null;
export async function planos() {
  if (planosCache && Date.now() - planosCache.em < 60_000) return planosCache.itens;
  const itens = await sqlPlataforma().unsafe(`SELECT * FROM plataforma.planos ORDER BY ordem`) as never;
  planosCache = { em: Date.now(), itens };
  return planosCache.itens;
}
export const esquecerPlanos = () => { planosCache = null; };
/** middleware: a rota só responde se o plano da consultoria libera o módulo (a Place2u tem tudo) */
export const exigeModulo = (m: P.Modulo) => async (_c: unknown, next: () => Promise<void>) => {
  if (P.temModulo(tenantAtual().modulos, m)) return next();
  const p = P.planoQueLibera(await planos(), m);
  throw new AppError(403, `${P.MODULOS[m]}: disponível ${p ? `no plano ${p.nome}` : "num plano superior"}. Fale com o suporte ou faça o upgrade.`, "modulo_bloqueado");
};
/** limite do plano (equipe com login, clientes cadastrados) — lança antes de criar */
export async function conferirLimite(qual: "equipe" | "clientes") {
  const t = tenantAtual(), lim = qual === "equipe" ? t.limites.equipe : t.limites.clientes;
  if (lim == null || ehCasa()) return;
  const { sql } = await import("../db.ts");
  const [{ n }] = qual === "equipe" ? await sql<{ n: number }[]>`SELECT count(*)::int AS n FROM usuarios WHERE papel <> 'cliente' AND ativo` : await sql<{ n: number }[]>`SELECT count(*)::int AS n FROM clientes`;
  if (!P.dentroDoLimite(n, lim)) throw new AppError(403, `Seu plano permite até ${lim} ${qual === "equipe" ? "pessoas na equipe" : "clientes"}. Faça o upgrade para cadastrar mais.`, "limite_do_plano");
}

// ── domínio próprio
export const dominioDaPlataforma = dominio;
/** confere o CNAME do domínio (resolver injetável para teste) */
export async function verificarCname(d: string, resolver: (h: string) => Promise<string[]> = async (h) => (await import("node:dns")).promises.resolveCname(h)) {
  try { return P.cnameConfere(await resolver(d), dominio()); } catch { return false; }
}
