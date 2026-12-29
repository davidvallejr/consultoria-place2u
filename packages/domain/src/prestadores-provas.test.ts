import { describe, expect, it } from "vitest";
import { PROVAS_PADRAO, faltaNaEntrega, grauGeral, planejarProvas, sinaisDeRisco, travaDoPagamento, type FatosPrestador } from "./prestadores-provas.ts";

const fatos = (x: Partial<FatosPrestador> = {}): FatosPrestador => ({ status: "ativo", cnpj: "11444777000161", regime: "me_epp", pix_tipo: "cnpj", valor_mensal_centavos: 300000, vt_diaria_centavos: null, dias_presenciais_semana: null, meses_de_contrato: 8,
  contrato_aceito: true, notas_12m: 8, pagamentos_sem_nota_12m: 0, entregas_conferidas_12m: 8, autonomia: { outros_clientes: true, define_horario: true, meios_proprios: true, pode_substituir: true }, ferias_ou_falta_lancadas: 0, ...x });
const ks = (x: Partial<FatosPrestador>) => sinaisDeRisco(fatos(x)).map((s) => s.k);

describe("entrega", () => {
  it("pede descrição e evidência válida", () => {
    expect(faltaNaEntrega({ descricao: "Otimizei 40 anúncios do cliente Acme e entreguei o relatório.", evidencias: [{ tipo: "link", valor: "https://docs.exemplo.test/relatorio" }] }, PROVAS_PADRAO)).toEqual([]);
    expect(faltaNaEntrega({ descricao: "feito", evidencias: [] }, PROVAS_PADRAO)).toHaveLength(2);
    expect(faltaNaEntrega({ descricao: "Otimizei 40 anúncios do cliente Acme.", evidencias: [{ tipo: "link", valor: "javascript:alert(1)" }] }, PROVAS_PADRAO).join()).toMatch(/link inválido/);
  });
  it("a trava do pagamento só abre com entrega conferida no mesmo mês", () => {
    const e = (status: "enviada" | "conferida" | "ajuste", competencia = "2027-03-01") => ({ status, competencia });
    expect(travaDoPagamento({ exige_entrega: false }, "2027-03-01", [])).toBeNull();
    expect(travaDoPagamento({ exige_entrega: true }, "2027-03-01", [])).toMatch(/ainda não registrou/);
    expect(travaDoPagamento({ exige_entrega: true }, "2027-03-01", [e("enviada")])).toMatch(/não foi conferida/);
    expect(travaDoPagamento({ exige_entrega: true }, "2027-03-01", [e("ajuste")])).toMatch(/ajuste/);
    expect(travaDoPagamento({ exige_entrega: true }, "2027-03-01", [e("conferida", "2027-02-01")])).toMatch(/ainda não registrou/);
    expect(travaDoPagamento({ exige_entrega: true }, "2027-03-01", [e("ajuste"), e("conferida")])).toBeNull();
  });
});

describe("sinais de risco", () => {
  it("contrato redondo não acende nada", () => { expect(sinaisDeRisco(fatos())).toEqual([]); expect(grauGeral([])).toBe("ok"); });
  it("cada fato fora do contrato vira um sinal com o que fazer", () => {
    expect(ks({ cnpj: null })).toEqual(["sem_cnpj"]);
    expect(ks({ contrato_aceito: false })).toEqual(["sem_contrato"]);
    expect(ks({ pix_tipo: "cpf" })).toEqual(["pix_cpf"]);
    expect(ks({ pagamentos_sem_nota_12m: 2 })).toEqual(["pago_sem_nota"]);
    expect(ks({ notas_12m: 0, entregas_conferidas_12m: 0 })).toEqual(["sem_nota"]);
    expect(ks({ vt_diaria_centavos: 1200, dias_presenciais_semana: 3 })).toEqual(["auxilio_transporte"]);
    expect(ks({ ferias_ou_falta_lancadas: 1 })).toEqual(["ferias_falta"]);
    expect(ks({ entregas_conferidas_12m: 0 })).toEqual(["sem_entrega"]);
    expect(ks({ regime: "mei", valor_mensal_centavos: 700000 })).toEqual(["mei_limite"]);
    expect(sinaisDeRisco(fatos({ vt_diaria_centavos: 1200, dias_presenciais_semana: 3 }))[0]!.texto).toMatch(/3 dia\(s\) fixo/);
  });
  it("a declaração do próprio prestador conta: 'não' é sinal alto, sem resposta é médio", () => {
    expect(ks({ autonomia: null })).toEqual(["sem_declaracao"]); expect(grauGeral(sinaisDeRisco(fatos({ autonomia: null })))).toBe("medio");
    expect(ks({ autonomia: { outros_clientes: false, define_horario: false, meios_proprios: true, pode_substituir: true } })).toEqual(["declarou_outros_clientes", "declarou_define_horario"]);
    expect(grauGeral(sinaisDeRisco(fatos({ pix_tipo: "cpf" })))).toBe("alto");
  });
});

describe("lembretes das entregas", () => {
  const base = { sugestoes: [{ id: "s1", prestador_id: "a", competencia: "2027-03-01", prazo: "2027-03-10" }], entregas: [], nomes: { a: "Ana Lima" } };
  const cfg = { ...PROVAS_PADRAO, exige_entrega: true };
  it("lembra o prestador 3 dias antes do prazo da nota, só se a regra está ligada e não há entrega", () => {
    expect(planejarProvas("2027-03-07", cfg, base).map((x) => x.chave)).toEqual(["entrega-lembrete:s1"]);
    expect(planejarProvas("2027-03-06", cfg, base)).toEqual([]);
    expect(planejarProvas("2027-03-07", PROVAS_PADRAO, base)).toEqual([]);
    expect(planejarProvas("2027-03-07", cfg, { ...base, entregas: [{ id: "e1", prestador_id: "a", competencia: "2027-03-01", status: "enviada", enviada_em: "2027-03-07T10:00:00Z" }] })).toEqual([]);
  });
  it("entrega parada 2 dias avisa a gestão", () => {
    const r = planejarProvas("2027-03-09", cfg, { ...base, sugestoes: [], entregas: [{ id: "e1", prestador_id: "a", competencia: "2027-03-01", status: "enviada", enviada_em: "2027-03-07T10:00:00Z" }] });
    expect(r).toHaveLength(1); expect(r[0]).toMatchObject({ chave: "entrega-conferir:e1", para: "gestao" });
  });
});
