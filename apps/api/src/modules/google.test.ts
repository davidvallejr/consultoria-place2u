import { describe, expect, it, vi } from "vitest";
import { acharOuCriarPasta, nomePastaCliente } from "./google.service.ts";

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
