import { describe, expect, it } from "vitest";
import { TREINOS_PADRAO } from "./treinos.ts";
import * as J from "./jogo.ts";
import { tecnicaDe } from "./evolucao.ts";

const bib: J.TreinoJogo[] = TREINOS_PADRAO.filter((t) => t.responsavel === "cliente").map((t) => ({ id: t.id, titulo: t.titulo, frente: t.frente, fase: t.fase ?? null, semana: t.semana ?? null, canal: t.canal ?? null, nivel: t.nivel ?? null, nichos: t.nichos ?? null, ufs: t.ufs ?? null, faixas: t.faixas ?? null }));
const p: J.Personagem = { modelo: "revenda", estrutura: "sozinho", momento: "comecando", estilo: "passo", canais: ["ML"], uf: "SP", nicho: "Casa e Decoração" };
const ids = (x: Partial<J.Personagem>, ini: never | string = "kickoff") => J.montarTrilha({ ...p, ...x }, bib, ini as never).map((t) => t.treino_id);
const real = (o: Partial<J.Real>): J.Real => ({ tipo: "tarefa", id: "t1", treino_id: null, titulo: "x", frente: "Anúncios", fase: "kickoff", obrigatorio: true, feita: false, feita_em: null, prazo: null, ...o });
const passo = (treino_id: string, fase: string, frente = "Conta") => ({ treino_id, fase: fase as never, titulo: treino_id, frente });
const dados = (o: Partial<J.DadosJogo> = {}): J.DadosJogo => ({ inicio: "kickoff", aberta_ate: null, trilha: [passo("a", "kickoff"), passo("b", "kickoff"), passo("c", "implantacao")], comecadas: [], reais: [], reunioes: 0, notas_reuniao: 0, semanas: [], hoje: "2026-12-13", ...o });
const feita = (id: string, treino: string, fase = "kickoff") => real({ id, frente: "Conta", treino_id: treino, fase: fase as never, feita: true, feita_em: "2026-12-10" });

describe("a trilha sai das respostas do cliente", () => {
  it("só entra o canal dele, e cada canal traz o próprio caminho", () => {
    expect(ids({})).toContain("fotos-ml"); expect(ids({})).not.toContain("capa-shopee");
    expect(ids({ canais: ["SHO"] })).toContain("capa-shopee"); expect(ids({ canais: ["SHO"] })).not.toContain("fotos-ml");
  });
  it("localização e nicho trazem missões próprias", () => {
    expect(ids({ estrutura: "equipe" })).toContain("v-casa-kits"); expect(ids({ estrutura: "equipe" })).toContain("v-sp-entrega-rapida");
    expect(ids({ estrutura: "equipe", uf: "PR", nicho: "Pet" })).not.toContain("v-sp-entrega-rapida");
  });
  it("quem está sozinho recebe etapas menores; a trilha não repete missão e toda etapa tem ao menos 3", () => {
    for (const estrutura of ["sozinho", "pequena", "equipe"] as const) for (const canais of [["ML"], ["SHO"], ["AMZ"], ["ML", "SHO"]]) {
      const t = J.montarTrilha({ ...p, estrutura, canais }, bib, "kickoff"), n = t.map((x) => x.treino_id);
      expect(new Set(n).size).toBe(n.length);
      for (const f of ["kickoff", "implantacao", "mes1", "mes2", "continuo"]) { const q = t.filter((x) => x.fase === f).length; expect(q, `${estrutura} ${canais} ${f}`).toBeGreaterThanOrEqual(3); expect(q).toBeLessThanOrEqual(J.missoesPorEtapa(estrutura)); }
    }
  });
  it("a trilha passa pelas doze competências, em qualquer perfil e canal", () => {
    for (const momento of ["zero", "comecando", "vende"] as const) for (const estrutura of ["sozinho", "pequena", "equipe"] as const) for (const canais of [["ML"], ["SHO"], ["AMZ"], ["TTK"]]) {
      const t = J.montarTrilha({ ...p, momento, estrutura, canais }, bib, "implantacao"), tem = new Set(t.map((x) => tecnicaDe(x.treino_id, x.frente).id)), da = new Set(bib.filter((x) => x.fase && (!x.canal || canais.includes(x.canal)) && !x.nichos && !x.ufs && !x.faixas).map((x) => tecnicaDe(x.id, x.frente).id));
      expect([...da].filter((x) => !tem.has(x)), `${momento} ${estrutura} ${canais}`).toEqual([]); expect(tem.has("margem")).toBe(true); expect(new Set(t.map((x) => x.treino_id)).size).toBe(t.length);
    }
  });
  it("modelo de negócio e estilo mudam a trilha; a mesma resposta dá a mesma trilha", () => {
    expect(ids({})).toEqual(ids({}));
    expect(ids({ modelo: "marca_propria", estilo: "detalhe" })).not.toEqual(ids({ modelo: "importador", estilo: "conversa" }));
  });
  it("começa na etapa de hoje, mas quem não vende não pula a implantação", () => {
    expect(J.etapaInicial("mes2", { momento: "vende" })).toBe("mes2"); expect(J.etapaInicial("mes2", { momento: "zero" })).toBe("implantacao"); expect(J.etapaInicial("churn", { momento: "vende" })).toBe("continuo");
    expect(J.montarTrilha(p, bib, "mes1").every((t) => ["mes1", "mes2", "continuo"].includes(t.fase))).toBe(true);
  });
});

