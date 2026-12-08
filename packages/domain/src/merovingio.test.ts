import { describe, expect, it } from "vitest";
import { lerContrato, padroesDaCarteira, type EstadoContrato } from "./merovingio.ts";

const HOJE = "2026-12-08";
/** contrato saudável: encontro a cada 15 dias, próximo marcado, tudo em dia, diagnóstico recente estável */
const base = (o: Partial<{ [K in keyof EstadoContrato]: Partial<EstadoContrato[K]> }> = {}): EstadoContrato => ({
  hoje: HOJE,
  contrato: { tipo: "consultoria", inicio: "2026-09-01", fim: "2027-02-28", reunioes_por_mes: 2, reunioes_total: null, ...o.contrato },
  reunioes: { realizadas: ["2026-10-20", "2026-11-03", "2026-11-17", "2026-12-01"], faltas: [], marcadas: 1, proxima: "2026-12-15", sem_plano: 0, ...o.reunioes },
  licoes: { abertas: 2, atrasadas: 0, sem_prazo: 0, feitas_28: 3, feitas_p28: 3, ...o.licoes },
  equipe: { abertas: 2, atrasadas: 0, sem_prazo: 0, ...o.equipe },
  diagnosticos: (o.diagnosticos as EstadoContrato["diagnosticos"]) ?? [
    { canal: "ML", registrado_em: "2026-11-03", vendas: 10000, nota: 7 },
    { canal: "ML", registrado_em: "2026-12-01", vendas: 10300, nota: 7 },
  ],
  plano_aprovado_em: "2026-12-01",
});

describe("arquétipos (primeiro que casa vence)", () => {
  it("saudável → consolidar, sem jogada inventada", () => {
    const l = lerContrato(base());
    expect(l.arquetipo.k).toBe("consolidar");
    expect(l.caminho.jogadas).toEqual([]);
    expect(l.renovacao_no_relogio).toBeNull();
  });
  it("sem encontro há 21+ dias e nada marcado → reconectar, e a jogada 1 é marcar", () => {
    const l = lerContrato(base({ reunioes: { realizadas: ["2026-11-10"], marcadas: 0, proxima: null } }));
    expect(l.arquetipo.k).toBe("reconectar");
    expect(l.arquetipo.tese).toContain("28 dias sem encontro");
    expect(l.caminho.jogadas[0].acao).toBe("marcar_reuniao");
  });
  it("contrato novo sem nenhum encontro → reconectar só depois de 7 dias", () => {
    expect(lerContrato(base({ contrato: { inicio: "2026-12-05" }, reunioes: { realizadas: [], marcadas: 0, proxima: null } })).arquetipo.k).not.toBe("reconectar");
    expect(lerContrato(base({ contrato: { inicio: "2026-11-20" }, reunioes: { realizadas: [], marcadas: 0, proxima: null } })).arquetipo.k).toBe("reconectar");
  });
  it("lições atrasadas → cobrar o cliente", () => {
    const l = lerContrato(base({ licoes: { abertas: 4, atrasadas: 2 } }));
    expect(l.arquetipo.k).toBe("cobrar_cliente");
    expect(l.caminho.jogadas.map((j) => j.acao)).toContain("cobrar_licoes");
  });
  it("tarefas da equipe atrasadas → destravar a equipe", () => {
    expect(lerContrato(base({ equipe: { abertas: 6, atrasadas: 3 } })).arquetipo.k).toBe("destravar");
  });
  it("vendas caindo 15%+ → recuperar a conta, com hipótese (nunca causa comprovada)", () => {
    const l = lerContrato(base({ diagnosticos: [{ canal: "ML", registrado_em: "2026-11-03", vendas: 10000, nota: 7 }, { canal: "ML", registrado_em: "2026-12-01", vendas: 8000, nota: 7 }] as never }));
    expect(l.arquetipo.k).toBe("recuperar");
    expect(l.arquetipo.tese).toContain("ML (vendas -20%)");
    expect(l.cadeia_causal.some((x) => x.tipo === "hipotese" && /nunca comprovada/.test(x.elo))).toBe(true);
  });
  it("nota caindo 2+ pontos (escala 0–10) → recuperar", () => {
    const l = lerContrato(base({ diagnosticos: [{ canal: "ML", registrado_em: "2026-11-03", vendas: 100, nota: 8 }, { canal: "ML", registrado_em: "2026-12-01", vendas: 100, nota: 6 }] as never }));
    expect(l.arquetipo.k).toBe("recuperar");
    expect(l.arquetipo.tese).toContain("nota -2");
  });
  it("sem diagnóstico recente → estruturar", () => {
    expect(lerContrato(base({ diagnosticos: [{ canal: "ML", registrado_em: "2026-10-01", vendas: 1, nota: 1 }] as never })).arquetipo.k).toBe("estruturar");
  });
  it("vendas subindo e base em dia → acelerar", () => {
    const l = lerContrato(base({ diagnosticos: [{ canal: "SHO", registrado_em: "2026-11-03", vendas: 5000, nota: 6 }, { canal: "SHO", registrado_em: "2026-12-01", vendas: 6000, nota: 6 }] as never }));
    expect(l.arquetipo.k).toBe("acelerar");
    expect(l.caminho.jogadas[0].acao).toBe("escalar");
  });
});

