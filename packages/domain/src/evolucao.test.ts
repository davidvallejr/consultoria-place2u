import { describe, expect, it } from "vitest";
import * as E from "./evolucao.ts";
import { FERRAMENTAS, ferramentaDe } from "./ferramentas.ts";
import { PECAS } from "./jogo.ts";

const rec = (habilidade: string, n = 1): E.Reconhecimento[] => Array.from({ length: n }, (_, i) => ({ id: `${habilidade}${i}`, habilidade, motivo: "fez sozinho", por: "Ana", por_id: null, em: "2026-12-01" }));
const tec = (id: string, feitas: number, total: number, recs: E.Reconhecimento[] = []) => E.lerTecnica(E.TECNICAS.find((t) => t.id === id)!, { feitas, total }, recs);
const comp = (id: string, v: number, recs: E.Reconhecimento[] = []) => E.lerComportamento(E.COMPORTAMENTOS.find((t) => t.id === id)!, v, recs);

describe("competências do seller", () => {
  it("cada missão cai em uma competência, e toda frente de peça tem a sua", () => {
    expect(E.tecnicaDe("fotos-ml", "Anúncios").id).toBe("fotos"); expect(E.tecnicaDe("titulo-ml", "Anúncios").id).toBe("cadastro"); expect(E.tecnicaDe("estoque", "Gestão").pilar).toBe("botas"); expect(E.tecnicaDe(null, null).id).toBe("rotina");
    for (const p of PECAS) for (const f of p.frentes) expect(E.tecnicaDe(null, f).pilar).toBe(p.id);
  });
  it("dominar pede todas as missões e a confirmação de alguém da equipe", () => {
    expect([tec("margem", 0, 4), tec("margem", 1, 4), tec("margem", 2, 4), tec("margem", 4, 4), tec("margem", 4, 4, rec("margem")), tec("margem", 1, 4, rec("margem", 5))].map((h) => h.nivel)).toEqual([0, 1, 2, 2, 3, 1]);
    expect(tec("ads", 0, 0, rec("ads", 2)).nivel).toBe(2); expect(tec("margem", 4, 4).proximo).toMatch(/Mostre na reunião/); expect(tec("margem", 3, 4).proximo).toMatch(/^Falta 1 tarefa/); expect(tec("margem", 6, 18).proximo).toMatch(/^Mais 3/); expect(tec("margem", 9, 21 - 3).proximo).toMatch(/^Faltam 9/);
  });
  it("comportamento medido não depende de elogio; os outros só a equipe reconhece", () => {
    expect([0, 1, 4, 8].map((n) => comp("constancia", n).nivel)).toEqual([0, 1, 2, 3]); expect(comp("constancia", 0, rec("constancia", 3)).nivel).toBe(0); expect(comp("decisao", 99, rec("decisao")).nivel).toBe(1);
    expect(E.reconhecivel("margem")).toBe(true); expect(E.reconhecivel("foco")).toBe(true); expect(E.reconhecivel("constancia")).toBe(false); expect(E.reconhecivel("x")).toBe(false);
  });
  it("o estágio sobe por competência e diz o que falta", () => {
    const base = [...E.TECNICAS.map((t) => tec(t.id, 0, 2)), ...E.COMPORTAMENTOS.map((c) => comp(c.id, 0))], com = (x: E.Habilidade[]) => base.map((h) => x.find((y) => y.id === h.id) ?? h);
    expect(E.lerEstagio(base)).toMatchObject({ estagio: 1, falta: [{ feito: 0, total: 3, ok: false }, { feito: 0, total: 1 }] });
    expect(E.lerEstagio(com([tec("margem", 1, 4), tec("fotos", 1, 4), tec("envio", 1, 4), comp("presenca", 1)])).estagio).toBe(2);
    const tudo = [...E.TECNICAS.map((t) => tec(t.id, 2, 2, rec(t.id))), ...E.COMPORTAMENTOS.map((c) => comp(c.id, 20, rec(c.id, 3)))]; expect(E.lerEstagio(tudo)).toEqual({ estagio: 5, falta: [] }); expect(tudo.every((h) => h.proximo === null)).toBe(true);
  });
  it("a equipe recebe uma técnica e um comportamento; a escolha do cliente vem primeiro", () => {
    const hs = [...E.TECNICAS.map((t) => tec(t.id, t.id === "envio" ? 2 : 0, 2)), ...E.COMPORTAMENTOS.map((c) => comp(c.id, 0))];
    expect(E.desenvolverAgora(hs, { treinando: null, tecnica_da_vez: "fotos" }).map((h) => h.id)).toEqual(["envio", "constancia"]);
    expect(E.desenvolverAgora(hs, { treinando: "foco", tecnica_da_vez: null }).map((h) => [h.id, h.escolhida])).toEqual([["envio", false], ["foco", true]]); expect(E.desenvolverAgora(hs, { treinando: "ads", tecnica_da_vez: null })[0]!.id).toBe("ads");
  });
});

