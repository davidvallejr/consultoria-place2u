/** Link público (secreto) da agenda individual: GET /api/public/agenda/<token>.ics — Google/Apple/Outlook assinam por aqui. */
import { Hono } from "hono";
import { rateLimit } from "../lib/ratelimit.ts";
import { feedDaPessoa } from "./agenda-ical.service.ts";
import { feedDatasImportantes } from "./datas-importantes.service.ts";

export const agendaIcalPublicRoutes = new Hono();

agendaIcalPublicRoutes.get("/agenda/:arquivo", rateLimit("ical-feed", 120, 60_000), async (c) => {
  const token = c.req.param("arquivo").replace(/\.ics$/i, "");
  const ics = await feedDaPessoa(token);
  if (!ics) return c.text("Agenda não encontrada.", 404);
  return c.body(ics, 200, {
    "content-type": "text/calendar; charset=utf-8",
    "content-disposition": 'inline; filename="agenda.ics"',
    "cache-control": "private, max-age=300",
    "x-robots-tag": "noindex",
  });
});

/** Feed iCal das datas importantes (Black Friday, Dia das Mães…) — para assinar no iPhone/Outlook/Google Calendar. */
agendaIcalPublicRoutes.get("/datas-importantes/:arquivo", rateLimit("ical-datas", 120, 60_000), async (c) => {
  const token = c.req.param("arquivo").replace(/\.ics$/i, "");
  const ics = await feedDatasImportantes(token);
  if (!ics) return c.text("Calendário não encontrado.", 404);
  return c.body(ics, 200, {
    "content-type": "text/calendar; charset=utf-8",
    "content-disposition": 'inline; filename="datas-importantes.ics"',
    "cache-control": "private, max-age=300",
    "x-robots-tag": "noindex",
  });
});
