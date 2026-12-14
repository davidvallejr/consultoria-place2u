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
    expect(I.lerOcupados(t, "2026-12-01", "2026-12-31").map(({ uid, inicio, fim }) => ({ uid, inicio, fim }))).toEqual([{ uid: "e1@placeprime", inicio: "2026-12-11T13:00:00.000Z", fim: "2026-12-11T14:00:00.000Z" }]);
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

import { lerOcupados as lerOcupados2 } from "./ical.ts";
describe("detalhe do compromisso", () => {
  it("traz título, descrição (com quebras e vírgulas), local, organizador e convidados", () => {
    const ics = ["BEGIN:VCALENDAR", "BEGIN:VEVENT", "UID:abc@google.com", "DTSTART:20261215T130000Z", "DTEND:20261215T140000Z",
      "SUMMARY:Reunião Place2u & Loja da Maria", "DESCRIPTION:Lead quer vender no Meli\\, fatura 50k.\\nSDR: Julia", "LOCATION:Online",
      "ORGANIZER;CN=Julia:mailto:Julia@x.com", "ATTENDEE;CN=Maria:mailto:maria@loja.com", "END:VEVENT", "END:VCALENDAR"].join("\r\n");
    const [o] = lerOcupados2(ics, "2026-12-01T00:00:00Z", "2026-12-31T00:00:00Z");
    expect(o!.titulo).toBe("Reunião Place2u & Loja da Maria");
    expect(o!.descricao).toBe("Lead quer vender no Meli, fatura 50k.\nSDR: Julia");
    expect(o!.local).toBe("Online");
    expect(o!.organizador).toBe("julia@x.com");
    expect(o!.convidados).toEqual(["maria@loja.com"]);
  });
});

import { ehReuniao, tipoDoCompromisso, veioDoSistema } from "./ical.ts";
describe("compromisso de fora → evento", () => {
  it("reunião x pessoal e tipo pelo título", () => {
    expect(ehReuniao({ titulo: "Dentista", convidados: [], organizador: "eu@x.com" }, "eu@x.com")).toBe(false);
    expect(ehReuniao({ titulo: "Papo", convidados: ["lead@y.com"], organizador: "eu@x.com" }, "eu@x.com")).toBe(true);
    expect(ehReuniao({ titulo: "Call", local: "https://meet.google.com/abc" })).toBe(true);
    expect(tipoDoCompromisso("Reunião Place2u & Loja", true, false)).toBe("comercial");
    expect(tipoDoCompromisso("Growth — Loja X", true, false)).toBe("growth");
    expect(tipoDoCompromisso("Conversa com Maria", true, true)).toBe("comercial");
    expect(tipoDoCompromisso("Conversa com Maria", true, false)).toBe("reuniao_cliente");
    expect(tipoDoCompromisso("Dentista", false, true)).toBe("pessoal");
    expect(veioDoSistema({ uid: "e1@placeprime" })).toBe(true);
    expect(veioDoSistema({ uid: "x@google.com", descricao: "Sala PlaceMeet: https://a/sala/abcde" })).toBe(true);
  });
});

import { clientePeloTitulo, ehParticular } from "./ical.ts";
describe("agenda de trabalho e cliente pelo título", () => {
  const cl = [["Rudi dos Santos", "Rudi Servicos e Comercio"], ["Carlos", "Ouro Cão Pet Shop"], ["José", "D Calice"], ["Pedro", "Nort Sport Ltda"], ["Felipe", "Mundo Almeida Variedades Ltda"],
    ["Margarete", "Casa Lima"], ["Juliana", "Casa e Brasa (Consultoria)"], ["Larissa", "Perfumaria Carícia"], ["Marcos", "Machado Usinagem"]].map(([nome, empresa]) => ({ nome: nome!, empresa: empresa! }));
  const acha = (t: string) => clientePeloTitulo(t, cl)?.empresa ?? null;
  it("acha o cliente sem chutar", () => {
    expect(["Rudi", "Ouro Cão Bling", "D Calice", "NORT", "perfumaria caricia", "Machado", "Mundo Almeida - Alinhamento"].map(acha))
      .toEqual(["Rudi Servicos e Comercio", "Ouro Cão Pet Shop", "D Calice", "Nort Sport Ltda", "Perfumaria Carícia", "Machado Usinagem", "Mundo Almeida Variedades Ltda"]);
    expect(["Casa", "Aniversário Felipe", "Damar", "Reunião", "Almoço Rudi", "Machado de Assis livro"].map(acha)).toEqual([null, null, null, null, null, null]);
  });
  it("na agenda de trabalho tudo é reunião, menos o particular", () => {
    for (const t of ["Damar", "Brás Estampas", "Radar", "Comunicação", "Consultoria Loja X"]) expect(ehReuniao({ titulo: t }, null, true)).toBe(true);
    for (const t of ["Almoço", "Médico", "Pagar MEI", "Consulta Dra. Ana", "Buscar filha na escola"]) { expect(ehReuniao({ titulo: t }, null, true)).toBe(false); expect(ehParticular(t)).toBe(true); }
    expect(ehReuniao({ titulo: "Damar" })).toBe(false);
    expect(["RADAR", "Comunicação", "Análise Clientes Consultores", "Reunião Time Meli"].map((t) => tipoDoCompromisso(t, true, false))).toEqual(["interno", "interno", "interno", "interno"]);
    expect(tipoDoCompromisso("Damar", true, false)).toBe("reuniao_cliente");
  });
});

import { linkDoGoogle, semNome } from "./ical.ts";
describe("agenda que só libera livre/ocupado", () => {
  it("reconhece o compromisso sem nome sem confundir com título de verdade", () => {
    for (const t of ["Busy", " busy ", "Ocupado", "", null, undefined]) expect(semNome(t)).toBe(true);
    for (const t of ["Busy Bee Ltda", "Ocupado com o Rudi", "Radar"]) expect(semNome(t)).toBe(false);
  });
  it("separa o endereço público do secreto e sabe de qual agenda é", () => {
    expect(linkDoGoogle("https://calendar.google.com/calendar/ical/Ana%40x.com/public/basic.ics")).toEqual({ agenda: "ana@x.com", publico: true });
    expect(linkDoGoogle("https://calendar.google.com/calendar/ical/ana%40x.com/private-abc/basic.ics")).toEqual({ agenda: "ana@x.com", publico: false });
    expect(linkDoGoogle("https://outlook.office365.com/owa/calendar/x/calendar.ics")).toBeNull();
    expect(linkDoGoogle("https://google.com.golpe.com/calendar/ical/a/public/basic.ics")).toBeNull();
  });
});
