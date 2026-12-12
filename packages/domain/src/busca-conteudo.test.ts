import { describe, expect, it } from "vitest";
import { buscarConteudo, canaisDoConteudo, prazosDoPlano, termosDaBusca } from "./busca-conteudo.ts";

const itens = [
  { titulo: "3 erros que queimam seu dinheiro no Mercado Livre Ads", curso: "Ads Mercadolivre", modulo: "Estrutura" },
  { titulo: "Lidando com reclamações", curso: "Shopee: do zero à escala", modulo: "Logística, regras e reputação da loja" },
  { titulo: "Diagnóstico de queda", curso: "Método Place", modulo: "Saúde da conta: defesa, diagnóstico de queda e recuperação", descricao: "O que olhar quando as vendas param." },
  { titulo: "Emitindo nota fiscal no Bling", curso: "ERP Bling", modulo: "Pedidos" },
  { titulo: "Plano de negócio", curso: "Gestão", modulo: "Planejamento", descricao: "Material diário da equipe." },
];
const achar = (q: string) => buscarConteudo(itens, q).map((x) => x.item.titulo);

describe("busca de conteúdo", () => {
  it("acha sem acento, no singular e pelo sinônimo", () => {
    expect(achar("reclamacao")).toEqual(["Lidando com reclamações"]);
    expect(achar("ACOS alto")[0]).toMatch(/Mercado Livre Ads/);
    expect(achar("minhas vendas caíram")[0]).toBe("Diagnóstico de queda");
    expect(achar("NF")).toEqual(["Emitindo nota fiscal no Bling"]);
  });
  it("palavra curta não casa no meio de outra", () => expect(achar("ia")).toEqual([]));
  it("palavra comum não atropela a específica e radical curto não acha outra palavra", () => {
    const l = [{ titulo: "Vender mais na Shopee", descricao: "Como agir na queda." }, { titulo: "Diagnóstico de conta em queda" }, { titulo: "O que precisa saber" }];
    expect(buscarConteudo(l, "vendas caíram")[0]!.item.titulo).toBe("Diagnóstico de conta em queda");
    expect(buscarConteudo(l, "preço")).toEqual([]);
  });
  it("título vale mais que o curso e busca vazia devolve tudo na ordem", () => {
    expect(achar("ads")[0]).toMatch(/Ads/);
    expect(achar("")).toHaveLength(5);
    expect(achar("xyzabc")).toEqual([]);
  });
  it("sem todos os termos, devolve o mais próximo e avisa", () => {
    const r = buscarConteudo(itens, "bling zebra");
    expect(r[0]).toMatchObject({ parcial: true, item: { curso: "ERP Bling" } });
  });
  it("mantém expressões inteiras", () => expect(termosDaBusca("ads no mercado livre")).toEqual(["mercado livre", "ads"]));
  it("deduz o canal quando ninguém marcou", () => {
    expect(canaisDoConteudo(itens[1]!)).toEqual(["SHO"]);
    expect(canaisDoConteudo(itens[4]!)).toEqual([]);
    expect(canaisDoConteudo({ titulo: "Shopee", canais: ["ML"] })).toEqual(["ML"]);
  });
  it("distribui os prazos por semana, virando o ano", () => {
    expect(prazosDoPlano(3, 2, "2026-12-20")).toEqual(["2026-12-27", "2026-12-27", "2027-01-03"]);
    expect(prazosDoPlano(2, 0, "2026-12-20")).toEqual([null, null]);
  });
});
