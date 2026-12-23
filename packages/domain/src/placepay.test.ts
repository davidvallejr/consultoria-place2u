import { describe, expect, it } from "vitest";
import {
  textoSituacao,
  cartaoEmN, categoriaDoNicho, crc16, opcoesPlayParcela, pixCopiaECola, planoHibrido, planoPlayParcela, planoRecorrente, reguaDaCobranca, temaDosCanais,
} from "./placepay.ts";

const soma = (l: { centavos: number }[]) => l.reduce((s, p) => s + p.centavos, 0);

describe("PlayParcela (ex-Carnê Maré): até chegar a data", () => {
  it("entrada hoje + parcelas espaçadas; a última cai na data-limite; soma bate ao centavo", () => {
    const p = planoPlayParcela({ totalCent: 600000, hoje: "2026-12-08", dataLimite: "2027-03-08" });
    expect(p[0]).toMatchObject({ tipo: "entrada", vencimento: "2026-12-08", centavos: 150000 }); // 90 dias → 25%
    expect(p[p.length - 1].vencimento).toBe("2027-03-08");
    expect(p.length).toBe(10);
    expect(soma(p)).toBe(600000);
    for (let i = 1; i < p.length; i++) expect(p[i].vencimento > p[i - 1].vencimento).toBe(true);
  });
  it("prazo curto → à vista; prazo médio → entrada maior", () => {
    expect(planoPlayParcela({ totalCent: 300000, hoje: "2026-12-08", dataLimite: "2026-12-12" })).toEqual([{ n: 1, vencimento: "2026-12-08", centavos: 300000, tipo: "unica", forma: "pix" }]);
    expect(planoPlayParcela({ totalCent: 300000, hoje: "2026-12-08", dataLimite: "2027-01-02" })[0].centavos).toBe(150000); // 25 dias → 50%
  });
  it("respeita a parcela mínima de R$ 100", () => {
    const p = planoPlayParcela({ totalCent: 50000, hoje: "2026-12-08", dataLimite: "2027-06-08" });
    expect(p.slice(1).every((x) => x.centavos >= 10000)).toBe(true);
    expect(soma(p)).toBe(50000);
  });
  it("vendedor não consegue dar entrada abaixo da mínima do prazo", () => {
    expect(planoPlayParcela({ totalCent: 300000, hoje: "2026-12-08", dataLimite: "2027-01-02", entradaPct: 10 })[0].centavos).toBe(150000);
  });
  it("opções: à vista, o máximo recomendado e a metade", () => {
    const o = opcoesPlayParcela({ totalCent: 600000, hoje: "2026-12-08", dataLimite: "2027-03-08" });
    expect(o.map((x) => x.id)).toEqual(["avista", "pp-10", "pp-5"]);
    expect(o.find((x) => x.recomendada)?.id).toBe("pp-10");
  });
});

describe("recorrente mensal no Pix", () => {
  it("mesmo dia do mês, fim de mês ajustado", () => {
    const p = planoRecorrente({ mensalCent: 199700, meses: 3, primeiro: "2027-01-31" });
    expect(p.map((x) => x.vencimento)).toEqual(["2027-01-31", "2027-02-28", "2027-03-31"]);
    expect(soma(p)).toBe(599100);
  });
  it("total dividido em 12", () => {
    const p = planoRecorrente({ totalCent: 1200000, meses: 12, primeiro: "2026-12-10" });
    expect(p).toHaveLength(12);
    expect(soma(p)).toBe(1200000);
  });
});

describe("cartão Mercado Pago: juros por conta do cliente", () => {
  it("1× sem juros; 12× com tabela Price a 2,99% a.m.", () => {
    expect(cartaoEmN(1000000, 1)).toMatchObject({ totalCent: 1000000, jurosCent: 0, semJuros: true });
    const c = cartaoEmN(1000000, 12);
    expect(c.parcelaCent).toBe(100403); // PMT(2,99%, 12, 10.000) = 1.004,03
    expect(c.totalCent).toBe(c.parcelaCent * 12);
    expect(c.jurosCent).toBeGreaterThan(0);
  });
  it("sem juros até N quando configurado", () => {
    expect(cartaoEmN(300000, 3, { maxParcelas: 12, semJurosAte: 3, jurosMesPct: 2.99 })).toMatchObject({ parcelaCent: 100000, totalCent: 300000 });
  });
});

describe("híbrido", () => {
  it("parte no Pix, resto no cartão", () => {
    expect(planoHibrido({ totalCent: 500000, pixCent: 200000, hoje: "2026-12-08" })!.map((p) => [p.forma, p.centavos])).toEqual([["pix", 200000], ["cartao", 300000]]);
    expect(planoHibrido({ totalCent: 500000, pixCent: 500000, hoje: "2026-12-08" })).toBeNull();
  });
});

