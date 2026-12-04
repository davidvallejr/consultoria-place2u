import { describe, expect, it } from "vitest";
import { tipoDoTitulo } from "./sync.service.ts";

describe("tipoDoTitulo", () => {
  it("lê o prefixo [Place2u] e cai em interno sem prefixo", () => {
    expect(tipoDoTitulo("[Place2u] Reunião — Acme × Marcos")).toBe("reuniao_cliente");
    expect(tipoDoTitulo("[Place2u] Gravação — Reels")).toBe("gravacao");
    expect(tipoDoTitulo("Almoço com fornecedor")).toBe("interno");
    expect(tipoDoTitulo("[Place2u] Coisa nova — x")).toBe("interno");
  });
});
