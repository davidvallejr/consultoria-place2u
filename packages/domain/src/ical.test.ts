import { describe, it, expect } from "vitest";
import * as I from "./ical.ts";

const cal = (corpo: string) => `BEGIN:VCALENDAR\r\nVERSION:2.0\r\n${corpo}\r\nEND:VCALENDAR\r\n`;

describe("iCal da agenda individual", () => {
  it("gera feed válido, escapa texto e dobra linhas longas", () => {
    const t = I.gerarIcs({ nome: "Agenda · Ana", agora: new Date("2026-12-10T12:00:00Z"), eventos: [{ uid: "e1@placeprime", inicio: "2026-12-11T13:00:00.000Z", fim: "2026-12-11T14:00:00.000Z", titulo: "Reunião, Loja; Teste", descricao: "linha1\nlinha2 " + "x".repeat(120) }] });
    expect(t).toContain("BEGIN:VCALENDAR\r\n");
    expect(t).toContain("DTSTART:20261211T130000Z");
    expect(t).toContain(String.raw`SUMMARY:Reunião\, Loja\; Teste`);
    expect(t.split("\r\n").every((l) => new TextEncoder().encode(l).length <= 75)).toBe(true);
    // o próprio leitor entende o que gera
    expect(I.lerOcupados(t, "2026-12-01", "2026-12-31")).toEqual([{ uid: "e1@placeprime", inicio: "2026-12-11T13:00:00.000Z", fim: "2026-12-11T14:00:00.000Z" }]);
  });

  it("TZID de São Paulo, UTC, Outlook (nome do Windows) e DURATION", () => {
    const t = cal([
      "BEGIN:VEVENT", "UID:a", "DTSTART;TZID=America/Sao_Paulo:20261211T100000", "DTEND;TZID=America/Sao_Paulo:20261211T110000", "END:VEVENT",
      "BEGIN:VEVENT", "UID:b", "DTSTART:20261211T150000Z", "DURATION:PT30M", "END:VEVENT",
      "BEGIN:VEVENT", "UID:c", "DTSTART;TZID=E. South America Standard Time:20261212T090000", "DTEND;TZID=E. South America Standard Time:20261212T093000", "END:VEVENT",
    ].join("\r\n"));
    const r = I.lerOcupados(t, "2026-12-10", "2026-12-13");
    expect(r.map((x) => [x.uid, x.inicio, x.fim])).toEqual([
      ["a", "2026-12-11T13:00:00.000Z", "2026-12-11T14:00:00.000Z"],
      ["b", "2026-12-11T15:00:00.000Z", "2026-12-11T15:30:00.000Z"],
      ["c", "2026-12-12T12:00:00.000Z", "2026-12-12T12:30:00.000Z"],
    ]);
  });

  it("ignora cancelado, livre (TRANSPARENT), dia inteiro e fora do período; desdobra linhas", () => {
    const t = cal([
      "BEGIN:VEVENT", "UID:x1", "STATUS:CANCELLED", "DTSTART:20261211T150000Z", "DTEND:20261211T160000Z", "END:VEVENT",
      "BEGIN:VEVENT", "UID:x2", "TRANSP:TRANSPARENT", "DTSTART:20261211T150000Z", "DTEND:20261211T160000Z", "END:VEVENT",
      "BEGIN:VEVENT", "UID:x3", "DTSTART;VALUE=DATE:20261211", "DTEND;VALUE=DATE:20261212", "END:VEVENT",
      "BEGIN:VEVENT", "UID:x4", "DTSTART:20270111T150000Z", "DTEND:20270111T160000Z", "END:VEVENT",
      "BEGIN:VEVENT", "UID:ok", "SUMMARY:linha comprida", " continua", "DTSTART:20261211T170000Z", "DTEND:20261211T180000Z", "BEGIN:VALARM", "TRIGGER:-PT10M", "END:VALARM", "END:VEVENT",
    ].join("\r\n"));
    expect(I.lerOcupados(t, "2026-12-10", "2026-12-20").map((x) => x.uid)).toEqual(["ok"]);
  });

  it("recorrência semanal com BYDAY, EXDATE e exceção movida (RECURRENCE-ID)", () => {
    const t = cal([
      "BEGIN:VEVENT", "UID:daily", "DTSTART;TZID=America/Sao_Paulo:20261207T090000", "DTEND;TZID=America/Sao_Paulo:20261207T093000",
      "RRULE:FREQ=WEEKLY;BYDAY=MO,WE,FR;COUNT=6", "EXDATE;TZID=America/Sao_Paulo:20261209T090000", "END:VEVENT",
      "BEGIN:VEVENT", "UID:daily", "RECURRENCE-ID;TZID=America/Sao_Paulo:20261211T090000", "DTSTART;TZID=America/Sao_Paulo:20261211T140000", "DTEND;TZID=America/Sao_Paulo:20261211T143000", "END:VEVENT",
    ].join("\r\n"));
    const r = I.lerOcupados(t, "2026-12-01", "2026-12-31").map((x) => x.inicio);
    // seg 7, (qua 9 excluída), sex 11 movida para 14h, seg 14, qua 16, sex 18 → COUNT=6 conta a excluída e a movida
    expect(r).toEqual(["2026-12-07T12:00:00.000Z", "2026-12-11T17:00:00.000Z", "2026-12-14T12:00:00.000Z", "2026-12-16T12:00:00.000Z", "2026-12-18T12:00:00.000Z"]);
  });

  it("diária com UNTIL, mensal na 1ª segunda e mensal por dia", () => {
    const t = cal([
      "BEGIN:VEVENT", "UID:d", "DTSTART:20261201T110000Z", "DTEND:20261201T113000Z", "RRULE:FREQ=DAILY;INTERVAL=2;UNTIL=20261207T235959Z", "END:VEVENT",
      "BEGIN:VEVENT", "UID:m", "DTSTART;TZID=America/Sao_Paulo:20261207T100000", "DTEND;TZID=America/Sao_Paulo:20261207T110000", "RRULE:FREQ=MONTHLY;BYDAY=1MO", "END:VEVENT",
      "BEGIN:VEVENT", "UID:n", "DTSTART:20261231T120000Z", "DTEND:20261231T130000Z", "RRULE:FREQ=MONTHLY", "END:VEVENT",
    ].join("\r\n"));
    const r = I.lerOcupados(t, "2026-12-01", "2027-03-15");
    expect(r.filter((x) => x.uid.startsWith("d#")).map((x) => x.inicio.slice(0, 10))).toEqual(["2026-12-01", "2026-12-03", "2026-12-05", "2026-12-07"]);
    expect(r.filter((x) => x.uid.startsWith("m#")).map((x) => x.inicio.slice(0, 10))).toEqual(["2026-12-07", "2027-01-04", "2027-02-01", "2027-03-01"]);
    expect(r.filter((x) => x.uid.startsWith("n#")).map((x) => x.inicio.slice(0, 10))).toEqual(["2026-12-31", "2027-01-31", "2027-03-31"].filter((d) => d <= "2027-03-15"));
  });

  it("recusa o que não é iCal; URL: webcal vira https, http e credencial na URL recusados, máscara", () => {
    expect(() => I.lerOcupados("<html>", "2026-12-01", "2026-12-31")).toThrow(/iCal/);
    expect(I.normalizarUrlIcs("webcal://p01-caldav.icloud.com/published/2/abc")).toBe("https://p01-caldav.icloud.com/published/2/abc");
    expect(I.normalizarUrlIcs("http://x.com/a.ics")).toBeNull();
    expect(I.normalizarUrlIcs("https://u:p@x.com/a.ics")).toBeNull();
    expect(I.mascararUrlIcs("https://calendar.google.com/calendar/ical/ana%40x.com/private-abc123/basic.ics")).toBe("calendar.google.com/…ic.ics");
  });
});
