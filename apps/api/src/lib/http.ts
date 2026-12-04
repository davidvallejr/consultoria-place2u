import type { Context } from "hono";
import { ZodError, type ZodTypeAny, type output } from "zod";

export class AppError extends Error {
  constructor(public status: 400 | 401 | 402 | 403 | 404 | 409 | 410 | 422 | 429 | 500 | 503, message: string, public code?: string) {
    super(message);
  }
}
export const badRequest = (m: string) => new AppError(400, m);
export const notFound = (m = "Não encontrado.") => new AppError(404, m);
export const forbidden = (m = "Sem permissão para esta ação.") => new AppError(403, m);
export const conflict = (m: string) => new AppError(409, m);

export async function body<S extends ZodTypeAny>(c: Context, schema: S): Promise<output<S>> {
  let raw: unknown;
  try { raw = await c.req.json(); } catch { throw badRequest("Corpo da requisição inválido."); }
  const r = schema.safeParse(raw);
  if (!r.success) throw new AppError(422, r.error.issues.map((i) => `${i.path.join(".") || "campo"}: ${i.message}`).join("; "));
  return r.data;
}

export function query<S extends ZodTypeAny>(c: Context, schema: S): output<S> {
  const r = schema.safeParse(c.req.query());
  if (!r.success) throw new AppError(422, r.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; "));
  return r.data;
}

/** Converte erros do Postgres em mensagens que fazem sentido para quem usa o sistema. */
export function toHttpError(e: unknown): { status: number; message: string; code?: string } {
  if (e instanceof AppError) return { status: e.status, message: e.message, ...(e.code ? { code: e.code } : {}) };
  if (e instanceof ZodError) return { status: 422, message: e.issues.map((i) => i.message).join("; ") };
  const pg = e as { code?: string; constraint_name?: string; message?: string };
  if (pg?.code === "23P01") return { status: 409, message: "Este horário já está ocupado na agenda do especialista." };
  if (pg?.code === "23505") return { status: 409, message: "Já existe um registro com estes dados." };
  if (pg?.code === "23503") return { status: 409, message: "Registro relacionado não encontrado ou ainda em uso." };
  if (pg?.code === "23514") return { status: 422, message: "Valor fora das regras permitidas." };
  if (pg?.code === "22P02") return { status: 400, message: "Identificador inválido." };
  return { status: 500, message: "Erro interno. Tente novamente." };
}
