import { describe, expect, it } from "vitest";
import { RH_PADRAO, calcularVA, calcularVT, csvDoLote, diasDisponiveis, diasPresenciais, diasUteis, itemVA, itemVT, itensAtrasados, itensDoProcesso, limiteEstagiarios, mensagemCandidato, pacoteDaFolha, periodosFerias, planejarRH, processoConcluido, proximaCompetencia, recessoEstagio, saldoFerias, somarMeses, tiposDoVinculo, totalDoLote, ultimoDia, validarFerias, type Ausencia, type PessoaBeneficio } from "./rh.ts";

const pb = (x: Partial<PessoaBeneficio>): PessoaBeneficio => ({ pessoa: "rh:a", nome: "Ana", vinculo: "clt", ativo: true, inicio_em: "2025-01-10", fim_em: null, vt_diaria_centavos: 1000, dias_presenciais_semana: 5, va_diaria_centavos: 3300, vr_centavos: 15000, salario_centavos: 200000, ...x });
const aus = (x: Partial<Ausencia>): Ausencia => ({ pessoa: "rh:a", tipo: "ferias", inicio: "2027-03-01", fim: "2027-03-10", status: "aprovado", ...x });

describe("datas", () => {
  it("dias úteis pulam fim de semana e feriado", () => {
    expect(diasUteis("2027-03-01", "2027-03-31")).toHaveLength(23);
    expect(diasUteis("2027-03-01", "2027-03-31", ["2027-03-26"])).toHaveLength(22);
    expect(diasUteis("2027-03-06", "2027-03-07")).toEqual([]);
  });
  it("mês seguinte, último dia e soma de meses no fim do mês", () => {
    expect(proximaCompetencia("2026-12-29")).toBe("2027-01-01");
    expect(ultimoDia("2027-02-01")).toBe("2027-02-28");
    expect(somarMeses("2027-01-31", 1)).toBe("2027-02-28");
  });
});

describe("lote do mês", () => {
  it("transporte: diária × dias; CLT desconta até 2,5% do salário; PJ e estagiário não", () => {
    const [clt, pj] = calcularVT("2027-03-01", [pb({}), pb({ pessoa: "pj:b", nome: "Bia", vinculo: "pj", salario_centavos: null })], []);
    expect(clt).toMatchObject({ dias: 23, valor_centavos: 23000, desconto_centavos: 5000 });
    expect(pj).toMatchObject({ dias: 23, valor_centavos: 23000, desconto_centavos: 0 });
    // desconto nunca passa do benefício
    expect(calcularVT("2027-03-01", [pb({ vt_diaria_centavos: 100 })], [])[0]!.desconto_centavos).toBe(2300);
  });
  it("transporte: escala presencial, férias aprovadas, admissão e saída no meio do mês", () => {
    expect(calcularVT("2027-03-01", [pb({ dias_presenciais_semana: 3 })], [])[0]!.dias).toBe(15); // 3 vezes × 5 semanas (23 ÷ 5)
    expect([[19, 5], [19, 2], [19, 3], [19, 1], [19, 0], [19, null]].map(([l, n]) => diasPresenciais(l!, n))).toEqual([19, 8, 12, 4, 0, 19]); // a conta de um mês de 19 dias úteis
    expect(calcularVT("2027-03-01", [pb({})], [aus({})])[0]!.dias).toBe(15); // 8 dias úteis de férias
    expect(calcularVT("2027-03-01", [pb({})], [aus({ status: "pedido" })])[0]!.dias).toBe(23); // pedido ainda não conta
    expect(diasDisponiveis("2027-03-01", pb({ inicio_em: "2027-03-15", fim_em: "2027-03-19" }), [])).toHaveLength(5);
    expect(calcularVT("2027-03-01", [pb({ inicio_em: "2027-04-01" }), pb({ ativo: false }), pb({ vt_diaria_centavos: null })], [])).toEqual([]);
    expect(calcularVT("2027-03-01", [pb({ salario_centavos: null })], [])[0]!.obs).toMatch(/sem salário/);
  });
  it("transporte: crédito de dias abate do mês e o desconto de CLT segue o que foi pago", () => {
    const c = (credito: number, x: Partial<PessoaBeneficio> = {}) => calcularVT("2027-03-01", [pb(x)], [], [], undefined, { "rh:a": credito })[0]!;
    expect(c(2)).toMatchObject({ dias: 23, credito_dias: 2, valor_centavos: 21000, desconto_centavos: 5000 });
    expect(c(20)).toMatchObject({ valor_centavos: 3000, desconto_centavos: 3000 }); // pagou menos que o teto: desconta só o pago
    expect(c(40)).toMatchObject({ credito_dias: 23, valor_centavos: 0, desconto_centavos: 0 }); // crédito nunca passa dos dias
    expect(itemVT(pb({}), 10, undefined, -3).credito_dias).toBe(0);
  });
  it("alimentação: só CLT, refeição em valor fixo e o resto em alimentação; avisa abaixo do mínimo", () => {
    const itens = calcularVA("2027-03-01", [pb({}), pb({ pessoa: "rh:e", vinculo: "estagio" }), pb({ pessoa: "pj:b", vinculo: "pj" })], []);
    expect(itens).toHaveLength(1);
    expect(itens[0]).toMatchObject({ dias: 23, valor_centavos: 75900, vr_centavos: 15000, va_centavos: 60900, obs: null });
    expect(itemVA(pb({ vr_centavos: 99999 }), 2)).toMatchObject({ valor_centavos: 6600, vr_centavos: 6600, va_centavos: 0 }); // refeição nunca passa do total
    expect(itemVA(pb({ vr_centavos: null }), 19)).toMatchObject({ valor_centavos: 62700, vr_centavos: 0, va_centavos: 62700 });
    expect(calcularVA("2027-03-01", [pb({ va_diaria_centavos: 3000 })], [])[0]!.obs).toMatch(/abaixo do mínimo/);
    expect(totalDoLote(itens)).toBe(75900);
  });
  it("planilha com ; e vírgula decimal", () => {
    const csv = csvDoLote("vt", [{ ...calcularVT("2027-03-01", [pb({ nome: "Ana; Lima" })], [])[0]!, pix: "ana@x.com" }]);
    expect(csv.split("\n")[1]).toBe('"Ana; Lima";CLT;23;0;10,00;230,00;50,00;ana@x.com');
  });
});

