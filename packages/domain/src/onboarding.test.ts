import { describe, expect, it } from "vitest";
import * as O from "./onboarding.ts";

const respostas: O.Respostas = { avatar: "aurora", momento: "zero", canais: ["ML"], modelo: "revenda", estrutura: "sozinho", estilo: "passo", uf: "SP", nicho: "Casa" };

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
    const b = { etapa: "perfil" as O.Etapa, feitos: 0, horas_parado: 2, tem_contrato: true, proximo: null as string | null, encontros: 0 };
    expect(O.situacaoCS(b)).toBe("nao_comecou");
    expect(O.situacaoCS({ ...b, feitos: 3 })).toBe("andando");
    expect(O.situacaoCS({ ...b, feitos: 3, horas_parado: 30 })).toBe("parado");
    expect(O.situacaoCS({ ...b, etapa: "encontro" })).toBe("agendar");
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
});
