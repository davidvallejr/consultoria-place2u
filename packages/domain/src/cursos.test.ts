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

import { clienteVeConteudo, equipeEdita, equipeVe } from "./cursos.ts";
describe("acesso ao conteúdo por setor", () => {
  const consultor = { gestao: false, setores: ["consultor"], coordena: [] };
  const finLider = { gestao: false, setores: ["financeiro"], coordena: ["financeiro"] };
  const admin = { gestao: true, setores: [], coordena: [] };
  it("quem vê", () => {
    expect(equipeVe([], consultor)).toBe(true);
    expect(equipeVe(["financeiro"], consultor)).toBe(false);
    expect(equipeVe(["financeiro", "cliente"], finLider)).toBe(true);
    expect(equipeVe(["cliente"], consultor)).toBe(true);
    expect(equipeVe(["financeiro"], admin)).toBe(true);
  });
  it("quem constrói", () => {
    expect(equipeEdita(["financeiro"], finLider)).toBe(true);
    expect(equipeEdita(["consultor"], finLider)).toBe(false);
    expect(equipeEdita([], finLider)).toBe(false);
    expect(equipeEdita([], consultor, true)).toBe(true);
  });
  it("cliente: só conteúdo de cliente e do produto dele", () => {
    expect(clienteVeConteudo({ publicos: [] }, [])).toBe(true);
    expect(clienteVeConteudo({ publicos: ["financeiro"] }, [])).toBe(false);
    expect(clienteVeConteudo({ publicos: ["financeiro", "cliente"], produtos: ["Gestão empresarial"] }, ["Consultoria Shopee"])).toBe(false);
    expect(clienteVeConteudo({ publicos: ["financeiro", "cliente"], produtos: ["Gestão empresarial"] }, ["Gestão empresarial"])).toBe(true);
  });
});

import { reunioesDoContrato } from "./treinos.ts";
describe("direito de reuniões do contrato", () => {
  it("por mês × meses, ou o total fixado", () => {
    expect(reunioesDoContrato({ inicio: "2026-06-01", fim: "2026-11-30", reunioes_por_mes: 2 })).toEqual({ por_mes: 2, meses: 6, total: 12 });
    expect(reunioesDoContrato({ inicio: "2026-06-01", fim: "2026-06-20", reunioes_por_mes: 1 }).total).toBe(1);
    expect(reunioesDoContrato({ inicio: "2026-06-01", fim: "2026-11-30", reunioes_por_mes: 2, reunioes_total: 8 }).total).toBe(8);
  });
});
