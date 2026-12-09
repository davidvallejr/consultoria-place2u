import { describe, expect, it } from "vitest";
import { rotaNormal } from "./presenca.ts";
describe("rotaNormal", () => {
  it("tira ids, tokens e query", () => {
    expect(rotaNormal("/c/02c94566b8b97f3d840c116b/r/37a6b74e-cff4-4ddb-95cb-edd17f3a596b?x=1")).toBe("/c/:token/r/:id");
    expect(rotaNormal("/sala/ad512b08cb")).toBe("/sala/:codigo");
    expect(rotaNormal("/agenda/")).toBe("/agenda");
    expect(rotaNormal("/")).toBe("/");
  });
});
