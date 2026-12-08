import { describe, expect, it } from "vitest";
import { statusDaPessoa, statusTrilha, textoCertificadoCurso, trilhasDaPessoa, vale, type Atribuicao } from "./trilhas.ts";
import { textoCertificado } from "./jornada.ts";

const at = (x: Partial<Atribuicao>): Atribuicao => ({ id: "a", curso_id: "k1", usuario_id: null, setor: null, todo_novato: false, obrigatorio: true, prazo_dias: 7, em: "2026-12-01T10:00:00.000Z", ...x });
const ana = { id: "u1", setores: ["atendimento"], criado_em: "2026-01-10T00:00:00.000Z" };
const novata = { id: "u2", setores: [], criado_em: "2026-12-05T09:00:00.000Z" };

describe("trilhas: a quem vale", () => {
  it("pessoa, setor e novato", () => {
    expect(vale(at({ usuario_id: "u1" }), ana)).toBe(true);
    expect(vale(at({ usuario_id: "u1" }), novata)).toBe(false);
    expect(vale(at({ setor: "atendimento" }), ana)).toBe(true);
    expect(vale(at({ setor: "comercial" }), ana)).toBe(false);
    // novato = login criado depois da atribuição; quem já estava não recebe
    expect(vale(at({ todo_novato: true }), novata)).toBe(true);
    expect(vale(at({ todo_novato: true }), ana)).toBe(false);
  });
  it("prazo conta da atribuição ou da chegada, o que vier depois", () => {
    expect(trilhasDaPessoa([at({ setor: "atendimento" })], ana)[0]).toMatchObject({ inicio: "2026-12-01", prazo: "2026-12-08" });
    expect(trilhasDaPessoa([at({ todo_novato: true, prazo_dias: 10 })], novata)[0]).toMatchObject({ inicio: "2026-12-05", prazo: "2026-12-15" });
    expect(trilhasDaPessoa([at({ usuario_id: "u1", prazo_dias: null })], ana)[0]!.prazo).toBeNull();
    // 22h em São Paulo já é o dia seguinte em UTC: o prazo conta do dia de São Paulo
    expect(trilhasDaPessoa([at({ usuario_id: "u1", em: "2026-12-08T01:00:00.000Z" })], ana)[0]).toMatchObject({ inicio: "2026-12-07", prazo: "2026-12-14" });
  });
  it("mesmo curso por dois caminhos: uma trilha, prazo mais curto, obrigatório se algum for", () => {
    const t = trilhasDaPessoa([at({ id: "a1", setor: "atendimento", prazo_dias: 30, obrigatorio: false }), at({ id: "a2", usuario_id: "u1", prazo_dias: 5 })], ana);
    expect(t).toHaveLength(1);
    expect(t[0]).toMatchObject({ obrigatorio: true, prazo: "2026-12-06", atribuicao_ids: ["a1", "a2"] });
  });
});

describe("trilhas: status", () => {
  it("em dia, atrasado (depois do prazo) e concluído", () => {
    expect(statusTrilha({ feitas: 1, total: 3, prazo: "2026-12-08", hoje: "2026-12-08" })).toBe("em_dia");
    expect(statusTrilha({ feitas: 1, total: 3, prazo: "2026-12-08", hoje: "2026-12-09" })).toBe("atrasado");
    expect(statusTrilha({ feitas: 3, total: 3, prazo: "2026-12-08", hoje: "2026-12-20" })).toBe("concluido");
    expect(statusTrilha({ feitas: 0, total: 0, prazo: null, hoje: "2026-12-20" })).toBe("em_dia");
  });
  it("resumo da pessoa", () => {
    expect(statusDaPessoa([])).toBeNull();
    expect(statusDaPessoa(["concluido", "em_dia"])).toBe("em_dia");
    expect(statusDaPessoa(["concluido", "atrasado"])).toBe("atrasado");
    expect(statusDaPessoa(["concluido", "concluido"])).toBe("concluido");
  });
  it("certificado de curso com {CURSO}", () => {
    const vars = { CLIENTE: "Ana", CURSO: "Integração", AULAS: 4, HORAS: "1 h" };
    expect(textoCertificado(textoCertificadoCurso(4, 3600), vars)).toBe("Certificamos que Ana concluiu o curso Integração, com 4 aulas e 1 h de conteúdo assistido.");
    expect(textoCertificado(textoCertificadoCurso(1, 0), vars)).toBe("Certificamos que Ana concluiu o curso Integração, com 1 aula.");
  });
});