describe("uma coisa destrava a outra", () => {
  it("a segunda etapa fica trancada até vencer a primeira", () => {
    const j = J.montarJogo(dados({ reais: [feita("1", "a")], comecadas: ["a"] }));
    expect(j.etapas[0]).toMatchObject({ estado: "atual", feitas: 1, faltam: 1 }); expect(j.etapas[1]!.estado).toBe("trancada"); expect(j.etapas[1]!.missoes[0]!.estado).toBe("trancada");
    const k = J.montarJogo(dados({ reais: [feita("1", "a"), feita("2", "b")], comecadas: ["a", "b"] }));
    expect(k.etapas.map((e) => e.estado).slice(0, 3)).toEqual(["vencida", "atual", "trancada"]); expect(k.etapas[1]!.missoes[0]!.estado).toBe("disponivel"); expect(k.proxima!.ref_id).toBe("c");
  });
  it("tarefa combinada com o consultor nunca fica trancada, e etapa já aberta não tranca de novo", () => {
    const j = J.montarJogo(dados({ reais: [real({ id: "9", fase: "mes1" })] }));
    expect(j.etapas[2]!.missoes[0]!.estado).toBe("aberta"); expect(j.etapas[2]!.estado).toBe("trancada");
    expect(J.montarJogo(dados({ aberta_ate: "implantacao" })).etapas[1]!.estado).toBe("atual");
  });
  it("missão cancelada pelo consultor sai do caminho; opcional não segura a etapa", () => {
    const j = J.montarJogo(dados({ comecadas: ["a", "b"], reais: [feita("1", "a"), real({ id: "2", treino_id: "b", cancelada: true }), real({ id: "3", obrigatorio: false })] }));
    expect(j.etapas[0]).toMatchObject({ estado: "vencida", total: 2 }); expect(j.etapas[1]!.estado).toBe("atual");
  });
  it("sem trilha nem tarefa, nada se abre sozinho", () => { const j = J.montarJogo(dados({ trilha: [] })); expect(j.aberta_ate).toBe("kickoff"); expect(j).toMatchObject({ nivel: 1, forca: 0, pct: 0, proxima: null }); });
  it("etapas anteriores à entrada dele não contam como vencidas", () => expect(J.montarJogo(dados({ inicio: "implantacao", trilha: [passo("c", "implantacao")] })).etapas[0]!.estado).toBe("anterior"));
});

