import { describe, expect, it } from "vitest";
import { podeVerCurso, progressoCurso } from "./cursos.ts";

describe("cursos", () => {
  it("acesso: publicado e (avulso ou incluso com contrato ativo)", () => {
    const c = { publicado: true, incluso_no_contrato: true };
    expect(podeVerCurso(c, { contrato_ativo: true, avulso: false })).toBe(true);
    expect(podeVerCurso(c, { contrato_ativo: false, avulso: false })).toBe(false);
    expect(podeVerCurso({ ...c, incluso_no_contrato: false }, { contrato_ativo: true, avulso: false })).toBe(false);
    expect(podeVerCurso({ ...c, incluso_no_contrato: false }, { contrato_ativo: false, avulso: true })).toBe(true);
    expect(podeVerCurso({ ...c, publicado: false }, { contrato_ativo: true, avulso: true })).toBe(false);
  });
  it("progresso na ordem, próxima = primeira não concluída", () => {
    expect(progressoCurso(["a", "b", "c"], ["a", "c"])).toEqual({ feitas: 2, total: 3, pct: 67, proxima: "b" });
    expect(progressoCurso([], [])).toEqual({ feitas: 0, total: 0, pct: 0, proxima: null });
  });
});

import { conteudoServe, passosDaTranscricao } from "./cursos.ts";
describe("biblioteca: filtros e passos", () => {
  const t = { titulo: "Responder perguntas no ML", publicos: ["atendimento"], canais: ["ML"], tipo: "processo", erros: ["pergunta sem resposta"] };
  it("filtra por público, canal (vazio serve a todos), tipo, erro e busca", () => {
    expect(conteudoServe(t, { publicos: ["atendimento", "consultor"] })).toBe(true);
    expect(conteudoServe(t, { publicos: ["especialista"] })).toBe(false);
    expect(conteudoServe(t, { canais: ["SHO"] })).toBe(false);
    expect(conteudoServe({ ...t, canais: [] }, { canais: ["SHO"] })).toBe(true);
    expect(conteudoServe(t, { tipo: "aula" })).toBe(false);
    expect(conteudoServe(t, { erro: "pergunta sem resposta", busca: "perguntas" })).toBe(true);
  });
  it("transcrição sem IA vira passos de ação", () => {
    const r = passosDaTranscricao("Olá pessoal, tudo bem com vocês hoje aqui? Primeiro acesse o painel do Mercado Livre. Depois clique em Vendas e escolha Perguntas. Confira cada pergunta e responda em até uma hora.");
    expect(r.passos).toEqual(["Primeiro acesse o painel do Mercado Livre.", "Depois clique em Vendas e escolha Perguntas.", "Confira cada pergunta e responda em até uma hora."]);
  });
});

import { serveMomento } from "./treinos.ts";
describe("do zero × já vende", () => {
  it("faixa manda; sem faixa, vale a etapa", () => {
    expect(serveMomento({ fase: "implantacao" }, "zero")).toBe(true);
    expect(serveMomento({ fase: "implantacao" }, "vende")).toBe(false);
    expect(serveMomento({ fase: "mes2" }, "zero")).toBe(false);
    expect(serveMomento({ fase: "kickoff" }, "vende")).toBe(true);
    expect(serveMomento({ fase: "mes2", faixas: ["zero", "ate_10k"] }, "zero")).toBe(true);
    expect(serveMomento({ fase: "mes1", faixas: ["50k_200k"] }, "zero")).toBe(false);
    expect(serveMomento({ fase: null }, "zero")).toBe(true);
  });
});
