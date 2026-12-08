/**
 * Traz as agendas reais da equipe para o multicalendário (eventos com origem google_sync).
 *   data/agendas/<email>.json  resposta do Google events.list de cada pessoa ({ summary: e-mail da agenda, accessRole, events[] }),
 *   lida pelo conector do Google Agenda de quem tem as agendas compartilhadas. accessRole freeBusyReader = só "Ocupado".
 * Casa a agenda com especialistas.email_google. Por evento (dia inteiro e "livre" ficam de fora):
 *   título com o nome de um cliente → reunião do cliente (consultoria/assessoria pelo título), com cliente e contrato ativo;
 *   "Reunião Place2u & …" → fechamento; treinamento; gravação; rotina da equipe (radar, daily, check-in, 1:1…) → interno;
 *   o resto → pessoal, mostrado como "Ocupado" (o título não aparece).
 * Idempotente: mesmo google_event_id só atualiza hora/título. Choque de horário na mesma pessoa: fica o primeiro
 * (reuniões de cliente entram antes). Nunca manda aviso.
 */
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { sql } from "./db.ts";
import { migrate } from "./migrate.ts";
import { tipoDoTitulo } from "./modules/sync.service.ts";

type Row = Record<string, any>;
const DIR = "../../data/agendas";
const norm = (s: string) => (s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();
const ROTINA = /radar|daily|check ?in|check ?out|checkout|alinhamento|1 1|comunicacao|analise clientes|mapeamento|mesa estrategica|planejamento|time meli|diretoria|analistas|revisao do dia|organizar agenda|mercado livre|webinar|cleanup|repasse|metodo|sistema/;
const RUIDO = /\b(reuniao|consultoria|assessoria|mensal|place2u|com|de|da|do)\b/g;

export function classificar(titulo: string, cliente: boolean) {
  const t = norm(titulo);
  if (cliente) return /consultoria/.test(t) ? "encontro_consultoria" : /assessoria/.test(t) ? "assessoria" : "reuniao_cliente";
  if (/reuniao place2u/.test(t)) return "fechamento";
  if (/treinamento/.test(t)) return "treinamento";
  if (/gravac/.test(t)) return "gravacao";
  if (ROTINA.test(t)) return "interno";
  return tipoDoTitulo(titulo, true);
}

await migrate(() => {});
if (!existsSync(DIR)) { console.error(`${DIR} não encontrado.`); process.exit(1); }
const equipe = new Map((await sql<Row[]>`SELECT id, nome, lower(email_google) AS email FROM especialistas WHERE email_google IS NOT NULL`).map((e) => [e.email, e]));
// clientes com contrato ativo: chave = empresa (ou nome) normalizada
const clientes = (await sql<Row[]>`SELECT cl.id, coalesce(nullif(cl.empresa, ''), cl.nome) AS nome,
    array_agg(k.id ORDER BY k.inicio DESC) AS contratos, array_agg(k.especialista_id ORDER BY k.inicio DESC) AS donos
  FROM clientes cl JOIN contratos k ON k.cliente_id = cl.id AND k.status = 'ativo' GROUP BY cl.id`)
  .map((c): Row => ({ ...c, chave: norm(c.nome) })).filter((c) => c.chave.length >= 3);

function acharCliente(titulo: string, espId: string) {
  const resto = norm(titulo).replace(RUIDO, " ").replace(/\s+/g, " ").trim();
  if (resto.length < 3) return null;
  const casa = (c: Row) => c.chave === resto || ` ${resto} `.includes(` ${c.chave} `) || (resto.length >= 4 && c.chave.startsWith(`${resto} `));
  const achados = clientes.filter(casa);
  const c = achados.find((x) => x.donos.includes(espId)) ?? achados[0];
  if (!c) return null;
  const i = c.donos.indexOf(espId);
  return { cliente_id: c.id as string, contrato_id: (i >= 0 ? c.contratos[i] : c.contratos[0]) as string };
}

const PESO: Record<string, number> = { reuniao_cliente: 0, encontro_consultoria: 0, assessoria: 0, fechamento: 1, treinamento: 2, gravacao: 2, interno: 3, pessoal: 4 };
for (const arq of readdirSync(DIR).filter((f) => f.endsWith(".json"))) {
  const ag = JSON.parse(readFileSync(`${DIR}/${arq}`, "utf8"));
  const cal = String(ag.summary).toLowerCase();
  const esp = equipe.get(cal);
  if (!esp) { console.log(`${cal}: ninguém da equipe com esse e-mail — pulei`); continue; }
  const soOcupado = ag.accessRole === "freeBusyReader";
  const itens = (ag.events as Row[])
    .filter((g) => g.status !== "cancelled" && g.start?.dateTime && g.end?.dateTime && g.transparency !== "transparent")
    .map((g) => {
      const titulo = soOcupado ? "" : String(g.summary ?? "").trim();
      const cli = titulo ? acharCliente(titulo, esp.id) : null;
      const tipo = titulo ? classificar(titulo, !!cli) : "pessoal";
      return { g, tipo, cli, titulo: tipo === "pessoal" ? "Ocupado" : titulo.replace(/^\p{Extended_Pictographic}\s*/u, ""),
        id: String(g.id ?? `${g.start.dateTime} ${g.summary ?? ""}`.trim()), inicio: new Date(g.start.dateTime).toISOString(), fim: new Date(g.end.dateTime).toISOString() };
    })
    .sort((a, b) => PESO[a.tipo] - PESO[b.tipo] || a.inicio.localeCompare(b.inicio));
  let novos = 0, atualizados = 0, choques = 0, deCliente = 0;
  for (const e of itens) {
    const [ja] = await sql<Row[]>`SELECT id FROM eventos WHERE google_calendar = ${cal} AND google_event_id = ${e.id}`;
    try {
      if (ja) {
        await sql`UPDATE eventos SET inicio = ${e.inicio}, fim = ${e.fim}, titulo = ${e.titulo}, tipo = ${e.tipo}, cliente_id = ${e.cli?.cliente_id ?? null},
          contrato_id = ${e.cli?.contrato_id ?? null}, atualizado_em = now() WHERE id = ${ja.id}`;
        atualizados++;
      } else {
        await sql`INSERT INTO eventos ${sql({ especialista_id: esp.id, tipo: e.tipo, titulo: e.titulo, inicio: e.inicio, fim: e.fim, cliente_id: e.cli?.cliente_id ?? null,
          contrato_id: e.cli?.contrato_id ?? null, google_event_id: e.id, google_calendar: cal, origem: "google_sync", confirmacao: "confirmado" })}`;
        novos++;
      }
      if (e.cli) deCliente++;
    } catch (x) {
      if ((x as Row).code === "23P01") choques++; else throw x; // eventos_sem_cruzar
    }
  }
  console.log(`${esp.nome} (${cal}${soOcupado ? ", só livre/ocupado" : ""}): ${novos} novos, ${atualizados} atualizados, ${deCliente} ligados a cliente, ${choques} em choque de horário`);
}
await sql.end();
