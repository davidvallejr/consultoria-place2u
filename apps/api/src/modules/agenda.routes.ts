/**
 * Multicalendário e eventos: GET /agenda (um mês por chamada), GET /slots (motor de horários livres),
 * POST/PATCH/DELETE /eventos (cria/move/cancela também no Google quando configurado).
 */
import { importarHistorico } from "./historico.service.ts";
import { titulosDosOcupados } from "./agenda-ical.service.ts";
import { Hono } from "hono";
import { z } from "zod";
import { feriados } from "./datas-importantes.service.ts";
import { addDaysIso, diaSP, crm as CRM, isIsoDate, slotsLivres, TIPOS_EVENTO, TIPO_TXT, horaSP, type Intervalo, type Janelas, type TipoEvento } from "@place2u/domain";
import { sql } from "../db.ts";
import { body, query, notFound, AppError, conflict } from "../lib/http.ts";
import type { Viewer } from "../lib/auth.ts";
import { audit } from "../lib/audit.ts";
import { cancelarEventoHub, criarEventoHub, freeBusy, moverEventoHub, semEste, semResposta, type Falhas } from "./google.service.ts";
import { emitir } from "./automacao.service.ts";
import { linkSala } from "./sala.service.ts";
import { env } from "../env.ts";
import { adaptar, prefixoTitulo } from "../plataforma/consultorias.service.ts";
import { distribuicao as Distrib, marketing as Mkt } from "@place2u/domain";
import { equipeDoContrato } from "./distribuicao.routes.ts";
import { clientIp } from "../lib/auth.ts";

export const agendaRoutes = new Hono();
export const eventosRoutes = new Hono();
export const slotsRoutes = new Hono();

type Row = Record<string, any>;
const date = z.string().refine(isIsoDate, "data inválida (AAAA-MM-DD)");
const tipo = z.enum(TIPOS_EVENTO as [TipoEvento, ...TipoEvento[]]);
const COLS = sql`ev.id, ev.especialista_id, ev.tipo, ev.titulo, ev.inicio, ev.fim, ev.contrato_id, ev.cliente_id, cl.nome AS cliente_nome, cl.empresa AS cliente_empresa,
  ev.meet_link, ev.sala, ev.origem, ev.status, ev.confirmacao, ev.google_event_id, ev.participantes, k.tipo AS contrato_tipo, k.canais AS contrato_canais, ev.objetivo, ev.leitura_ao_vivo, ev.leitura_em, ev.crm, ev.descricao, ev.contato, ev.criado_por`;
const FROM = sql`eventos ev LEFT JOIN clientes cl ON cl.id = ev.cliente_id LEFT JOIN contratos k ON k.id = ev.contrato_id`;

/** todo mundo enxerga todas as linhas (o painel é único); o que muda é o que cada um edita e quanto detalhe vê */
const escopo = (_v: Viewer) => sql``;

/** Marketing só vê livre/ocupado + gravações/internas; consultor vê as linhas dos outros como "Ocupado" (sem cliente). */
function mascarar(v: Viewer, ev: Row) {
  if (v.agendaDeTodos) return ev;
  if (v.papel === "marketing" && (ev.tipo === "gravacao" || ev.tipo === "interno")) return ev;
  if (v.papel === "especialista" && (ev.especialista_id === v.especialistaId || (ev.participantes ?? []).includes(v.especialistaId))) return ev;
  return { ...ev, titulo: "Ocupado", cliente_nome: null, cliente_empresa: null, meet_link: null, contrato_id: null, cliente_id: null, tipo: "pessoal", contrato_tipo: null, descricao: null, contato: null, crm: null, sala: null, objetivo: null, leitura_ao_vivo: null };
}

/** Ocupados da pessoa no período: eventos do sistema (dela ou em que participa) + Google. É a conta única de quem marca:
 *  painel, link do cliente e pré-agenda. `ignorar` = o evento que está sendo movido; `falhas` = ver semResposta(). */
export async function ocupadosDe(esp: { id: string; email_google: string | null }, de: string, ate: string, ignorar?: string, falhas?: Falhas): Promise<Intervalo[]> {
  const rows = await sql<Intervalo[]>`SELECT inicio, fim FROM eventos WHERE (especialista_id = ${esp.id} OR ${esp.id} = ANY(participantes)) AND status = 'marcado' AND inicio < ${ate} AND fim > ${de} ${ignorar ? sql`AND id <> ${ignorar}` : sql``}`;
  let google = esp.email_google ? (await freeBusy([esp.email_google], de, ate, falhas))[esp.email_google] ?? [] : [];
  // o convite do próprio evento também está no Google da pessoa: sem descontar, mover meia hora conflitava com ele mesmo
  const [eu] = ignorar && google.length ? await sql<{ inicio: Date; fim: Date }[]>`SELECT inicio, fim FROM eventos WHERE id = ${ignorar} AND google_event_id IS NOT NULL` : [];
  if (eu) google = semEste(google, new Date(eu.inicio).toISOString(), new Date(eu.fim).toISOString());
  return [...rows.map((r) => ({ inicio: new Date(r.inicio).toISOString(), fim: new Date(r.fim).toISOString() })), ...google];
}

