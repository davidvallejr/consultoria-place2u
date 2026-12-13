import { describe, expect, it } from "vitest";
import { aoFechar, esperaReligar } from "./whatsapp.ts";
describe("conexão do WhatsApp que fecha", () => {
  it("o 515 logo depois de ler o código não apaga o pareamento: volta na hora", () => {
    expect(aoFechar({ codigo: 515, pareado: true }).acao).toBe("ja"); expect(aoFechar({ codigo: 515, pareado: false }).acao).toBe("ja");
  });
  it("queda de rede de número pareado religa; só logout ou código vencido apagam", () => {
    for (const codigo of [408, 428, 500, 503, 405, undefined]) expect(aoFechar({ codigo, pareado: true }).acao).toBe("religar");
    expect(aoFechar({ codigo: 401, pareado: true }).acao).toBe("apagar"); expect(aoFechar({ codigo: 408, pareado: false }).acao).toBe("apagar");
    expect(aoFechar({ codigo: 440, pareado: true }).acao).toBe("parar"); expect(aoFechar({ codigo: 428, pareado: true, proposital: true })).toEqual({ acao: "parar", erro: null });
  });
  it("as tentativas vão se espaçando até 5 min", () => expect([0, 1, 2, 50].map(esperaReligar)).toEqual([5_000, 10_000, 20_000, 300_000]));
});
