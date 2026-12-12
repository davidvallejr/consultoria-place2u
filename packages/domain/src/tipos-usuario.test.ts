import { describe, expect, it } from "vitest";
import { EQUIPE_DO_HEAD, alcancaPessoa, PADRAO, TELAS, TIPOS_USUARIO, bloqueioTela, diferencas, telaDaRota, telasDoTipo, tipoDoUsuario } from "./tipos-usuario.ts";

describe("tipo de usuário", () => {
  it("sai do perfil e do cargo, e a escolha da diretoria vale mais", () => {
    expect(tipoDoUsuario({ papel: "especialista", cargo: "Consultor Especialista" })).toBe("consultor");
    expect(tipoDoUsuario({ papel: "especialista", cargo: "Sucesso do cliente" })).toBe("cs");
    expect(tipoDoUsuario({ papel: "especialista", cargo: "Comercial" })).toBe("closer");
    expect(tipoDoUsuario({ papel: "especialista", cargo: "Head" })).toBe("head");
    expect(tipoDoUsuario({ papel: "especialista", cargo: "Comercial", tipo_uso: "sdr" })).toBe("sdr");
  });
  it("diretoria nunca é restringida e ninguém vira diretoria pelo tipo", () => {
    expect(tipoDoUsuario({ papel: "admin", tipo_uso: "sdr" })).toBe("diretoria");
    expect(tipoDoUsuario({ papel: "especialista", cargo: "Analista", tipo_uso: "diretoria" })).toBe("analista");
    expect(Object.values(telasDoTipo("diretoria", { diretoria: { "/clientes": "nao" } })).every((n) => n === "editar")).toBe(true);
  });
});

describe("telas por tipo", () => {
  it("o padrão só cita telas que existem", () => {
    for (const m of Object.values(PADRAO)) for (const id of Object.keys(m)) expect(TELAS.some((t) => t.id === id)).toBe(true);
    for (const t of TIPOS_USUARIO) expect(Object.keys(telasDoTipo(t.id))).toHaveLength(TELAS.length);
  });
  it("operação não vê multicalendário nem gestão; o gravado vale mais que o padrão", () => {
    for (const t of ["consultor", "analista", "cs", "growth", "closer", "sdr"] as const) { expect(telasDoTipo(t)["/agenda"]).toBe("nao"); expect(telasDoTipo(t)["/gestao"]).toBe("nao"); }
    expect(telasDoTipo("consultor", { consultor: { "/gestao": "editar" } })["/gestao"]).toBe("editar");
  });
  it("outra consultoria (white label) não herda as restrições da Place2u", () => { expect(telasDoTipo("sdr", null, false)["/gestao"]).toBe("editar"); });
  it("grava só as diferenças e ignora tela desconhecida", () => {
    const m = { ...telasDoTipo("sdr"), "/gestao": "editar" as const, "/inventada": "editar" as const };
    expect(diferencas("sdr", m)).toEqual({ "/gestao": "editar" });
  });
});

describe("heads de área", () => {
  const AREAS = ["head_marketing", "head_produto", "head_canais", "head_cs", "head_comercial"] as const;
  it("todos lideram, veem a agenda da equipe e não veem prestadores", () => {
    for (const t of AREAS) { const m = telasDoTipo(t); expect(TIPOS_USUARIO.find((x) => x.id === t)).toMatchObject({ papel: "head", lidera: true }); expect(m["/agenda"]).toBe("editar"); expect(m["/prestadores"]).toBe("nao"); expect(m["/prestadores/notas"]).toBe("nao"); }
  });
  it("cada um com o que é da área", () => {
    expect(telasDoTipo("head_marketing")).toMatchObject({ "/gravar": "editar", "/clientes": "nao", "/placepay": "nao", "/mensagens": "nao" });
    expect(telasDoTipo("head_comercial")).toMatchObject({ "/placepay": "editar", "/propostas": "editar", "/gestao": "nao" });
    expect(telasDoTipo("head_cs")).toMatchObject({ "/atendimento": "editar", "/placepay": "nao" });
    expect(telasDoTipo("head_produto")["/desenvolvimento"]).toBe("nao");
  });
  it("no acompanhamento só alcança a própria equipe, nunca outro head nem a diretoria", () => {
    expect(alcancaPessoa("head_marketing", { papel: "marketing" })).toBe(true);
    expect(alcancaPessoa("head_marketing", { papel: "especialista", cargo: "Consultor" })).toBe(false);
    expect(alcancaPessoa("head_comercial", { papel: "especialista", cargo: "Comercial", tipo_uso: "sdr" })).toBe(true);
    expect(alcancaPessoa("head_canais", { papel: "especialista", cargo: "Analista" })).toBe(true);
    expect(alcancaPessoa("head_cs", { papel: "especialista", cargo: "Atendimento" })).toBe(true);
    for (const t of Object.keys(EQUIPE_DO_HEAD) as (typeof AREAS)[number][]) { expect(alcancaPessoa(t, { papel: "admin" })).toBe(false); expect(alcancaPessoa(t, { papel: "head" })).toBe(false); }
    expect(alcancaPessoa("head", { papel: "head" })).toBe(true);
    expect(alcancaPessoa("diretoria", { papel: "admin" })).toBe(true);
  });
});

