/** Configurações › DNA Estratégico (só a diretoria): o que as IAs consultam, o que espera aprovação e o histórico. */
import { Hono, type Context } from "hono";
import { z } from "zod";
import { dna as D } from "@place2u/domain";
import { body, notFound } from "../lib/http.ts";
import { requireAdmin } from "../lib/auth.ts";
import { arquivar, decidir, listar, placar, propor } from "./dna.service.ts";

const chaves = <T extends object>(o: T) => Object.keys(o) as [keyof T & string, ...(keyof T & string)[]];
const NOVO = z.object({
  secao: z.enum(chaves(D.SECOES)), titulo: z.string().trim().min(3, "Dê um título.").max(120), texto: z.string().trim().min(10, "Escreva o critério.").max(1500),
  motivo: z.string().trim().max(600).nullish(), onde: z.array(z.enum(chaves(D.IAS))).default([]), causa: z.enum(chaves(D.CAUSAS)).nullish(), substitui: z.string().uuid().nullish(),
}).refine((n) => n.onde.length || n.causa, "Escolha pelo menos uma IA ou uma situação do onboarding: sem isso, ninguém usa o critério.");

export const dnaRoutes = new Hono();
dnaRoutes.use("*", async (c, next) => { requireAdmin(c.get("viewer")); await next(); });
const eu = (c: Context) => { const v = c.get("viewer"); return { id: v.userId, nome: v.nome }; };
const uuid = (c: Context) => { const id = c.req.param("id") ?? ""; if (!z.string().uuid().safeParse(id).success) throw notFound("Critério não encontrado."); return id; };
const tudo = async () => ({ itens: await listar(), placar: await placar() });

dnaRoutes.get("/", async (c) => c.json(await tudo()));
/** quem escreve aqui é a própria diretoria: salvar já aprova. Editar = nova versão que substitui a anterior. */
dnaRoutes.post("/", async (c) => { const id = await propor(await body(c, NOVO), eu(c)); await decidir(id, true, eu(c)); return c.json(await tudo(), 201); });
dnaRoutes.post("/:id/decidir", async (c) => { const { aprovar } = await body(c, z.object({ aprovar: z.boolean() })); await decidir(uuid(c), aprovar, eu(c)); return c.json(await tudo()); });
dnaRoutes.post("/:id/arquivar", async (c) => { await arquivar(uuid(c), eu(c)); return c.json(await tudo()); });