describe("o personagem fica mais forte", () => {
  it("cada missão fortalece a peça da frente dela", () => {
    const j = J.montarJogo(dados({ comecadas: ["a"], reais: [feita("1", "a")] }));
    expect(j.pecas.find((x) => x.id === "armadura")).toMatchObject({ feitas: 1 }); expect(J.nivelDaPeca(1, 3)).toBe(1); expect(J.nivelDaPeca(2, 3)).toBe(2); expect(J.nivelDaPeca(3, 3)).toBe(3); expect(J.nivelDaPeca(0, 0)).toBe(0);
  });
  it("o nível cresce com a força", () => {
    expect([0, 19, 20, 60, 120].map(J.nivelDe)).toEqual([1, 1, 2, 3, 4]); });
  it("o título é o estágio do seller e concorda com o personagem", () => {
    expect(J.tituloDe(1)).toBe("Vendedor"); expect(J.tituloDe(5)).toBe("Empresário do e-commerce"); expect(J.tituloDe(5, "yara")).toBe("Empresária do e-commerce"); expect(J.tituloDe(2, "dante")).toBe("Analista de marketplace");
    // estágio alcançado não se perde; força sozinha não dá estágio
    expect(J.montarJogo(dados({ estagio: 3 }))).toMatchObject({ estagio: 3, forma: 3, falta_estagio: [] }); expect(J.montarJogo(dados({ reunioes: 100 })).estagio).toBe(1);
  });
  it("reunião, nota e semana também contam", () => { expect(J.montarJogo(dados({ reunioes: 1, notas_reuniao: 1, semanas: ["2026-12-07", "2026-12-07"] })).forca).toBe(8 + 3 + 5); });
  it("todas as peças têm ao menos uma frente da biblioteca", () => { const f = new Set(bib.map((t) => t.frente)); for (const x of J.PECAS) expect(x.frentes.some((y) => f.has(y))).toBe(true); });
});

describe("a opinião da semana", () => {
  it("a semana começa na segunda e a atual sem resposta não quebra a sequência", () => {
    expect(J.semanaDe("2026-12-13")).toBe("2026-12-07"); expect(J.semanaDe("2026-12-14")).toBe("2026-12-14");
    expect(J.semanaParaContar("2026-12-16")).toBe("2026-12-07"); expect(J.semanaParaContar("2026-12-17")).toBe("2026-12-14");
    expect(J.sequencia(["2026-11-30", "2026-11-23"], "2026-12-13")).toBe(2); expect(J.sequencia(["2026-11-23"], "2026-12-13")).toBe(0); expect(J.maiorSequencia(["2026-11-02", "2026-11-09", "2026-11-23"])).toBe(2);
  });
});

describe("o consultor", () => {
  it("cresce com o progresso dos clientes e não ganha medalha de carteira vazia", () => {
    const v = { clientes: 0, com_personagem: 0, validadas: 0, missoes: 0, etapas: 0, reunioes: 0, entregas: 0, semanas: 0, semanas_boas: 0, parados: 0, reconhecidas: 0, estagios: 0 };
    expect(J.lerConsultor(v).medalhas.some((m) => m.ganha)).toBe(false);
    expect(J.lerConsultor({ ...v, clientes: 1, com_personagem: 1, missoes: 10 })).toMatchObject({ forca: 20, nivel: 2 });
  });
  it("cenário de quem entrou antes da pergunta sai do que ele já respondeu", () => { expect(J.baseDe(null)).toBe("casa"); expect(J.baseDe({ modelo: "fabricante" })).toBe("fabrica"); expect(J.baseDe({ estrutura: "equipe" })).toBe("distribuidora"); expect(J.baseDe({ base: "loja", modelo: "fabricante" })).toBe("loja"); });
  it("parado: 14 dias sem concluir missão", () => { expect(J.estaParado({ faltam: 1, desde: "2026-11-29", hoje: "2026-12-13" })).toBe(true); expect(J.estaParado({ faltam: 0, desde: "2026-01-01", hoje: "2026-12-13" })).toBe(false); });
});
