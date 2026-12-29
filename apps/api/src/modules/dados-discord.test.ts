import { describe, expect, it } from "vitest";
import { montarMensagem, semFormato } from "./dados-discord.service.ts";

const dados = { tem_cnpj: true, cnpj: "11222333000181", razao_social: "Loja *Teste* LTDA", nome: "Maria Teste", cpf: "52998224725", nascimento: "1990-02-03", email: "maria_t@exemplo.test", estado_civil: "casado" as const,
  endereco: { cep: "01001000", logradouro: "Praça da Sé", numero: "10", complemento: null, bairro: "Sé", cidade: "São Paulo", uf: "SP" } };
const venda = { id: "abc", codigo: "V1", nome: "Maria", telefone: null, produto: "Place Prime", total_centavos: 390000, vendedor: "Ana", contrato_dados: dados };

describe("dados do cliente no Discord", () => {
  it("leva todos os campos formatados e o link da ficha", () => {
    const m = montarMensagem(venda, "https://x.test/"), v = Object.fromEntries(m.embeds[0]!.fields.map((f) => [f.name, f.value]));
    expect(v["CNPJ"]).toBe("11.222.333/0001-81"); expect(v["CPF"]).toBe("529.982.247-25"); expect(v["Nascimento"]).toBe("03/02/1990");
    expect(v["Endereço"]).toContain("São Paulo/SP"); expect(v["WhatsApp"]).toBe("não informado");
    expect(m.embeds[0]!.url).toBe("https://x.test/placepay?aba=vendas&venda=abc"); expect(m.allowed_mentions.parse).toEqual([]);
  });
  it("no CPF não manda CNPJ nem razão social", () => {
    const nomes = montarMensagem({ ...venda, contrato_dados: { ...dados, tem_cnpj: false, cnpj: null, razao_social: null } }, "https://x.test").embeds[0]!.fields.map((f) => f.name);
    expect(nomes).not.toContain("CNPJ"); expect(nomes).toContain("Nome completo");
  });
  it("texto do cliente não vira formatação, menção nem link", () => {
    expect(semFormato("*oi* @everyone")).toBe("\\*oi\\* \\@everyone"); expect(semFormato("[a](https://b.c)")).not.toContain("](https://");
  });
});