// ── GET /api/agenda?de=AAAA-MM-01&dias=31 → { especialistas, eventos }
agendaRoutes.get("/", async (c) => {
  const v = c.get("viewer");
  const q = query(c, z.object({ de: date, dias: z.coerce.number().int().min(1).max(62).default(31) }));
  const ate = addDaysIso(q.de, q.dias);
  const deIso = horaSP(q.de, "00:00"), ateIso = horaSP(ate, "00:00");
  const todas = await sql<Row[]>`SELECT e.id, e.nome, e.email_google, e.cor, e.foto_url, e.ordem, e.funcao, e.cargo, e.canais, (u.papel IN ('admin','head')) AS gestor, u.papel,
    EXISTS (SELECT 1 FROM jsonb_each(CASE WHEN jsonb_typeof(e.janelas) = 'object' THEN e.janelas ELSE '{}'::jsonb END) d, jsonb_array_elements(CASE WHEN jsonb_typeof(d.value) = 'array' THEN d.value ELSE '[]'::jsonb END) f WHERE f->'tipos' ? 'gravacao') AS pode_gravar FROM especialistas e LEFT JOIN usuarios u ON u.id = e.usuario_id WHERE e.ativo ${escopo(v)} ORDER BY e.funcao = 'especialista' DESC, e.ordem, e.nome`;
  // Marketing vê consultores, especialistas e heads, e quem tem horário de gravação (é quem pode gravar conteúdo)
  const especialistas = v.papel === "marketing" ? todas.filter((e) => e.pode_gravar || e.papel === "head" || /consult|especialista|head|supervisor t[eé]cnico/i.test(e.cargo ?? "")) : todas;
  const ids = especialistas.map((e) => e.id);
  const eventos = await sql<Row[]>`SELECT ${COLS} FROM ${FROM} WHERE (ev.especialista_id = ANY(${ids}) OR ev.participantes && ${ids}::uuid[]) AND ev.status <> 'cancelado' AND ev.inicio < ${ateIso} AND ev.fim > ${deIso} ORDER BY ev.inicio`;
  // agenda pessoal do Google: só livre/ocupado, como chip cinza "Ocupado" (sem id no banco → id sintético)
  const falhas: Falhas = new Map(), fb = await freeBusy(especialistas.map((e) => e.email_google).filter(Boolean), deIso, ateIso, falhas);
  const calados = semResposta(falhas);
  const titulos = await titulosDosOcupados(ids, deIso, ateIso);
  const busy: Row[] = especialistas.flatMap((e) => (fb[e.email_google] ?? [])
    .filter((b) => !eventos.some((x) => x.especialista_id === e.id && new Date(x.inicio).toISOString() === b.inicio && new Date(x.fim).toISOString() === b.fim))
    .map((b) => ({ id: `busy-${e.id}-${b.inicio}`, especialista_id: e.id, tipo: titulos.has(`${e.id}|${b.inicio}|${b.fim}`) ? "interno" : "pessoal", titulo: titulos.get(`${e.id}|${b.inicio}|${b.fim}`) ?? "Ocupado", inicio: b.inicio, fim: b.fim, contrato_id: null, cliente_id: null, cliente_nome: null, meet_link: null, origem: "google_busy", status: "marcado", confirmacao: "confirmado", contrato_tipo: null, contrato_canais: [] })));
  // contratos como barras no multicalendário (layout do fork): os que cruzam o período; Marketing não vê clientes
  const contratos = v.papel === "marketing" ? [] : await sql<Row[]>`SELECT k.id, k.especialista_id, k.cliente_id, k.tipo, k.inicio, k.fim, k.status, k.reunioes_por_mes, cl.nome AS cliente_nome, cl.empresa AS cliente_empresa
    FROM contratos k JOIN clientes cl ON cl.id = k.cliente_id WHERE k.especialista_id = ANY(${ids}) AND k.status <> 'encerrado' AND k.inicio <= ${ate} AND k.fim >= ${q.de} ORDER BY k.inicio`;
  return c.json({ de: q.de, ate, especialistas, contratos, sem_google: especialistas.filter((e) => calados.includes(e.email_google)).map((e) => e.nome), eventos: [...eventos, ...busy].map((e) => mascarar(v, e)) });
});

// ── GET /api/agenda/minha → a agenda simples de quem atende (consultor, vendedor, CS): os compromissos dele
// (45 dias para trás, 60 para frente), carteira, lições de casa em aberto e a última reunião feita com cada cliente.
agendaRoutes.get("/minha", async (c) => {
  const v = c.get("viewer");
  const id = c.req.query("pessoa") && v.agendaDeTodos ? c.req.query("pessoa")! : v.especialistaId;
  if (!id) return c.json({ eventos: [], carteira: 0, licoes: 0, licoes_por_cliente: {}, ultima_por_cliente: {} });
  const de = new Date(Date.now() - 45 * 86_400_000).toISOString(), ate = new Date(Date.now() + 60 * 86_400_000).toISOString();
  const eventos = await sql<Row[]>`SELECT ${COLS} FROM ${FROM} WHERE (ev.especialista_id = ${id} OR ${id} = ANY(ev.participantes)) AND ev.status <> 'cancelado' AND ev.inicio < ${ate} AND ev.fim > ${de} ORDER BY ev.inicio LIMIT 2000`;
  const [k] = await sql<{ n: number }[]>`SELECT count(DISTINCT cliente_id)::int AS n FROM contratos WHERE especialista_id = ${id} AND status = 'ativo'`;
  const licoes = await sql<{ cliente_id: string; n: number }[]>`SELECT k.cliente_id, count(*)::int AS n FROM tarefas t JOIN contratos k ON k.id = t.contrato_id
    WHERE k.especialista_id = ${id} AND k.status = 'ativo' AND t.status = 'aberta' AND t.responsavel = 'cliente' GROUP BY k.cliente_id`;
  const ultimas = await sql<{ cliente_id: string; inicio: Date }[]>`SELECT DISTINCT ON (cliente_id) cliente_id, inicio FROM eventos
    WHERE especialista_id = ${id} AND cliente_id IS NOT NULL AND status = 'realizado' AND inicio < now() ORDER BY cliente_id, inicio DESC`;
  return c.json({
    eventos, carteira: k?.n ?? 0, // os próprios (ou, para a diretoria, os da pessoa escolhida): sem máscara
    licoes: licoes.reduce((s, l) => s + l.n, 0), licoes_por_cliente: Object.fromEntries(licoes.map((l) => [l.cliente_id, l.n])),
    ultima_por_cliente: Object.fromEntries(ultimas.map((u) => [u.cliente_id, new Date(u.inicio).toISOString()])),
  });
});

// ── GET /api/slots?especialista=&tipo=&duracao=&de=&ate=
slotsRoutes.get("/", async (c) => {
  const q = query(c, z.object({ especialista: z.string().uuid(), tipo, duracao: z.coerce.number().int().min(15).max(480).default(60), de: date, ate: date.optional(), ignorar: z.string().uuid().optional() }));
  const [esp] = await sql<{ id: string; email_google: string; janelas: Janelas }[]>`SELECT id, email_google, janelas FROM especialistas WHERE id = ${q.especialista} AND ativo`;
  if (!esp) throw notFound("Especialista não encontrado.");
  const ate = q.ate ? (q.ate <= addDaysIso(q.de, 60) ? q.ate : addDaysIso(q.de, 60)) : addDaysIso(q.de, 13); // sem `ate`: 14 dias (tela de escolher horário); teto de 60 dias
  const ocupados = await ocupadosDe(esp, horaSP(q.de, "00:00"), horaSP(addDaysIso(ate, 1), "00:00"), q.ignorar);
  // ponytail: antecedência de 24 h é do cliente (passo 5); no painel a equipe marca a partir de agora
  return c.json({ de: q.de, ate, slots: slotsLivres({ janelas: esp.janelas ?? {}, tipo: q.tipo, duracaoMin: q.duracao, de: q.de, ate, ocupados, feriados: (await feriados(q.de, ate)).keys(), agora: new Date().toISOString(), antecedenciaMinH: 0 }) });
});

