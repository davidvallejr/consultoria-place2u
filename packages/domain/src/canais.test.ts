import { describe, expect, it } from "vitest";
import { PASSAGENS, PRAZOS, passagensDe, nivelCobranca, temSenha, vencimento } from "./canais.ts";

const sp = (s: string) => new Date(`${s}:00-03:00`);
describe("conversa da equipe", () => {
  it("prazo conta só hora útil", () => {
    expect(vencimento(sp("2026-12-11T17:00"), 2)).toEqual(sp("2026-12-14T10:00")); // sexta 17h → segunda 10h
    expect(vencimento(sp("2026-12-14T09:00"), 9)).toEqual(sp("2026-12-14T18:00"));
  });
  it("cobra o dono no vencimento e a gestão só depois de 1 dia útil", () => {
    const prazo = sp("2026-12-11T17:00");
    expect(nivelCobranca(prazo, prazo)).toBe(0);
    expect(nivelCobranca(prazo, sp("2026-12-13T12:00"))).toBe(1); // domingo
    expect(nivelCobranca(prazo, sp("2026-12-14T16:00"))).toBe(1);
    expect(nivelCobranca(prazo, sp("2026-12-14T17:30"))).toBe(2);
  });
  it("recusa senha e deixa passar o que só parece", () => {
    for (const t of ["senha: abc123", "Senha = 12345", "a senha é loja", "acesso da shopee Loja2026@ ok", "usuario / Cliente@123"]) expect(temSenha(t), t).toBe(true);
    for (const t of ["a senha dele não funciona", "pedi a senha ontem", "contato2@empresa.com.br", "https://meet.google.com/abc-defg-hij?x=1@2", "MLB5427220055 está pausado", "@ana123 consegue ver?", "R$1.200,00 em 3x"]) expect(temSenha(t), t).toBe(false);
  });
  it("passagens prontas: prazo existe, texto passa pela trava de senha e cada conversa recebe só as suas", () => {
    for (const p of PASSAGENS) { expect(PRAZOS.some((x) => x.horas === p.horas)).toBe(true); expect(temSenha(p.texto)).toBe(false); }
    expect(new Set(PASSAGENS.map((p) => p.id)).size).toBe(PASSAGENS.length);
    expect(passagensDe("vendas").every((p) => p.canal === "vendas")).toBe(true);
    expect(passagensDe("a1f57899-a69e-4364-81e0-8b55ed311b65")[0]!.id).toBe("contrato");
    expect(passagensDe("geral")).toEqual([]);
  });
});