describe("gravar conteúdo", () => {
  it("só diretoria e Marketing, mesmo que a configuração tente liberar para outro", () => {
    const veem = TIPOS_USUARIO.filter((t) => telasDoTipo(t.id, { [t.id]: { "/gravar": "editar" } })["/gravar"] === "editar").map((t) => t.id);
    expect(veem).toEqual(["diretoria", "head_marketing", "marketing"]);
    expect(bloqueioTela(telasDoTipo("head"), "/api/slots/gravacao", "GET")).toMatch(/não está liberada/);
    expect(bloqueioTela(telasDoTipo("head"), "/api/slots", "GET")).toBeNull();
    expect(bloqueioTela(telasDoTipo("marketing"), "/api/slots/gravacao", "GET")).toBeNull();
  });
});

describe("trava da API", () => {
  const sem = (id: string, n: "nao" | "ver") => ({ ...telasDoTipo("diretoria"), [id]: n });
  it("nao bloqueia tudo da tela; ver bloqueia só a escrita", () => {
    expect(bloqueioTela(sem("/mensagens", "nao"), "/api/conversas", "GET")).toMatch(/não está liberada/);
    expect(bloqueioTela(sem("/mensagens", "ver"), "/api/conversas", "GET")).toBeNull();
    expect(bloqueioTela(sem("/mensagens", "ver"), "/api/conversas/1/mensagens", "POST")).toMatch(/não altera/);
  });
  it("o que outras telas leem continua legível", () => {
    const consultor = telasDoTipo("consultor");
    expect(bloqueioTela(consultor, "/api/contratos", "GET")).toBeNull();
    expect(bloqueioTela(consultor, "/api/contratos/0b0e7a2c-1111-4222-8333-444455556666/diagnosticos", "POST")).toBeNull();
    expect(bloqueioTela(consultor, "/api/contratos", "POST")).toMatch(/Contratos/);
    expect(bloqueioTela(telasDoTipo("sdr"), "/api/atendimento/sino", "GET")).toBeNull();
    expect(bloqueioTela(telasDoTipo("analista"), "/api/treinos/abc/aplicar", "POST")).toBeNull();
    expect(bloqueioTela(telasDoTipo("consultor"), "/api/desenvolvimento/pessoas/1", "GET")).toBeNull();
    expect(bloqueioTela(telasDoTipo("consultor"), "/api/desenvolvimento", "GET")).toMatch(/não está liberada/);
  });
  it("cadastro e notas dos prestadores são separados", () => {
    const t = sem("/prestadores", "nao");
    expect(bloqueioTela(t, "/api/prestadores-pj", "GET")).not.toBeNull();
    expect(bloqueioTela(t, "/api/prestadores-pj/mes", "GET")).toBeNull();
    expect(bloqueioTela(sem("/prestadores/notas", "nao"), "/api/prestadores-pj/abc/notas", "POST")).not.toBeNull();
    expect(bloqueioTela(sem("/prestadores/notas", "nao"), "/api/prestadores-pj/abc", "PATCH")).toBeNull();
  });
  it("rotas de detalhe ficam com a regra da própria API", () => {
    expect(telaDaRota("/clientes")).toBe("/clientes");
    expect(telaDaRota("/clientes/123")).toBeNull();
    expect(telaDaRota("/agenda/equipe")).toBe("/agenda");
    expect(telaDaRota("/financeiro/pagar")).toBe("/financeiro");
  });
});