describe("férias", () => {
  it("períodos adquiridos, concessivo e saldo consumido do mais antigo", () => {
    expect(periodosFerias("2025-01-10", "2026-01-09", 0)).toEqual([]); // completa 12 meses em 09/01
    const ps = periodosFerias("2025-01-10", "2027-03-01", 40);
    expect(ps).toEqual([
      { n: 1, aquisitivo_inicio: "2025-01-10", aquisitivo_fim: "2026-01-09", concessivo_fim: "2027-01-09", saldo: 0 },
      { n: 2, aquisitivo_inicio: "2026-01-10", aquisitivo_fim: "2027-01-09", concessivo_fim: "2028-01-09", saldo: 20 },
    ]);
    expect(saldoFerias(ps)).toBe(20);
  });
  it("valida o pedido: saldo, mínimo de 5, até 3 períodos, um de 14, início e antecedência", () => {
    const v = (ini: string, fim: string, outros: { inicio: string; fim: string }[] = [], saldo = 30) => validarFerias({ inicio: ini, fim }, outros, saldo, "2027-01-04");
    expect(v("2027-03-01", "2027-03-30")).toEqual({ erros: [], avisos: [] });
    expect(v("2027-03-01", "2027-03-03").erros.join()).toMatch(/menos de 5/);
    expect(v("2027-03-01", "2027-03-30", [], 20).erros.join()).toMatch(/saldo é de 20/);
    expect(v("2027-03-01", "2027-03-10", [], 30).erros).toEqual([]); // 10 dias, sobram 20: ainda cabe um de 14
    expect(v("2027-06-01", "2027-06-10", [{ inicio: "2027-03-01", fim: "2027-03-10" }], 20).erros.join()).toMatch(/14 dias/); // 10 + 10 e só sobram 10
    expect(v("2027-06-01", "2027-06-05", [{ inicio: "2027-03-01", fim: "2027-03-14" }, { inicio: "2027-04-01", fim: "2027-04-05" }, { inicio: "2027-05-01", fim: "2027-05-05" }], 6).erros.join()).toMatch(/até 3 períodos/);
    expect(v("2027-03-05", "2027-03-20").avisos.join()).toMatch(/sexta ou sábado/);
    expect(v("2027-01-18", "2027-02-01").avisos.join()).toMatch(/30 dias de antecedência/);
    expect(v("2027-03-10", "2027-03-01").erros).toHaveLength(1);
  });
  it("recesso de estágio: 2,5 dias por mês completo", () => {
    expect(recessoEstagio("2026-07-01", "2026-12-31", 0)).toEqual({ direito: 15, saldo: 15 });
    expect(recessoEstagio("2026-07-01", "2027-06-30", 10)).toEqual({ direito: 30, saldo: 20 });
    expect(recessoEstagio("2026-07-01", "2026-07-20", 0)).toEqual({ direito: 0, saldo: 0 });
  });
  it("cada vínculo tem os seus tipos de ausência", () => {
    expect(tiposDoVinculo("pj")).toEqual(["recesso"]);
    expect(tiposDoVinculo("clt")).toContain("ferias"); expect(tiposDoVinculo("estagio")).not.toContain("ferias");
  });
});

