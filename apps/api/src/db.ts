import postgres from "postgres";
import { AsyncLocalStorage } from "node:async_hooks";
import { env } from "./env.ts";

/**
 * Banco multi-consultoria: cada consultoria tem o próprio schema (t_<slug>); a Place2u continua em `public`.
 * `sql` é um proxy que manda cada consulta para o pool do schema da requisição atual (AsyncLocalStorage, posto pelo
 * middleware de host em server.ts ou por comTenant() nos jobs). Fora de contexto (boot, CLIs) vale a Place2u.
 *  ponytail: um pool pequeno por schema (max 2, fecha ocioso em 20 s); com centenas de consultorias ativas ao mesmo tempo,
 *  trocar por um pool único + `SET LOCAL search_path` por transação (ou pgbouncer).
 * Datas (date) voltam como string YYYY-MM-DD, nunca como Date (evita erro de fuso).
 */
const TIPOS = {
  date: { to: 1082, from: [1082], serialize: (v: string) => v, parse: (v: string) => v },
  numeric: { to: 1700, from: [1700], serialize: (v: number) => String(v), parse: (v: string) => Number(v) },
};

/** Tipagem frouxa de propósito: as linhas são validadas nas bordas (zod) e as regras no domínio. */
export type Sql = postgres.Sql<any>;
export type Tx = postgres.TransactionSql<any>;

export interface Tenant {
  /** "place2u" = a casa (schema public); as demais vêm de plataforma.consultorias */
  slug: string; schema: string; nome: string;
  status: "aguardando" | "ativa" | "suspensa" | "cancelada";
  plano: string | null; segmento: string | null;
  /** módulos liberados pelo plano ("*" = tudo) e limites (equipe, clientes) */
  modulos: string[]; limites: { equipe?: number | null; clientes?: number | null };
  /** white label: para quem a plataforma serve (clientes, equipe) e o domínio próprio verificado */
  usos?: string[]; dominio?: string | null;
}
export const PLACE2U: Tenant = { slug: "place2u", schema: "public", nome: "Place2u", status: "ativa", plano: null, segmento: "marketplace", modulos: ["*"], limites: {} };

const pools = new Map<string, Sql>();
/** pool de um schema (criado na primeira vez). `plataforma` = tabelas da plataforma (consultorias, planos, eventos). */
export function poolDe(schema: string): Sql {
  let p = pools.get(schema);
  if (!p) {
    if (!/^(public|plataforma|t_[a-z0-9_]{2,40})$/.test(schema)) throw new Error(`schema inválido: ${schema}`);
    const casa = schema === "public";
    p = postgres(env.DATABASE_URL, { max: casa ? 10 : 2, idle_timeout: casa ? 30 : 20, types: TIPOS, onnotice: () => {}, connection: { search_path: `${schema}, extensoes` } }) as unknown as Sql;
    pools.set(schema, p);
  }
  return p;
}

const contexto = new AsyncLocalStorage<Tenant>();
export const tenantAtual = (): Tenant => contexto.getStore() ?? PLACE2U;
/** roda `fn` como a consultoria `t` (todas as consultas de `sql` vão para o schema dela) */
export const comTenant = <T>(t: Tenant, fn: () => T): T => contexto.run(t, fn);
export const ehCasa = () => tenantAtual().schema === "public";

export const sql: Sql = new Proxy(function () {} as unknown as Sql, {
  apply: (_alvo, _this, args) => (poolDe(tenantAtual().schema) as unknown as (...a: unknown[]) => unknown)(...args),
  get: (_alvo, prop) => { const p = poolDe(tenantAtual().schema) as unknown as Record<string | symbol, unknown>; const v = p[prop]; return typeof v === "function" ? (v as (...a: unknown[]) => unknown).bind(p) : v; },
}) as Sql;
/** tabelas da plataforma (schema plataforma), independentes da consultoria da requisição */
export const sqlPlataforma = (): Sql => poolDe("plataforma");
export async function fecharPools() { await Promise.all([...pools.values()].map((p) => p.end({ timeout: 5 }))); }
