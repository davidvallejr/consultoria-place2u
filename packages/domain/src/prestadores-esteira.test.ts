import { describe, expect, it } from "vitest";
import { ESTEIRA_PADRAO, ROTINAS_PADRAO, camposDoDocumento, cpfConfere, documentoHtml, etapasIntegracao, fimDaVigencia, pedeAditivo, planejarEsteira, preencherModelo, proximaEtapa, rotinasDeHoje, type DadosDocumento, type DocumentoEsteira, type PrestadorEsteira } from "./prestadores-esteira.ts";

const dados: DadosDocumento = {
  empresa: { razao_social: "EMPRESA LTDA", cnpj: "11222333000181", logradouro: "Rua A", numero: "10", bairro: "Centro", cidade: "Praia Grande", uf: "SP", cep: "11700030" },
  prestador: { nome: "Ana Lima", cpf: "529.982.247-25", razao_social: "ANA LIMA ME", cnpj: "11444777000161", logradouro: "Rua B", numero: "5", bairro: "Boqueirão", cidade: "Santos", uf: "SP", cep: "11045000",
    cargo: "Analista de Marketplaces", descricao_servico: "gestão de anúncios", valor_mensal_centavos: 250000, valor_por_cliente_centavos: null, pix_chave: "11444777000161", inicio_em: "2027-01-10", fim_em: "2028-01-09" },
  dia_nota: 10, dia_pagamento: 20, hoje: "2027-01-05",
};

