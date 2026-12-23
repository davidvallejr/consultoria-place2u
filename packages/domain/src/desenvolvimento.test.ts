import { describe, expect, it } from "vitest";
import { contarCom, corDoArquetipo, discDominante, lerDisc, insights, matrizPadrao, ocupacao, type PessoaDev } from "./desenvolvimento.ts";

const HOJE = "2026-12-09";
const p = (x: Partial<PessoaDev> & { id: string }): PessoaDev => ({
  nome: x.id, cargo: "Consultor", matriz: "Consultor", status_dev: "potencia", data_entrada: "2025-01-01", disc: { D: 30, I: 30, S: 20, C: 20 }, atende: true,
  capacidade: { consultoria: null, assessoria: null, total: 20 }, carteira: { consultoria: 10, assessoria: 0, verde: 10, amarelo: 0, vermelho: 0 },
  notas: {}, ultima_avaliacao: "2026-12-01", ultimo_um_a_um: "2026-12-01", reavaliacoes_vencidas: 0, ...x,
});
const tipos = (xs: ReturnType<typeof insights>) => xs.map((i) => i.tipo);

describe("desenvolvimento", () => {
  it("DISC dominante, matriz do cargo e cor do arquétipo", () => {
    expect(discDominante({ D: 45, I: 25, S: 15, C: 15 })).toMatchObject({ primario: "D", secundario: "I", forte: true });
    expect(discDominante(null)).toBeNull();
    expect(matrizPadrao("Consultor")).toBe("Consultor");
    expect(matrizPadrao("Especialista")).toBe("Analista");
    expect(matrizPadrao("Diretor")).toBeNull();
    expect([corDoArquetipo("recuperar"), corDoArquetipo("destravar"), corDoArquetipo("acelerar")]).toEqual(["vermelho", "amarelo", "verde"]);
  });
  it("DISC mostra os dois traços mais fortes e nunca chama de dominante", () => {
    const s = lerDisc({ D: 52, I: 10, S: 63, C: 45 })!;
    expect(s.nome).toBe("Estabilidade, com Dominância");
    expect(s.flui).toEqual(["Ansioso", "Tranquilo", "Exigente", "Pouco responsivo"]);
    expect(s.cuidados.map(([perfil]) => perfil)).toEqual(["Orientado a dados"]);
    expect(lerDisc({ D: 10, I: 60, S: 20, C: 10 })).toMatchObject({ nome: "Influência", tracos: ["I"] });
    expect(lerDisc({ D: 0, I: 0, S: 0, C: 0 })).toBeNull();
    expect(lerDisc(null)).toBeNull();
  });
  it("Operacional é só execução", () => {
    expect(contarCom("operacional", ["melhorias"])).toEqual([]);
    expect(contarCom("completa", ["melhorias", "melhorias"])).toEqual(["melhorias"]);
  });
  it("ocupação usa as capacidades por tipo e cai para a única", () => {
    expect(ocupacao(p({ id: "a", capacidade: { consultoria: 5, assessoria: 15, total: 99 } }))).toBe(0.5);
    expect(ocupacao(p({ id: "a" }))).toBe(0.5);
    expect(ocupacao(p({ id: "a", capacidade: { consultoria: null, assessoria: null, total: null } }))).toBeNull();
  });
  it("risco é proporcional: concentração acima de 1,3 × a média do time", () => {
    const xs = insights([
      p({ id: "ana", carteira: { consultoria: 10, assessoria: 0, verde: 4, amarelo: 3, vermelho: 3 } }),
      p({ id: "bia", carteira: { consultoria: 10, assessoria: 0, verde: 9, amarelo: 1, vermelho: 0 } }),
      p({ id: "caio", carteira: { consultoria: 2, assessoria: 0, verde: 0, amarelo: 0, vermelho: 2 } }), // carteira pequena não conta
    ], HOJE);
    const risco = xs.filter((i) => i.tipo === "risco");
    expect(risco.map((i) => i.pessoas[0])).toEqual(["ana"]);
  });
  it("remanejamento só para quem tem folga e maturidade; senão avisa do novato", () => {
    const cheia = p({ id: "ana", carteira: { consultoria: 19, assessoria: 0, verde: 19, amarelo: 0, vermelho: 0 } });
    const madura = p({ id: "bia", carteira: { consultoria: 5, assessoria: 0, verde: 5, amarelo: 0, vermelho: 0 }, data_entrada: "2025-06-01" });
    const novata = p({ id: "duda", carteira: { consultoria: 5, assessoria: 0, verde: 5, amarelo: 0, vermelho: 0 }, data_entrada: "2026-10-01" });
    expect(insights([cheia, madura], HOJE).find((i) => i.tipo === "remanejamento")!.texto).toMatch(/Remanejamento possível.*bia/);
    expect(insights([cheia, novata], HOJE).find((i) => i.tipo === "remanejamento")!.texto).toMatch(/Cuidado ao remanejar.*duda tem só 2 meses/);
    expect(tipos(insights([cheia, novata], HOJE))).toContain("capacidade");
  });
  it("calibração: a mesma competência baixa em 3 pessoas da matriz vira padrão", () => {
    const n = (seo: number) => ({ SEO: seo, Organização: 4 });
    const xs = insights([1, 2, 2, 5].map((s, i) => p({ id: `a${i}`, matriz: "Analista", atende: false, notas: n(s) })), HOJE);
    const cal = xs.find((i) => i.tipo === "calibracao")!;
    expect(cal.pessoas).toEqual(["a0", "a1", "a2"]);
    expect(cal.prioridade).toBe(true);
    expect(xs.find((i) => i.tipo === "gap")!.texto).toMatch(/SEO.*2\.5/);
  });
  it("cadência: 1:1 atrasado, combinado vencido, avaliação velha e DISC pendente", () => {
    const xs = insights([
      p({ id: "ana", ultimo_um_a_um: "2026-10-01", reavaliacoes_vencidas: 2, ultima_avaliacao: null, disc: null }),
      p({ id: "dir", matriz: null, ultimo_um_a_um: null, ultima_avaliacao: null, disc: null }), // sem matriz: fora da cadência
    ], HOJE);
    expect(tipos(xs)).toEqual(expect.arrayContaining(["um_a_um", "reavaliar", "avaliacao", "disc"]));
    for (const i of xs.filter((i) => ["um_a_um", "avaliacao", "disc"].includes(i.tipo))) expect(i.pessoas).toEqual(["ana"]);
    expect(xs[0]!.prioridade).toBe(true); // prioridades primeiro
  });
  it("listas longas de nomes são resumidas", () => {
    const xs = insights(Array.from({ length: 9 }, (_, i) => p({ id: `p${i}`, disc: null })), HOJE);
    expect(xs.find((i) => i.tipo === "disc")!.texto).toBe("Estilo de comunicação (DISC, opcional) não informado por p0, p1, p2, p3, p4 e mais 4.");
  });
});