// ── GET /api/slots/gravacao?dia=&canal=&qtd= → quem pode gravar naquele dia (diretoria e Marketing; a trava de tela já barra os demais).
// O canal decide o formato (curto: Instagram/TikTok/Shorts · longo: YouTube) e o ritmo de cada pessoa decide quanto tempo ela fica
// ocupada (preparo + qtd × minutos por vídeo). Sem canal, vale a duração fixa (?duracao=), como antes.
slotsRoutes.get("/gravacao", async (c) => {
  const q = query(c, z.object({ dia: date, duracao: z.coerce.number().int().min(15).max(480).default(60), canal: z.enum(["instagram", "tiktok", "shorts", "youtube"]).optional(), qtd: z.coerce.number().int().min(1).max(60).default(1) }));
  const de = horaSP(q.dia, "00:00"), ate = horaSP(addDaysIso(q.dia, 1), "00:00"), agora = new Date().toISOString();
  const pessoas = await sql<{ id: string; nome: string; cargo: string | null; foto_url: string | null; email_google: string | null; janelas: Janelas | null; ritmo: Mkt.Ritmo | null }[]>`SELECT e.id, e.nome, e.cargo, e.foto_url, e.email_google, e.janelas,
    CASE WHEN r.especialista_id IS NULL THEN NULL ELSE json_build_object('grava_curto', r.grava_curto, 'curto_min', r.curto_min, 'grava_longo', r.grava_longo, 'longo_min', r.longo_min, 'preparo_min', r.preparo_min) END AS ritmo
    FROM especialistas e LEFT JOIN mkt_ritmo r ON r.especialista_id = e.id WHERE e.ativo ORDER BY e.nome`;
  const eventos = await sql<{ especialista_id: string; participantes: string[] | null; inicio: Date; fim: Date }[]>`SELECT especialista_id, participantes, inicio, fim FROM eventos WHERE status = 'marcado' AND inicio < ${ate} AND fim > ${de}`;
  const fechado = await feriados(q.dia, q.dia);
  const fb = await freeBusy(pessoas.map((p) => p.email_google).filter((e): e is string => !!e), de, ate);
  return c.json({ dia: q.dia, canal: q.canal ?? null, qtd: q.qtd, pessoas: pessoas.map(({ email_google, janelas, ritmo, ...p }) => {
    const conta = q.canal ? Mkt.duracaoGravacao(ritmo ?? Mkt.RITMO_PADRAO, q.canal, q.qtd) : { minutos: q.duracao, ritmo: 0 };
    const base = { ...p, duracao: conta?.minutos ?? null, ritmo_min: conta?.ritmo ?? null, ritmo_definido: !!ritmo };
    if (!conta) return { ...base, livres: [], motivo: "nao_faz_formato" as const };
    const ocupados: Intervalo[] = [...eventos.filter((e) => e.especialista_id === p.id || (e.participantes ?? []).includes(p.id)).map((e) => ({ inicio: new Date(e.inicio).toISOString(), fim: new Date(e.fim).toISOString() })), ...(email_google ? fb[email_google] ?? [] : [])];
    // vídeo curto anda de 15 em 15 min (o Marketing encaixa gravações rápidas); o resto de 30 em 30
    const com = (oc: Intervalo[]) => slotsLivres({ janelas: janelas ?? {}, tipo: "gravacao", duracaoMin: conta.minutos, de: q.dia, ate: q.dia, ocupados: oc, feriados: fechado.keys(), agora, antecedenciaMinH: 0, passoMin: conta.minutos < 60 ? 15 : 30 });
    const livres = com(ocupados), semJanela = !Object.values(janelas ?? {}).some((f) => f?.length);
    return { ...base, livres, motivo: livres.length ? null : fechado.size ? "feriado" : semJanela ? "sem_horarios" : com([]).length ? "ocupado" : "nao_grava" };
  }) });
});

// ── eventos
const criar = z.object({
  especialista_id: z.string().uuid(),
  tipo,
  titulo: z.string().trim().max(200).optional(),
  inicio: z.string().datetime({ offset: true }),
  duracao_min: z.number().int().min(15).max(480).default(60),
  cliente_id: z.string().uuid().nullable().optional(),
  contrato_id: z.string().uuid().nullable().optional(),
  /** outros membros da equipe (escalação: o consultor que pediu; treinamento: os consultores) */
  participantes: z.array(z.string().uuid()).max(60).default([]),
  /** reunião de liderança: e-mails de fora do sistema que recebem o convite do Google (só liderança) */
  convidados: z.array(z.string().trim().toLowerCase().email("E-mail de convidado inválido.")).max(15).default([]),
  /** pauta: vai na descrição do convite e fica nas anotações do compromisso */
  pauta: z.string().trim().max(2000).optional(),
  /** fechamento: link do negócio (/deal/:id) ou do lead (/lead/:id) no CRM, e o e-mail do lead para o convite */
  crm_link: z.string().trim().max(300).optional(),
  crm_email: z.string().trim().email("E-mail do lead inválido.").max(200).optional().or(z.literal("")),
  /** Comercial/Growth: o que vai ser tratado (vai no convite) e os dados do lead — ou do cliente, puxados da base */
  descricao: z.string().trim().max(4000).optional(),
  contato: z.object({
    nome: z.string().trim().max(160).optional(), email: z.string().trim().toLowerCase().email("E-mail do contato inválido.").max(200).optional().or(z.literal("")),
    telefone: z.string().trim().max(40).optional(), empresa: z.string().trim().max(160).optional(), site: z.string().trim().max(300).optional(),
    origem: z.string().trim().max(120).optional(),
  }).optional(),
  /** objetivo da reunião (o termômetro ao vivo já entra sabendo); vazio = deduzido do tipo/contrato */
  objetivo: z.enum(["assessoria", "consultoria", "venda", "sucesso"]).nullable().optional(),
  /** agendamento manual: o gestor pode passar por cima do "ocupado" do Google; compromisso do sistema no mesmo horário
   *  continua bloqueado (trava eventos_sem_cruzar no banco) */
  forcar: z.boolean().optional(),
  /** gravação pedida pelo Marketing: canal e quantos conteúdos (a duração sai do ritmo da pessoa) */
  gravacao: z.object({ canal: z.enum(["instagram", "tiktok", "shorts", "youtube"]), quantidade: z.number().int().min(1).max(60), pauta: z.string().trim().max(2000).optional() }).optional(),
});
/** link do CRM → { deal_id | lead_id, link }; vazio = null; texto sem id = erro (o closer colou a página errada) */
function crmDoLink(link: string | undefined, email?: string) {
  if (!link) return null;
  const alvo = CRM.alvoDoLinkCRM(link);
  if (!alvo) throw new AppError(422, "Cole o link do negócio ou do lead no CRM (…/deal/<id> ou …/lead/<id>).");
  return { ...alvo, link: CRM.linkCRM(env.CRM_URL, alvo), ...(email ? { email } : {}) };
}

/** reunião com o cliente do contrato (conta na cota, pede confirmação e convida o cliente) */
const COM_CLIENTE = new Set<string>(["reuniao_cliente", "encontro_consultoria", "assessoria"]);
/** reuniões que podem ser com lead (quem ainda não é cliente): dados do contato + descrição */
const COM_LEAD = new Set<string>(["comercial", "growth"]);

