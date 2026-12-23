/** Primeiros passos de quem está começando: o que já marcou e o que o sistema percebe sozinho. O conteúdo mora em apps/web/src/lib/primeiros-passos.ts. */
import { Hono } from "hono";
import { z } from "zod";
import { sql } from "../db.ts";
import { body, forbidden } from "../lib/http.ts";
import { audit } from "../lib/audit.ts";

export const primeirosPassosRoutes = new Hono();

primeirosPassosRoutes.get("/", async (c) => {
  const v = c.get("viewer");
  const [u] = await sql<{ feitos: string[] }[]>`SELECT primeiros_passos AS feitos FROM usuarios WHERE id = ${v.userId}`;
  // início do contrato: pergunta uma vez a quem não tem data nem no cadastro PJ (a diretoria não é parceira PJ)
  const [i] = v.especialistaId && !v.isAdmin ? await sql<{ falta: boolean }[]>`SELECT e.data_entrada IS NULL AND e.inicio_informado IS NULL
      AND NOT EXISTS (SELECT 1 FROM pj_prestadores pj WHERE pj.especialista_id = e.id AND pj.inicio_em IS NOT NULL) AS falta
    FROM especialistas e WHERE e.id = ${v.especialistaId}` : [];
  const [a] = v.especialistaId ? await sql<Record<string, boolean>[]>`SELECT
      (EXISTS (SELECT 1 FROM agendas_externas WHERE especialista_id = e.id) OR e.google_oauth IS NOT NULL) AS "trazer-agenda",
      EXISTS (SELECT 1 FROM jsonb_each(e.janelas) j WHERE jsonb_typeof(j.value) = 'array' AND jsonb_array_length(j.value) > 0) AS "janelas",
      EXISTS (SELECT 1 FROM eventos ev WHERE ev.tipo = 'escalacao' AND e.id = ANY(ev.participantes)) AS "pedir-ajuda"
    FROM especialistas e WHERE e.id = ${v.especialistaId}` : [];
  return c.json({ falta_inicio: !!i?.falta, feitos: [...new Set([...(u?.feitos ?? []), ...Object.entries(a ?? {}).filter(([, ok]) => ok).map(([id]) => id)])] });
});

primeirosPassosRoutes.put("/", async (c) => {
  const b = await body(c, z.object({ id: z.string().regex(/^[a-z-]{3,40}$/), feito: z.boolean() }));
  await sql`UPDATE usuarios SET primeiros_passos = array_remove(primeiros_passos, ${b.id}) ${b.feito ? sql`|| ${[b.id]}::text[]` : sql``}
    WHERE id = ${c.get("viewer").userId} AND (cardinality(primeiros_passos) < 60 OR NOT ${b.feito})`;
  return c.json({ ok: true });
});

/** a própria pessoa informa quando o contrato começou; só vale depois que a liderança confirma em Acompanhamento */
primeirosPassosRoutes.put("/inicio-contrato", async (c) => {
  const v = c.get("viewer");
  if (!v.especialistaId) throw forbidden("Seu login não está ligado a um parceiro.");
  const hoje = new Date().toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });
  const b = await body(c, z.object({ data: z.string().date().refine((d) => d >= "2005-01-01" && d <= hoje, "Confira a data: ela não pode ser futura.") }));
  const r = await sql`UPDATE especialistas SET inicio_informado = ${b.data} WHERE id = ${v.especialistaId} AND data_entrada IS NULL`;
  if (!r.count) throw forbidden("O início do seu contrato já foi confirmado. Para corrigir, fale com a liderança.");
  await audit(sql, { userId: v.userId, entidade: "especialista", entidadeId: v.especialistaId, acao: "inicio_informado", depois: b });
  return c.json({ ok: true });
});
