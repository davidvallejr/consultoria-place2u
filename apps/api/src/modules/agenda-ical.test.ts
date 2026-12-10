import { describe, it, expect, afterEach } from "vitest";
import { baixarIcs, ipInterno, __usarFetchIcal } from "./agenda-ical.service.ts";

afterEach(() => __usarFetchIcal(null));
const ICS = "BEGIN:VCALENDAR\r\nVERSION:2.0\r\nEND:VCALENDAR\r\n";

describe("agendas de fora (iCal): leitura segura", () => {
  it("endereços internos são recusados (SSRF)", async () => {
    for (const ip of ["127.0.0.1", "10.1.2.3", "172.20.0.5", "192.168.0.1", "169.254.169.254", "100.64.0.1", "0.0.0.0", "::1", "fd00::1", "::ffff:10.0.0.1"]) expect(ipInterno(ip)).toBe(true);
    for (const ip of ["8.8.8.8", "142.250.79.46", "2800:3f0:4001::200e"]) expect(ipInterno(ip)).toBe(false);
    await expect(baixarIcs("https://127.0.0.1/a.ics")).rejects.toThrow(/não permitido/);
    await expect(baixarIcs("https://[::1]/a.ics")).rejects.toThrow(/não permitido/);
  });
  it("só https/webcal; webcal vira https; segue redirecionamento https e recusa http", async () => {
    await expect(baixarIcs("http://exemplo.com/a.ics")).rejects.toThrow(/https/);
    const pedidos: string[] = [];
    __usarFetchIcal((async (url: string) => {
      pedidos.push(url);
      if (url.endsWith("/a.ics")) return new Response(null, { status: 302, headers: { location: "https://cdn.exemplo.com/b.ics" } });
      if (url.endsWith("/b.ics")) return new Response(ICS, { status: 200 });
      return new Response(null, { status: 302, headers: { location: "http://inseguro.com/c.ics" } });
    }) as unknown as typeof fetch);
    expect(await baixarIcs("webcal://exemplo.com/a.ics")).toBe(ICS);
    expect(pedidos).toEqual(["https://exemplo.com/a.ics", "https://cdn.exemplo.com/b.ics"]);
    await expect(baixarIcs("https://exemplo.com/x.ics")).rejects.toThrow(/sem https/);
  });
  it("404/403 explicam o link secreto; mais de 5 MB é recusado", async () => {
    __usarFetchIcal((async () => new Response("não", { status: 404 })) as unknown as typeof fetch);
    await expect(baixarIcs("https://exemplo.com/a.ics")).rejects.toThrow(/SECRETO/);
    __usarFetchIcal((async () => new Response("x".repeat(5 * 1024 * 1024 + 10), { status: 200 })) as unknown as typeof fetch);
    await expect(baixarIcs("https://exemplo.com/a.ics")).rejects.toThrow(/5 MB/);
  });
});
