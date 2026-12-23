/**
 * Central de entrega (/api/entrega?dias=30): numa tela só
 *  - por prestador: carteira, cota do período × encontros realizados, faltas, registro (ata/gravação/entregáveis),
 *    clientes parados e buracos na agenda dos próximos 14 dias;
 *  - por cliente: consome além da cota × precisa de estímulo (com convite pronto para marcar);
 *  - saúde dos dados: o que falta para os números serem de verdade (Google, janelas, sincronização).
 * Gestão (admin/head) vê todos; o especialista vê só a própria linha e os próprios clientes.
 */
import { Hono } from "hono";
import { z } from "zod";
import { addDaysIso, entrega as E, todaySP, type Intervalo, type Janelas } from "@place2u/domain";
import { sql } from "../db.ts";
import { query, AppError } from "../lib/http.ts";
import { urlBase } from "../plataforma/consultorias.service.ts";
import { feriados } from "./datas-importantes.service.ts";
import { listarAvaliacoes } from "./avaliacao.service.ts";
import { CONTRATO_DO_EVENTO } from "./encontros.sql.ts";
import { freeBusy, googleAtivo } from "./google.service.ts";

export const entregaRoutes = new Hono();
type Row = Record<string, any>;
const ENCONTRO = sql`ev.tipo IN ('reuniao_cliente','encontro_consultoria','assessoria')`;
const iso = (d: Date | string | null) => (d ? new Date(d).toISOString() : null);

/** Notas dos clientes e da equipe: só a gestão lê (o consultor não vê a própria nota por aqui). */
entregaRoutes.get("/avaliacoes", async (c) => {
  const v = c.get("viewer");
  if (!v.isAdmin && v.papel !== "head") throw new AppError(403, "Só a gestão vê as avaliações.");
  const q = query(c, z.object({ dias: z.coerce.number().int().min(1).max(365).default(30) }));
  return c.json(await listarAvaliacoes(`${addDaysIso(todaySP(), -(q.dias - 1))}T00:00:00-03:00`));
});

