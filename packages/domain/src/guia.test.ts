import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import * as G from "./guia.ts";
import { GUIAS, GUIA_CLIENTE, GUIA_MENU, guiaDa } from "../../../apps/web/src/lib/guia-telas.ts";

const t0 = new Date("2026-12-13T12:00:00Z"), horas = (n: number) => new Date(t0.getTime() + n * 3_600_000);
describe("quando o guia aparece", () => {
  it("1º acesso obrigatório, 2º dá para pular, 3º em diante dá para parar", () => {
    let e = G.GUIA_VAZIO;
    expect(G.modoDoGuia(e, "hoje", t0)).toBe("obrigatorio");
    e = G.marcarGuia(e, "hoje", false, t0);
    expect(G.modoDoGuia(e, "hoje", horas(0.2))).toBeNull(); // mesmo acesso
    expect(G.modoDoGuia(e, "hoje", horas(5))).toBe("pular");
    e = G.marcarGuia(e, "hoje", false, horas(5));
    expect(G.modoDoGuia(e, "hoje", horas(10))).toBe("parar");
    e = G.marcarGuia(e, "hoje", false, horas(10));
    expect(G.modoDoGuia(e, "hoje", horas(15))).toBe("parar");
    e = G.marcarGuia(e, "hoje", true, horas(15));
    expect(G.modoDoGuia(e, "hoje", horas(500))).toBeNull();
    expect(G.modoDoGuia(e, "agenda", horas(500))).toBe("obrigatorio"); // tela nunca vista: explica uma vez
    expect(G.modoDoGuia(G.marcarGuia(e, "agenda", false, horas(500)), "agenda", horas(600))).toBeNull();
  });
  it("rever no mesmo acesso não conta de novo, e dado estranho não quebra", () => {
    const e = G.marcarGuia(G.marcarGuia(G.GUIA_VAZIO, "hoje", false, t0), "hoje", false, horas(0.1));
    expect(e.telas.hoje!.n).toBe(1);
    expect(G.lerGuias(null)).toEqual(G.GUIA_VAZIO); expect(G.lerGuias({ telas: 3 })).toEqual(G.GUIA_VAZIO);
  });
});

describe("texto do guia", () => {
  const todos = [...GUIAS, ...GUIA_CLIENTE, { id: "menu", paradas: GUIA_MENU }];
  const norma = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  const raiz = join(__dirname, "../../../");
  const ler = (d: string): string => readdirSync(d, { withFileTypes: true }).map((f) => f.isDirectory() ? ler(join(d, f.name)) : /\.tsx?$/.test(f.name) && f.name !== "guia-telas.ts" ? readFileSync(join(d, f.name), "utf8") : "").join("\n");
  const fonte = norma(ler(join(raiz, "apps/web/src")) + ler(join(raiz, "packages/domain/src")));
  it("todo nome citado existe nas telas (mudou o botão, mude o guia)", () => {
    const nomes = todos.flatMap((g) => g.paradas.flatMap((p) => [...(p.itens ?? []).map((i) => i[0]), ...(p.abrir ? [p.abrir] : []), ...[p.alvo ?? []].flat().filter((a) => /^=|^#[^a-z]/.test(a)).map((a) => a.slice(1))].map((n) => [g.id, n] as const)));
    expect(nomes.filter(([, n]) => !fonte.includes(norma(n))).map((x) => x.join(": "))).toEqual([]);
  });
  it("ids únicos, aceitos pela API, e linguagem da casa", () => {
    const ids = todos.map((g) => g.id); expect(new Set(ids).size).toBe(ids.length);
    for (const i of ids) expect(i).toMatch(/^[a-z0-9-]{2,40}$/);
    expect(JSON.stringify(todos)).not.toMatch(/liderado|feedback|1:1/i);
  });
  it("cada rota do menu tem guia", () => {
    const menu = readFileSync(join(raiz, "apps/web/src/components/panel/menu.ts"), "utf8");
    const rotas = [...new Set([...menu.matchAll(/to: "(\/[^"]+)"/g)].map((m) => m[1]!))].filter((r) => !/^\/(financeiro|minhas-financas|plano$)/.test(r));
    expect(rotas.filter((r) => !guiaDa(r))).toEqual([]);
    expect(guiaDa("/agenda", true)!.id).toBe("minha-agenda"); expect(guiaDa("/agenda")!.id).toBe("agenda");
  });
});