describe("modelo de documento", () => {
  it("preenche o contrato padrão sem faltar nada e sem sobrar chave", () => {
    const r = preencherModelo(ESTEIRA_PADRAO.modelos.contrato, camposDoDocumento(dados));
    expect(r.faltam).toEqual([]); expect(r.desconhecidos).toEqual([]);
    expect(r.texto).not.toMatch(/\{\{/);
    expect(r.texto).toMatch(/R\$\s2\.500,00 por mês\./); // sem parte variável, a frase fecha limpa
    expect(r.texto).toContain("de 10/01/2027 a 09/01/2028");
    expect(r.texto).toContain("CPF 529.982.247-25");
  });
  it("parte variável entra quando existe", () => {
    const r = preencherModelo(ESTEIRA_PADRAO.modelos.contrato, camposDoDocumento({ ...dados, prestador: { ...dados.prestador, valor_por_cliente_centavos: 15000 } }));
    expect(r.texto).toMatch(/por mês, mais R\$\s150,00 por cliente ativo/);
  });
  it("diz o que falta no cadastro e aponta campo que não existe", () => {
    const r = preencherModelo("{{prestador_cnpj}} {{valor_mensal}} {{motivo_saida}} {{salario}}", camposDoDocumento({ ...dados, prestador: { nome: "Ana" } }));
    expect(r.faltam).toEqual(["CNPJ", "valor mensal"]); // motivo de saída é opcional
    expect(r.desconhecidos).toEqual(["salario"]);
  });
  it("distrato e aditivo padrão também fecham", () => {
    for (const m of [ESTEIRA_PADRAO.modelos.distrato, ESTEIRA_PADRAO.modelos.aditivo]) expect(preencherModelo(m, camposDoDocumento(dados))).toMatchObject({ faltam: [], desconhecidos: [] });
  });
  it("o HTML escapa o que vier do cadastro", () => {
    expect(documentoHtml("T", "a <script>x</script>\n\nb")).toBe("<article><h1>T</h1><p>a &lt;script&gt;x&lt;/script&gt;</p><p>b</p></article>");
  });
});

describe("datas e aceite", () => {
  it("vigência: N meses menos um dia; dia que não existe cai no fim do mês", () => {
    expect(fimDaVigencia("2027-01-10", 12)).toBe("2028-01-09");
    expect(fimDaVigencia("2027-01-01", 12)).toBe("2027-12-31");
    expect(fimDaVigencia("2027-08-31", 6)).toBe("2028-02-28"); // 31/02 → 29/02/2028 (bissexto), menos um dia
  });
  it("CPF do aceite tem que bater com o cadastro", () => {
    expect(cpfConfere("52998224725", "529.982.247-25")).toBe(true);
    expect(cpfConfere("52998224726", "529.982.247-25")).toBe(false);
    expect(cpfConfere("", null)).toBe(false);
  });
});

describe("integração", () => {
  it("anda na ordem e para na primeira etapa aberta", () => {
    const e = { cadastro_completo: true, aprovado: true, contrato: "pendente" as const, no_painel: false, trilha: "sem" as const, primeira_nota: false };
    expect(proximaEtapa(etapasIntegracao(e))?.k).toBe("contrato");
    expect(proximaEtapa(etapasIntegracao({ ...e, contrato: "aceito", no_painel: true, trilha: "em_dia" }))?.k).toBe("trilha");
    expect(proximaEtapa(etapasIntegracao({ ...e, contrato: "aceito", no_painel: true, trilha: "concluido", primeira_nota: true }))).toBeNull();
  });
});

describe("esteira do dia", () => {
  const p = (x: Partial<PrestadorEsteira> = {}): PrestadorEsteira => ({ id: "a", nome: "Ana", status: "ativo", entrou_em: "2027-01-04T10:00:00Z", inicio_em: "2027-01-10", fim_em: "2028-01-09", encerramento_feitos: [], encerrando: false, ...x });
  const d = (x: Partial<DocumentoEsteira> = {}): DocumentoEsteira => ({ id: "d1", prestador_id: "a", tipo: "contrato", status: "pendente", criado_em: "2027-01-05T12:00:00Z", aceito_em: null, ...x });
  const cfg = { ...ESTEIRA_PADRAO, ligada: true, desde: "2027-01-01" };
  it("desligada não faz nada", () => expect(planejarEsteira("2027-01-05", ESTEIRA_PADRAO, [p()], [])).toEqual([]));
  it("ativo sem contrato gera contrato; pendente e inativo ficam fora; cancelado não conta", () => {
    expect(planejarEsteira("2027-01-05", cfg, [p(), p({ id: "b", status: "pendente" }), p({ id: "c", status: "inativo" })], [])).toEqual([{ tipo: "gerar", prestadorId: "a", documento: "contrato" }]);
    expect(planejarEsteira("2027-01-05", cfg, [p()], [d({ status: "cancelado" })])).toHaveLength(1);
    expect(planejarEsteira("2027-01-05", cfg, [p()], [d({ status: "aceito" })])).toEqual([]);
  });
  it("quem já estava na base antes de ligar não recebe contrato sozinho", () => {
    expect(planejarEsteira("2027-01-05", cfg, [p({ entrou_em: "2026-11-20T10:00:00Z" })], [])).toEqual([]);
    expect(planejarEsteira("2027-01-05", { ...cfg, desde: null }, [p()], [])).toEqual([]);
  });
  it("cobra no 2º e no 5º dia; no último avisa a gestão", () => {
    expect(planejarEsteira("2027-01-06", cfg, [p()], [d()])).toEqual([]);
    expect(planejarEsteira("2027-01-07", cfg, [p()], [d()])).toEqual([{ tipo: "cobrar", prestadorId: "a", documentoId: "d1", dias: 2, avisarGestao: false }]);
    expect(planejarEsteira("2027-01-10", cfg, [p()], [d()])).toEqual([{ tipo: "cobrar", prestadorId: "a", documentoId: "d1", dias: 5, avisarGestao: true }]);
  });
  it("renova sozinho quando o fim passou, há contrato aceito e ninguém pediu o encerramento", () => {
    const aceito = d({ status: "aceito" });
    expect(planejarEsteira("2028-01-09", cfg, [p()], [aceito])).toEqual([]); // último dia ainda vale
    expect(planejarEsteira("2028-01-10", cfg, [p()], [aceito])).toEqual([{ tipo: "renovar", prestadorId: "a", fim: "2029-01-09" }]);
    expect(planejarEsteira("2030-03-01", cfg, [p()], [aceito])).toEqual([{ tipo: "renovar", prestadorId: "a", fim: "2031-01-09" }]); // parado há 2 anos: cobre hoje
    expect(planejarEsteira("2028-01-10", cfg, [p()], [d()])).toEqual([]); // contrato só pendente: não renova
    expect(planejarEsteira("2028-01-10", { ...cfg, renovacao_automatica: false }, [p()], [aceito])).toEqual([]);
    expect(planejarEsteira("2028-01-10", cfg, [p({ encerrando: true })], [aceito]).some((a) => a.tipo === "renovar")).toBe(false);
  });
  it("só valor, função e escopo pedem aditivo", () => {
    expect(pedeAditivo(["telefone", "pix_chave"])).toBe(false); expect(pedeAditivo(["telefone", "valor_mensal_centavos"])).toBe(true); expect(pedeAditivo(["descricao_servico"])).toBe(true);
  });
  it("encerramento: gera o distrato; só inativa com aceite, lista completa e fim alcançado", () => {
    const contrato = d({ status: "aceito" }), sai = p({ encerrando: true, fim_em: "2027-06-30" });
    expect(planejarEsteira("2027-06-20", cfg, [sai], [contrato])).toEqual([{ tipo: "gerar", prestadorId: "a", documento: "distrato" }]);
    const distrato = d({ id: "d2", tipo: "distrato", status: "aceito", criado_em: "2027-06-20T12:00:00Z" });
    expect(planejarEsteira("2027-07-01", cfg, [sai], [contrato, distrato])).toEqual([]); // lista incompleta
    const pronto = { ...sai, encerramento_feitos: [...cfg.encerramento] };
    expect(planejarEsteira("2027-06-29", cfg, [pronto], [contrato, distrato])).toEqual([]); // fim ainda não chegou
    expect(planejarEsteira("2027-06-30", cfg, [pronto], [contrato, distrato])).toEqual([{ tipo: "inativar", prestadorId: "a" }]);
    // quem está saindo sem nunca ter tido contrato no sistema não recebe contrato novo
    expect(planejarEsteira("2027-06-20", cfg, [{ ...sai, entrou_em: "2026-01-01T00:00:00Z" }], [])).toEqual([{ tipo: "gerar", prestadorId: "a", documento: "distrato" }]);
  });
});

describe("calendário de obrigações", () => {
  it("avisa antes e no dia, uma chave por mês", () => {
    // 01/03/2027 é segunda: entra também a conferência semanal do ponto
    expect(rotinasDeHoje("2027-03-01", ROTINAS_PADRAO).map((x) => x.chave)).toEqual(["rotina:ponto_espelho:2027-03:antes", "rotina:ponto_semanal:2027-03-01"]);
    expect(rotinasDeHoje("2027-03-03", ROTINAS_PADRAO).map((x) => x.chave)).toEqual(["rotina:ponto_espelho:2027-03:dia", "rotina:folha_pagamento:2027-03:antes"]);
    expect(rotinasDeHoje("2027-03-16", ROTINAS_PADRAO)).toEqual([]);
  });
  it("dia que não existe no mês cai no último dia", () => {
    const fev = rotinasDeHoje("2027-02-28", ROTINAS_PADRAO).map((x) => x.chave);
    expect(fev).toEqual(expect.arrayContaining(["rotina:va_vr:2027-02:dia", "rotina:vt:2027-02:dia", "rotina:seguro:2027-02:dia"]));
  });
});
