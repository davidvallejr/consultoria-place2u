import { describe, expect, it } from "vitest";
import type { EstadoContrato } from "./merovingio.ts";
import { comSituacao, decisoesDoDia, lerSaude, motivoDaCor, semReservado, type ClienteSaude, type Relacao, type Situacao } from "./saude.ts";

const base: EstadoContrato = {
  hoje: "2026-12-23", contrato: { tipo: "consultoria", inicio: "2026-08-01", fim: "2027-08-01", reunioes_por_mes: 2, reunioes_total: null },
  reunioes: { realizadas: ["2026-12-15"], faltas: [], marcadas: 0, proxima: null, sem_plano: 1 },
  licoes: { abertas: 0, atrasadas: 0, sem_prazo: 0, feitas_28: 0, feitas_p28: 0 }, equipe: { abertas: 0, atrasadas: 0, sem_prazo: 0 }, diagnosticos: [], plano_aprovado_em: null,
};
const calma: Relacao = { nota: null, reclamacoes: 0, insatisfeito: false };
const ler = (x: Partial<EstadoContrato> = {}, r: Partial<Relacao> = {}, desde = "2026-12-07") => lerSaude({ ...base, ...x }, { ...calma, ...r }, desde);
const enc = (realizadas: string[], x = {}) => ({ reunioes: { ...base.reunioes, realizadas, ...x } });

describe("saúde do cliente", () => {
  it("o que não foi medido não é risco", () => {
    expect(ler()).toMatchObject({ cor: "verde", relacao: null, motivos: [], falta_medir: ["Satisfação do cliente", "Diagnóstico da conta"] });
  });
  it("não afirma ausência antes de a agenda existir", () => {
    const s = ler(enc([]));
    expect(s.cor).toBe("amarelo"); expect(s.motivos[0]!.texto).toBe("Nenhum encontro na agenda desde 07/12 e nada marcado");
    expect(lerSaude({ ...base, ...enc([]) }, calma, "2026-12-07", "Leo").motivos[0]!.texto).toBe("Nenhum encontro com Leo na agenda desde 07/12 e nada marcado");
    expect(ler(enc([]), {}, "2026-11-01").cor).toBe("vermelho");
    expect(ler({ ...enc([]), contrato: { ...base.contrato, inicio: "2026-12-20" } }).cor).toBe("verde");
  });
  it("dias sem encontro: 21 acompanha, 30 é crítico, e encontro marcado resolve", () => {
    expect(ler(enc(["2026-12-02"])).cor).toBe("amarelo"); expect(ler(enc(["2026-11-23"])).cor).toBe("vermelho");
    expect(ler(enc(["2026-11-23"], { marcadas: 1, proxima: "2026-12-28" })).cor).toBe("verde");
  });
  it("vale a pior das duas: quem vende muito e reclama não fica em dia", () => {
    const diagnosticos = [{ canal: "ML", registrado_em: "2026-11-20", vendas: 100, nota: null }, { canal: "ML", registrado_em: "2026-12-20", vendas: 200, nota: null }];
    expect(ler({ diagnosticos }, { reclamacoes: 2 })).toMatchObject({ cor: "vermelho", contrato: "verde", relacao: "vermelho", resultado: true });
    expect(ler({ diagnosticos }, { nota: 5 })).toMatchObject({ cor: "verde", relacao: "verde", falta_medir: [] });
  });
  it("a nota do cliente não chega a quem não é da gestão", () => {
    const s = ler({}, { nota: 2 });
    expect(s.cor).toBe("vermelho"); expect(s.motivos[0]!.texto).toContain("nota 2");
    expect(JSON.stringify(semReservado(s))).not.toMatch(/nota \d|reservado/);
  });
  const sit = (x: Partial<Situacao> = {}): Situacao => ({ cor: "vermelho", motivo: "Ameaçou sair", proxima_acao: null, por_nome: "Ana", em: "2026-12-20T12:00:00Z", vale_ate: "2027-01-03", ...x });
  it("a marcação da equipe vale até o prazo e depois volta a leitura do sistema", () => {
    const s = comSituacao(ler(), sit(), "2026-12-23");
    expect(s).toMatchObject({ cor: "vermelho", calculada: "verde" }); expect(motivoDaCor(s)).toBe("Ameaçou sair");
    expect(comSituacao(ler(), sit({ vale_ate: "2026-12-23" }), "2026-12-23").cor).toBe("vermelho");
    expect(comSituacao(ler(), sit({ vale_ate: "2026-12-22" }), "2026-12-23")).toMatchObject({ cor: "verde", situacao: null });
  });
  it("quem reclama não vira Em dia nem por marcação; contrato parado pode ser explicado", () => {
    expect(comSituacao(ler({}, { reclamacoes: 2 }), sit({ cor: "verde" }), "2026-12-23").cor).toBe("amarelo");
    expect(comSituacao(ler(enc([])), sit({ cor: "verde", motivo: "Encontro remarcado por telefone" }), "2026-12-23").cor).toBe("verde");
  });
  it("decisões do dia: crítico sem ação primeiro; comparar consultores só para a gestão", () => {
    const c = (id: string, e: string, s: Situacao | null): ClienteSaude => ({ cliente_id: id, cliente: id, especialista_id: e, consultor: e, saude: comSituacao(ler(), s, "2026-12-23") });
    const cs = [c("A", "Bia", sit()), c("B", "Bia", sit({ proxima_acao: "Ligar" })), c("C", "Bia", null), c("D", "Leo", null), c("E", "Leo", null), c("F", "Leo", null)];
    const t = decisoesDoDia(cs, "2026-12-23", true);
    expect(t[0]).toBe("1 cliente crítico sem próxima ação definida: A."); expect(t.join()).toContain("Bia tem 67%"); expect(t.at(-1)).toContain("4 de 6 clientes sem nenhuma medida");
    expect(decisoesDoDia(cs, "2026-12-23", false).join()).not.toContain("Bia tem");
    expect(decisoesDoDia([], "2026-12-23", true)).toEqual([]);
  });
});
