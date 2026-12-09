import { describe, expect, it } from "vitest";
import { aplicar, faltasDoItem, planoDe, planoVazio, type PlanoVivo, type Quem } from "./plano-vivo.ts";

const lider: Quem = { id: "l", nome: "Ana", lado: "equipe" };
const conv: Quem = { id: "c", nome: "Beto", lado: "convidado" };
let n = 0; const id = () => `i${++n}`;
const ok = (r: ReturnType<typeof aplicar>) => { if (!r.ok) throw new Error(r.erro); return r.plano; };

describe("plano ao vivo", () => {
  it("monta, revisa com perguntas, confirma dos dois lados", () => {
    let p: PlanoVivo = planoVazio();
    p = ok(aplicar(p, { a: "add", item: { o_que: "Subir 10 anúncios no ML", natureza: "dever" } }, lider, id));
    p = ok(aplicar(p, { a: "add", item: { o_que: "Frete grátis acima de R$ 79", natureza: "aprovado", etapa: "proxima_etapa" } }, lider, id));
    const r = aplicar(p, { a: "revisar" }, lider, id);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.perguntas?.[0]?.texto).toBe("“Subir 10 anúncios no ML”: quem fará e até quando?");
    p = ok(aplicar(p, { a: "editar", id: p.itens[0]!.id, item: { quem: "Beto", quando: "2026-12-20" } }, lider, id));
    p = ok(aplicar(p, { a: "revisar" }, lider, id));
    expect(p.fase).toBe("revisao");
    p = ok(aplicar(p, { a: "confirmar" }, lider, id, "2026-12-09T10:00:00Z"));
    expect(p.fase).toBe("revisao");
    p = ok(aplicar(p, { a: "confirmar" }, conv, id, "2026-12-09T10:01:00Z"));
    expect(p.fase).toBe("confirmado");
    expect(p.confirmacoes.convidado?.nome).toBe("Beto");
  });
  it("qualquer mudança depois de confirmar desfaz as confirmações", () => {
    let p = ok(aplicar(planoVazio(), { a: "add", item: { o_que: "X", natureza: "aprovado" } }, lider, id));
    p = ok(aplicar(p, { a: "revisar" }, lider, id)); p = ok(aplicar(p, { a: "confirmar" }, lider, id)); p = ok(aplicar(p, { a: "confirmar" }, conv, id));
    p = ok(aplicar(p, { a: "add", item: { o_que: "Y", natureza: "aprovado" } }, lider, id));
    expect(p.fase).toBe("revisao"); expect(p.confirmacoes).toEqual({});
  });
  it("convidado propõe e edita só o que propôs; não abre revisão", () => {
    let p = ok(aplicar(planoVazio(), { a: "add", item: { o_que: "do líder" } }, lider, id));
    p = ok(aplicar(p, { a: "add", item: { o_que: "do convidado" } }, conv, id));
    expect(aplicar(p, { a: "remover", id: p.itens[0]!.id }, conv, id).ok).toBe(false);
    expect(aplicar(p, { a: "remover", id: p.itens[1]!.id }, conv, id).ok).toBe(true);
    expect(aplicar(p, { a: "revisar" }, conv, id).ok).toBe(false);
  });
  it("decisão não pede quem/quando; data inválida não vale", () => {
    expect(faltasDoItem({ ...planoVazio().itens[0]!, id: "a", o_que: "ok", quem: "", quando: "", como: "", por_que: "", onde: "", quanto: "", etapa: "proximo_passo", natureza: "nao_aprovado", autor: lider })).toEqual([]);
    const p = ok(aplicar(planoVazio(), { a: "add", item: { o_que: "z", quem: "Ana", quando: "amanhã" } }, lider, id));
    expect(faltasDoItem(p.itens[0]!)).toEqual(["quando"]);
  });
  it("planoDe tolera lixo", () => {
    expect(planoDe(null).itens).toEqual([]);
    expect(planoDe({ itens: [{ id: "x", o_que: "a", natureza: "??" }], fase: "confirmado" }).itens[0]!.natureza).toBe("entrega");
  });
});