entregaRoutes.get("/", async (c) => {
  const v = c.get("viewer");
  const gestao = v.isAdmin || v.agendaDeTodos;
  if (!gestao && !(v.papel === "especialista" && v.especialistaId)) throw new AppError(403, "Sem acesso.");
  const q = query(c, z.object({ dias: z.coerce.number().int().refine((n) => [30, 60, 90].includes(n)).default(30) }));
  const hoje = todaySP(), agora = new Date().toISOString();
  const de = addDaysIso(hoje, -(q.dias - 1)), ate = hoje;
  const frente = addDaysIso(hoje, 14);
  const deIso = new Date(`${de}T00:00:00-03:00`).toISOString(), frenteIso = new Date(`${addDaysIso(frente, 1)}T00:00:00-03:00`).toISOString();
  const so = gestao ? sql`` : sql`AND e.id = ${v.especialistaId}`;

  const pessoas = await sql<Row[]>`SELECT e.id, e.nome, e.cor, e.cargo, e.funcao, e.janelas, e.email_google FROM especialistas e WHERE e.ativo ${so} ORDER BY e.nome`;
  const contratos = await sql<Row[]>`SELECT k.id, k.especialista_id, k.reunioes_por_mes, k.inicio::text AS inicio, k.fim::text AS fim, k.tipo,
      cl.id AS cliente_id, cl.nome AS cliente_nome, cl.empresa, cl.telefone, cl.token_publico
    FROM contratos k JOIN clientes cl ON cl.id = k.cliente_id WHERE k.status = 'ativo' ${gestao ? sql`` : sql`AND k.especialista_id = ${v.especialistaId}`}`;
  // todos os eventos do período até 14 dias à frente (passado = entrega; futuro = agenda/buracos)
  const eventos = await sql<Row[]>`SELECT ev.id, ev.especialista_id, ev.participantes, ${CONTRATO_DO_EVENTO} AS contrato_id, ev.cliente_id, ev.tipo, ev.status, ev.inicio, ev.fim,
      ${ENCONTRO} AS encontro,
      (coalesce(length(trim(ev.anotacoes)), 0) > 0 OR EXISTS (SELECT 1 FROM gravacoes g WHERE g.evento_id = ev.id)
        OR coalesce(jsonb_array_length(CASE WHEN jsonb_typeof(ev.entregaveis) = 'array' THEN ev.entregaveis END), 0) > 0) AS registrado
    FROM eventos ev WHERE ev.inicio < ${frenteIso} AND ev.fim > ${deIso}`;
  // último e próximo encontro de cada contrato (fora da janela do período também)
  const marcos = await sql<Row[]>`SELECT ${CONTRATO_DO_EVENTO} AS contrato_id,
      max(ev.inicio) FILTER (WHERE ev.fim < now() AND ev.status IN ('marcado','realizado')) AS ultimo,
      min(ev.inicio) FILTER (WHERE ev.inicio >= now() AND ev.status = 'marcado') AS proximo
    FROM eventos ev WHERE (ev.contrato_id IS NOT NULL OR ev.cliente_id IS NOT NULL) AND ${ENCONTRO} GROUP BY 1`;
  const marco = new Map(marcos.map((m) => [m.contrato_id, m]));

  // Google: o que está ocupado na agenda de cada um (compromissos fora do sistema)
  let fb: Record<string, Intervalo[]> = {};
  const fechado = [...(await feriados(hoje, frente)).keys()];
  const comGoogle = pessoas.map((p) => p.email_google).filter(Boolean) as string[];
  if (googleAtivo() && comGoogle.length) fb = await freeBusy(comGoogle, agora, frenteIso).catch(() => ({}));

  const passou = (e: Row) => new Date(e.fim).getTime() < Date.now();
  const realizado = (e: Row) => e.status === "realizado" || (e.status === "marcado" && passou(e));
  const noPeriodo = (e: Row) => new Date(e.inicio).getTime() >= Date.parse(deIso) && passou(e);
  const link = (t: string | null) => (t ? `${urlBase()}/c/${t}` : null);

  // ── clientes (um por contrato ativo)
  const clientes = contratos.map((k) => {
    // só o que aconteceu dentro do contrato (encontros de um contrato anterior não contam)
    const evs = eventos.filter((e) => e.contrato_id === k.id && e.encontro && (!k.inicio || new Date(e.inicio).getTime() >= Date.parse(`${k.inicio}T00:00:00-03:00`)));
    const realizadas = evs.filter((e) => noPeriodo(e) && realizado(e)).length;
    const faltas = evs.filter((e) => noPeriodo(e) && e.status === "faltou").length;
    const marcadas = evs.filter((e) => !passou(e) && e.status === "marcado" && new Date(e.inicio).getTime() <= Date.parse(`${ate}T23:59:59-03:00`)).length;
    const cota = E.cotaNoPeriodo(k as { reunioes_por_mes: number; inicio: string; fim: string }, de, ate);
    const m = marco.get(k.id);
    const leitura = E.lerCliente({ hoje, inicio_contrato: k.inicio, cota, realizadas, marcadas, faltas, ultimo: iso(m?.ultimo ?? null), proximo: iso(m?.proximo ?? null) });
    const consultor = pessoas.find((p) => p.id === k.especialista_id)?.nome ?? null;
    const nome = k.empresa || k.cliente_nome;
    const url = link(k.token_publico);
    return {
      contrato_id: k.id, cliente_id: k.cliente_id, nome, contato: k.cliente_nome, telefone: k.telefone, especialista_id: k.especialista_id, consultor,
      cota, realizadas, marcadas, faltas, ultimo: iso(m?.ultimo ?? null), proximo: iso(m?.proximo ?? null), link: url,
      convite: url ? E.convite({ cliente: k.cliente_nome || nome, consultor, link: url }) : null, ...leitura,
    };
  });

  // ── prestadores
  const prestadores = pessoas.map((p) => {
    const meus = eventos.filter((e) => e.especialista_id === p.id || (e.participantes ?? []).includes(p.id));
    const passados = meus.filter((e) => noPeriodo(e));
    const encontros = passados.filter((e) => e.encontro && e.especialista_id === p.id);
    const realizadas = encontros.filter(realizado);
    const carteira = clientes.filter((k) => k.especialista_id === p.id);
    const cota = Math.round(carteira.reduce((s, k) => s + k.cota, 0) * 10) / 10;
    const parados = carteira.filter((k) => k.situacao === "estimular").length;
    const horas = (l: Row[]) => Math.round(l.reduce((s, e) => s + (new Date(e.fim).getTime() - new Date(e.inicio).getTime()) / 3_600_000, 0) * 10) / 10;
    // agenda dos próximos 14 dias: ocupado = eventos do sistema (não cancelados) + Google
    const ocupados: Intervalo[] = [
      ...meus.filter((e) => !passou(e) && e.status !== "cancelado").map((e) => ({ inicio: iso(e.inicio)!, fim: iso(e.fim)! })),
      ...(p.email_google ? fb[p.email_google] ?? [] : []),
    ];
    const janelas = (p.janelas ?? {}) as Janelas;
    const temJanela = Object.values(janelas).some((f) => (f ?? []).length > 0);
    const agenda = E.buracosDaAgenda({ janelas, ocupados, de: hoje, ate: frente, agora, feriados: fechado });
    const leitura = E.lerPrestador({ carteira: carteira.length, cota, realizadas: realizadas.length, registradas: realizadas.filter((e) => e.registrado).length, parados, tem_janela: temJanela, ocupacao: agenda.ocupacao });
    return {
      id: p.id, nome: p.nome, cor: p.cor, cargo: p.cargo, funcao: p.funcao,
      carteira: carteira.length, cota, realizadas: realizadas.length,
      faltas: encontros.filter((e) => e.status === "faltou").length, canceladas: encontros.filter((e) => e.status === "cancelado").length,
      horas_encontros: horas(realizadas), horas_total: horas(passados.filter((e) => e.status !== "cancelado")),
      registradas: realizadas.filter((e) => e.registrado).length, parados, consome_demais: carteira.filter((k) => k.situacao === "consome_demais").length,
      tem_janela: temJanela, agenda: { ...agenda, buracos: agenda.buracos.slice(0, 40) }, ...leitura,
    };
  });

  // ── saúde dos dados: o que falta para os números valerem
  const consultoresComCarteira = prestadores.filter((p) => p.carteira > 0);
  const [sync] = await sql<Row[]>`SELECT max(terminado_em) AS em FROM job_runs WHERE job = 'sync-google' AND status = 'ok'`.catch(() => [{ em: null }]);
  const encontrosPeriodo = eventos.filter((e) => e.encontro && noPeriodo(e)).length;
  const alertas: { nivel: "erro" | "aviso"; texto: string; onde?: string }[] = [];
  if (gestao && !googleAtivo()) alertas.push({ nivel: "erro", texto: "Google não conectado: as reuniões marcadas direto no Google Agenda não entram aqui, e os buracos ignoram compromissos de fora do sistema.", onde: "/integracoes" });
  const semJanela = consultoresComCarteira.filter((p) => !p.tem_janela);
  if (semJanela.length) alertas.push({ nivel: "aviso", texto: `${semJanela.length} de ${consultoresComCarteira.length} consultores com carteira sem janela de atendimento — sem ela não dá para medir buracos nem o cliente marcar sozinho.`, onde: "/especialistas" });
  if (contratos.length && encontrosPeriodo === 0) alertas.push({ nivel: "aviso", texto: `${contratos.length} contratos ativos e nenhum encontro registrado no período: ou a agenda não está sendo sincronizada, ou os encontros acontecem fora do sistema.` });

  const soma = (l: { [k: string]: any }[], k: string) => Math.round(l.reduce((s, x) => s + (Number(x[k]) || 0), 0) * 10) / 10;
  return c.json({
    de, ate, dias: q.dias, hoje, agenda_ate: frente, google: googleAtivo(), ultimo_sync: sync?.em ?? null, gestao,
    resumo: {
      contratos: contratos.length, cota: soma(clientes, "cota"), realizadas: soma(clientes, "realizadas"), faltas: soma(clientes, "faltas"),
      estimular: clientes.filter((k) => k.situacao === "estimular").length, consome_demais: clientes.filter((k) => k.situacao === "consome_demais").length,
      horas_livres: Math.round(prestadores.reduce((s, p) => s + p.agenda.horas_livres, 0) * 10) / 10,
      buracos: prestadores.reduce((s, p) => s + p.agenda.buracos.length, 0),
    },
    alertas, prestadores, clientes,
  });
});