function podeMexer(v: Viewer, especialistaId: string, t: TipoEvento, participantes: string[] = [], criadoPor?: string | null) {
  if (v.agendaDeTodos) return;
  if (criadoPor && criadoPor === v.userId) return; // quem marcou corrige o próprio engano (data errada, pessoa errada)
  if (t === "encontro_consultoria" && v.cargo === "Atendimento") return; // o atendimento marca consultoria só com a equipe do cliente (regraConsultoria confere)
  if (v.papel === "especialista" && (v.especialistaId === especialistaId || (v.especialistaId && participantes.includes(v.especialistaId)))) return; // dono da linha ou participante (escalação que eu pedi)
  if (v.papel === "marketing" && (t === "gravacao" || (t === "interno" && v.lider))) return; // gravações de conteúdo na agenda de qualquer um (reunião interna só se for liderança)
  throw new AppError(403, v.papel === "marketing" ? "Marketing marca gravações de conteúdo." : "Você só mexe na sua própria agenda.");
}

/** Consultoria: quem marca é o Sucesso do Cliente (ou a gestão); especialista e consultor de assessoria só antes das 09:00 ou a partir
 *  das 16:00 — o dia deles é da assessoria. A diretoria pode passar por cima marcando "forçar". */
async function regraConsultoria(v: Viewer, especialistaId: string, inicio: string, fim: string, forcar?: boolean, contratoId?: string | null) {
  if (!v.agendaDeTodos && !(v.especialistaId && v.especialistaId === especialistaId)) { // o próprio consultor marca na própria agenda
    if (v.cargo !== "Atendimento") throw new AppError(403, "Consultorias são marcadas pelo Sucesso do Cliente. Peça para o CS agendar.");
    if (!contratoId) throw new AppError(422, "Escolha o cliente: o atendimento marca só com o consultor e o CS dele.");
    const equipe = await equipeDoContrato(contratoId);
    if (!equipe.some((p) => p.id === especialistaId)) throw new AppError(403, "O atendimento marca só na agenda do consultor ou do CS ligados a este cliente.");
  }
  const [e] = await sql<{ nome: string; nivel_fila: Distrib.Nivel | null }[]>`SELECT nome, nivel_fila FROM especialistas WHERE id = ${especialistaId}`;
  if (e?.nivel_fila && !Distrib.horarioPermitido(e.nivel_fila, inicio, fim) && !(v.isAdmin && forcar))
    throw new AppError(422, `${e.nome.split(" ")[0]} é ${Distrib.NIVEL_TXT[e.nivel_fila].toLowerCase()}: consultoria só antes das ${Distrib.RESTRITO_ATE} ou a partir das ${Distrib.RESTRITO_DESDE}.`);
}

/** feriado da empresa: ninguém marca nada com ninguém (o compromisso pessoal da própria agenda pode) */
async function foraDeFeriado(inicio: string, tipo: string) {
  if (tipo === "pessoal") return;
  const d = diaSP(inicio), nome = (await feriados(d, d)).get(d);
  if (nome) throw conflict(`${d.slice(8, 10)}/${d.slice(5, 7)} é feriado (${nome}). Escolha outro dia.`);
}

async function semConflito(esp: { id: string; email_google: string | null; nome?: string }, inicio: string, fim: string, falhas: Falhas, ignorar?: string) {
  const oc = await ocupadosDe(esp, inicio, fim, ignorar, falhas);
  if (oc.some((o) => inicio < o.fim && fim > o.inicio)) throw conflict(esp.nome ? `${esp.nome} já tem compromisso nesse horário.` : "Este horário já está ocupado na agenda do especialista.");
}
/** a equipe marca mesmo sem o Google responder, mas fica sabendo */
const avisoGoogle = (f: Falhas) => (semResposta(f).length ? `O Google não respondeu sobre a agenda de ${semResposta(f).join(", ")}: confira se o horário está mesmo livre.` : null);
/** gestão (e a liderança na reunião que convoca) passa por cima de conflito */
const podeForcar = (v: Viewer, t: string) => v.agendaDeTodos || (v.lider && t === "interno");

// ── pedidos de gravação de quem grava: o que espera a resposta dela
eventosRoutes.get("/pedidos/gravacao", async (c) => {
  const v = c.get("viewer");
  if (!v.especialistaId) return c.json({ items: [] });
  const items = await sql<Row[]>`SELECT ev.id, ev.titulo, ev.inicio, ev.fim, gp.canal, gp.quantidade, gp.pauta, gp.ritmo_min, gp.preparo_min, u.nome AS pedido_por
    FROM eventos ev JOIN gravacao_pedidos gp ON gp.evento_id = ev.id LEFT JOIN usuarios u ON u.id = gp.criado_por
    WHERE ev.especialista_id = ${v.especialistaId} AND ev.status = 'marcado' AND gp.decisao = 'pendente' AND ev.fim > now() ORDER BY ev.inicio`;
  return c.json({ items });
});

// ── quem grava aceita (vai para a agenda e para o Google, com o termo registrado) ou recusa (o horário volta a ficar livre)
eventosRoutes.post("/:id/gravacao-resposta", async (c) => {
  const v = c.get("viewer");
  const b = await body(c, z.object({ aceitar: z.boolean(), motivo: z.string().trim().max(500).optional() }));
  const [ev] = await sql<Row[]>`SELECT ev.id, ev.titulo, ev.inicio, ev.fim, ev.status, ev.sala, ev.especialista_id, e.nome, e.email_google, gp.decisao, gp.canal, gp.quantidade, gp.pauta, gp.criado_por, uc.email AS criador_email
    FROM eventos ev JOIN especialistas e ON e.id = ev.especialista_id JOIN gravacao_pedidos gp ON gp.evento_id = ev.id LEFT JOIN usuarios uc ON uc.id = gp.criado_por WHERE ev.id = ${c.req.param("id")}`;
  if (!ev) throw notFound("Pedido de gravação não encontrado.");
  if (v.especialistaId !== ev.especialista_id || v.verComo) throw new AppError(403, "Só quem vai gravar responde a este pedido.");
  if (ev.decisao !== "pendente" || ev.status !== "marcado") throw conflict("Este pedido já foi respondido ou cancelado.");
  if (new Date(ev.fim).getTime() < Date.now()) throw conflict("O horário deste pedido já passou.");
  if (!b.aceitar && !b.motivo) throw new AppError(422, "Conte o motivo para o Marketing remarcar.");
  const quando = new Date(ev.inicio).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", weekday: "long", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
  const duracao = Math.round((new Date(ev.fim).getTime() - new Date(ev.inicio).getTime()) / 60_000);
  const termo = b.aceitar ? (ev.canal ? Mkt.termoGravacao({ nome: ev.nome, quando, canal: ev.canal, quantidade: ev.quantidade, duracao }) : `Eu, ${ev.nome}, aceito por livre escolha participar da gravação "${ev.titulo}" da Place2u em ${quando} (${Mkt.minutosTxt(duracao)}), e autorizo o uso da minha imagem e da minha voz nesses conteúdos nos canais da Place2u.`) : null;
  const ip = clientIp(c), ua = (c.req.header("user-agent") ?? "").slice(0, 300);
  const [mudou] = await sql`UPDATE gravacao_pedidos SET decisao = ${b.aceitar ? "aceito" : "recusado"}, motivo = ${b.motivo ?? null}, termo = ${termo}, decidido_por = ${v.userId}, decidido_em = now(), ip = ${ip}, user_agent = ${ua}
    WHERE evento_id = ${ev.id} AND decisao = 'pendente' RETURNING evento_id`;
  if (!mudou) throw conflict("Este pedido já foi respondido.");
  let aviso: string | null = null;
  if (b.aceitar) {
    await sql`UPDATE eventos SET confirmacao = 'confirmado', atualizado_em = now() WHERE id = ${ev.id}`;
    try {
      const g = await criarEventoHub({ titulo: ev.titulo, descricao: `Sala PlaceMeet: ${linkSala(ev.sala)}${ev.pauta ? `\n\nPauta:\n${ev.pauta}` : ""}`, inicio: new Date(ev.inicio).toISOString(), fim: new Date(ev.fim).toISOString(), convidados: [ev.email_google, ev.criador_email].filter(Boolean) as string[] });
      if (g) await sql`UPDATE eventos SET google_event_id = ${g.google_event_id}, google_calendar = ${process.env.GOOGLE_AGENDA_HUB ?? null}, meet_link = ${g.meet_link} WHERE id = ${ev.id}`;
    } catch (e) { console.error("[google] gravação aceita:", (e as Error).message); aviso = "Aceito e na sua agenda aqui, mas o Google Calendar não respondeu: o convite não saiu."; }
  } else await sql`UPDATE eventos SET status = 'cancelado', confirmacao = 'recusado', atualizado_em = now() WHERE id = ${ev.id}`;
  await audit(sql, { userId: v.userId, entidade: "evento", entidadeId: ev.id, acao: b.aceitar ? "aceitar_gravacao" : "recusar_gravacao", depois: { motivo: b.motivo ?? null, termo, ip } });
  await sql`INSERT INTO notificacoes (especialista_id, tipo, titulo, texto, link) SELECT e.id, 'gravacao_resposta', ${`${ev.nome.split(" ")[0]} ${b.aceitar ? "aceitou" : "recusou"} a gravação`}, ${`${ev.titulo}${b.motivo ? ` · ${b.motivo}` : ""}`.slice(0, 1000)}, '/marketing/gravacoes' FROM especialistas e WHERE e.ativo AND e.usuario_id = ${ev.criado_por}`;
  return c.json({ ok: true, aceito: b.aceitar, termo, aviso });
});

