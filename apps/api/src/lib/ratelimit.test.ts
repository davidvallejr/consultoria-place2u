import { Hono } from "hono";
import { describe, expect, it } from "vitest";
import { AppError } from "./http.ts";
import { rateLimit } from "./ratelimit.ts";

describe("limite de login por IP", () => {
  const novo = () => { const a = new Hono(); a.onError((e, c) => c.text("x", e instanceof AppError ? (e.status as 401) : 500));
    a.get("/:r", rateLimit("t", 3, 60_000, true), (c) => { if (c.req.param("r") === "erra") throw new AppError(401, "não"); return c.text("ok"); }); return a; };
  it("acerto não gasta tentativa; erro gasta, mesmo com acertos no meio", async () => {
    const a = novo();
    for (let i = 0; i < 20; i++) expect((await a.request("/ok")).status).toBe(200);
    for (let i = 0; i < 3; i++) { expect((await a.request("/erra")).status).toBe(401); if (i < 2) expect((await a.request("/ok")).status).toBe(200); }
    expect((await a.request("/erra")).status).toBe(429);
    expect((await a.request("/ok")).status).toBe(429);
  });
});
