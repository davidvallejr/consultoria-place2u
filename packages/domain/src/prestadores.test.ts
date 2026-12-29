import { describe, expect, it } from "vitest";
import {
  cnpjValido, conferirNota, cpfValido, dataBR, dpsFocus, formatarCNPJ, grupoDoCargo, lerXmlNFSe, pendenciasCadastro, prazoDaCompetencia, resumoDoMes,
  statusFiscalFocus, telefoneBR, valorDaSugestao,
} from "./prestadores.ts";

describe("grupo da estrutura a partir do cargo do Notion", () => {
  it.each([
    ["Consultor de E-commerce", "Operação", "consultor"],
    ["Analista de E-commerce", "Operação", "analista"],
    ["Analista de automação", "Operação", "tecnologia"],
    ["Estagiário", "Operação", "analista"],
    ["Atedimento", "Operação", "analista"],
    ["SDR", "Comercial", "comercial"],
    ["Supervisor vendas", "Comercial", "comercial"],
    ["Social mídia", "Marketing", "marketing"],
    ["Social Selling", "Marketing", "marketing"],
    ["Especialista em Marketing", "Marketing", "marketing"],
    ["Sucesso do Cliente", "Sucesso do Cliente", "cs"],
    ["Auxiliar Administrativo", "Financeiro", "financeiro"],
    ["Especialista em Supervisão de Projetos Operacionais", "Operação", "lideranca"],
    ["CEO", "Geral", "lideranca"],
    [null, "TI", "tecnologia"],
    [null, null, "analista"],
  ])("%s / %s → %s", (cargo, area, grupo) => expect(grupoDoCargo(cargo, area)).toBe(grupo));
});

describe("documentos", () => {
  it("CPF e CNPJ pelo dígito verificador", () => {
    expect(cpfValido("529.982.247-25")).toBe(true);
    expect(cpfValido("529.982.247-24")).toBe(false);
    expect(cpfValido("111.111.111-11")).toBe(false);
    expect(cnpjValido("34.243.829/0001-37")).toBe(true); // Place2u
    expect(cnpjValido("34.243.829/0001-38")).toBe(false);
    expect(cnpjValido("11.222..333/0001-81")).toBe(true); // ponto a mais (erro comum de digitação) não importa
  });
  it("formata e normaliza", () => {
    expect(formatarCNPJ("11222333000181")).toBe("11.222.333/0001-81");
    expect(telefoneBR("13 912345678")).toBe("13912345678");
    expect(telefoneBR("+55 (13) 98765-4321")).toBe("13987654321");
    expect(telefoneBR("13 90000-1111 / 13 - 90000-2222")).toBeNull(); // dois números: pede para escolher
    expect(dataBR("30/06//2000")).toBe("2000-06-30");
    expect(dataBR("31/02/2000")).toBeNull();
  });
  it("pendências do cadastro", () => {
    expect(pendenciasCadastro({ nome: "Ana", cnpj: "34.243.829/0001-37", email: "a@b.com", telefone: "13999999999", cep: "11700-030", logradouro: "Rua", numero: "1", bairro: "B", cidade: "PG", uf: "SP", data_nascimento: "2000-01-01", atividade: "Consultor", pix_chave: "x" })).toEqual(["CPF"]);
  });
});

describe("competência e sugestão", () => {
  it("prazo cai no dia pedido ou no último dia do mês", () => {
    expect(prazoDaCompetencia("2026-12-01", 5)).toBe("2026-12-05");
    expect(prazoDaCompetencia("2027-02-01", 31)).toBe("2027-02-28");
  });
  it("valor fixo + percentual", () => expect(valorDaSugestao(300000, 2.5, 1000000)).toBe(325000));
});

const XML = `<?xml version="1.0" encoding="UTF-8"?>
<NFSe xmlns="http://www.sped.fazenda.gov.br/nfse" versao="1.00">
 <infNFSe Id="NFS35412002211222333000181000000000000426120000000000">
  <xLocEmi>Praia Grande</xLocEmi><nNFSe>4</nNFSe><dhProc>2026-12-08T10:12:00-03:00</dhProc>
  <emit><CNPJ>11222333000181</CNPJ><xNome>11.222.333 MARIA EXEMPLO DA SILVA</xNome></emit>
  <valores><vBC>3310.00</vBC><vLiq>3310.00</vLiq></valores>
  <DPS versao="1.00"><infDPS Id="DPS1">
   <dhEmi>2026-12-08T10:10:00-03:00</dhEmi><dCompet>2026-12-08</dCompet>
   <prest><CNPJ>11222333000181</CNPJ></prest>
   <toma><CNPJ>34243829000137</CNPJ><xNome>PLACE2U GERENCIAMENTO DE VENDAS LTDA</xNome></toma>
   <serv><cServ><cTribNac>170101</cTribNac><xDescServ>Gestão de redes sociais — dezembro</xDescServ></cServ></serv>
   <valores><vServPrest><vServ>3310.00</vServ></vServPrest><trib><tribMun><tribISSQN>1</tribISSQN><tpRetISSQN>1</tpRetISSQN></tribMun></trib></valores>
  </infDPS></DPS>
 </infNFSe>
</NFSe>`;

