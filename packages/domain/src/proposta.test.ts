import { describe, expect, it } from "vitest";
import * as P from "./proposta.ts";

describe("conta da proposta (Carla, 10/12/2026)", () => {
  const d = P.exemploCarla();
  const c = P.calcular(d.valores);
  it("R$ 1.200 de entrada + 10x R$ 400 = R$ 5.200, economia de R$ 2.400", () => {
    expect(c.restante_centavos).toBe(400000);
    expect(c.parcela_centavos).toBe(40000);
    expect(c.economia_centavos).toBe(240000);
    expect(c.cronograma).toHaveLength(10);
    expect(c.cronograma.reduce((s, p) => s + p.centavos, 0) + d.valores.entrada_centavos).toBe(d.valores.final_centavos);
  });
  it("todo dia 25, de 25/12/2026 a 25/09/2027", () => {
    expect(c.cronograma[0].vencimento).toBe("2026-12-25");
    expect(c.cronograma[1].vencimento).toBe("2027-01-25");
    expect(c.ultima).toBe("2027-09-25");
  });
  it("centavos que sobram vão para a 1ª parcela", () => {
    const x = P.calcular({ ...d.valores, final_centavos: 866666, entrada_centavos: 0, tabela_centavos: 999700 });
    expect(x.parcela_centavos).toBe(86666);
    expect(x.cronograma[0].centavos).toBe(86672);
    expect(x.cronograma.reduce((s, p) => s + p.centavos, 0)).toBe(866666);
  });
  it("dia 31 vira o último dia do mês curto", () => {
    expect(P.somaMeses("2027-01-31", 1)).toBe("2027-02-28");
    expect(P.somaMeses("2027-01-31", 2)).toBe("2027-03-31");
  });
  it("lê valor digitado em reais", () => {
    expect(P.reais("R$ 7.600")).toBe(760000);
    expect(P.reais("866,67")).toBe(86667);
    expect(P.reais("1.200,50")).toBe(120050);
  });
});

describe("validação", () => {
  it("o exemplo passa", () => expect(P.validar(P.exemploCarla())).toEqual([]));
  it("entrada maior que a condição, tabela menor e WhatsApp errado", () => {
    const d = P.exemploCarla();
    d.valores = { ...d.valores, entrada_centavos: 600000, tabela_centavos: 100000 };
    d.closer.whatsapp = "13 99999";
    const e = P.validar(d);
    expect(e.some((x) => x.includes("entrada"))).toBe(true);
    expect(e.some((x) => x.includes("tabela"))).toBe(true);
    expect(e.some((x) => x.includes("WhatsApp"))).toBe(true);
  });
});

describe("jornada padrão", () => {
  it("3 meses a partir de dezembro", () => {
    const j = P.jornadaPadrao(3, "2026-12-10");
    expect(j.map((m) => m.rotulo)).toEqual(["Mês 1 · Dezembro", "Mês 2 · Janeiro", "Mês 3 · Fevereiro"]);
  });
  it("5 meses junta o fim em um bloco de escala", () => {
    const j = P.jornadaPadrao(5, "2026-12-10");
    expect(j).toHaveLength(3);
    expect(j[2].rotulo).toBe("Meses 3 a 5 · Fevereiro a Abril");
  });
  it("1 e 2 meses", () => {
    expect(P.jornadaPadrao(1, "2026-12-10")).toHaveLength(1);
    expect(P.jornadaPadrao(2, "2026-12-10")).toHaveLength(2);
  });
});

describe("HTML", () => {
  const d = P.exemploCarla();
  const html = P.renderPropostaHTML(d);
  it("traz os valores, o cronograma e o aceite", () => {
    expect(html).toContain("R$ 1.200 de entrada + 10x de R$ 400");
    expect(html).toContain("R$ 5.200");
    expect(html).toContain("até setembro de 2027");
    expect(html).toContain('id="aceitar"');
    expect(html).toContain("Método P.L.A.C.E");
    expect(html).toContain("Método CCR");
  });
  it("destaca *palavra* e escapa HTML do texto livre", () => {
    const x = P.renderPropostaHTML({ ...d, historia: { ...d.historia, titulo: "Oi <script>alert(1)</script> *agora*" } });
    expect(x).toContain("<em>agora</em>");
    expect(x).not.toContain("<script>alert(1)</script>");
  });
  it("com WhatsApp do closer, o aceite cai direto no número", () => {
    const x = P.renderPropostaHTML({ ...d, closer: { nome: "Ricardo Gomes", whatsapp: "5513999999999" } });
    expect(x).toContain("https://wa.me/5513999999999?text=");
  });
  it("esconde blocos desligados", () => {
    const x = P.renderPropostaHTML({ ...d, mostrar: { ccr: false, cases: false } });
    expect(x).not.toContain("Método CCR");
    expect(x).not.toContain("Space Print");
  });
  it("resumo de WhatsApp", () => {
    expect(P.resumoWhatsApp(d)).toContain("*R$ 1.200 de entrada + 10x de R$ 400*");
  });
});

