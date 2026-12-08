import { readdirSync, readFileSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { poolDe, sql, type Sql } from "./db.ts";

const here = dirname(fileURLToPath(import.meta.url));
const pasta = (nome: string) => [join(here, "..", nome), join(here, nome)].find(existsSync)!;

async function aplicar(db: Sql, dir: string, tabela: string, log: (m: string) => void) {
  await db.unsafe(`CREATE TABLE IF NOT EXISTS ${tabela} (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())`);
  const done = new Set((await db.unsafe<{ name: string }[]>(`SELECT name FROM ${tabela}`)).map((r) => r.name));
  for (const file of readdirSync(dir).filter((f) => f.endsWith(".sql")).sort()) {
    if (done.has(file)) continue;
    const text = readFileSync(join(dir, file), "utf8");
    await db.begin(async (tx) => {
      await tx.unsafe(text);
      await tx.unsafe(`INSERT INTO ${tabela} (name) VALUES ($1)`, [file]);
    });
    log(`migração aplicada: ${file}`);
  }
}

/** Aplica migrations/*.sql em ordem no schema da consultoria atual (cada uma numa transação). */
export async function migrate(log = console.log) {
  await aplicar(sql, pasta("migrations"), "schema_migrations", log);
}

/** Plataforma (antes de tudo): schema `extensoes` com as extensões e o schema `plataforma` (consultorias, planos, eventos). */
export async function migratePlataforma(log = console.log) {
  const db = poolDe("plataforma");
  await db.unsafe("CREATE SCHEMA IF NOT EXISTS plataforma");
  await aplicar(db, pasta("migrations-plataforma"), "plataforma.schema_migrations", (m) => log(`[plataforma] ${m}`));
}
