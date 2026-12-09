import { describe, expect, it } from "vitest";
import { diasUteis, montarCiclo, montarRelatorio, pendenteDeRevisao, segundaDaSemana, type DadosSemana } from "./relatorio.ts";

const base: DadosSemana = {
  cliente: "Ana Souza", consultor: "Matheus Gomes", de: "2026-12-07", ate: "2026-12-11",
  entregas: [], tarefasFeitas: [], reunioes: [], numeros: [], progresso: [], proximas: [], doCliente: [],
};

describe("relatório semanal", () => {
  it("monta as 4 partes com o que está registrado", () => {
    const t = montarRelatorio({
      ...base,
      reunioes: [{ titulo: "[Place2u] Alinhamento", inicio: "2026-12-08T13:00:00Z" }],
      entregas: [{ titulo: "Cadastros", quantidade: 4, nota: "kit azul", link: "https://drive.google.com/x" }],
      tarefasFeitas: ["Cadastros", "Ajustar títulos da linha verão"],
      numeros: [{ canal: "ML", vendas: [10000, 12500], reputacao: [80, 85], acos: [null, 9.5] }],
      progresso: [{ titulo: "Cadastros", feito: 5, alvo: 10, periodo: "contrato" }],
      proximas: ["Campanha de Natal"],
      doCliente: [{ titulo: "Enviar fotos do kit vermelho", prazo: "2026-12-15" }],
    });
    expect(t).toContain("Olá, Ana! Resumo da semana (07/12 a 11/12)");
    expect(t).toContain("• Reunião em 08/12: Alinhamento");
    expect(t).toContain("• 4 × Cadastros (kit azul)\n  https://drive.google.com/x");
    expect(t).toContain("• Ajustar títulos da linha verão");
    expect(t.match(/Cadastros/g)!.length).toBe(2); // a tarefa com o mesmo nome da entrega não repete
    expect(t).toContain("Andamento do contrato: Cadastros 5 de 10 no contrato");
    expect(t).toContain("• Mercado Livre: vendas R$ 10.000 → R$ 12.500 (+25%), reputação 80 → 85, ACOS 9.5%");
    expect(t).toContain("• Campanha de Natal");
    expect(t).toContain("• Enviar fotos do kit vermelho (até 15/12)");
    expect(t).toContain("Matheus");
    expect(pendenteDeRevisao(t)).toBe(false);
  });
  it("semana vazia pede revisão em vez de inventar", () => {
    const t = montarRelatorio(base);
    expect(pendenteDeRevisao(t)).toBe(true);
    expect(t).toContain("Nada pendente do seu lado");
  });
  it("segunda da semana", () => {
    expect(segundaDaSemana("2026-12-11")).toBe("2026-12-07");
    expect(segundaDaSemana("2026-12-07")).toBe("2026-12-07");
    expect(segundaDaSemana("2026-12-13")).toBe("2026-12-07");
  });
  it("pendência do cliente mostra desde quando aguarda", () => {
    expect(montarRelatorio({ ...base, doCliente: [{ titulo: "Enviar NF de compra", prazo: "2026-12-05", desde: "2026-12-01" }] })).toContain("• Enviar NF de compra (aguardando você desde 01/12)");
  });
  it("relatório do ciclo", () => {
    const t = montarCiclo({ cliente: "Ana", consultor: "Matheus", inicio: "2026-09-01", fim: "2026-12-31", meta: { texto: "Dobrar Shopee", valor: 20000 }, itens: [{ titulo: "Cadastros", feito: 10, alvo: 10 }, { titulo: "Plano de ação", feito: 3, alvo: 4 }],
      reunioes: 7, relatorios: 15, numeros: [{ canal: "SHO", vendas: [10000, 18000], reputacao: [null, 90], acos: [null, null] }], aguardando: [{ titulo: "Fotos do kit", desde: "2026-12-01" }] });
    expect(t).toContain("Dobrar Shopee · R$ 20.000 por mês");
    expect(t).toContain("• Cadastros: 10 de 10 ✓");
    expect(t).toContain("• Shopee: vendas R$ 10.000 → R$ 18.000 (+80%), reputação 90");
    expect(t).toContain("Fotos do kit (aguardando desde 01/12)");
  });
  it("dias úteis pulam o fim de semana", () => {
    expect(diasUteis("2026-12-04", "2026-12-09")).toBe(3); // sex → qua: seg, ter, qua
    expect(diasUteis("2026-12-09", "2026-12-09")).toBe(0);
  });
});