describe("XML da NFS-e nacional", () => {
  it("lê chave, número, CNPJs, competência e valores", () => {
    const n = lerXmlNFSe(XML);
    expect(n).toMatchObject({ numero: "4", prestadorCnpj: "11222333000181", tomadorDoc: "34243829000137", competencia: "2026-12-01", valorBrutoCent: 331000, valorLiquidoCent: 331000, issRetido: false, descricao: "Gestão de redes sociais — dezembro" });
    expect(n.chave).toHaveLength(50);
  });
  it("recusa arquivo que não é NFS-e", () => expect(() => lerXmlNFSe("<nfeProc/>")).toThrow(/padrão nacional/));
  it("confere contra a sugestão", () => {
    const n = lerXmlNFSe(XML);
    expect(conferirNota(n, { prestadorCnpj: "11.222.333/0001-81", tomadorCnpj: "34.243.829/0001-37", valorCent: 331000, competencia: "2026-12-01" })).toEqual([]);
    const d = conferirNota(n, { prestadorCnpj: "11.222.333/0001-81", tomadorCnpj: "34.243.829/0001-37", valorCent: 300000, competencia: "2026-11-01" });
    expect(d.map((x) => x.campo)).toEqual(["valor", "competencia"]);
    // XML com líquido maior que o bruto (adulterado ou mal gerado) também diverge
    expect(conferirNota({ ...n, valorBrutoCent: 300000 }, { prestadorCnpj: "11222333000181", tomadorCnpj: "34243829000137" }).map((x) => x.campo)).toEqual(["valor"]);
  });
});

describe("emissão pelo gateway", () => {
  const base = {
    ref: "pj-1", emitidaEm: "2026-12-08T10:00:00-03:00", competencia: "2026-12-01",
    prestador: { cnpj: "11222333000181", codigoMunicipio: "3551009", simples: "mei" as const },
    tomador: { cnpj: "34243829000137", razaoSocial: "PLACE2U GERENCIAMENTO DE VENDAS LTDA", codigoMunicipio: "3541000", cep: "11700-030", logradouro: "Guanabara", numero: "97", bairro: "Boqueirão" },
    servico: { codigoTributacaoNacional: "170101", descricao: "Consultoria de marketplace", valorCent: 331000, codigoMunicipioPrestacao: "3541000" },
  };
  it("monta a DPS com valor em reais e MEI = 2", () => {
    expect(dpsFocus(base)).toMatchObject({ cnpj_prestador: "11222333000181", cnpj_tomador: "34243829000137", valor_servico: "3310.00", codigo_opcao_simples_nacional: 2, cep_tomador: "11700030", codigo_tributacao_nacional_iss: "170101" });
  });
  it("trava valor zero e código de tributação errado", () => {
    expect(() => dpsFocus({ ...base, servico: { ...base.servico, valorCent: 0 } })).toThrow(/maior que zero/);
    expect(() => dpsFocus({ ...base, servico: { ...base.servico, codigoTributacaoNacional: "17.01" } })).toThrow(/6 dígitos/);
  });
  it("status do gateway", () => {
    expect(statusFiscalFocus("autorizado")).toBe("autorizada");
    expect(statusFiscalFocus("processando_autorizacao")).toBe("processando");
    expect(statusFiscalFocus("erro_autorizacao")).toBe("rejeitada");
  });
});

it("resumo do mês: prestador sem nota conta uma vez; aprovar/pagar contam por nota", () => {
  expect(resumoDoMes(
    [{ prestadorId: "a", ativo: true, temNota: true }, { prestadorId: "b", ativo: true, temNota: true }, { prestadorId: "c", ativo: true, temNota: false }, { prestadorId: "d", ativo: false, temNota: false }],
    [{ aprovacao: "aprovada", pagamento: "pago", valorLiquidoCent: 100 }, { aprovacao: "pendente", pagamento: "pendente", valorLiquidoCent: 50 }, { aprovacao: "aprovada", pagamento: "pendente", valorLiquidoCent: 30 }],
  )).toEqual({ ativos: 3, comNota: 2, semNota: 1, paraAprovar: 1, paraPagar: 1, totalAprovadoCent: 130, totalPagoCent: 100 });
});

import { LEMBRETES_PADRAO, casarPessoa, planejarLembretes, valorMensalComCarteira } from "./prestadores.ts";