/** o que aconteceu com o compromisso: quem marcou, quem mudou a data (de quando para quando), quem cancelou ou excluiu e por quê */
const quandoSP = (iso: unknown) => { const d = new Date(iso as string); if (isNaN(+d)) return "?"; const f = (o: Intl.DateTimeFormatOptions) => d.toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", ...o }); return `${f({ day: "2-digit", month: "2-digit" })} às ${f({ hour: "2-digit", minute: "2-digit" })}`; };
const STATUS_HIST: Record<string, string> = { realizado: "Marcou como realizada", faltou: "Marcou que o cliente faltou", cancelado: "Cancelou", marcado: "Voltou para marcada" };
export function linhaHistoricoEvento(h: { acao: string; antes: Row | null; depois: Row | null }) {
  const a = h.antes ?? {}, d = h.depois ?? {}, motivo = d.motivo ? `Motivo: ${d.motivo}` : null;
  if (h.acao === "criar") return { acao: "Marcou", mudou: [`Para ${quandoSP(d.inicio)}`].concat(d.titulo ? [`${d.titulo}`] : []) };
  if (h.acao === "excluir") return { acao: "Excluiu (marcada por engano)", mudou: [`Era ${quandoSP(a.inicio)}`, motivo].filter(Boolean) as string[] };
  if (h.acao === "cancelar") return { acao: "Cancelou", mudou: [`Era ${quandoSP(a.inicio)}`, motivo].filter(Boolean) as string[] };
  const mudou: string[] = [];
  let acao = "Alterou";
  if (d.inicio && a.inicio && new Date(d.inicio).getTime() !== new Date(a.inicio).getTime()) { acao = "Remarcou"; mudou.push(`De ${quandoSP(a.inicio)} para ${quandoSP(d.inicio)}`); }
  if (d.status && d.status !== a.status) { if (acao === "Alterou") acao = STATUS_HIST[d.status] ?? "Mudou a situação"; else mudou.push(STATUS_HIST[d.status] ?? d.status); }
  if (d.titulo && d.titulo !== a.titulo) mudou.push(`Título: ${d.titulo}`);
  if (d.confirmacao) mudou.push(d.confirmacao === "confirmado" ? "Cliente confirmou" : d.confirmacao === "recusado" ? "Cliente recusou" : "Confirmação pendente");
  if (motivo) mudou.push(motivo);
  return { acao, mudou };
}
const podeVerHistorico = (v: Viewer, ev: Row) => v.agendaDeTodos || v.isAdmin || ev.criado_por === v.userId || (v.especialistaId && (ev.especialista_id === v.especialistaId || (ev.participantes ?? []).includes(v.especialistaId)))
  || (ev.tipo === "encontro_consultoria" && v.cargo === "Atendimento");

eventosRoutes.get("/:id/historico", async (c) => {
  const v = c.get("viewer");
  const [ev] = await sql<Row[]>`SELECT id, especialista_id, participantes, criado_por, tipo FROM eventos WHERE id = ${c.req.param("id")}`;
  if (!ev) throw notFound("Evento não encontrado.");
  if (!podeVerHistorico(v, ev)) throw new AppError(403, "Só quem participa deste compromisso vê o histórico dele.");
  const linhas = await sql<Row[]>`SELECT h.id, h.acao, h.antes, h.depois, h.criado_em, u.nome AS quem FROM historico h LEFT JOIN usuarios u ON u.id = h.usuario_id
    WHERE h.entidade = 'evento' AND h.entidade_id = ${ev.id} ORDER BY h.id DESC LIMIT 100`;
  return c.json({ items: linhas.map((h) => ({ id: String(h.id), em: h.criado_em, quem: h.quem ?? null, ...linhaHistoricoEvento(h as never) })) });
});

/** canceladas e excluídas: saem da agenda, mas continuam consultáveis (quem, quando, por quê) */
eventosRoutes.get("/cancelados", async (c) => {
  const v = c.get("viewer");
  const { dias } = await query(c, z.object({ dias: z.coerce.number().int().min(1).max(365).default(60) }));
  const meu = v.agendaDeTodos || v.isAdmin ? sql`` : sql`AND (ev.criado_por = ${v.userId} ${v.especialistaId ? sql`OR ev.especialista_id = ${v.especialistaId} OR ${v.especialistaId} = ANY(ev.participantes)` : sql``} ${v.cargo === "Atendimento" ? sql`OR ev.tipo = 'encontro_consultoria'` : sql``})`;
  const items = await sql<Row[]>`SELECT ev.id, ev.titulo, ev.tipo, ev.inicio, ev.fim, e.nome AS especialista_nome, cl.empresa AS cliente_empresa, cl.nome AS cliente_nome, h.acao, h.depois->>'motivo' AS motivo, h.criado_em AS em, u.nome AS quem
    FROM eventos ev JOIN especialistas e ON e.id = ev.especialista_id LEFT JOIN clientes cl ON cl.id = ev.cliente_id
    LEFT JOIN LATERAL (SELECT acao, depois, criado_em, usuario_id FROM historico WHERE entidade = 'evento' AND entidade_id = ev.id::text AND (acao IN ('cancelar','excluir') OR depois->>'status' = 'cancelado') ORDER BY id DESC LIMIT 1) h ON true
    LEFT JOIN usuarios u ON u.id = h.usuario_id
    WHERE ev.status = 'cancelado' AND ev.origem IS DISTINCT FROM 'google_sync' AND ev.atualizado_em > now() - make_interval(days => ${dias}) ${meu}
    ORDER BY ev.atualizado_em DESC LIMIT 300`;
  return c.json({ items: items.map((x) => ({ ...x, excluida: x.acao === "excluir" })) });
});

eventosRoutes.get("/:id", async (c) => {
  const v = c.get("viewer");
  const [ev] = await sql<Row[]>`SELECT ${COLS} FROM ${FROM} WHERE ev.id = ${c.req.param("id")}`;
  if (!ev) throw notFound("Evento não encontrado.");
  if (!v.agendaDeTodos && v.papel === "especialista" && v.especialistaId !== ev.especialista_id && !(ev.participantes ?? []).includes(v.especialistaId)) throw new AppError(403, "Compromisso de outra pessoa.");
  const visto: Row = mascarar(v, ev);
  return c.json({ ...visto, link_sala: linkSala(visto.sala) });
});

eventosRoutes.post("/", async (c) => {
  const v = c.get("viewer");
  const b = await body(c, criar);
  // escalação: o consultor que pede entra como participante; só o especialista (dono da linha) ou um participante pode marcar
  if (b.tipo === "escalacao" && v.especialistaId && !b.participantes.includes(v.especialistaId) && v.especialistaId !== b.especialista_id) b.participantes.push(v.especialistaId);
  // convocar outras pessoas (reunião interna, de liderança, com link) é da liderança: diretor, gerente, head, supervisor.
  // Consultor/especialista seguem marcando com cliente, pedindo escalação e dando capacitação — só não convocam reunião.
  const convoca = b.participantes.some((id) => id !== b.especialista_id && id !== v.especialistaId) || b.convidados.length > 0;
  if (convoca && !["escalacao", "treinamento"].includes(b.tipo) && !v.lider) throw new AppError(403, "Só a liderança (diretor, gerente, head ou supervisor) convoca reunião com outras pessoas.");
  podeMexer(v, b.especialista_id, b.tipo, b.participantes);
  if (b.tipo === "gravacao" && !v.isAdmin && v.telas?.["/gravar"] !== "editar") throw new AppError(403, "Gravação de conteúdo é marcada pelo Marketing.");
  // gravação marcada por outra pessoa (Marketing, diretoria) é um PEDIDO: só entra de vez na agenda quando quem grava aceita
  const pedido = b.tipo === "gravacao" && v.especialistaId !== b.especialista_id;
  let ritmoUsado: { ritmo: number; preparo: number } | null = null;
  if (b.tipo === "gravacao" && b.gravacao) {
    const [rr] = await sql<Mkt.Ritmo[]>`SELECT grava_curto, curto_min, grava_longo, longo_min, preparo_min FROM mkt_ritmo WHERE especialista_id = ${b.especialista_id}`;
    const ritmo = rr ?? Mkt.RITMO_PADRAO, conta = Mkt.duracaoGravacao(ritmo, b.gravacao.canal, b.gravacao.quantidade);
    if (!conta) throw new AppError(422, `Esta pessoa não grava ${Mkt.formatoDo(b.gravacao.canal) === "longo" ? "vídeo longo (YouTube)" : "vídeo curto"}. Ajuste o ritmo dela em Marketing › Ritmo de gravação.`);
    b.duracao_min = conta.minutos; ritmoUsado = { ritmo: conta.ritmo, preparo: ritmo.preparo_min };
  }
  if (b.tipo === "pessoal" && !b.titulo?.trim()) throw new AppError(422, "Descreva o bloqueio (ex.: médico, aula, viagem) — fica no seu calendário.");
  if (b.tipo === "encontro_consultoria") { const ini = new Date(b.inicio).toISOString(); await regraConsultoria(v, b.especialista_id, ini, new Date(new Date(ini).getTime() + b.duracao_min * 60_000).toISOString(), b.forcar, b.contrato_id); }
  const [esp] = await sql<{ id: string; nome: string; email_google: string | null; funcao: string }[]>`SELECT id, nome, email_google, funcao FROM especialistas WHERE id = ${b.especialista_id} AND ativo`;
  if (!esp) throw notFound("Pessoa não encontrada.");
  if ((b.tipo === "escalacao" || b.tipo === "treinamento") && esp.funcao !== "especialista") throw new AppError(422, "Escalação e treinamento ficam na agenda de um especialista.");
  const parts = b.participantes.filter((id) => id !== esp.id);
  const nomesParts = parts.length ? await sql<{ id: string; nome: string; email_google: string | null }[]>`SELECT id, nome, email_google FROM especialistas WHERE id = ANY(${parts}) AND ativo` : [];
  // os participantes também precisam estar livres
  await foraDeFeriado(b.inicio, b.tipo);
  const forcar = !!b.forcar && podeForcar(v, b.tipo), falhas: Falhas = new Map();
  for (const pp of forcar ? [] : nomesParts) await semConflito(pp, new Date(b.inicio).toISOString(), new Date(new Date(b.inicio).getTime() + b.duracao_min * 60_000).toISOString(), falhas);
  // contrato informado → cliente, duração e cota vêm dele
  const [k] = b.contrato_id ? await sql<Row[]>`SELECT * FROM contratos WHERE id = ${b.contrato_id}` : [];
  if (b.contrato_id && !k) throw notFound("Contrato não encontrado.");
  const [cli] = (k?.cliente_id ?? b.cliente_id) ? await sql<Row[]>`SELECT id, nome, empresa, email FROM clientes WHERE id = ${k?.cliente_id ?? b.cliente_id}` : [];
  const inicio = new Date(b.inicio).toISOString(), fim = new Date(new Date(b.inicio).getTime() + b.duracao_min * 60_000).toISOString();
  // Comercial/Growth: com cliente da base (dados puxados de lá) ou com lead (nome obrigatório)
  let contato: Record<string, string> | null = null;
  if (COM_LEAD.has(b.tipo)) {
    const c0 = Object.fromEntries(Object.entries(b.contato ?? {}).filter(([, x]) => !!x)) as Record<string, string>;
    if (cli) { const [x] = await sql<Row[]>`SELECT nome, empresa, email, telefone FROM clientes WHERE id = ${cli.id}`; contato = { ...Object.fromEntries(Object.entries(x ?? {}).filter(([, y]) => !!y)), ...c0, cliente: "sim" }; }
    else if (c0.nome || c0.empresa) contato = c0;
    else throw new AppError(422, "Escolha um cliente da base ou preencha o nome do lead.");
  }
  if (!forcar) await semConflito({ id: esp.id, email_google: esp.email_google }, inicio, fim, falhas);
  if (k && COM_CLIENTE.has(b.tipo)) {
    const mes = new Date(new Date(inicio).getTime() - 3 * 3600_000).toISOString().slice(0, 7);
    const [{ n }] = await sql<{ n: number }[]>`SELECT count(*)::int AS n FROM eventos WHERE contrato_id = ${k.id} AND tipo IN ('reuniao_cliente','encontro_consultoria','assessoria') AND status <> 'cancelado' AND to_char(inicio AT TIME ZONE 'America/Sao_Paulo', 'YYYY-MM') = ${mes}`;
    if (n >= k.reunioes_por_mes && !v.agendaDeTodos) throw conflict(`Cota do mês deste contrato já usada (${k.reunioes_por_mes}). O gestor pode marcar mesmo assim.`);
  }
  const quemMais = nomesParts.map((x) => x.nome.split(" ")[0]).join(", ");
  const titulo = b.titulo || (b.tipo === "escalacao" ? `${prefixoTitulo()}Escalação — ${cli ? `${cli.empresa || cli.nome} · ` : ""}${quemMais || "consultor"} com ${esp.nome}`
    : b.tipo === "treinamento" ? `${prefixoTitulo()}Capacitação — ${esp.nome}${quemMais ? ` para ${quemMais}` : ""}`
    : COM_LEAD.has(b.tipo) && contato ? `${prefixoTitulo()}${TIPO_TXT[b.tipo]} — ${contato.empresa || contato.nome} × ${esp.nome}`
    : `${prefixoTitulo()}${TIPO_TXT[b.tipo]} — ${cli ? `${cli.empresa || cli.nome} × ` : ""}${esp.nome}`);
  const origem = v.papel === "marketing" ? "marketing" : "painel";
  const crm = b.tipo === "fechamento" ? crmDoLink(b.crm_link, b.crm_email || undefined) : null;
  const [ev] = await sql<Row[]>`INSERT INTO eventos ${sql({ especialista_id: esp.id, tipo: b.tipo, titulo, inicio, fim, cliente_id: cli?.id ?? null, contrato_id: b.contrato_id ?? null, origem, criado_por: v.userId, confirmacao: (cli && COM_CLIENTE.has(b.tipo)) || pedido ? "pendente" : "confirmado", participantes: parts, crm: crm ? sql.json(crm) : null, objetivo: b.objetivo ?? null, anotacoes: b.pauta ? `Pauta:\n${b.pauta}` : null, descricao: b.descricao || null, contato: contato ? sql.json(contato) : null })} RETURNING id, sala`;
  await audit(sql, { userId: v.userId, entidade: "evento", entidadeId: ev.id, acao: "criar", depois: { ...b, titulo } });
  if (pedido) {
    await sql`INSERT INTO gravacao_pedidos ${sql({ evento_id: ev.id, canal: b.gravacao?.canal ?? null, quantidade: b.gravacao?.quantidade ?? null, ritmo_min: ritmoUsado?.ritmo ?? null, preparo_min: ritmoUsado?.preparo ?? 0, pauta: b.gravacao?.pauta || b.pauta || null, criado_por: v.userId })}`;
    await sql`INSERT INTO notificacoes (especialista_id, tipo, titulo, texto, link) VALUES (${esp.id}, 'gravacao_pedido', ${`Pedido de gravação: ${titulo}`.slice(0, 200)}, ${`${v.nome.split(" ")[0]} pediu. Só entra na sua agenda quando você aceitar.`}, '/hoje')`;
    void emitir("gravacao.marcada", ev.id);
    // o convite do Google só sai quando a pessoa aceita (POST /eventos/:id/gravacao-resposta)
    return c.json({ id: ev.id, sala: ev.sala, link: linkSala(ev.sala), aviso: avisoGoogle(falhas) ?? `Pedido enviado a ${esp.nome.split(" ")[0]}. Entra na agenda dela quando ela aceitar.`, google: false, pendente: true }, 201);
  }
  // Google: evento no hub com Meet, convidando especialista e cliente. Falhou → o evento fica só no banco e avisamos.
  let aviso = avisoGoogle(falhas), google = false;
  try {
    const g = await criarEventoHub({ titulo, descricao: `Sala PlaceMeet: ${linkSala(ev.sala)}${b.descricao ? `\n\n${b.descricao}` : ""}${b.pauta ? `\n\nPauta:\n${b.pauta}` : ""}`, inicio, fim, convidados: [esp.email_google, ...nomesParts.map((x) => x.email_google), COM_CLIENTE.has(b.tipo) || b.tipo === "escalacao" ? cli?.email : null, b.tipo === "fechamento" ? crm?.email : null, COM_LEAD.has(b.tipo) ? contato?.email : null, ...b.convidados].filter(Boolean) as string[] });
    if (g) google = true;
    if (g) await sql`UPDATE eventos SET google_event_id = ${g.google_event_id}, google_calendar = ${process.env.GOOGLE_AGENDA_HUB ?? null}, meet_link = ${g.meet_link} WHERE id = ${ev.id}`;
  } catch (e) { console.error("[google] criar evento:", (e as Error).message); aviso = "Marcado aqui, mas o Google Calendar não respondeu: sem convite/Meet por enquanto."; }
  void emitir(b.tipo === "escalacao" ? "escalacao.marcada" : b.tipo === "treinamento" ? "treinamento.marcado" : b.tipo === "gravacao" ? "gravacao.marcada" : "reuniao.marcada", ev.id);
  return c.json({ id: ev.id, sala: ev.sala, link: linkSala(ev.sala), aviso, google }, 201);
});

// reuniões que aconteceram antes do painel (vindas do Notion): só registra; não passa pelo Google nem avisa
eventosRoutes.post("/historico", async (c) => {
  const v = c.get("viewer");
  if (!v.isAdmin) throw new AppError(403, "Só o administrador importa o histórico de reuniões.");
  const b = await body(c, z.object({ itens: z.array(z.object({ contrato_id: z.string().uuid(), data: date, titulo: z.string().trim().min(1).max(200), ref: z.string().regex(/^[\w-]{6,80}$/), link: z.string().url().startsWith("https://").max(300).nullable().optional() })).min(1).max(200) }));
  const r = await importarHistorico(b.itens, v.userId);
  await audit(sql, { userId: v.userId, entidade: "evento", acao: "importar", depois: r });
  return c.json(r);
});

eventosRoutes.patch("/:id", async (c) => {
  const v = c.get("viewer");
  const b = await body(c, z.object({ inicio: z.string().datetime({ offset: true }).optional(), duracao_min: z.number().int().min(15).max(480).optional(), status: z.enum(["marcado", "realizado", "cancelado", "faltou"]).optional(), titulo: z.string().trim().min(1).max(200).optional(), confirmacao: z.enum(["pendente", "confirmado", "recusado"]).optional(), crm_link: z.string().trim().max(300).optional(), forcar: z.boolean().optional(), motivo: z.string().trim().max(300).optional() }));
  const [ev] = await sql<Row[]>`SELECT ev.*, e.email_google FROM eventos ev JOIN especialistas e ON e.id = ev.especialista_id WHERE ev.id = ${c.req.param("id")}`;
  if (!ev) throw notFound("Evento não encontrado.");
  if (ev.origem === "google_sync") throw new AppError(403, "Este compromisso veio do Google: altere lá.");
  podeMexer(v, ev.especialista_id, ev.tipo, ev.participantes ?? [], ev.criado_por);
  const [ped] = ev.tipo === "gravacao" ? await sql<Row[]>`SELECT decisao FROM gravacao_pedidos WHERE evento_id = ${ev.id}` : [];
  if (ped && b.confirmacao) throw new AppError(422, "Pedido de gravação se responde pelo botão Aceitar ou Recusar de quem grava.");
  const campos: Record<string, unknown> = { atualizado_em: sql`now()` }, falhas: Falhas = new Map();
  if (b.status) campos.status = b.status;
  if (b.titulo) campos.titulo = b.titulo;
  if (b.confirmacao) campos.confirmacao = b.confirmacao;
  if (b.crm_link !== undefined && ev.tipo === "fechamento") { const c2 = crmDoLink(b.crm_link || undefined); campos.crm = c2 ? sql.json({ ...(ev.crm ?? {}), deal_id: undefined, lead_id: undefined, ...c2 }) : null; }
  if (b.inicio || b.duracao_min) {
    const inicio = new Date(b.inicio ?? ev.inicio).toISOString();
    const dur = b.duracao_min ?? Math.round((new Date(ev.fim).getTime() - new Date(ev.inicio).getTime()) / 60_000);
    const fim = new Date(new Date(inicio).getTime() + dur * 60_000).toISOString();
    if (ev.tipo === "encontro_consultoria") await regraConsultoria(v, ev.especialista_id, inicio, fim, false, ev.contrato_id);
    if (diaSP(inicio) !== diaSP(new Date(ev.inicio).toISOString())) await foraDeFeriado(inicio, ev.tipo);
    if (!(b.forcar && podeForcar(v, ev.tipo))) {
      await semConflito({ id: ev.especialista_id, email_google: ev.email_google }, inicio, fim, falhas, ev.id);
      const parts = ev.participantes?.length ? await sql<{ id: string; nome: string; email_google: string | null }[]>`SELECT id, nome, email_google FROM especialistas WHERE id = ANY(${ev.participantes}) AND ativo` : [];
      for (const p of parts) await semConflito(p, inicio, fim, falhas, ev.id);
    }
    campos.inicio = inicio; campos.fim = fim;
  }
  // gravação aceita que outra pessoa remarca volta a ser pedido: o aceite valia para aquele horário
  const reabrir = !!ped && !!campos.inicio && ped.decisao === "aceito" && v.especialistaId !== ev.especialista_id && b.status !== "cancelado";
  if (reabrir) { campos.confirmacao = "pendente"; campos.google_event_id = null; if (ev.google_event_id) await cancelarEventoHub(ev.google_event_id); }
  if (b.status === "cancelado" && ev.google_event_id) await cancelarEventoHub(ev.google_event_id);
  await sql`UPDATE eventos SET ${sql(campos)} WHERE id = ${ev.id}`;
  if (ped && b.status === "cancelado") await sql`UPDATE gravacao_pedidos SET decisao = 'cancelado', decidido_em = now(), decidido_por = ${v.userId} WHERE evento_id = ${ev.id} AND decisao IN ('pendente', 'aceito')`;
  if (reabrir) {
    await sql`UPDATE gravacao_pedidos SET decisao = 'pendente', termo = NULL, decidido_em = NULL, decidido_por = NULL WHERE evento_id = ${ev.id}`;
    await sql`INSERT INTO notificacoes (especialista_id, tipo, titulo, texto, link) VALUES (${ev.especialista_id}, 'gravacao_pedido', ${`Gravação remarcada: ${ev.titulo}`.slice(0, 200)}, 'O horário mudou: confirme de novo.', '/hoje')`;
  }
  // o Google só muda depois que o banco aceitou (a trava de horário pode recusar)
  let aviso = avisoGoogle(falhas);
  if (campos.inicio && ev.google_event_id && !reabrir && b.status !== "cancelado") try { await moverEventoHub(ev.google_event_id, campos.inicio as string, campos.fim as string); }
    catch (e) { console.error("[google] mover evento:", (e as Error).message); aviso = "Remarcado aqui, mas o Google Calendar não respondeu: o convite ficou no horário antigo. Ajuste por lá."; }
  await audit(sql, { userId: v.userId, entidade: "evento", entidadeId: ev.id, acao: "editar", antes: { inicio: ev.inicio, fim: ev.fim, status: ev.status, titulo: ev.titulo }, depois: { ...b, ...(campos.inicio ? { inicio: campos.inicio, fim: campos.fim } : {}) } });
  if (b.status === "cancelado") void emitir("reuniao.cancelada", ev.id);
  else if (campos.inicio) void emitir("reuniao.remarcada", ev.id);
  return c.json({ ok: true, aviso });
});

// "excluir" não apaga: o compromisso sai da agenda (status cancelado) e fica no histórico com quem, quando e por quê
eventosRoutes.delete("/:id", async (c) => {
  const v = c.get("viewer");
  const q = await query(c, z.object({ motivo: z.string().trim().max(300).optional(), engano: z.enum(["1", "0"]).optional() }));
  const engano = q.engano === "1";
  const [ev] = await sql<Row[]>`SELECT * FROM eventos WHERE id = ${c.req.param("id")}`;
  if (!ev) throw notFound("Evento não encontrado.");
  if (ev.origem === "google_sync") throw new AppError(403, "Este compromisso veio do Google: cancele lá.");
  if (ev.status === "cancelado") throw conflict("Este compromisso já foi cancelado.");
  podeMexer(v, ev.especialista_id, ev.tipo, ev.participantes ?? [], ev.criado_por);
  if (!engano && !q.motivo) throw new AppError(422, "Conte o motivo do cancelamento: fica no histórico.");
  if (ev.google_event_id) await cancelarEventoHub(ev.google_event_id);
  await sql`UPDATE eventos SET status = 'cancelado', atualizado_em = now() WHERE id = ${ev.id}`;
  await sql`UPDATE gravacao_pedidos SET decisao = 'cancelado', decidido_em = now(), decidido_por = ${v.userId} WHERE evento_id = ${ev.id} AND decisao IN ('pendente', 'aceito')`;
  await audit(sql, { userId: v.userId, entidade: "evento", entidadeId: ev.id, acao: engano ? "excluir" : "cancelar", antes: { inicio: ev.inicio, fim: ev.fim, status: ev.status, titulo: ev.titulo }, depois: { motivo: q.motivo ?? null, engano } });
  void emitir("reuniao.cancelada", ev.id);
  return c.json({ ok: true });
});
