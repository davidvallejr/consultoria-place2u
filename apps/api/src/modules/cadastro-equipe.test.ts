import { describe, expect, it } from "vitest";
import { mesmoTelefone } from "./cadastro-equipe.routes.ts";

describe("WhatsApp do pedido × cadastro", () => {
  it("ignora formato, 55 e o nono dígito", () => {
    expect(mesmoTelefone("(13) 99999-1234", "5513999991234")).toBe(true);
    expect(mesmoTelefone("1399991234", "13 99999-1234")).toBe(true);
  });
  it("DDD diferente, número diferente ou vazio não confere", () => {
    expect(mesmoTelefone("11999991234", "13999991234")).toBe(false);
    expect(mesmoTelefone("13999991234", "13999991235")).toBe(false);
    expect(mesmoTelefone("", "")).toBe(false);
    expect(mesmoTelefone(null, "13999991234")).toBe(false);
  });
});
