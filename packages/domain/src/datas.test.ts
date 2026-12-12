import { describe, it, expect } from "vitest";
import { relacaoDatas as r, TIPOS_DE_DATA, ALCANCES } from "./datas.ts";

const p = (id: string, papel: string | null, cargo?: string, tipo_uso?: string, responde_a?: string) => ({ id, papel, cargo, tipo_uso, responde_a });
const dir = p("dir", "admin", "Diretor"), dir2 = p("dir2", "admin", "Diretor"), geral = p("geral", "head", "Head");
const mkt = p("mkt", "head", "Marketing", "head_marketing"), canais = p("canais", "head", "Head", "head_canais"), cs = p("cs", "head", "Sucesso do cliente", "head_cs");
const ana = p("ana", "especialista", "Consultor"), bia = p("bia", "especialista", "Consultor"), laisa = p("laisa", "marketing", "Marketing"), csTime = p("cst", "especialista", "Sucesso do cliente"), adm = p("adm", "administrativo", "Administrativo");

describe("datas pessoais: quem vê a de quem", () => {
  it("a própria pessoa vê a sua; colega não vê", () => {
    expect(r(ana, ana)).toBe("eu");
    expect(r(ana, bia)).toBeNull();
    expect(r(adm, ana)).toBeNull();
  });
  it("Sucesso do Cliente marca na agenda de todos, mas não vê data pessoal de ninguém", () => expect(r(csTime, ana)).toBeNull());
  it("quem não lidera não vê as datas de quem está acima", () => { expect(r(ana, canais)).toBeNull(); expect(r(ana, dir)).toBeNull(); });
  it("head de área: a equipe dela abaixo, diretoria e head geral acima, outra área não", () => {
    expect(r(canais, ana)).toBe("abaixo");
    expect(r(canais, laisa)).toBeNull();
    expect(r(mkt, laisa)).toBe("abaixo");
    expect(r(cs, csTime)).toBe("abaixo");
    expect(r(canais, dir)).toBe("acima");
    expect(r(canais, geral)).toBe("acima");
    expect(r(canais, mkt)).toBeNull();
  });
  it("diretoria e head geral veem todos", () => {
    for (const x of [ana, laisa, canais, geral, adm]) expect(r(dir, x)).toBe("abaixo");
    expect(r(dir, dir2)).toBe("acima");
    for (const x of [ana, laisa, canais, adm]) expect(r(geral, x)).toBe("abaixo");
    expect(r(geral, dir)).toBe("acima");
  });
  it("'responde a' vale mesmo fora da área; parceiro sem login entra como da equipe", () => {
    expect(r(mkt, p("x", "especialista", "Analista", undefined, "mkt"))).toBe("abaixo");
    expect(r(canais, p("h", null, "Consultor externo"))).toBe("abaixo");
  });
});
it("todo alcance tem tipos e os ids não se repetem", () => {
  expect(new Set(TIPOS_DE_DATA.map((t) => t.id)).size).toBe(TIPOS_DE_DATA.length);
  for (const a of ALCANCES) expect(TIPOS_DE_DATA.some((t) => t.em.includes(a.id))).toBe(true);
});
