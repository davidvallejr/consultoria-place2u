import { describe, expect, it } from "vitest";
import { descreverMudanca, itensDeLista, mudancas } from "./historico.ts";

describe("histórico de alterações", () => {
  it("guarda só o que mudou e ignora a hora do prazo", () => {
    expect(mudancas({ titulo: "A", prazo: new Date("2026-12-10T00:00:00Z") }, { titulo: "B", prazo: "2026-12-10" })).toEqual([{ campo: "titulo", de: "A", para: "B" }]);
    expect(mudancas({ passos: ["a"] }, { passos: ["a"] })).toEqual([]);
  });
  it("descreve em português", () => {
    expect(descreverMudanca({ campo: "prazo", de: "2026-12-10", para: "2026-12-15" })).toBe("Prazo: de 10/12/2026 para 15/12/2026");
    expect(descreverMudanca({ campo: "responsavel", de: "cliente", para: "especialista" })).toBe("Quem faz: de cliente para consultor");
    expect(descreverMudanca({ campo: "blocos", de: [], para: [{}] })).toBe("Conteúdo: alterado");
    expect(descreverMudanca({ campo: "prazo", de: null, para: "2026-12-15" })).toBe("Prazo: 15/12/2026");
  });
});
describe("anotação em lista vira plano", () => {
  it("uma linha, uma tarefa, com quem faz", () => {
    expect(itensDeLista("- trocar as fotos dos 5 mais vendidos\n2) Consultor: revisar o Ads\n• equipe: subir os kits")).toEqual([
      { titulo: "Trocar as fotos dos 5 mais vendidos", responsavel: "cliente", prazo: null, passos: [] },
      { titulo: "Revisar o Ads", responsavel: "especialista", prazo: null, passos: [] },
      { titulo: "Subir os kits", responsavel: "equipe", prazo: null, passos: [] }]);
  });
  it("cabeçalho da lista não vira tarefa", () => expect(itensDeLista("Combinado:\ntrocar fotos")?.length).toBe(1));
  it("conversa não é lista", () => {
    expect(itensDeLista("Maria: oi, tudo bem?\nRicardo: tudo, vamos começar")).toBeNull();
    expect(itensDeLista("Falamos das vendas. O cliente vai trocar as fotos e eu reviso o Ads.")).toBeNull();
    expect(itensDeLista("x".repeat(300))).toBeNull();
  });
});
