import { describe, expect, it } from "vitest";
import { achados, atrito, comparar, esforco, nivel, sinais, type MedidasCliente, type Painel } from "./experiencia.ts";

const base: MedidasCliente = { ativo: true, dias_de_contrato: 30, dias_sem_entrar: 1, etapa: "livre", passo_atual: null, dias_no_passo: null, raiva: 0, mortos: 0, erros: 0, area_atrito: null, ultimo_erro: null, nota_baixa: null, tarefas_atrasadas: 0 };

describe("experiência do cliente", () => {
  it("cliente que usa normalmente não tem sinal", () => { expect(sinais(base)).toEqual([]); expect(nivel([])).toBe("bem"); });
  it("contrato pausado ou encerrado não gera sinal", () => expect(sinais({ ...base, ativo: false, dias_sem_entrar: 90 })).toEqual([]));
  it("sumido: nunca abriu (com contrato de 10 dias ou mais) ou 10 dias sem entrar", () => {
    expect(sinais({ ...base, dias_sem_entrar: null, dias_de_contrato: 3 })).toEqual([]);
    expect(sinais({ ...base, dias_sem_entrar: null, dias_de_contrato: 12 })[0]!.texto).toBe("Nunca abriu o painel.");
    const s = sinais({ ...base, dias_sem_entrar: 11 }); expect(s[0]!.k).toBe("sumiu"); expect(nivel(s)).toBe("atencao");
  });
  it("travou numa tela diz onde, e é dificuldade", () => {
    const s = sinais({ ...base, raiva: 3, area_atrito: "marcar" }); expect(s[0]!.texto).toContain("Marcar reunião"); expect(nivel(s)).toBe("dificuldade");
  });
  it("parado no onboarding com o nome do passo", () => expect(sinais({ ...base, etapa: "perfil", passo_atual: "Contas do marketplace", dias_no_passo: 4 })[0]!.texto).toBe('Parado no passo "Contas do marketplace" há 4 dias.'));
  it("nota de esforço: menos de 3 respostas não é confiável", () => {
    expect(esforco([5, 1])).toMatchObject({ media: 3, confiavel: false }); expect(esforco([4, 5, 2])).toMatchObject({ media: 3.7, facil_pct: 67, confiavel: true }); expect(esforco([]).media).toBeNull();
  });
  it("atrito: pouco clique fica sem taxa e vai para o fim", () => {
    const a = atrito([{ area: "aulas", clientes: 1, cliques: 5, raiva: 3, mortos: 0, erros: 0 }, { area: "marcar", clientes: 4, cliques: 100, raiva: 2, mortos: 3, erros: 1 }]);
    expect(a[0]).toMatchObject({ area: "marcar", taxa: 9, nome: "Marcar reunião" }); expect(a[1]!.taxa).toBeNull();
  });
  it("melhoria: só compara depois de 14 dias no ar", () => {
    const antes = { dias: 30, cliques: 200, problemas: 20, taxa: 10, nota: 3, respostas: 5 };
    expect(comparar(antes, { ...antes, dias: 5 }).pronto).toBe(false);
    expect(comparar(antes, { ...antes, dias: 20, taxa: 4, nota: 4 })).toMatchObject({ pronto: true, veredito: "Melhorou" });
    expect(comparar(antes, { ...antes, dias: 20, taxa: 15 }).veredito).toBe("Piorou");
  });
  it("análise aponta a parte com mais atrito e o passo onde mais param", () => {
    const p: Painel = { clientes_ativos: 10, entraram_7d: 6, nunca_entraram: 1, com_dificuldade: 0, momentos: [{ momento: "marcar", n: 4, media: 2.5 }],
      funil: [{ passo: "a", titulo: "Conta", chegaram: 8, fizeram: 8 }, { passo: "b", titulo: "Planilha", chegaram: 8, fizeram: 4 }],
      areas: atrito([{ area: "marcar", clientes: 4, cliques: 100, raiva: 3, mortos: 2, erros: 0 }]) };
    const a = achados(p); expect(a.map((x) => x.area)).toEqual(["marcar", "onboarding", "marcar"]); expect(a[1]!.titulo).toContain("Planilha");
  });
});
