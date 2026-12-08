import { describe, expect, it } from "vitest";
import { frases, lerNaoVerbal, lerPeloObjetivo, notaFinal, objetivoDaReuniao, type NaoVerbal } from "./reuniao.ts";

describe("objetivo da reunião (sabido antes de começar)", () => {
  it("escolhido no evento vence; senão fechamento = venda; escalação/CS = sucesso; contrato define assessoria × consultoria", () => {
    expect(objetivoDaReuniao({ objetivo: "sucesso", evento_tipo: "fechamento" })).toBe("sucesso");
    expect(objetivoDaReuniao({ evento_tipo: "fechamento" })).toBe("venda");
    expect(objetivoDaReuniao({ evento_tipo: "escalacao", contrato_tipo: "consultoria" })).toBe("sucesso");
    expect(objetivoDaReuniao({ evento_tipo: "reuniao_cliente", titulo: "[Place2u] Alinhamento CS — Acme" })).toBe("sucesso");
    expect(objetivoDaReuniao({ evento_tipo: "reuniao_cliente", contrato_tipo: "assessoria" })).toBe("assessoria");
    expect(objetivoDaReuniao({ evento_tipo: "encontro_consultoria", contrato_tipo: "consultoria" })).toBe("consultoria");
    expect(objetivoDaReuniao({ objetivo: "invalido" })).toBe("consultoria");
  });
});

describe("pilares por objetivo", () => {
  it("assessoria: resultado com número e execução com prazo", () => {
    const l = lerPeloObjetivo("Consultor: As vendas subiram 18% na quinzena.\nConsultor: Eu subo os 12 anúncios até quinta e você aprova o preço até sexta.", "assessoria");
    expect(l.formula).toBe("Resultado + Execução");
    expect(l.pilares.map((p) => p.k)).toEqual(["resultado", "execucao"]);
    expect(l.pilares.every((p) => p.nota >= 45)).toBe(true);
  });
  it("consultoria sem aprendizagem aponta a aprendizagem como o pior pilar, com a dica", () => {
    const l = lerPeloObjetivo("Consultor: O faturamento foi de 40 mil. Desde a última reunião você fez a lição de casa?\nCliente: Fiz sim, ajustei os títulos.", "consultoria");
    expect(l.pior?.k).toBe("aprendizagem");
    expect(l.pior?.dica).toContain("com suas palavras");
  });
  it("sucesso do cliente: só a fala do consultor conta como apoio/acolhimento/entendimento/solução", () => {
    const so_cliente = lerPeloObjetivo("Cliente: Entendo, vamos fazer a solução até amanhã, deixa comigo.", "sucesso");
    expect(so_cliente.pilares.every((p) => p.nota === 15)).toBe(true);
    const bom = lerPeloObjetivo([
      "Consultor: Imagino o quanto isso te preocupa, faz todo sentido você estar chateado.",
      "Consultor: Deixa eu ver se entendi: a conta foi suspensa ontem, certo?",
      "Consultor: Pode contar com a gente, deixa comigo essa parte.",
      "Consultor: Vamos fazer o recurso hoje e eu te dou um retorno até amanhã às 18h.",
    ].join("\n"), "sucesso");
    expect(bom.formula).toBe("Apoio + Acolhimento + Entendimento + Solução");
    expect(bom.pilares.every((p) => p.nota >= 45)).toBe(true);
  });
  it("venda: gatilhos usados e os que faltam (sem sugerir escassez/urgência)", () => {
    const l = lerPeloObjetivo("Closer: Temos 40 lojas do seu nicho, uma delas dobrou em 3 meses. Imagina daqui a 60 dias com a conta no verde. Faz sentido?", "venda");
    expect(l.gatilhos!.usados).toEqual(expect.arrayContaining(["Prova social", "Antecipação", "Compromisso e coerência"]));
    expect(l.gatilhos!.faltando.map((g) => g.rotulo)).not.toContain("Escassez (se real)");
    expect(l.pilares.map((p) => p.k)).toEqual(["portas", "persuasao", "gatilhos", "percepcao"]);
  });
});

describe("percepção não verbal (pistas, nunca leitura de mente)", () => {
  const nv = (o: Partial<NaoVerbal> = {}): NaoVerbal => ({ janela_s: 120,
    consultor: { fala_pct: 70, maior_monologo_s: 120, energia: 0.5, energia_tendencia: 0, tom_variacao: 0.3 },
    cliente: { fala_pct: 15, maior_monologo_s: 10, energia: 0.4, energia_tendencia: -0.4, tom_variacao: 0.3 },
    rosto: { presente_pct: 90, sorriso_pct: 5, tensao_pct: 40, fora_pct: 10, acenos: 0, negacoes: 3, piscadas_min: 15, labios_pct: 0 }, ...o });
  it("venda com closer monologando e lead tenso: aponta, pergunta e derruba a nota", () => {
    const r = lerNaoVerbal(nv(), "venda");
    const t = r.percepcao.join(" | ");
    expect(t).toContain("O cliente falou só 18%");
    expect(t).toContain("120 s seguidos");
    expect(t).toContain("Testa franzida em 40%");
    expect(t).toMatch(/balanço\(s\) de cabeça/);
    expect(r.ajuste).toBe(-20);
    expect(r.percepcao.every((p) => !/est[aá] mentindo/i.test(p))).toBe(true);
  });
  it("concordância (sorriso/acenos) sobe e sugere avançar na venda", () => {
    const r = lerNaoVerbal(nv({ consultor: { fala_pct: 40, maior_monologo_s: 30, energia: 0.5, energia_tendencia: 0, tom_variacao: 0.3 }, cliente: { fala_pct: 45, maior_monologo_s: 30, energia: 0.5, energia_tendencia: 0.3, tom_variacao: 0.3 }, rosto: { presente_pct: 90, sorriso_pct: 35, tensao_pct: 5, fora_pct: 5, acenos: 5, negacoes: 0, piscadas_min: 15, labios_pct: 0 } }), "venda");
    expect(r.ajuste).toBeGreaterThan(0);
    expect(r.percepcao.join(" ")).toContain("faz sentido?");
  });
  it("sem medição não inventa percepção", () => {
    expect(lerNaoVerbal(null, "venda")).toEqual({ percepcao: [], ajuste: 0, nota: null });
  });
  it("nota final junta clima, pilares e não verbal", () => {
    const l = lerPeloObjetivo("Consultor: vendas subiram 10%. Entrego até sexta.", "assessoria", nv());
    expect(notaFinal(60, l)).toBeLessThan(notaFinal(60, lerPeloObjetivo("Consultor: vendas subiram 10%. Entrego até sexta.", "assessoria")));
  });
});

describe("frases com falante", () => {
  it("separa consultor e cliente", () => {
    expect(frases("Consultor: Oi, tudo bem? Vamos lá.\nCliente (Ana): Tudo ótimo.").map((f) => f.quem)).toEqual(["consultor", "consultor", "cliente"]);
  });
});
