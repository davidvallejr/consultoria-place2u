import { describe, expect, it } from "vitest";
import { telefoneWhats, textoEvento } from "./avisos.service.ts";

describe("avisos", () => {
  it("normaliza telefone BR para E.164 sem +", () => {
    expect(telefoneWhats("(13) 99630-8513")).toBe("5513996308513");
    expect(telefoneWhats("5513996308513")).toBe("5513996308513");
    expect(telefoneWhats("")).toBeNull();
  });
  it("monta o texto do lembrete com cliente, especialista, hora e Meet", () => {
    const t = textoEvento("lembrete 1h", { tipo: "reuniao_cliente", inicio: "2026-03-09T12:00:00.000Z", cliente: "Ana", empresa: "Acme", especialista: "Marcos", meet_link: "https://meet.google.com/abc-defg-hij" });
    expect(t).toContain("Reunião em 1 hora: Acme × Marcos");
    expect(t).toContain("09:00");
    expect(t).toContain("meet.google.com");
  });
});
