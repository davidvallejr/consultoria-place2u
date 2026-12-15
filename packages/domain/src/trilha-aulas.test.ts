import { describe, expect, it } from "vitest";
import * as T from "./trilha-aulas.ts";

const p: T.PerfilAulas = { canais: ["ML"], base: "casa", momento: "zero" };
const tg = (x: Partial<T.TagsAula>): T.TagsAula => ({ canais: [], bases: [], momentos: [], nivel: null, ...x });
const aula = (id: string, etapa: string, tags: T.TagsAula | null) => ({ id, treino_id: `t-${id}`, etapa, tags });

describe("trilha de aulas pelo perfil", () => {
  it("normaliza o que a IA devolve: tudo marcado vira 'serve a todos', valor estranho sai", () => {
    expect(T.normalizarTags({ canais: ["ML", "XX", "ML"], bases: ["casa", "loja", "distribuidora", "fabrica"], momentos: ["zero"], nivel: "expert" }))
      .toEqual({ canais: ["ML"], bases: [], momentos: ["zero"], nivel: null });
    expect(T.normalizarTags(null)).toEqual({ canais: [], bases: [], momentos: [], nivel: null });
  });
  it("canal, onde funciona e momento precisam bater; sem marca serve a todos", () => {
    expect(T.serve(tg({ canais: ["SHO"] }), p)).toBe(false);
    expect(T.serve(tg({ canais: ["SHO", "ML"] }), p)).toBe(true);
    expect(T.serve(tg({ bases: ["fabrica"] }), p)).toBe(false);
    expect(T.serve(tg({ momentos: ["vende"] }), p)).toBe(false);
    expect(T.serve(null, p)).toBe(true);
    expect(T.serve(tg({ bases: ["fabrica"] }), { ...p, base: null })).toBe(true);
  });
  it("canais pelo contrato de quem não respondeu", () => {
    expect(T.canaisDosProdutos(["Place Prime", "Consultoria Mercado Livre"])).toEqual(["ML"]);
    expect(T.canaisDosProdutos(["Consultoria Shopee", "Amazon"])).toEqual(["SHO", "AMZ"]);
    expect(T.canaisDosProdutos(null)).toEqual([]);
  });
  it("por etapa: as mais dele até o limite, na ordem do curso; tirar e pôr do consultor valem", () => {
    const aulas = [aula("a", "kickoff", tg({ nivel: "avancado" })), aula("b", "kickoff", tg({ canais: ["ML"] })), aula("c", "kickoff", tg({ canais: ["SHO"] })),
      aula("d", "kickoff", null), aula("e", "kickoff", tg({ bases: ["casa"] })), aula("f", "mes1", tg({}))];
    const sem = T.trilha(aulas, p, { tirar: new Set(), por: new Set() }, 2);
    expect(sem.map((a) => a.id)).toEqual(["b", "e", "f"]);
    expect(sem[0]!.motivo).toBe("Para quem vende no Mercado Livre");
    expect(sem[1]!.motivo).toBe("Para quem trabalha em casa");
    const com = T.trilha(aulas, p, { tirar: new Set(["t-b"]), por: new Set(["t-c"]) }, 2);
    expect(com.map((a) => a.id)).toEqual(["c", "e", "f"]);
    expect(com[0]).toMatchObject({ posta: true, motivo: "Escolhida pelo seu consultor" });
  });
  it("mesma aula em dois cursos aparece uma vez", () => {
    expect(T.trilha([aula("a", "kickoff", null), { ...aula("b", "kickoff", null), treino_id: "t-a" }], p, { tirar: new Set(), por: new Set() }).length).toBe(1);
  });
});