describe("processos", () => {
  it("lista com prazo a partir da data-base, em ordem; atrasados e concluído", () => {
    const itens = itensDoProcesso("admissao_clt", "2027-03-15");
    expect(itens[0]).toMatchObject({ k: "docs", prazo: "2027-03-08" });
    expect(itensDoProcesso("admissao_estagio", "2027-03-22").find((i) => i.k === "ciee")!.prazo).toBe("2027-03-02"); // 20 dias antes
    expect(itensDoProcesso("folha", "2027-04-01").map((i) => i.k)).toEqual(["ponto", "espelho", "pacote", "enviar", "conferir", "corrigir", "liberar", "pagar", "holerites"]);
    expect(itens.find((i) => i.k === "contabilidade")!.prazo).toBe("2027-03-10");
    expect(itensAtrasados(itens, "2027-03-11").map((i) => i.k)).toEqual(["docs", "contabilidade"]);
    expect(processoConcluido(itens)).toBe(false);
    expect(processoConcluido(itens.map((i) => ({ ...i, feito_em: "2027-03-09", por: "x" })))).toBe(true);
  });
  it("mensagem do candidato usa o primeiro nome e a vaga", () => {
    expect(mensagemCandidato("video", "Caio Souza", "Analista")).toMatch(/^Olá, Caio!.*vaga de Analista.*1 minuto/);
    expect(mensagemCandidato("triagem", "Caio", "x")).toBe("");
  });
});