describe("tela da reunião comercial", () => {
  const d = P.exemploCarla();
  it("pagamento logo depois da capa e sem barra fixa", () => {
    const x = P.renderPropostaHTML(d, { pagamentoPrimeiro: true });
    expect(x.indexOf('id="investimento"')).toBeLessThan(x.indexOf("O que ouvimos"));
    expect(x).not.toContain('class="sticky"');
    expect(P.renderPropostaHTML(d)).toContain('class="sticky"');
  });
  it("trocar o produto mantém história e datas", () => {
    const x = P.aplicarProduto(d, P.PRODUTOS_INICIAIS[1]);
    expect(x.historia.titulo).toBe(d.historia.titulo);
    expect(x.valores.primeira_parcela).toBe(d.valores.primeira_parcela);
    expect(x.produto.meses).toBe(5);
    expect(P.calcular(x.valores).cronograma[0].centavos).toBe(86672);
  });
  it("salvar a configuração como produto e reaplicar", () => {
    const p = P.comoProduto(d, "Consultoria ML · 3 meses · Natal");
    expect(p.id).toBe("consultoria-ml-3-meses-natal");
    expect(P.aplicarProduto(P.aplicarProduto(d, P.PRODUTOS_INICIAIS[1]), p).valores).toEqual(d.valores);
  });
});

describe("os quatro produtos", () => {
  const d = P.exemploCarla(), [mentoria, start, prime, assessoria] = P.PRODUTOS_VENDA;
  it("na ordem da casa, sem preço inventado: o que falta trava a proposta", () => {
    expect(P.PRODUTOS_VENDA.map((p) => p.nome)).toEqual(["Mentoria", "Consultoria Place Start", "Consultoria Place Prime", "Assessoria"]);
    expect(P.faltaNoProduto(mentoria)).toEqual(["preço", "duração", "o que inclui"]); expect(P.faltaNoProduto(assessoria)).toEqual(["preço"]); expect(P.faltaNoProduto(prime)).toEqual([]);
    expect(P.validar(P.escolherProduto(d, start))).toEqual(expect.arrayContaining(["Falta o valor da condição.", "O contrato precisa de pelo menos 1 mês."]));
  });
  it("escolher troca nome, preço e entregáveis; mantém cliente, canal e datas", () => {
    const x = P.escolherProduto(d, assessoria), html = P.renderPropostaHTML({ ...x, valores: { ...x.valores, final_centavos: 100 } });
    expect(x.cliente).toEqual(d.cliente); expect(x.produto.canal).toBe(d.produto.canal); expect(x.valores.primeira_parcela).toBe(d.valores.primeira_parcela);
    expect(html).toContain("6 entregáveis. 1 assessoria completa."); expect(html).not.toContain("Mesa Estratégica");
    expect(P.renderPropostaHTML(P.escolherProduto(d, mentoria))).not.toContain("O que está incluso"); expect(P.renderPropostaHTML(d)).toContain("7 entregáveis. 1 consultoria completa.");
  });
  it("o que a gestão edita vale sobre o padrão e o texto digitado é escapado", () => {
    const [m] = P.juntarProdutos({ mentoria: { final_centavos: 5, meses: 2, inclui: [{ titulo: "<b>x", texto: "" }] } });
    expect(P.faltaNoProduto(m)).toEqual([]); expect(P.renderPropostaHTML(P.escolherProduto(d, m))).toContain("&lt;b&gt;x");
  });
});

describe("propostaDaReuniao", () => {
  const info = { nome: "Tania Souza", empresa: "Moda Teste", closer: "Gabriela", hoje: "2026-12-10", plano: ["Refazer as fotos dos 10 anúncios", "Ads no campeão"],
    ficha: { dor: "Não vende online. Fotos ruins", objetivos: "chegar a 30 mil em seis meses", nicho: "moda feminina", faturamento: "R$ 7 mil", marketplace_escolhido: "Mercado Livre", produto_ideal: "Assessoria", prazo_contrato: "6 meses", valor: "R$ 9.000", forma_pagamento: "12x no cartão" } };
  it("usa os dados do cliente e o plano, sem herdar a história de outro", () => {
    const d = P.propostaDaReuniao(info);
    expect(d.cliente.nome).toBe("Tania Souza");
    expect(d.historia.titulo).toContain("Tania");
    expect(JSON.stringify(d)).not.toContain("Carla");
    expect(d.produto).toMatchObject({ tipo: "assessoria", canal: "Mercado Livre", meses: 6 });
    expect(d.valores.final_centavos).toBe(900000);
    expect(d.valores.parcelas).toBe(12);
    expect(d.historia.diagnostico.depois).toEqual(info.plano);
    expect(d.historia.diagnostico.hoje).toEqual(["Não vende online", "Fotos ruins"]);
    expect(d.historia.ouvimos.map((o) => o.titulo)).toEqual(["Quem é você", "Onde está", "O que quer"]);
    expect(P.validar(d)).toEqual([]);
  });
  it("sem ficha: blocos vazios (somem da página) e valores da base", () => {
    const d = P.propostaDaReuniao({ nome: "João", closer: "Gabriela", hoje: "2026-12-10", ficha: {} });
    expect(d.historia.ouvimos).toEqual([]);
    expect(d.historia.diagnostico.titulo).toBe("");
    expect(d.valores.final_centavos).toBe(P.exemploCarla().valores.final_centavos);
    expect(P.validar(d)).toEqual([]);
    expect(P.renderPropostaHTML(d)).not.toContain("Carla");
  });
});
