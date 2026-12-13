import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

const f = vi.hoisted(() => ({ dir: "", socks: [] as any[], creds: {} as any, versoes: [] as any[] }));
vi.mock("../env.ts", async (orig) => { const m = await orig<any>(); f.dir = mkdtempSync(join(tmpdir(), "whats-")); return { ...m, env: { ...m.env, UPLOAD_DIR: join(f.dir, "uploads") } }; });
vi.mock("../lib/mensagens.ts", () => ({ mensagensLigadas: async () => false, descartarAtrasados: async () => 0 }));
vi.mock("@whiskeysockets/baileys", () => ({
  default: (o: any) => { const h: Record<string, any> = {}; const s = { o, user: { id: "5513999990000:1@s.whatsapp.net" }, ev: { on: (n: string, fn: any) => { h[n] = fn; } }, emitir: (n: string, v: any) => h[n]?.(v), logout: async () => {}, groupFetchAllParticipating: async () => ({}) }; f.socks.push(s); f.versoes.push(o.version); return s; },
  useMultiFileAuthState: async (p: string) => ({ state: { creds: f.creds }, saveCreds: async () => { await new Promise((r) => setTimeout(r, 30)); mkdirSync(p, { recursive: true }); writeFileSync(join(p, "creds.json"), "{}"); } }),
  fetchLatestBaileysVersion: async () => ({ version: [1, 0, 0] }), fetchLatestWaWebVersion: async () => ({ version: [2, 0, 0] }),
}));
const W = await import("./whatsapp.service.ts");
const fechar = (codigo?: number) => f.socks.at(-1).emitir("connection.update", { connection: "close", lastDisconnect: { error: { output: { statusCode: codigo } } } });
const cred = () => existsSync(join(f.dir, "whatsapp", "creds.json"));
beforeEach(async () => { await W.desconectarWhatsApp(); f.socks.length = 0; f.versoes.length = 0; f.creds = {}; });
afterAll(() => rmSync(f.dir, { recursive: true, force: true }));

describe("parear o número", () => {
  it("lê o código, o WhatsApp fecha com 515 e a conexão volta sozinha com o pareamento guardado", async () => {
    await Promise.all([W.conectarWhatsApp(), W.conectarWhatsApp()]); expect(f.socks.length).toBe(1);
    await f.socks[0].emitir("connection.update", { qr: "abc" }); expect(W.statusWhatsApp().status).toBe("qr");
    f.creds.me = { id: "5513999990000:1" }; f.socks[0].emitir("creds.update", {}); // grava em paralelo
    await fechar(515);
    expect(f.socks.length).toBe(2); expect(cred()).toBe(true); expect(f.versoes).toEqual([[2, 0, 0], [2, 0, 0]]);
    await f.socks[1].emitir("connection.update", { connection: "open" });
    expect(W.statusWhatsApp()).toMatchObject({ status: "conectado", numero: "5513999990000", erro: null });
  });
  it("código que ninguém leu avisa o que fazer; queda de rede não apaga o pareamento", async () => {
    await W.conectarWhatsApp(); await fechar(408);
    expect(W.statusWhatsApp()).toMatchObject({ status: "desconectado", erro: expect.stringContaining("venceu") });
    f.creds = { me: { id: "1" } }; await W.conectarWhatsApp(); f.socks.at(-1).emitir("creds.update", {}); await fechar(503);
    expect(cred()).toBe(true); expect(W.statusWhatsApp().erro).toContain("Tentando de novo");
  });
  it("desconectado no celular apaga as credenciais", async () => {
    f.creds = { me: { id: "1" } }; await W.conectarWhatsApp(); f.socks.at(-1).emitir("creds.update", {}); await fechar(401);
    expect(cred()).toBe(false); expect(W.statusWhatsApp().erro).toContain("desconectado no celular");
  });
});
