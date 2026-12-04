// ponytail: Postgres embutido só porque esta máquina não tem brew/docker/psql. Na VPS aponte DATABASE_URL para o Postgres real.
import EmbeddedPostgres from "embedded-postgres";
import { existsSync } from "node:fs";

const url = new URL(process.env.DATABASE_URL ?? "postgres://place2u:place2u@127.0.0.1:5433/place2u_agenda");
const dir = "./data/pg";
const pg = new EmbeddedPostgres({ databaseDir: dir, user: url.username, password: url.password, port: Number(url.port || 5432), persistent: true, onLog: () => {}, onError: (e) => console.error(String(e)) });
const novo = !existsSync(`${dir}/PG_VERSION`);
if (novo) await pg.initialise();
await pg.start();
const db = url.pathname.slice(1);
if (novo) await pg.createDatabase(db);
console.log(`Postgres local pronto em ${url.href}`);
const stop = async () => { await pg.stop(); process.exit(0); };
process.on("SIGINT", stop); process.on("SIGTERM", stop);
