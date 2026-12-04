import type { MiddlewareHandler } from "hono";
import { AppError } from "./http.ts";
import { clientIp } from "./auth.ts";

/** Limite simples em memória por IP (um processo só na VPS). */
export function rateLimit(name: string, max: number, windowMs: number): MiddlewareHandler {
  const hits = new Map<string, { n: number; reset: number }>();
  return async (c, next) => {
    const key = `${name}:${clientIp(c) ?? "?"}`;
    const now = Date.now();
    const h = hits.get(key);
    if (!h || h.reset < now) hits.set(key, { n: 1, reset: now + windowMs });
    else if (++h.n > max) throw new AppError(429, "Muitas tentativas. Aguarde alguns minutos.");
    if (hits.size > 10_000) for (const [k, v] of hits) if (v.reset < now) hits.delete(k);
    await next();
  };
}
