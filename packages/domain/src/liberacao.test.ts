import { describe, expect, it } from "vitest";
import * as L from "./liberacao.ts";

const marca = (estado: L.Estado): L.Marca => ({ estado, em: "2026-12-13", por: "Ana" });
const travas = (tipo: string, vende: boolean, bonus: boolean) => Object.entries(L.regra({ tipo, vende, bonus })).filter(([, b]) => b).map(([c]) => c);
const base = { tipo: "consultoria", momento: "zero", bonus: false, assinado: true, marcas: {} as L.Marcas };

describe("liberação da agenda", () => {
  it("consultoria trava só por contrato e acesso", () => {
    for (const v of [true, false]) for (const b of [true, false]) expect(travas("consultoria", v, b)).toEqual(["contrato", "acesso"]);
  });
  it("assessoria segue a tabela do fluxograma", () => {
    expect(travas("assessoria", true, false)).toEqual(["contrato", "acesso", "grant"]);
    expect(travas("assessoria", true, true)).toEqual(["contrato", "acesso", "grant", "fotos", "planilha"]);
    expect(travas("assessoria", false, false)).toEqual(["contrato", "acesso", "grant", "cnpj", "fiscal", "prazo"]);
    expect(travas("assessoria", false, true)).toEqual(["contrato", "acesso", "grant", "cnpj", "fiscal", "fotos", "planilha"]);
  });
  it("enviado ainda não abre: só aprovado", () => {
    expect(L.situacao(base).aberta).toBe(false);
    expect(L.situacao({ ...base, marcas: { acesso: marca("enviado") } })).toMatchObject({ aberta: false, conferir: 1 });
    const s = L.situacao({ ...base, marcas: { acesso: marca("aprovado") } });
    expect(s.aberta).toBe(true); expect(s.alertas).toHaveLength(3); expect(s.completa).toBe(false);
    expect(L.situacao({ ...base, assinado: false, marcas: { acesso: marca("aprovado") } }).faltam).toEqual(["Contrato assinado"]);
  });
  it("sem equipe: o CNPJ válido e o fiscal declarado ficam prontos sozinhos, e a planilha é conferida linha a linha", () => {
    const s = L.situacao({ ...base, fiscal: { cnpj: "11.222.333/0001-81", certificado_a1: "tem" } }), de = (c: string) => s.itens.find((i) => i.chave === c)!;
    expect([de("cnpj").estado, de("fiscal").estado, de("cnpj").por]).toEqual(["aprovado", "aprovado", "Sistema"]);
    expect(L.situacao({ ...base, tipo: "assessoria", fiscal: { cnpj: "11222333000181", certificado_a1: "tem" } }).itens.find((i) => i.chave === "fiscal")!.estado).toBe("pendente");
    expect(L.situacao({ ...base, fiscal: { cnpj: "11.222.333/0001-00" } }).itens.find((i) => i.chave === "cnpj")!.estado).toBe("pendente");
    const cab = "NCM\tNome\tDescrição\tPreço\tDimensões\tPeso\tLink", boa = "8516.71.00\tCafeteira\tCafeteira elétrica\tR$ 1.299,90\t20x30x40\t2 kg\thttps://exemplo.test/p";
    expect(L.conferirPlanilha(`${cab}\n${boa}`)).toEqual({ ok: true, produtos: 1, erros: [] });
    expect(L.conferirPlanilha(`${cab}\n${boa}\n123\tX\t\t0\t\t\tsem link`).erros).toEqual(["Linha 3: falta NCM com 8 números, nome, preço, descrição, medidas, peso, link de referência."]);
    expect(L.conferirPlanilha("Nome;Preço\nCafeteira;10").erros[0]).toMatch(/^Falta a coluna: NCM, descrição, medidas, peso, link/);
    expect(L.conferirPlanilha(cab).ok).toBe(false);
  });
  it("exceção abre; a equipe corrige o bônus; sem resposta vale a regra mais cuidadosa", () => {
    expect(L.situacao({ ...base, marcas: { excecao: { em: "", por: "Ana", motivo: "CPF" } } }).aberta).toBe(true);
    const a = L.situacao({ ...base, tipo: "assessoria", momento: null, bonus: true, marcas: { bonus: false } });
    expect(a.itens.map((i) => i.chave)).toEqual(["contrato", "acesso", "grant", "cnpj", "fiscal", "prazo"]);
  });
});
