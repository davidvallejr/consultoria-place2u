import { migrate } from "./migrate.ts";
import { sql } from "./db.ts";
migrate().then(() => sql.end()).catch((e) => { console.error(e); process.exit(1); });