describe("o cinto de ferramentas", () => {
  const conta = (id: string, v: Record<string, number>) => { const f = ferramentaDe(id)!; if (f.tipo !== "conta") throw new Error(id); return f.calcular(v); };
  it("cada competência tem uma ferramenta", () => expect(FERRAMENTAS.map((f) => f.tecnica).sort()).toEqual(E.TECNICAS.map((t) => t.id).sort()));
  it("preço: custo 50, 16% de tarifa, 4% de imposto e 20% de margem", () => {
    const r = conta("margem", { custo: 50, frete: 8, outros: 2, tarifa: 16, imposto: 4, margem: 20 })!; expect(r.principal[1]).toBe("R$ 100,00"); expect(r.linhas[0]).toEqual(["Lucro por venda", "R$ 20,00"]); expect(r.linhas[3]![1]).toBe("R$ 75,00");
    expect(conta("margem", { custo: 50, frete: 0, outros: 0, tarifa: 60, imposto: 10, margem: 30 })!.principal[1]).toBe("Não fecha"); expect(conta("margem", { custo: 0, frete: 0, outros: 0, tarifa: 0, imposto: 0, margem: 0 })).toBeNull();
  });
  it("desconto: mostra quanto precisa vender a mais e avisa o prejuízo", () => {
    const r = conta("promocao", { preco: 100, desconto: 10, gasto: 60, taxas: 20 })!; expect(r.principal[1]).toBe("R$ 12,00"); expect(r.linhas[2]![1]).toBe("1,7 vezes as vendas de hoje"); expect(conta("promocao", { preco: 100, desconto: 30, gasto: 60, taxas: 20 })!.aviso).toMatch(/paga para vender/);
  });
  it("estoque: quando e quanto pedir", () => {
    const v = { estoque: 100, vendas: 5, prazo: 10, folga: 5, cobrir: 30 }, r = conta("estoque", v)!; expect(r.principal[1]).toBe("Em 5 dias"); expect(r.linhas.map((l) => l[1])).toEqual(["20 dias", "75 unidades", "150 unidades"]);
    const s = conta("estoque", { ...v, estoque: 20 })!; expect(s.principal[1]).toBe("Hoje"); expect(s.linhas[2]![1]).toBe("205 unidades"); expect(s.aviso).toMatch(/6 dias antes/); expect(conta("estoque", { ...v, vendas: 0 })).toBeNull();
  });
  it("anúncio pago e meta", () => {
    const r = conta("ads", { preco: 100, lucro: 20, conversao: 2 })!; expect(r.linhas.map((l) => l[1])).toEqual(["20%", "5", "R$ 0,40"]); expect(conta("ads", { preco: 100, lucro: 0, conversao: 2 })!.aviso).toMatch(/prejuízo/);
    expect(conta("estrategia", { meta: 30000, ticket: 100, conversao: 2, dias: 30 })).toMatchObject({ principal: ["Pedidos por dia", "10"], linhas: [["Pedidos no período", "300"], ["Visitas por dia", "500"]] });
  });
});
