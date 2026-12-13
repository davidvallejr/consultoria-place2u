import { describe, expect, it } from "vitest";
import { media, pedeComentario, podeEnviar } from "./avaliacao.ts";
import { ondeParou, plataformaDoCurso, porPlataforma, situacaoCurso } from "./plataforma-curso.ts";
import { prazoContrato } from "./cursos.ts";
import * as C from "./cobranca.ts";
import * as PP from "./placepay.ts";
import { TIPOS_USUARIO, telasDoTipo } from "./tipos-usuario.ts";

describe("avaliação", () => {
  it("até 4 estrelas exige comentário; 5 não", () => {
    expect([1, 2, 3, 4, 5].map(pedeComentario)).toEqual([true, true, true, true, false]);
    expect(podeEnviar(4, "  ok ")).toBe(false);
    expect(podeEnviar(4, "faltou exemplo")).toBe(true);
    expect(podeEnviar(5, "")).toBe(true);
    expect(podeEnviar(0, "qualquer coisa")).toBe(false);
  });
  it("média com uma casa; sem notas, nada", () => { expect(media([5, 4, 4])).toBe(4.3); expect(media([])).toBeNull(); });
});
describe("cursos por plataforma", () => {
  const p = (titulo: string, secao?: string) => plataformaDoCurso({ titulo, secao });
  it("os cursos que existem hoje caem na prateleira certa", () => {
    expect(p("Ads Mercadolivre")).toBe("Mercado Livre");
    expect(p("Mercado Livre: do zero às medalhas e à escala")).toBe("Mercado Livre");
    expect(p("Shopee: do zero à escala")).toBe("Shopee");
    expect(p("ERP Olist (Tiny): Configuração Completa")).toBe("ERP e sistemas");
    expect(p("Precificação, Lucro e Finanças para Marketplace")).toBe("Finanças e preço");
    expect(p("Gestão Financeira, Tributária e Patrimonial do Consultor")).toBe("Para a equipe");
    expect(p("Vendas 2 · Venda Consultiva e Diagnóstico")).toBe("Para a equipe");
    expect(p("Marketing para Sellers: do público à venda (passo a passo)")).toBe("Marketing e gestão");
  });
  it("a seção escrita no curso manda", () => expect(p("Shopee: do zero", "Comece por aqui")).toBe("Comece por aqui"));
  it("ordem das prateleiras", () => expect(porPlataforma([{ titulo: "ERP Bling" }, { titulo: "Amazon X" }, { titulo: "Ads Mercadolivre" }]).map((x) => x.nome)).toEqual(["Mercado Livre", "Amazon", "ERP e sistemas"]));
  it("situação e onde parou", () => {
    expect(situacaoCurso({ feitas: 0, total: 3 })).toBe("pendente");
    expect(situacaoCurso({ feitas: 0, total: 3 }, true)).toBe("andamento");
    expect(situacaoCurso({ feitas: 3, total: 3 })).toBe("assistido");
    const aulas = ["a", "b", "c"].map((id) => ({ id, curso_id: "k" }));
    expect(ondeParou(aulas, new Set(), "b")?.id).toBe("b");
    expect(ondeParou(aulas, new Set(["b"]), "b")?.id).toBe("c");
    expect(ondeParou(aulas, new Set(["a", "b", "c"]), "b")).toBeNull();
    expect(ondeParou(aulas, new Set(), null)).toBeNull();
  });
});
describe("prazo do contrato", () => {
  it("dias que faltam e quanto já passou", () => {
    expect(prazoContrato("2026-01-01", "2026-04-11", "2026-02-20")).toEqual({ faltam: 50, pct: 50 });
    expect(prazoContrato("2026-01-01", "2026-02-01", "2026-03-01")).toEqual({ faltam: -28, pct: 100 });
  });
});
it("finanças pessoais ficam fora de todos os tipos, menos diretoria (que ainda depende da marca da pessoa)", () => {
  for (const t of TIPOS_USUARIO) expect(telasDoTipo(t.id)["/financeiro"]).toBe(t.id === "diretoria" ? "editar" : "nao");
});

describe("pagamento: situação e repasse do cartão", () => {
  it("ativo, pendente e suspenso com 5 dias", () => expect([0, 1, 4, 5, 30].map(C.situacaoCliente)).toEqual(["ativo", "pendente", "pendente", "suspenso", "suspenso"]));
  const cfg = { max_parcelas: 12, juros_mes_pct: 2.99, opcoes_sem_juros: [1, 4], padrao_sem_juros: 1 }, repasse = C.TARIFAS_PADRAO;
  it("com repasse, a casa recebe o valor cheio depois da tarifa", () => {
    const r = PP.regrasCartaoDoPedido(cfg as never, 1, { repasse });
    for (const n of [1, 2, 12]) { const c = PP.cartaoEmN(100_000, n, r), liquido = c.totalCent - C.taxaDoMeio(c.totalCent, "cartao_mp", n, repasse); expect(liquido).toBeGreaterThanOrEqual(99_999); expect(c.totalCent).toBe(c.parcelaCent * n); expect(c.semJuros).toBe(false); }
    expect(PP.cartaoEmN(100_000, 1, r).totalCent).toBe(105_242);
  });
  it("o que foi vendido sem juros continua sem juros; acima disso, paga", () => {
    const r = PP.regrasCartaoDoPedido(cfg as never, 4, { repasse });
    expect(PP.cartaoEmN(100_000, 4, r)).toMatchObject({ totalCent: 100_000, semJuros: true });
    expect(PP.cartaoEmN(100_000, 5, r).semJuros).toBe(false);
    expect(PP.cartaoEmN(100_000, 4, PP.regrasCartaoDoPedido(cfg as never, 4, { repasse, soPix: true })).semJuros).toBe(false);
  });
  it("sem repasse nada muda", () => expect(PP.cartaoEmN(100_000, 1, PP.regrasCartaoDoPedido(cfg as never, 1, { repasse: { ...repasse, repassar_cartao: false } })).totalCent).toBe(100_000));
  it("boleto tem tarifa fixa", () => expect(C.taxaDoMeio(100_000, "boleto_mp", null, repasse)).toBe(349));
});
