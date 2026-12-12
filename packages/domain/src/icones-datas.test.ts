import { describe, expect, it } from "vitest";
import { iconeDaData } from "./icones-datas.ts";
describe("ícone pelo nome da data", () => {
  it("cada evento com o seu; desconhecido usa o tipo", () => {
    const i = (t: string, tipo = "evento") => iconeDaData(t, tipo);
    expect([i("Meli XP"), i("Mercado Livre Experience 2027"), i("Amazon SPN"), i("Amazon Day"), i("Prime Day"), i("Black Friday"), i("Fórum E-Commerce Brasil"), i("VTEX Day"), i("E-Commerce Connect Brasil"), i("9.9 (Shopee)"), i("12.12")])
      .toEqual(["Handshake", "Handshake", "Network", "Package", "Package", "BadgePercent", "Mic", "ShoppingCart", "Globe", "Zap", "Zap"]);
    expect([i("Dia das Mães"), i("Dia dos Pais"), i("Independência do Brasil"), i("Natal"), i("Confraternização Place2u", "festa"), i("Feira do Sul", "feira"), i("Reunião geral", "outro")]).toEqual(["Flower2", "Watch", "Flag", "TreePine", "Martini", "MapPin", "CalendarDays"]);
  });
});
