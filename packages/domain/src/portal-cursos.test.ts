import { describe, expect, it } from "vitest";
import { aulaAberta, aulaLiberada, interesseDoLead, precoDaAula, renderPaginaCurso, renderVitrine, slugDe, type AcessoAluno } from "./portal-cursos.ts";

const agora = new Date("2026-12-12T12:00:00Z"), depois = "2026-12-19T12:00:00Z", antes = "2026-12-01T12:00:00Z";
const x = (p: Partial<AcessoAluno> = {}): AcessoAluno => ({ gratis_ate: depois, aulas: new Set(), cursos: new Set(), ...p });
const m1 = { id: "a1", modulo_id: "m1" }, m2 = { id: "a2", modulo_id: "m2" };

describe("interesse do lead", () => {
  const l = (p = {}) => interesseDoLead({ comprou: 0, em_aberto: 0, aulas_vistas: 0, criado_em: "2026-12-12T10:00:00Z", ultimo_acesso: "2026-12-12T10:00:00Z", ...p }).nivel;
  it("quem pagou, quis pagar ou viu 3 aulas vem primeiro", () => {
    expect([l({ comprou: 500 }), l({ em_aberto: 500 }), l({ aulas_vistas: 3 })]).toEqual(["quente", "quente", "quente"]);
    expect([l({ aulas_vistas: 1 }), l({ ultimo_acesso: "2026-12-13T10:00:00Z" })]).toEqual(["morno", "morno"]);
    expect([l(), l({ ultimo_acesso: null })]).toEqual(["frio", "frio"]);
  });
});

describe("portal de cursos", () => {
  it("sem escolha: 1º módulo aberto, o resto pago; a escolha na aula vence", () => {
    expect(aulaAberta(m1, "m1")).toBe(true); expect(aulaAberta(m2, "m1")).toBe(false);
    expect(aulaAberta({ ...m1, liberacao: "paga" }, "m1")).toBe(false); expect(aulaAberta({ ...m2, liberacao: "livre" }, "m1")).toBe(true);
  });
  it("aula aberta só vale nos dias de teste", () => {
    expect(aulaLiberada(m1, "k", "m1", x(), agora)).toBe(true);
    expect(aulaLiberada(m1, "k", "m1", x({ gratis_ate: antes }), agora)).toBe(false);
    expect(aulaLiberada(m2, "k", "m1", x(), agora)).toBe(false);
  });
  it("o que foi pago fica, mesmo depois do teste; pagar uma aula não abre outra", () => {
    const p = x({ gratis_ate: antes, aulas: new Set(["a2"]) });
    expect(aulaLiberada(m2, "k", "m1", p, agora)).toBe(true); expect(aulaLiberada(m1, "k", "m1", p, agora)).toBe(false);
    expect(aulaLiberada(m2, "k", "m1", x({ gratis_ate: antes, cursos: new Set(["k"]) }), agora)).toBe(true);
    expect(aulaLiberada(m2, "outro", "m1", x({ cursos: new Set(["k"]) }), agora)).toBe(false);
  });
  it("a liderança abre tudo por um período", () => {
    expect(aulaLiberada(m2, "k", "m1", x({ tudo_ate: depois }), agora)).toBe(true);
    expect(aulaLiberada(m2, "k", "m1", x({ tudo_ate: antes }), agora)).toBe(false);
  });
  it("preço: da aula, do curso, do portal", () => {
    expect(precoDaAula({ preco_centavos: 900 }, { preco_aula_centavos: 700 }, 500)).toBe(900);
    expect(precoDaAula({}, { preco_aula_centavos: 700 }, 500)).toBe(700); expect(precoDaAula({}, {}, 500)).toBe(500);
  });
  it("endereço sem acento nem símbolo", () => expect(slugDe("Ads: do Zero à Escala (ML)")).toBe("ads-do-zero-a-escala-ml"));
  it("a página escapa o que é digitado e leva o curso no formulário", () => {
    const html = renderPaginaCurso({ curso: { id: "11111111-1111-1111-1111-111111111111", slug: "x", titulo: "<script>alert(1)</script>", descricao: null, capa_url: "javascript:alert(1)", preco_curso_centavos: null, modulos: [{ titulo: "M1", aulas: [{ titulo: "A & B", aberta: true }] }] },
      textos: { titulo: "Venda *mais*", aprende: ["<b>x</b>"] }, dias: 7, preco_aula_centavos: 500, base: "https://x.test" });
    expect(html).not.toContain("<script>alert"); expect(html).not.toContain("javascript:"); expect(html).not.toContain("<b>x</b>");
    expect(html).toContain("Venda <em>mais</em>"); expect(html).toContain("A &amp; B"); expect(html).toContain("R$ 5"); expect(html).toContain("11111111-1111");
  });
  it("vitrine lista os cursos", () => expect(renderVitrine({ cursos: [{ titulo: "Shopee", descricao: null, capa_url: null, slug: "shopee", aulas: 3 }], dias: 7, preco_aula_centavos: 500, base: "https://x.test" })).toContain('href="/aulas/shopee"'));
});
