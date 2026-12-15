import { describe, expect, it } from "vitest";
import * as O from "./onboarding.ts";

const respostas: O.Respostas = { avatar: "aurora", base: "loja", momento: "zero", canais: ["ML"], modelo: "revenda", estrutura: "sozinho", estilo: "passo", uf: "SP", nicho: "Casa" };

describe("onboarding do cliente", () => {
  it("o padrão sobrevive à leitura e começa pelo avatar", () => {
    expect(O.lerPassos(O.PADRAO)).toEqual(O.PADRAO);
    expect(O.lerPassos(null)).toEqual(O.PADRAO);
    expect(O.PADRAO[0]!.tipo).toBe("avatar");
  });
  it("as perguntas que montam a trilha não somem nem desligam", () => {
    const l = O.lerPassos([{ id: "oi", tipo: "informacao", titulo: "Oi" }, { id: "momento", tipo: "momento", titulo: "Momento?", ativo: false }]);
    for (const t of O.PERFIL) expect(l.filter((p) => p.tipo === t && p.ativo)).toHaveLength(1);
    expect(l[0]!.tipo).toBe("avatar");
    expect(l.find((p) => p.tipo === "momento")!.titulo).toBe("Momento?");
  });
  it("só aceita endereço https", () => {
    expect(O.endereco("javascript:alert(1)")).toBeNull();
    expect(O.endereco("http://x.com")).toBeNull();
    expect(O.endereco("https://youtu.be/abc")).toBe("https://youtu.be/abc");
  });
  it("pergunta de conferência: a certa acompanha quando uma opção vazia sai", () => {
    const p = (conferir: unknown) => O.lerPassos([{ id: "x", tipo: "informacao", titulo: "X", conferir }]).find((y) => y.id === "x")!.conferir;
    expect(p({ pergunta: "P", opcoes: ["", "a", "b"], certa: 2, porque: "" })).toEqual({ pergunta: "P", opcoes: ["a", "b"], certa: 1, porque: "" });
    expect(p({ pergunta: "P", opcoes: ["", "a", "b"], certa: 0 })).toBeNull();
    expect(p({ pergunta: "", opcoes: ["a", "b"], certa: 0 })).toBeNull();
  });
  it("cada contrato vê a explicação dele; quem já teve encontro só responde as perguntas", () => {
    const ids = (ja: boolean, t: "consultoria" | "assessoria") => O.passosDaEntrada(O.PADRAO, ja, t).map((p) => p.id);
    expect(ids(false, "consultoria")).toContain("consultoria");
    expect(ids(false, "consultoria")).not.toContain("assessoria");
    expect(ids(false, "consultoria")).toEqual(expect.arrayContaining(["jornada", "responsabilidade"]));
    expect(O.PADRAO.find((p) => p.id === "responsabilidade")!.itens.length % 2).toBe(0); // a tela 40/60 divide ao meio
    expect(ids(false, "assessoria")).toContain("assessoria");
    expect(ids(false, "consultoria")).not.toContain("preparo");
    expect(ids(true, "consultoria")).toEqual([...O.PERFIL]);
  });
  it("confere as respostas", () => {
    for (const t of O.PERFIL) expect(O.respondida(t, respostas)).toBe(true);
    expect(O.lerResposta("canais", { canais: ["XX"] })).toBeNull();
    expect(O.lerResposta("momento", { momento: "toString" })).toBeNull();
    expect(O.lerResposta("negocio", { uf: "SP", nicho: "" })).toBeNull();
    expect(O.lerObjetivo({ objetivo: "curto" })).toBeNull();
    expect(O.lerObjetivo({ objetivo: " vender todo dia " })).toBe("vender todo dia");
  });
  it("as etapas abrem na ordem", () => {
    const e = { aplica: true, concluida: true, encontros: 0, liberado: false };
    expect(O.etapaDe({ ...e, concluida: false, encontros: 5, liberado: true })).toBe("perfil");
    expect(O.etapaDe(e)).toBe("encontro");
    expect(O.etapaDe({ ...e, encontros: 1 })).toBe("livre");
    expect(O.etapaDe({ ...e, liberado: true })).toBe("livre");
    expect(O.etapaDe({ ...e, aplica: false, concluida: false })).toBe("livre");
  });
  it("o painel do CS separa quem parou de quem concluiu", () => {
    const b = { etapa: "perfil" as O.Etapa, feitos: 0, horas_parado: 2, tem_contrato: true, agenda_aberta: true, proximo: null as string | null, encontros: 0 };
    expect(O.situacaoCS(b)).toBe("nao_comecou");
    expect(O.situacaoCS({ ...b, feitos: 3 })).toBe("andando");
    expect(O.situacaoCS({ ...b, feitos: 3, horas_parado: 30 })).toBe("parado");
    expect(O.situacaoCS({ ...b, etapa: "encontro" })).toBe("agendar");
    expect(O.situacaoCS({ ...b, etapa: "encontro", agenda_aberta: false })).toBe("liberar");
    expect(O.situacaoCS({ ...b, etapa: "encontro", tem_contrato: false })).toBe("sem_contrato");
    expect(O.situacaoCS({ ...b, etapa: "encontro", proximo: "2026-12-20" })).toBe("marcado");
    expect(O.situacaoCS({ ...b, etapa: "livre", encontros: 1 })).toBe("pronto");
  });
  it("apresenta gente de verdade; cargo vazio some e consultor a definir espera", () => {
    const eq: O.PessoaBase[] = [{ id: "1", nome: "Ana Maria Souza", cargo: "Financeiro", foto_url: null, apresentacao: null }];
    const r = O.resolverPessoas(O.PADRAO.find((p) => p.tipo === "equipe")!.pessoas, eq, null);
    expect(r.map((x) => x.papel)).toEqual(["Seu consultor", "Financeiro"]);
    expect(r[0]!.pessoas).toEqual([]);
    expect(r[1]!.pessoas[0]!.nome).toBe("Ana Souza");
  });
  it("dados do negócio: confere, aponta os riscos e monta o resumo do consultor", () => {
    const numeros = { faturamento: 10000, margem: null, preco: "chute", estoque: "proprio", ads: 0, erp: "", meta: 50000, indicador: "faturamento" }, fiscal = { cnpj: "11.222.333/0001-81", certificado_a1: "vencido", regime: "simples", decisor: "Ana", quem_paga: "Ana" };
    expect(O.lerDado("numeros", { numeros })).not.toBeNull(); expect(O.lerDado("numeros", { numeros: { ...numeros, meta: 0 } })).toBeNull(); expect(O.lerDado("numeros", { numeros: { ...numeros, margem: 140 } })).toBeNull();
    expect(O.lerFiscal({ fiscal })!.cnpj).toBe("11222333000181"); expect(O.lerFiscal({ fiscal: { ...fiscal, cnpj: "" } })).not.toBeNull(); expect(O.lerFiscal({ fiscal: { ...fiscal, cnpj: "11222333000100" } })).toBeNull(); expect(O.lerFiscal({ fiscal: { ...fiscal, decisor: "" } })).toBeNull();
    const r = { ...respostas, objetivo: "Vender todo dia com lucro", numeros, fiscal } as O.Respostas;
    expect(O.riscos(r)).toEqual(["Não sabe a margem: comece pelo preço.", "Define o preço no sentimento.", "A meta (R$ 50.000) é 5 vezes o que fatura hoje: alinhe o prazo.", "Sem certificado A1 válido: a nota fiscal pode travar o envio."]);
    expect(O.resumo(r).map(([t]) => t)).toEqual(["Sucesso para ele", "Negócio", "Números", "Empresa", "Atenção", "Como conduzir"]); expect(O.resumo({})).toEqual([]);
  });
  it("roteiro salvo antes dos dados do negócio ganha os dois passos depois do objetivo; lembretes em 1, 2 e 4 dias e nunca depois de 7", () => {
    const l = O.lerPassos(O.PADRAO.filter((p) => !["numeros", "fiscal"].includes(p.tipo))).map((p) => p.tipo); expect(l.slice(l.indexOf("objetivo"), l.indexOf("objetivo") + 3)).toEqual(["objetivo", "numeros", "fiscal"]);
    expect([0, 1, 2, 3, 4, 7, 8].map(O.marcoDe)).toEqual([null, 1, 2, 2, 4, 4, null]);
  });
  it("cobrador: responde com o que falta e passa para uma pessoa quando não é com ele", () => {
    const p = O.promptCobrador({ nome: "Ana", falta: ["Acesso da equipe à conta"], link: "https://x.test/c/1", consultor: "Rui", acessos: ["Shopee: subconta"] });
    expect(p).toContain("- Acesso da equipe à conta"); expect(p).toContain("https://x.test/c/1"); expect(p).toContain("Shopee: subconta");
    expect(O.lerCobrador("PESSOA: quer cancelar")).toEqual({ pessoa: "quer cancelar" }); expect(O.lerCobrador("  ")).toEqual({ pessoa: "Não soube responder" }); expect(O.lerCobrador("Oi, falta o acesso.")).toEqual({ resposta: "Oi, falta o acesso." });
  });
});

describe("convite pelo WhatsApp", () => {
  it("mesmo telefone com e sem 55 e sem o 9", async () => {
    const { mesmoTelefone } = await import("./onboarding.ts");
    expect(mesmoTelefone("(11) 98765-4321", "5511987654321")).toBe(true); expect(mesmoTelefone("11987654321", "551187654321")).toBe(true);
    expect(mesmoTelefone("11987654321", "21987654321")).toBe(false); expect(mesmoTelefone("", "5511987654321")).toBe(false);
  });
  it("só recusa quem diz não", async () => {
    const { recusou } = await import("./onboarding.ts");
    expect(recusou("Não, obrigado")).toBe(true); expect(recusou("nao")).toBe(true); expect(recusou("Sim!")).toBe(false); expect(recusou("pode mandar")).toBe(false); expect(recusou("Nossa, que rápido")).toBe(false);
  });
});
