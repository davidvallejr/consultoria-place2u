import postgres from "postgres";
import { env } from "./env.ts";

/** Pool único. Datas (date) voltam como string YYYY-MM-DD, nunca como Date (evita erro de fuso). */
const client = postgres(env.DATABASE_URL, {
  max: 10,
  idle_timeout: 30,
  types: {
    date: { to: 1082, from: [1082], serialize: (v: string) => v, parse: (v: string) => v },
    numeric: { to: 1700, from: [1700], serialize: (v: number) => String(v), parse: (v: string) => Number(v) },
  },
  onnotice: () => {},
});

/** Tipagem frouxa de propósito: as linhas são validadas nas bordas (zod) e as regras no domínio. */
export type Sql = postgres.Sql<any>;
export type Tx = postgres.TransactionSql<any>;
export const sql: Sql = client as unknown as Sql;