describe("o dia do RH", () => {
  const base = { pessoas: [], ausencias: [], lotes: [], processos: [] };
  it("gera os lotes do mês seguinte 5 dias antes do vencimento, uma vez", () => {
    expect(planejarRH("2027-03-20", RH_PADRAO, base).acoes).toEqual([]);
    // sem ninguém em CLT ou estágio não há folha para fechar
    expect(planejarRH("2027-03-24", RH_PADRAO, base).acoes).toEqual([{ tipo: "gerar_lote", lote: "va", competencia: "2027-04-01" }]);
    expect(planejarRH("2027-03-25", RH_PADRAO, base).acoes.map((a) => (a.tipo === "gerar_lote" ? a.lote : a.tipo))).toEqual(["vt", "va"]);
    expect(planejarRH("2027-03-25", RH_PADRAO, { ...base, lotes: [{ tipo: "vt", competencia: "2027-04-01" }, { tipo: "va", competencia: "2027-04-01" }] }).acoes).toEqual([]);
    // fevereiro: dia 30 vira dia 28
    expect(planejarRH("2027-02-23", RH_PADRAO, base).acoes.map((a) => (a.tipo === "gerar_lote" ? a.lote : a.tipo))).toEqual(["vt", "va"]);
  });
  it("férias a vencer, aviso de 30 dias e pagamento", () => {
    const clt = { id: "a", nome: "Ana", vinculo: "clt" as const, ativo: true, inicio_em: "2025-01-10", fim_em: null };
    expect(planejarRH("2026-10-20", RH_PADRAO, { ...base, pessoas: [clt] }).avisos.map((a) => a.chave)).toEqual(["ferias-vencendo90:a:1"]); // concessivo acaba em 09/01/2027
    expect(planejarRH("2026-10-20", RH_PADRAO, { ...base, pessoas: [clt], ausencias: [aus({ pessoa: "a", inicio: "2026-06-01", fim: "2026-06-30" })] }).avisos).toEqual([]);
    const f = aus({ id: "f1", pessoa: "a", inicio: "2026-11-23", fim: "2026-12-22" });
    expect(planejarRH("2026-10-20", RH_PADRAO, { ...base, pessoas: [clt], ausencias: [f] }).avisos.map((a) => a.chave)).toEqual(["ferias-aviso:f1"]);
    expect(planejarRH("2026-11-19", RH_PADRAO, { ...base, pessoas: [clt], ausencias: [f] }).avisos.map((a) => a.chave)).toEqual(["ferias-pagamento:f1"]);
  });
  it("estágio: termo vencendo com saldo de recesso, e limite de 2 anos", () => {
    const est = { id: "e", nome: "Edu", vinculo: "estagio" as const, ativo: true, inicio_em: "2026-07-01", fim_em: "2027-06-30" };
    // um empregado CLT ao lado, para o limite geral de estagiários não entrar na conta deste teste
    const clt = { id: "c", nome: "Cris", vinculo: "clt" as const, ativo: true, inicio_em: null, fim_em: null };
    const r = planejarRH("2027-06-01", RH_PADRAO, { ...base, pessoas: [est, clt] }).avisos;
    expect(r.map((a) => a.chave)).toEqual(["estagio30:e:2027-06-30"]); expect(r[0]!.texto).toMatch(/Recesso a conceder: 30/);
    expect(planejarRH("2027-03-01", RH_PADRAO, { ...base, pessoas: [est, clt] }).avisos).toEqual([]);
    expect(planejarRH("2027-03-01", RH_PADRAO, { ...base, pessoas: [{ ...est, fim_em: "2028-12-31" }, clt] }).avisos.map((a) => a.chave)).toEqual(["estagio-2anos:e:2028-12-31"]);
  });
  it("fechamento da folha abre 2 dias antes de o mês virar, uma vez, só se há gente", () => {
    const clt = { id: "a", nome: "Ana", vinculo: "clt" as const, ativo: true, inicio_em: "2026-12-01", fim_em: null };
    const folha = (hoje: string, folhas: string[] = []) => planejarRH(hoje, { ...RH_PADRAO, antecedencia_lote: 0 }, { ...base, pessoas: [clt], folhas, lotes: [{ tipo: "vt", competencia: "2027-04-01" }, { tipo: "va", competencia: "2027-04-01" }] }).acoes;
    expect(folha("2027-03-28")).toEqual([]);
    expect(folha("2027-03-29")).toEqual([{ tipo: "abrir_folha", competencia: "2027-04-01" }]);
    expect(folha("2027-03-31", ["2027-04-01"])).toEqual([]);
  });
  it("pacote da folha: só o que aconteceu no mês, por assunto", () => {
    const txt = pacoteDaFolha({ competencia: "2027-03-01",
      pessoas: [{ id: "a", nome: "Ana Lima", vinculo: "clt", cargo: "Assistente", inicio_em: "2027-03-08", fim_em: null, ativo: true }, { id: "b", nome: "Bia Reis", vinculo: "clt", cargo: null, inicio_em: "2025-01-10", fim_em: "2027-03-20", ativo: true }, { id: "c", nome: "Caio Sá", vinculo: "estagio", cargo: null, inicio_em: "2027-05-01", fim_em: null, ativo: true }],
      ausencias: [{ ...aus({ pessoa: "a", tipo: "atestado", inicio: "2027-03-15", fim: "2027-03-16" }), observacao: "consulta" }, aus({ pessoa: "b", tipo: "falta", inicio: "2027-03-02", fim: "2027-03-02" }), aus({ pessoa: "b", tipo: "falta", inicio: "2027-02-10", fim: "2027-02-10" }), aus({ pessoa: "a", tipo: "falta", inicio: "2027-03-22", fim: "2027-03-22", status: "pedido" })],
      descontos_vt: [{ pessoa: "a", desconto_centavos: 5000 }, { pessoa: "b", desconto_centavos: 0 }] });
    expect(txt).toContain("Movimentações de 03/2027");
    expect(txt).toContain("Pessoas no mês:\n- Ana Lima (CLT, Assistente)\n- Bia Reis (CLT)\n\n"); // Caio só começa em maio
    expect(txt).toContain("Admissões:\n- Ana Lima: início em 08/03/2027");
    expect(txt).toContain("Desligamentos:\n- Bia Reis: último dia em 20/03/2027");
    expect(txt).toContain("Faltas:\n- Bia Reis: 02/03/2027 (1 dia)\n\n"); // a de fevereiro e a não aprovada ficam fora
    expect(txt).toContain("Atestados:\n- Ana Lima: 15/03/2027 a 16/03/2027 (2 dias) — consulta");
    expect(txt).toContain("Férias:\n- nada no mês");
    expect(txt).toContain("Desconto de vale-transporte:\n- Ana Lima: R$");
  });
  it("limite geral de estagiários pelo número de empregados", () => {
    expect([0, 2, 5, 6, 10, 11, 25, 30].map(limiteEstagiarios)).toEqual([0, 1, 1, 2, 2, 5, 5, 6]);
    const p = (id: string, vinculo: "clt" | "estagio") => ({ id, nome: id, vinculo, ativo: true, inicio_em: null, fim_em: null });
    expect(planejarRH("2027-03-10", RH_PADRAO, { ...base, pessoas: [p("a", "clt"), p("b", "clt"), p("e1", "estagio"), p("e2", "estagio")] }).avisos.map((a) => a.chave)).toEqual(["estagio-limite:2027-03"]);
    expect(planejarRH("2027-03-10", RH_PADRAO, { ...base, pessoas: [p("a", "clt"), p("e1", "estagio")] }).avisos).toEqual([]);
  });
  it("item de processo atrasado avisa uma vez por item", () => {
    const itens = itensDoProcesso("admissao_clt", "2027-03-15");
    expect(planejarRH("2027-03-09", RH_PADRAO, { ...base, processos: [{ id: "p1", titulo: "Admissão CLT — Ana", itens }] }).avisos.map((a) => a.chave)).toEqual(["processo:p1:docs"]);
  });
});
