import { describe, expect, it } from "vitest";
import { agruparDuvidas, canalDoTexto, mascararDados, pareceDuvida, temaDoTexto, treinosDoTema } from "./duvidas.ts";

describe("dúvidas dos grupos", () => {
  it("pergunta × conversa", () => {
    expect(pareceDuvida("Como faço para reativar o anúncio?")).toBe(true);
    expect(pareceDuvida("meu anúncio não aparece na busca")).toBe(true);
    expect(pareceDuvida("ok, obrigado!")).toBe(false);
    expect(pareceDuvida("Bom dia pessoal, tudo certo")).toBe(false);
  });
  it("canal e tema", () => {
    expect(canalDoTexto("no Mercado Livre o full parou")).toBe("ML");
    expect(canalDoTexto("na shopee")).toBe("SHO");
    expect(canalDoTexto("tudo certo")).toBeNull();
    expect(temaDoTexto("Meu anúncio foi pausado, o que faço?")).toBe("Anúncio pausado ou inativo");
    expect(temaDoTexto("O ACOS está alto demais")).toBe("Publicidade (Ads, ACOS, ROAS)");
    expect(temaDoTexto("qual a cor do céu?")).toBe("Outras dúvidas");
  });
  it("LGPD: mascara telefone, e-mail e documento", () => {
    expect(mascararDados("me liga 13 99999-8888 ou ana@x.com, cpf 123.456.789-00")).toBe("me liga [telefone] ou [e-mail], cpf [documento]");
  });
  it("ranking por tema+canal, ignora o que não é dúvida, e acha treino existente", () => {
    const r = agruparDuvidas([
      { id: "1", texto: "Meu anúncio foi pausado no Mercado Livre?", grupo: "a", recebida_em: "2026-12-01" },
      { id: "2", texto: "Por que o anúncio ficou inativo no ML?", grupo: "b", recebida_em: "2026-12-03" },
      { id: "3", texto: "obrigado!!", grupo: "a", recebida_em: "2026-12-03" },
      { id: "4", texto: "Como responder perguntas na shopee?", grupo: "a", recebida_em: "2026-12-02" },
    ]);
    expect(r.map((x) => [x.tema, x.canal, x.vezes, x.grupos])).toEqual([["Anúncio pausado ou inativo", "ML", 2, 2], ["Perguntas e mensagens de compradores", "SHO", 1, 1]]);
    expect(r[0]!.ultima).toBe("2026-12-03");
    expect(treinosDoTema("Anúncio pausado ou inativo", [{ titulo: "x", erros: ["anuncio pausado ou inativo"] }, { titulo: "y", erros: [] }])).toHaveLength(1);
  });
});