describe("caminho: até 3 jogadas pela escada", () => {
  it("ordena encontro → renovação → cliente → equipe → medição → plano e deixa o resto para depois", () => {
    const l = lerContrato(base({
      contrato: { fim: "2026-12-20" },
      reunioes: { realizadas: ["2026-11-01"], marcadas: 0, proxima: null, sem_plano: 1 },
      licoes: { abertas: 3, atrasadas: 2 }, equipe: { abertas: 3, atrasadas: 1 },
      diagnosticos: [] as never,
    }));
    expect(l.caminho.jogadas.map((j) => j.estagio)).toEqual(["encontro", "renovacao", "cliente"]);
    expect(l.caminho.depois.map((j) => j.estagio)).toEqual(["equipe", "medicao", "plano"]);
    expect(l.renovacao_no_relogio).toContain("vence em 12 dia(s)");
  });
});

describe("crítica", () => {
  it("aponta viés de medição: lições sem prazo tornam o atraso invisível", () => {
    const l = lerContrato(base({ licoes: { abertas: 5, atrasadas: 0, sem_prazo: 5 } }));
    expect(l.critica.sinais_mistos.join(" ")).toContain("100% das lições de casa sem prazo");
  });
  it("um único diagnóstico não faz tendência", () => {
    const l = lerContrato(base({ diagnosticos: [{ canal: "AMZ", registrado_em: "2026-12-01", vendas: 1, nota: 1 }] as never }));
    expect(l.critica.sinais_mistos.join(" ")).toContain("AMZ com um único diagnóstico");
  });
  it("sinal misto entre canais", () => {
    const l = lerContrato(base({ diagnosticos: [
      { canal: "ML", registrado_em: "2026-11-01", vendas: 100, nota: 7 }, { canal: "ML", registrado_em: "2026-12-01", vendas: 80, nota: 7 },
      { canal: "SHO", registrado_em: "2026-11-01", vendas: 100, nota: 7 }, { canal: "SHO", registrado_em: "2026-12-01", vendas: 130, nota: 7 },
    ] as never }));
    expect(l.critica.sinais_mistos[0]).toContain("SHO sobe enquanto ML cai");
  });
  it("todo falsificador existe e a cadeia rotula fatos", () => {
    const l = lerContrato(base({ licoes: { abertas: 4, atrasadas: 3 } }));
    expect(l.falsificador.length).toBeGreaterThan(20);
    expect(l.critica.pct_fato).toBeGreaterThan(0);
  });
});

describe("Oráculo", () => {
  it("prevê o uso da cota em faixa, com premissa, e não inventa chance", () => {
    const o = lerContrato(base()).oraculo;
    expect(o.direito).toBe(12); // 2/mês × 6 meses
    expect(o.feitas).toBe(4);
    expect(o.ritmo_mes).toBe(2); // 4 encontros nos últimos 60 dias (desde 09/10)
    expect(o.previsao!.min).toBe(5);
    expect(o.previsao!.central).toBeGreaterThanOrEqual(o.previsao!.min);
    expect(o.previsao!.max).toBeGreaterThanOrEqual(o.previsao!.central);
    expect(o.previsao!.max).toBeLessThanOrEqual(12);
    expect(o.chance).toBeNull();
    expect(o.premissa).toContain("Faixa");
  });
  it("cota sobrando vira alerta de renovação (como hipótese)", () => {
    const o = lerContrato(base({ reunioes: { realizadas: ["2026-09-10"], marcadas: 0, proxima: null } })).oraculo;
    expect(o.leitura).toContain("sobram");
    expect(o.leitura).toContain("(hipótese)");
  });
  it("contrato com total fixo de reuniões usa o total", () => {
    expect(lerContrato(base({ contrato: { reunioes_total: 8 } })).oraculo.direito).toBe(8);
  });
});

describe("padrões da carteira", () => {
  it("mesmo sinal em 35%+ dos contratos = processo", () => {
    const ls = [
      lerContrato(base({ reunioes: { marcadas: 0, proxima: null } })),
      lerContrato(base({ reunioes: { marcadas: 0, proxima: null } })),
      lerContrato(base()), lerContrato(base()),
    ];
    const p = padroesDaCarteira(ls);
    expect(p.contratos).toBe(4);
    expect(p.sistemicos.map((s) => s.sinal)).toContain("sem_proximo_encontro");
    expect(p.sistemicos.find((s) => s.sinal === "sem_proximo_encontro")!.pct).toBe(50);
    expect(p.leitura).toContain("causa de processo");
  });
  it("com menos de 3 contratos não fala de padrão", () => {
    const p = padroesDaCarteira([lerContrato(base({ reunioes: { marcadas: 0, proxima: null } }))]);
    expect(p.sistemicos).toEqual([]);
    expect(p.leitura).toContain("ainda não dá para falar de padrão");
  });
});