describe("ligação com o painel", () => {
  const pessoas = [
    { id: "e1", nome: "Ana Torres", email: "ana.torres@empresa.com.br" },
    { id: "e2", nome: "Ana Perini", email: "ana.perini@empresa.com.br" },
    { id: "e3", nome: "Pedro Lucas", email: "pedro.lucas@exemplo.com" },
    { id: "e4", nome: "Clara Aguiar", email: null },
  ];
  it("por e-mail primeiro, depois por primeiro + último nome sem ambiguidade", () => {
    expect(casarPessoa({ nome: "Pedro Lucas Ventura da Silva", email: "PEDRO.LUCAS@exemplo.com" }, pessoas)).toBe("e3");
    expect(casarPessoa({ nome: "Ana de Oliveira Torres", email: "outro@x.com" }, pessoas)).toBe("e1");
    expect(casarPessoa({ nome: "Clara Rosa De Aguiar Araujo" }, pessoas)).toBe("e4"); // "Aguiar" está no nome completo
    expect(casarPessoa({ nome: "Ana Souza" }, pessoas)).toBeNull();
  });
  it("valor mensal com carteira", () => expect(valorMensalComCarteira(200000, 15000, 8)).toBe(320000));
});

describe("régua de lembretes", () => {
  const base = {
    prestadores: [
      { id: "a", nome: "Ana Lima", status: "ativo", regime: "mei", inicio_em: "2026-01-01", ultima_nota_em: "2026-11-05" },
      { id: "b", nome: "Bruno Reis", status: "ativo", regime: "me_epp", inicio_em: "2026-10-01", ultima_nota_em: null },
      { id: "c", nome: "Caio Sá", status: "inativo", regime: "mei", inicio_em: "2025-01-01", ultima_nota_em: null },
    ],
    sugestoes: [{ id: "s1", prestador_id: "a", competencia: "2026-12-01", prazo: "2026-12-05", status: "enviada", valor_centavos: 331000 }],
    linkPortal: (id: string) => `https://painel/pj/${id}`,
  };
  it("2 dias antes do prazo lembra o prestador", () => {
    const l = planejarLembretes("2026-12-03", LEMBRETES_PADRAO, base);
    expect(l.filter((x) => x.chave === "prazo:s1")).toHaveLength(1);
    expect(l[0]!.texto).toMatch(/R\$\s3\.310,00/);
  });
  it("atraso avisa prestador e gestão; sem nota usa o maior marco; inativo fica fora", () => {
    const l = planejarLembretes("2026-12-08", LEMBRETES_PADRAO, base);
    expect(l.map((x) => x.chave).sort()).toEqual(["atraso3-gestao:s1", "atraso3:s1", "sem_nota30:2026-11-05", "sem_nota60:2026-10-01"].sort());
  });
  it("sem nota conta da entrada no sistema quando é mais recente que o início", () => {
    const l = planejarLembretes("2026-12-08", LEMBRETES_PADRAO, { ...base, sugestoes: [], prestadores: [{ ...base.prestadores[1]!, inicio_em: "2020-06-17", cadastrado_em: "2026-12-08T10:00:00Z" }] });
    expect(l).toEqual([]);
  });
  it("vigência: avisa a gestão no menor marco alcançado e quando o fim passou; sem fim ou inativo fica fora", () => {
    const cfg = { ...LEMBRETES_PADRAO, sem_nota: [] };
    const com = (fim_em: string | null, status = "ativo") => planejarLembretes("2026-12-08", cfg, { ...base, sugestoes: [], prestadores: [{ ...base.prestadores[1]!, status, fim_em }] }).map((x) => x.chave);
    expect(com("2027-02-01")).toEqual([]);                              // 55 dias: ainda longe
    expect(com("2027-01-07")).toEqual(["vigencia30:2027-01-07"]);       // 30 dias
    expect(com("2026-12-20")).toEqual(["vigencia30:2026-12-20"]);       // 12 dias: ainda o marco de 30
    expect(com("2026-12-15")).toEqual(["vigencia7:2026-12-15"]);        // 7 dias
    expect(com("2026-12-08")).toEqual(["vigencia7:2026-12-08"]);        // termina hoje
    expect(com("2026-12-01")).toEqual(["vigencia-vencida:2026-12-01"]); // passou e segue ativo
    expect(com(null)).toEqual([]);
    expect(com("2026-12-15", "inativo")).toEqual([]);
    expect(planejarLembretes("2026-12-08", { ...cfg, vigencia: [] }, { ...base, sugestoes: [], prestadores: [{ ...base.prestadores[1]!, fim_em: "2026-12-01" }] })).toEqual([]);
  });
  it("dia 1 lembra a DAS só de quem é MEI", () => {
    const l = planejarLembretes("2027-01-01", { ...LEMBRETES_PADRAO, sem_nota: [] }, base);
    expect(l.filter((x) => x.chave.startsWith("das:")).map((x) => x.prestadorId)).toEqual(["a"]);
  });
});
