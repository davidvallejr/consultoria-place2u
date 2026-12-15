/** Leitura de comportamento na ficha do cliente: quem cuida dele, a gestão e o Sucesso do cliente. O cliente não vê. */
import { Hono, type Context } from "hono";
import { z } from "zod";
import { comportamento as B } from "@place2u/domain";
import { AppError, body, notFound } from "../lib/http.ts";
import { podeNoContrato } from "../lib/auth.ts";
import { ficha, marcar, registrar } from "./comportamento.service.ts";
import { contratoDoCliente } from "./decisoes.service.ts";

const chaves = <T extends object>(o: T) => Object.keys(o) as [keyof T & string, ...(keyof T & string)[]];
export const comportamentoRoutes = new Hono();
async function cliente(c: Context) {
  const v = c.get("viewer"), id = c.req.param("id") ?? "";
  const k = z.string().uuid().safeParse(id).success ? await contratoDoCliente(id) : null;
  if (!k) throw notFound("Cliente não encontrado.");
  if (!["admin", "head", "especialista"].includes(v.papel) || !podeNoContrato(v, k.especialista_id)) throw new AppError(403, "Este cliente não é da sua carteira.");
  return { id, eu: { id: v.userId, nome: v.nome } };
}
comportamentoRoutes.get("/:id", async (c) => c.json(await ficha((await cliente(c)).id)));
comportamentoRoutes.put("/:id/tendencia", async (c) => {
  const { id, eu } = await cliente(c), b = await body(c, z.object({ tendencia: z.enum(chaves(B.TENDENCIAS)), evidencia: z.string().trim().min(5, "Escreva o que você observou.").max(400).nullable() }));
  await marcar(id, b.tendencia, b.evidencia, eu); return c.json(await ficha(id));
});
comportamentoRoutes.post("/:id/registro", async (c) => {
  const { id, eu } = await cliente(c), b = await body(c, z.object({ hipotese: z.enum(chaves(B.HIPOTESES)), acertou: z.boolean(), feito: z.string().trim().min(5, "Conte o que você fez.").max(600), resposta: z.string().trim().max(600).nullish(), ajudou: z.boolean().nullish(), licao: z.string().trim().max(600).nullish().refine((x) => !x || x.length >= 10, "Escreva a lição em uma frase.") }));
  await registrar(id, b, eu); return c.json(await ficha(id), 201);
});
