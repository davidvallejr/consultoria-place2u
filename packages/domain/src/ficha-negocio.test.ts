import { describe, expect, it } from "vitest";
import { mesclarIA, mesclarManual, preenchidos } from "./ficha-negocio.ts";

describe("ficha do negócio", () => {
  const t = "2026-12-10T18:00:00Z";
  it("IA preenche o vazio e ignora lixo e chave desconhecida", () => {
    const r = mesclarIA({}, { dor: "não vende online", nicho: "N/A", qualquer: "x", objetivos: "" }, t);
    expect(r.ficha.dor).toEqual({ valor: "não vende online", origem: "ia", em: t });
    expect(r.ficha.nicho).toBeUndefined(); expect(r.mudou).toEqual(["dor"]);
  });
  it("IA nunca sobrescreve o que a pessoa digitou, mas atualiza o que ela mesma escreveu", () => {
    const base = mesclarManual({}, { dor: "fotos ruins" }, t);
    const r = mesclarIA({ ...base, nicho: { valor: "moda", origem: "ia", em: t } }, { dor: "outra coisa", nicho: "moda feminina" }, t);
    expect(r.ficha.dor.valor).toBe("fotos ruins"); expect(r.ficha.nicho.valor).toBe("moda feminina");
  });
  it("descarta \"não especificado\" e parecidos", () => {
    const r = mesclarIA({}, { valor: "não especificado", data_inicio: "Não mencionado.", prazo_contrato: "a definir", nicho: "moda" }, t);
    expect(Object.keys(r.ficha)).toEqual(["nicho"]);
  });
  it("manual vazio apaga e conta preenchidos", () => {
    const f = mesclarManual({ dor: { valor: "x", origem: "ia", em: t }, nicho: { valor: "y", origem: "ia", em: t } }, { dor: "" }, t);
    expect(f.dor).toBeUndefined(); expect(preenchidos(f)).toBe(1);
  });
});
