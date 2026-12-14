import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CENAS_GUIA, DURACAO_GUIA } from "../../../apps/web/src/lib/guia-video.ts";

/** a explicação do painel em vídeo: o que a tela precisa para a legenda acompanhar a fala e nada apontar para o vazio */
describe("explicação do painel em vídeo", () => {
  it("cada cena tem um corte por fala, em ordem, e a capa dentro do vídeo", () => {
    expect(CENAS_GUIA.length).toBe(10);
    for (const c of CENAS_GUIA) {
      expect(c.video.cortes.length, c.id).toBe(c.falas.length);
      expect([...c.video.cortes].sort((a, b) => a - b), c.id).toEqual(c.video.cortes);
      expect(c.video.cortes.at(-1)!, c.id).toBeLessThanOrEqual(1);
      expect(c.video.capa, c.id).toBeLessThan(c.video.dur);
    }
    expect(Math.round(DURACAO_GUIA)).toBe(145); // 2 min 25 s: mudou a duração, confira os cortes das falas
  });
  it("cada fala aponta para uma tela e um destaque que existem", () => {
    for (const c of CENAS_GUIA) for (const f of c.falas) {
      const tela = c.telas[f.tela];
      expect(tela, `${c.id}: tela ${f.tela}`).toBeTruthy();
      if (f.foco) expect(tela!.focos?.[f.foco], `${c.id}: destaque ${f.foco}`).toBeTruthy();
    }
  });
  it("os vídeos e as telas estão na pasta pública do site", () => {
    for (const c of CENAS_GUIA) for (const p of [c.video.src, ...c.telas.flatMap((t) => (t.src ? [t.src] : []))]) expect(existsSync(`apps/web/public${p}`), p).toBe(true);
  });
});
