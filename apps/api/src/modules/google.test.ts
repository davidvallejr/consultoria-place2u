import { describe, expect, it, vi } from "vitest";
import { rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { google } from "googleapis";
import { env } from "../env.ts";
import { acharOuCriarPasta, esquecerCredenciais, freeBusy, nomePastaCliente, semEste, semResposta, type Falhas } from "./google.service.ts";

describe("ocupados do Google", () => {
  const dia = ["2026-03-10T03:00:00.000Z", "2026-03-11T03:00:00.000Z"] as const;
  it("responde em UTC; erro por agenda não vira \"livre\" calado; agenda nunca alcançada não conta como queda", async () => {
    const chave = join(tmpdir(), `sa-teste-${process.pid}.json`); writeFileSync(chave, JSON.stringify({ client_email: "x@teste", private_key: "x" }));
    Object.assign(env, { GOOGLE_SA_JSON: chave }); esquecerCredenciais();
    const query = vi.fn().mockResolvedValue({ data: { calendars: { "a@t": { busy: [{ start: "2026-03-10T10:00:00-03:00", end: "2026-03-10T11:00:00-03:00" }] }, "b@t": { errors: [{ reason: "internalError" }], busy: [] }, "c@t": { errors: [{ reason: "notFound" }], busy: [] } } } });
    vi.spyOn(google, "calendar").mockReturnValue({ freebusy: { query } } as never); vi.spyOn(console, "error").mockImplementation(() => undefined);
    const f: Falhas = new Map(), r = await freeBusy(["a@t", "b@t", "c@t"], ...dia, f);
    expect(r["a@t"]).toEqual([{ inicio: "2026-03-10T13:00:00.000Z", fim: "2026-03-10T14:00:00.000Z" }]);
    expect(semResposta(f)).toEqual(["b@t"]);
    query.mockRejectedValue(new Error("fora do ar")); // a@t está no cache; as outras não
    const f2: Falhas = new Map(); await freeBusy(["a@t", "b@t"], ...dia, f2); expect(semResposta(f2)).toEqual(["b@t"]);
    rmSync(chave); Object.assign(env, { GOOGLE_SA_JSON: "" }); esquecerCredenciais(); vi.restoreAllMocks();
  });
  it("mover um evento desconta só ele mesmo, também quando o Google juntou dois seguidos", () => {
    const h = (x: string) => `2026-03-10T${x}:00.000Z`;
    expect(semEste([{ inicio: h("13:00"), fim: h("15:00") }, { inicio: h("18:00"), fim: h("19:00") }], h("13:00"), h("14:00"))).toEqual([{ inicio: h("14:00"), fim: h("15:00") }, { inicio: h("18:00"), fim: h("19:00") }]);
  });
});

describe("pasta do cliente no Drive", () => {
  it("nomeia pela empresa (ou nome) + id curto, sem aspas/barras", () => {
    expect(nomePastaCliente({ id: "3f2a9c1e-0000-4000-8000-000000000000", nome: "Marcos", empresa: "Acme/Loja 'X'" })).toBe("Acme Loja  X  · 3f2a9c1e");
    expect(nomePastaCliente({ id: "3f2a9c1e-0000-4000-8000-000000000000", nome: "Marcos", empresa: null })).toBe("Marcos · 3f2a9c1e");
  });

  it("acha a pasta existente antes de criar (idempotente)", async () => {
    const files = { list: vi.fn().mockResolvedValue({ data: { files: [{ id: "ja-existe" }] } }), create: vi.fn() };
    expect(await acharOuCriarPasta({ files } as never, "raiz", "Acme · 3f2a9c1e")).toBe("ja-existe");
    expect(files.create).not.toHaveBeenCalled();
    expect(files.list.mock.calls[0][0].q).toContain("'raiz' in parents");
    expect(files.list.mock.calls[0][0].q).toContain("name = 'Acme · 3f2a9c1e'");
  });

  it("cria dentro da raiz quando não existe", async () => {
    const files = { list: vi.fn().mockResolvedValue({ data: { files: [] } }), create: vi.fn().mockResolvedValue({ data: { id: "nova" } }) };
    expect(await acharOuCriarPasta({ files } as never, "raiz", "Acme · 3f2a9c1e")).toBe("nova");
    expect(files.create.mock.calls[0][0].requestBody).toMatchObject({ name: "Acme · 3f2a9c1e", parents: ["raiz"], mimeType: "application/vnd.google-apps.folder" });
    expect(files.create.mock.calls[0][0].supportsAllDrives).toBe(true);
  });
});