describe("régua de cobrança (estilo Asaas)", () => {
  it("10 e 3 dias antes, no dia, e 1/3/7/15/30 depois ", () => {
    expect(reguaDaCobranca({ vencimento: "2026-12-30", hoje: "2026-12-08" })[0]).toMatchObject({ toque: "lembrete", dia: "2026-12-20" });
    expect(reguaDaCobranca({ vencimento: "2026-12-20", hoje: "2026-12-08" }).map((p) => `${p.toque}@${p.dia}`)).toEqual([
      "lembrete@2026-12-10", "lembrete@2026-12-17", "vence_hoje@2026-12-20", "vencida@2026-12-21", "vencida@2026-12-23", "vencida@2026-12-27", "vencida@2027-01-04", "vencida@2027-01-19",
    ]);
  });
  it("cobrança que vence hoje: só os toques de atraso", () => {
    expect(reguaDaCobranca({ vencimento: "2026-12-08", hoje: "2026-12-08" }).every((p) => p.toque === "vencida")).toBe(true);
  });
});

describe("situação financeira (PR-08)", () => {
  it("lista o que está em aberto com link e NF", () => {
    const t = textoSituacao("Ana", [{ produto: "Assessoria", centavos: 150000, vencimento: "2026-12-20", link: "https://x/pp/abc", nf_url: "https://nf/1" }]);
    expect(t).toContain("Assessoria: R$");
    expect(t).toContain("vence em 20/12/2026");
    expect(t).toContain("Nota fiscal: https://nf/1");
    expect(textoSituacao("Ana", [])).toContain("Está tudo em dia");
  });
});

describe("tema pelo canal do cliente", () => {
  it("um canal, dois canais mesclados, sem canal = Place2u", () => {
    expect(temaDosCanais(["ML"]).primaria).toBe("#FFE600");
    const duo = temaDosCanais(["AMZ", "SHO"]);
    expect(duo.nome).toBe("Amazon + Shopee");
    expect(duo.gradiente).toContain("#FF9900");
    expect(duo.gradiente).toContain("#EE4D2D");
    expect(temaDosCanais([]).nome).toBe("Place2u");
  });
});

describe("categoria do nicho", () => {
  it("normaliza o nicho livre do cadastro", () => {
    expect(categoriaDoNicho("Auto Peças")).toBe("automotivo");
    expect(["Moda Intima", "Utilidades domésticas", "Cosméticos", "Vestuário", "3D", "Impressão 3D", "Material de construção", "Eletrônicos Smartwatch", "Produtos de Limpeza", "Peças de motocicletas", "EPI", "Fraldas", "Perfumaria e Cosméticos", "Moda Praia", "Acessórios para caminhoes", "Eletrodoméstico", "Bordados e Estampas", "", "xyz"].map(categoriaDoNicho))
      .toEqual(["moda_intima", "utilidades", "beleza", "moda", "impressao_3d", "impressao_3d", "ferramentas", "eletronicos", "utilidades", "automotivo", "uniformes", "infantil", "beleza", "moda_praia", "automotivo", "eletrodomesticos", "camisetas", "geral", "geral"]);
    expect(categoriaDoNicho("Multinicho")).toBe("geral");
  });
});

describe("Pix copia-e-cola na chave CNPJ", () => {
  it("BR Code válido: CNPJ só dígitos, valor, txid e CRC conferindo", () => {
    const c = pixCopiaECola({ chave: "12.345.678/0001-95", tipo: "cnpj", nome: "Place2u Consultoria", cidade: "São Paulo", centavos: 150000, txid: "PPABCD2345" });
    expect(c).toContain("0114" + "12345678000195");
    expect(c).toContain("5407" + "1500.00");
    expect(c).toContain("PPABCD2345");
    expect(c).toContain("SAO PAULO");
    expect(crc16(c.slice(0, -4))).toBe(c.slice(-4));
  });
});

import { normalizarConfigCartao, regrasCartaoDoPedido } from "./placepay.ts";
describe("configuração do cartão: juros que a Place2u assume", () => {
  it("opções sempre incluem 1×, ficam até o máximo e ordenadas", () => {
    expect(normalizarConfigCartao({ max_parcelas: 10, opcoes_sem_juros: [10, 7, 4, 12] }).opcoes_sem_juros).toEqual([1, 4, 7, 10]);
  });
  it("vendedor só escolhe opção liberada; senão vale o padrão", () => {
    const cfg = normalizarConfigCartao({ opcoes_sem_juros: [4, 7], padrao_sem_juros: 4 });
    expect(regrasCartaoDoPedido(cfg, 7).semJurosAte).toBe(7);
    expect(regrasCartaoDoPedido(cfg, 10).semJurosAte).toBe(4);
  });
});
