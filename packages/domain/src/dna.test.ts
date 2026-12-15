import { describe, expect, it } from "vitest";
import * as D from "./dna.ts";
import type { Respostas } from "./onboarding.ts";

const agora = new Date("2026-12-14T12:00:00Z"), ha = (d: number) => new Date(agora.getTime() - d * 86_400_000).toISOString();
const caso = (x: Partial<D.Caso> = {}): D.Caso => ({ situacao: "parado", conferir: 0, falta: [], passo: "Os números do seu negócio", desde: ha(20), mexeu_em: ha(15), consultor: "Ricardo", contatos: [], ...x });
const contato = (motivo: D.Caso["contatos"][number]["motivo"], em = ha(1), nota: string | null = null) => ({ motivo, nota, por: "Ana", em });

describe("decisão por causa", () => {
  it("a mesma parada muda de ação conforme a causa", () => {
    const acoes = (["passo", "tempo", "consultor", "insatisfeito"] as const).map((m) => D.decidir(caso({ contatos: [contato(m)] }), [], agora)!);
    expect(acoes.map((a) => a.causa)).toEqual(["passo", "tempo", "consultor", "insatisfeito"]); expect(new Set(acoes.map((a) => a.acao)).size).toBe(4);
    expect(acoes[3]!.nivel).toBe(3); expect(acoes.map((a) => a.segura_lembrete)).toEqual([true, false, true, true]);
  });
  it("sem causa registrada, investiga em vez de supor", () => { const d = D.decidir(caso(), [], agora)!; expect(d.causa).toBe("desconhecida"); expect(d.falta_saber[0]).toMatch(/motivo/); expect(d.evidencias[0]).toBe("Sem avanço há 15 dias."); });
  it("pendência nossa vem antes da do cliente, menos quando ele está insatisfeito", () => {
    expect(D.decidir(caso({ situacao: "liberar", conferir: 2, contatos: [contato("tempo")] }), [], agora)!.causa).toBe("equipe");
    expect(D.decidir(caso({ situacao: "liberar", conferir: 2, contatos: [contato("insatisfeito")] }), [], agora)!.causa).toBe("insatisfeito");
  });
  it("contato de antes do último avanço não vale mais; quem anda fica em paz", () => {
    expect(D.decidir(caso({ situacao: "andando", mexeu_em: ha(0), contatos: [contato("passo", ha(3))] }), [], agora)).toBeNull();
    expect(D.decidir(caso({ situacao: "marcado", contatos: [contato("passo")] }), [], agora)).toBeNull();
    expect(D.decidir(caso({ contatos: [contato("tempo", ha(5)), contato("passo", ha(1))] }), [], agora)!.causa).toBe("passo");
  });
  it("critério aprovado troca a ação, nunca o nível nem a trava", () => {
    const d = D.decidir(caso({ contatos: [contato("insatisfeito")] }), [{ causa: "insatisfeito", titulo: "David liga", texto: "O David liga no mesmo dia." }], agora)!;
    expect(d.acao).toBe("O David liga no mesmo dia."); expect(d.criterio).toBe("David liga"); expect(d.nivel).toBe(3); expect(d.segura_lembrete).toBe(true);
  });
});

describe("maturidade e primeira conquista", () => {
  const r = (n: object, f: object = {}, momento = "vende") => ({ momento, numeros: { faturamento: 50_000, margem: 20, preco: "custo", estoque: "proprio", ads: 0, erp: "Bling", meta: 80_000, indicador: "margem", ...n }, fiscal: { cnpj: "", certificado_a1: "tem", regime: "simples", decisor: "Ana", quem_paga: "Ana", ...f } }) as unknown as Respostas;
  it("classifica pela evidência", () => {
    expect(D.maturidade(r({ faturamento: 0 }))!.estagio).toBe("implantacao"); expect(D.maturidade(r({ faturamento: 5000 }))!.estagio).toBe("validacao");
    expect(D.maturidade(r({ margem: null }))!.estagio).toBe("estruturacao"); expect(D.maturidade(r({}))!.estagio).toBe("crescimento"); expect(D.maturidade(r({ faturamento: 200_000 }))!.estagio).toBe("escala");
    expect(D.maturidade(r({ faturamento: 200_000, preco: "chute" }))!.estagio).toBe("estruturacao"); // fatura muito, mas sem base
  });
  it("sem dado não classifica nem inventa", () => { expect(D.maturidade({})).toBeNull(); expect(D.primeiraConquista({})).toBeNull(); expect(D.leitura({})).toEqual([]); expect(D.maturidade({ momento: "comecando" } as Respostas)!.falta_saber).toContain("os números do negócio"); });
  it("a primeira conquista ataca o que trava primeiro", () => { expect(D.primeiraConquista(r({ margem: null }))!.titulo).toMatch(/fiscal/); expect(D.primeiraConquista(r({ margem: null }, { cnpj: "11222333000181" }))!.titulo).toMatch(/margem/); });
});

it("o DNA entra no prompt com limite, e vazio não muda nada", () => {
  expect(D.blocoDNA([])).toBe("");
  const b = D.blocoDNA(Array.from({ length: 50 }, (_, i) => ({ titulo: `T${i}`, texto: "x".repeat(500) }))); expect(b.length).toBeLessThan(6600); expect(b).toMatch(/não autorizam preço/);
});
