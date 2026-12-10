import { describe, expect, it } from "vitest";
import { ROTEIROS, TEXTO_SENHA, escolherRoteiro } from "./crise.ts";

describe("roteiros de crise", () => {
  it("escolhe o roteiro pela mensagem", () => {
    expect(escolherRoteiro("Minha conta foi SUSPENSA hoje cedo")?.id).toBe("suspensao");
    expect(escolherRoteiro("derrubaram 3 anúncios por denúncia de marca")?.id).toBe("anuncio_marca");
    expect(escolherRoteiro("o full está parado desde segunda")?.id).toBe("full");
    expect(escolherRoteiro("deu rejeição na nota fiscal, acho que é o certificado")?.id).toBe("nf_certificado");
    expect(escolherRoteiro("quero ativar o modo férias da loja dia 20")?.id).toBe("ferias");
    expect(escolherRoteiro("dezembro e férias, quero pausar a assessoria")?.id).toBe("pausa");
    expect(escolherRoteiro("conseguimos assessoria gratuita do ML")?.id).toBe("saida");
    expect(escolherRoteiro("não vamos renovar")?.id).toBe("saida");
    expect(escolherRoteiro("não vejo resultado nenhum, gastei muito")?.id).toBe("risco");
    expect(escolherRoteiro("minha conta foi suspensa, vou cancelar a assessoria")?.id).toBe("suspensao");
    expect(escolherRoteiro("vamos trocar de CNPJ mês que vem")?.id).toBe("cnpj");
    expect(escolherRoteiro("perdemos o acesso do colaborador")?.id).toBe("acesso_perdido");
    expect(escolherRoteiro("estamos sem caixa, volto em março")?.id).toBe("pausa");
    expect(escolherRoteiro("quero cancelar a assessoria")?.id).toBe("pausa");
    expect(escolherRoteiro("o prazo ficou apertado pra semana")).toBeNull();
    expect(escolherRoteiro("me manda a nota fiscal do boleto")).toBeNull();
    expect(escolherRoteiro("a nota fiscal não sai, dá erro")?.id).toBe("nf_certificado");
    expect(escolherRoteiro("bom dia, tudo certo?")).toBeNull();
  });
  it("nenhum texto ao cliente pede senha", () => {
    for (const r of [...ROTEIROS.map((x) => x.texto), TEXTO_SENHA]) expect(r).not.toMatch(/(?<!não )mande? (a |sua )?senha|me passa a senha/i);
  });
});
