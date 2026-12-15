import { describe, expect, it } from "vitest";
import { pdfDeTexto } from "./pdf-simples.ts";
describe("pdf de texto", () => {
  it("gera PDF válido com acentos e várias páginas", () => {
    const b = pdfDeTexto([{ texto: "Proposta comercial — Ação", tamanho: 18, negrito: true }, ...Array.from({ length: 120 }, (_, i) => ({ texto: `Linha ${i} (com parênteses) e acentuação: ção` }))]);
    const s = b.toString("latin1");
    expect(s.startsWith("%PDF-1.4")).toBe(true); expect(s.trimEnd().endsWith("%%EOF")).toBe(true);
    expect(s).toContain("/Count 3"); expect(s).toContain("Proposta comercial - A\xe7\xe3o"); expect(s).toContain("\\(com par");
    const xref = Number(s.match(/startxref\n(\d+)/)![1]); expect(s.slice(xref, xref + 4)).toBe("xref");
  });
});
