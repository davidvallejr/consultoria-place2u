import { describe, expect, it } from "vitest";
import { aceitarBatimento, alcance, cobertos, fonteDoVideo, juntar, mmss, podeConcluir, videosDosBlocos } from "./video.ts";

describe("vídeo medido", () => {
  it("junta trechos e conta segundos únicos", () => {
    expect(juntar([[10, 20], [0, 10.5], [30, 40], [19, 25]])).toEqual([[0, 25], [30, 40]]);
    expect(cobertos(juntar([[0, 60], [0, 60], [30, 90]]))).toBe(90); // rever não conta duas vezes
    expect(alcance([[0, 25], [30, 40]])).toBe(40);
  });
  it("recusa batimento que assiste mais rápido que 1,5x o relógio", () => {
    const t0 = 1_000_000;
    const ok = aceitarBatimento([[0, 60]], [[60, 75]], { duracao: 900, ultimoEm: t0, agora: t0 + 10_000 });
    expect(ok.recusado).toBe(false); expect(ok.assistido).toBe(75);
    const pulo = aceitarBatimento([[0, 60]], [[60, 840]], { duracao: 900, ultimoEm: t0, agora: t0 + 10_000 });
    expect(pulo.recusado).toBe(true); expect(pulo.assistido).toBe(60);
    expect(aceitarBatimento([], [[0, 5000]], { duracao: 900, ultimoEm: null, agora: t0 }).recusado).toBe(true);
  });
  it("só conclui com 85%: 2 de 15 minutos não conclui", () => {
    expect(podeConcluir(120, 900)).toBe(false);
    expect(podeConcluir(765, 900)).toBe(true);
    expect(podeConcluir(10, 0)).toBe(false);
    expect(mmss(125)).toBe("2:05"); expect(mmss(3725)).toBe("1:02:05");
  });
  it("sabe o que dá para medir", () => {
    expect(fonteDoVideo("https://youtu.be/abcdef123")).toEqual({ tipo: "youtube", id: "abcdef123" });
    expect(fonteDoVideo("https://vimeo.com/12345")).toEqual({ tipo: "vimeo", id: "12345" });
    expect(fonteDoVideo("/files/tarefas/x.mp4", "video")).toEqual({ tipo: "arquivo", url: "/files/tarefas/x.mp4" });
    expect(fonteDoVideo("https://www.loom.com/share/abc")).toBeNull();
    expect(videosDosBlocos([{ id: "b1", tipo: "texto" }, { id: "b2", tipo: "link", url: "https://youtu.be/abcdef123", legenda: "XPTO 14 Amazon" }]).map((v) => v.bloco_id)).toEqual(["b2"]);
  });
  it("áudio é medido como vídeo; arquivo para baixar não", () => {
    expect(fonteDoVideo("/files/cursos/a.m4a", "audio")).toEqual({ tipo: "arquivo", url: "/files/cursos/a.m4a", audio: true });
    expect(fonteDoVideo("https://x.com/podcast.mp3?v=1", "link")).toEqual({ tipo: "arquivo", url: "https://x.com/podcast.mp3?v=1", audio: true });
    expect(fonteDoVideo("/files/tarefas/x.mp4", "video")).not.toHaveProperty("audio");
    expect(fonteDoVideo("/files/tarefas/modelo.pdf", "arquivo")).toBeNull();
    expect(fonteDoVideo("/files/tarefas/a.mp3", "arquivo")).toBeNull();
    const vs = videosDosBlocos([{ id: "a", tipo: "audio", url: "/files/t/a.mp3" }, { id: "f", tipo: "arquivo", url: "/files/t/m.xlsx", legenda: "Planilha" }, { id: "v", tipo: "video", url: "/files/t/v.mp4", legenda: "Aula" }]);
    expect(vs).toEqual([{ bloco_id: "a", url: "/files/t/a.mp3", titulo: "áudio" }, { bloco_id: "v", url: "/files/t/v.mp4", titulo: "Aula" }]);
  });
});

import { AUTOMACOES_PADRAO, preencher } from "./automacoes.ts";
describe("aviso de vídeo não assistido", () => {
  it("nasce desligado nos três canais e diz o que foi visto", () => {
    const fl = AUTOMACOES_PADRAO.filter((a) => a.evento === "video.incompleto");
    expect(fl.map((a) => a.para).sort()).toEqual(["cliente", "cliente_email", "discord"]);
    expect(fl.every((a) => !a.ativo)).toBe(true);
    const t = preencher(fl.find((a) => a.para === "cliente")!.mensagem, { cliente: "Geraldo", pessoa: "Ana", video: "XPTO 14 Amazon", percentual: 13, assistido: "2:00", duracao: "15:00", parou_em: "2:00", motivo: "Tentou marcar como concluído sem ter assistido o vídeo.", link_cliente: "https://x/c/t" });
    expect(t).toContain("Ana abriu o vídeo “XPTO 14 Amazon” e assistiu 13% (2:00 de 15:00)");
    expect(t).toContain("pelo menos 85%");
  });
});
