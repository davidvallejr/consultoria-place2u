import { describe, expect, it } from "vitest";
import * as C from "./comunicacao.ts";

const q: C.Quem = { cliente: "Ana Souza", contrato: "consultoria", link: "https://x.test/meu" };
describe("comunicação com o cliente", () => {
  it("situação: nunca enviado, na fila, enviado, reenvio que falhou e item que mudou", () => {
    expect(C.situacao([], "1").status).toBe("nao_comunicado");
    expect(C.situacao([{ status: "cancelado", versao: "1" }], "1").status).toBe("nao_comunicado");
    expect(C.situacao([{ status: "na_fila", versao: "1" }, { status: "enviado", versao: "1" }], "1").status).toBe("na_fila");
    expect(C.situacao([{ status: "falhou", versao: "2" }, { status: "enviado", versao: "1" }], "2")).toEqual({ status: "enviado", rotulo: "Enviado", mudou: true });
    expect(C.situacao([{ status: "falhou", versao: "1" }], "1").status).toBe("falhou");
    expect(C.situacao([{ status: "enviado", versao: "1", entregue_em: "2026-01-01" }], "1").rotulo).toBe("Entregue");
    expect(C.situacao([{ status: "dispensado", versao: "1" }], "1").status).toBe("dispensado");
  });
  it("plano: consultoria abre pelo que o cliente faz; assessoria, pelo que a Place2u executa", () => {
    const d: C.Dados = { tipo: "plano", resumo: "Foco em margem.", decisoes: ["Pausar 3 anúncios"], dia: "2026-12-10", tarefas: [{ titulo: "Trocar fotos", responsavel: "cliente", prazo: "2026-12-20" }, { titulo: "Rever Ads", responsavel: "especialista" }] };
    const a = C.montar(d, q), b = C.montar(d, { ...q, contrato: "assessoria" });
    expect(a).toContain("Olá, Ana!"); expect(a).toContain("• Trocar fotos (até 20/12)"); expect(a).toContain(q.link);
    expect(a.indexOf("O que fica com você")).toBeLessThan(a.indexOf("O que a Place2u faz"));
    expect(b.indexOf("O que fica com você")).toBeGreaterThan(b.indexOf("O que a Place2u faz"));
  });
  it("entrega mostra quantidade, nota e link; relatório vai como foi revisado", () => {
    const t = C.montar({ tipo: "entrega", titulo: "Cadastros", quantidade: 15, nota: "Linha verão", link: "https://d.test/1" }, { ...q, contrato: "assessoria" });
    expect(t).toContain("*15 × Cadastros*"); expect(t).toContain("https://d.test/1");
    expect(C.montar({ tipo: "relatorio", texto: "revisado" }, q)).toBe("revisado");
  });
  it("link sem senha é reconhecido, e o do login não", () => {
    expect(C.temLinkSemSenha("veja https://x.test/c/AbCd1234_x")).toBe(true);
    expect(C.temLinkSemSenha("veja https://x.test/meu")).toBe(false);
  });
  it("agendado parado por mais de um dia não sai atrasado", () => {
    const agora = new Date("2026-12-15T12:00:00Z");
    expect(C.venceu("2026-12-15T09:00:00Z", agora)).toBe(false); expect(C.venceu("2026-12-14T09:00:00Z", agora)).toBe(true);
  });
});
