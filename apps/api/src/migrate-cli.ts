import { migrate, migratePlataforma } from "./migrate.ts";
import { fecharPools } from "./db.ts";
import { consultoriasEmUso, provisionar } from "./plataforma/consultorias.service.ts";

/** plataforma → Place2u (public) → cada consultoria em uso */
async function main() {
  await migratePlataforma();
  await migrate();
  for (const t of (await consultoriasEmUso()).slice(1)) await provisionar(t.slug);
}
main().then(() => fecharPools()).catch((e) => { console.error(e); process.exit(1); });
