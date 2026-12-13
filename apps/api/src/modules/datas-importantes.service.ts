/**
 * Datas importantes (Black Friday, apresentação de metas, médico, viagem…) em três alcances (domínio: datas.ts):
 *  - empresa: todo mundo vê; cria e edita quem passa em podeGerirDatas;
 *  - equipe: só quem está ligado, quem criou e a liderança dessas pessoas;
 *  - pessoal: só a própria pessoa e a liderança; "reservada" mostra o dia, nunca o motivo. Só a dona edita.
 *  TODA leitura para a tela passa por datasVisiveis(), que filtra e mascara. O feed da empresa e o Discord só levam alcance = empresa.
 *  - cada data liga pessoas (responsável / envolvido) — por padrão a equipe inteira;
 *  - "Enviar para todos": aviso no canal de Avisos do Discord (webhook) + sininho de cada pessoa ligada;
 *  - calendários iCal de fora (feriados, datas do varejo) entram sozinhos a cada hora;
 *  - saída iCal: um link da empresa (todas as datas) e, no link pessoal de cada um (agenda-ical), as datas em que a
 *    pessoa está ligada — assim o iPhone/Outlook/Google de cada um recebe tudo numa assinatura só.
 */
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { randomBytes } from "node:crypto";
import type { PendingQuery } from "postgres";
import { datas as D, horaSP, ical as ICS, todaySP } from "@place2u/domain";
import { sql } from "../db.ts";
import { AppError, forbidden, notFound } from "../lib/http.ts";
import type { Viewer } from "../lib/auth.ts";
import { cifrar, decifrar } from "./integracoes.service.ts";
import { ipInterno } from "./agenda-ical.service.ts";
import { urlBase } from "../plataforma/consultorias.service.ts";

type Row = Record<string, any>;
export const TIPOS_DATA = D.TIPOS_DE_DATA.map((t) => t.id) as [string, ...string[]];
const tipoTxt = (t: string) => D.tipoDeData(t).label;

/** diretoria, head, líderes (diretor/gerente/head/supervisor/quem coordena setor) e especialistas */
export const podeGerirDatas = (v: Viewer) => v.isAdmin || v.papel === "admin" || v.papel === "head" || v.lider || v.agendaDeTodos || /especialista|head|diretor|gerente|coordena|dono/i.test(v.cargo ?? "");
/** o mesmo, já descontando o tipo de usuário que só consulta a tela (a trava da API recusaria a escrita) */
export const gereDatas = (v: Viewer) => podeGerirDatas(v) && (v.isAdmin || !v.telas || v.telas["/datas-importantes"] === "editar");

const dia = (d: Date | string) => (typeof d === "string" ? d.slice(0, 10) : d.toISOString().slice(0, 10));
const somaDias = (iso: string, n: number) => new Date(Date.parse(`${iso}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const diasEntre = (a: string, b: string) => Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 86_400_000);

/** ocorrências de uma data no intervalo [de, ate] (anual/mensal repetem com a mesma duração) */
export function ocorrencias(d: { data: string; data_fim: string | null; recorrente: string | null }, de: string, ate: string): { data: string; data_fim: string | null }[] {
  const dur = d.data_fim ? Math.max(0, diasEntre(d.data, d.data_fim)) : 0;
  const cruza = (ini: string) => ini <= ate && somaDias(ini, dur) >= de;
  const com = (ini: string) => ({ data: ini, data_fim: dur ? somaDias(ini, dur) : null });
  if (!d.recorrente) return cruza(d.data) ? [com(d.data)] : [];
  const [, mm, dd] = d.data.split("-");
  const out: { data: string; data_fim: string | null }[] = [];
  const y0 = Number(de.slice(0, 4)) - 1, y1 = Number(ate.slice(0, 4));
  for (let y = y0; y <= y1; y++) {
    const meses = d.recorrente === "mensal" ? Array.from({ length: 12 }, (_, i) => String(i + 1).padStart(2, "0")) : [mm!];
    for (const m of meses) {
      const ini = `${y}-${m}-${dd}`;
      if (Number.isNaN(Date.parse(`${ini}T12:00:00Z`)) || dia(new Date(`${ini}T12:00:00Z`)) !== ini) continue; // 31/02 etc.
      if (ini >= d.data && cruza(ini)) out.push(com(ini));
    }
  }
  return out;
}

const PESSOAS = sql`(SELECT coalesce(json_agg(json_build_object('id', e.id, 'nome', e.nome, 'foto_url', e.foto_url, 'cor', e.cor, 'papel', dp.papel) ORDER BY dp.papel DESC, e.nome), '[]')
  FROM datas_pessoas dp JOIN especialistas e ON e.id = dp.especialista_id WHERE dp.data_id = d.id) AS pessoas`;

// ═══════════════ datas ═══════════════

const CAMPOS = sql`d.id, d.titulo, d.descricao, d.link, to_char(d.data, 'YYYY-MM-DD') AS data, to_char(d.data_fim, 'YYYY-MM-DD') AS data_fim, d.tipo, d.cor, d.recorrente, d.origem,
  d.alcance, d.dono_id, d.reservada, to_char(d.hora, 'HH24:MI') AS hora, to_char(d.hora_fim, 'HH24:MI') AS hora_fim, d.ocupa, d.lembretes, d.criado_por`;
const NO_PERIODO = (de: string, ate: string) => sql`(d.recorrente IS NOT NULL OR (d.data <= ${ate} AND coalesce(d.data_fim, d.data) >= ${de}))`;
const abrir = (rows: Row[], de: string, ate: string) => rows.flatMap((d) => ocorrencias(d as any, de, ate).map((o): Row => ({ ...d, ...o, data_base: d.data })))
  .sort((a, b) => `${a.data}${a.hora ?? ""}`.localeCompare(`${b.data}${b.hora ?? ""}`));

/** as pessoas cuja data pessoal este login enxerga, com a relação (eu, abaixo, acima) */
export async function quemVejo(v: Viewer): Promise<Map<string, { relacao: D.Relacao; nome: string; foto_url: string | null; cor: string }>> {
  const todos = await sql<(D.PessoaDatas & { nome: string; foto_url: string | null; cor: string })[]>`SELECT e.id, e.nome, e.foto_url, e.cor, e.cargo, e.responde_a, u.papel, u.tipo_uso
    FROM especialistas e LEFT JOIN usuarios u ON u.id = e.usuario_id WHERE e.ativo ORDER BY e.nome`;
  const eu: D.PessoaDatas = { id: v.especialistaId ?? v.userId, papel: v.papel, cargo: v.cargo, tipo_uso: v.tipo, responde_a: todos.find((p) => p.id === v.especialistaId)?.responde_a ?? null };
  return new Map(todos.flatMap((p) => { const relacao = D.relacaoDatas(eu, p); return relacao ? [[p.id, { relacao, nome: p.nome, foto_url: p.foto_url, cor: p.cor }] as const] : []; }));
}

/** o que este login pode ver entre as datas do filtro, já mascarado. `relacao`: empresa · eu · abaixo · acima */
async function datasVisiveis(v: Viewer, filtro: PendingQuery<any>, vejo?: Awaited<ReturnType<typeof quemVejo>>): Promise<Row[]> {
  const quem = vejo ?? await quemVejo(v), ids = [...quem.keys()];
  const rows = await sql<Row[]>`SELECT ${CAMPOS}, ${PESSOAS},
      (SELECT max(enviado_em) FROM comunicados c WHERE c.data_id = d.id AND c.erro IS NULL) AS avisado_em
    FROM datas_importantes d
    WHERE ${filtro} AND (d.alcance = 'empresa' OR d.dono_id = ANY(${ids}::uuid[])
      OR (d.alcance = 'equipe' AND (d.criado_por = ${v.userId} OR EXISTS (SELECT 1 FROM datas_pessoas dp WHERE dp.data_id = d.id AND dp.especialista_id = ANY(${ids}::uuid[])))))
    ORDER BY d.data LIMIT 3000`;
  const gere = gereDatas(v);
  return rows.map(({ criado_por, ...d }) => {
    if (d.alcance === "empresa") return { ...d, relacao: "empresa", dono: null, pode_editar: gere };
    if (d.alcance === "equipe") {
      const rs = (d.pessoas as Row[]).map((p) => quem.get(p.id)?.relacao);
      const minha = criado_por === v.userId || rs.includes("eu");
      const responsavel = (d.pessoas as Row[]).some((p) => p.id === v.especialistaId && p.papel === "responsavel");
      return { ...d, relacao: minha ? "eu" : rs.includes("abaixo") ? "abaixo" : "acima", dono: null, pode_editar: gere && (v.isAdmin || criado_por === v.userId || responsavel) };
    }
    const p = quem.get(d.dono_id)!, eu = p.relacao === "eu";
    const saida = { ...d, relacao: p.relacao, dono: { id: d.dono_id, nome: p.nome, foto_url: p.foto_url, cor: p.cor }, pode_editar: eu && !v.verComo };
    // reservada: a liderança (e a diretoria olhando o painel como a pessoa) vê o dia e a hora, não o motivo
    return d.reservada && (!eu || v.verComo) ? { ...saida, titulo: "Compromisso reservado", descricao: null, link: null, tipo: "pessoal", cor: D.tipoDeData("pessoal").cor, oculta: true } : saida;
  });
}

/** datas (já com as repetições abertas) que cruzam [de, ate]; uma linha por ocorrência */
export async function listarDatas(v: Viewer, de: string, ate: string) {
  const vejo = await quemVejo(v);
  return {
    datas: abrir(await datasVisiveis(v, NO_PERIODO(de, ate), vejo), de, ate),
    /** quem dá para escolher no filtro por pessoa (liderança) */
    pessoas: [...vejo].filter(([, p]) => p.relacao !== "eu").map(([id, { nome, foto_url, relacao }]) => ({ id, nome, foto_url, relacao })),
  };
}

/** sem filtro de quem vê: só para uso interno (avisos, lembretes) */
export async function buscarData(id: string) {
  const [d] = await sql<Row[]>`SELECT ${CAMPOS}, ${PESSOAS} FROM datas_importantes d WHERE d.id = ${id}`;
  if (!d) throw notFound("Data não encontrada.");
  return d;
}
/** a data como este login a vê; quem não pode ver recebe "não encontrada" (nem fica sabendo que existe) */
export async function dataDe(v: Viewer, id: string, editar = false): Promise<Row> {
  const [d] = await datasVisiveis(v, sql`d.id = ${id}`);
  if (!d) throw notFound("Data não encontrada.");
  if (editar && !d.pode_editar) throw forbidden(d.alcance === "pessoal" ? "Só a própria pessoa altera esta data." : d.alcance === "equipe" ? "Só quem criou, o responsável ou a diretoria altera esta data." : "Só diretoria, heads e especialistas mexem nas datas da empresa.");
  return d;
}

/** quem, além da pessoa, enxerga as datas pessoais dela (para avisar antes de salvar) */
export async function quemVeAsMinhas(v: Viewer): Promise<string[]> {
  if (!v.especialistaId) return [];
  const todos = await sql<(D.PessoaDatas & { nome: string })[]>`SELECT e.id, e.nome, e.cargo, e.responde_a, u.papel, u.tipo_uso FROM especialistas e JOIN usuarios u ON u.id = e.usuario_id AND u.ativo WHERE e.ativo ORDER BY e.nome`;
  const eu = todos.find((p) => p.id === v.especialistaId);
  return eu ? todos.filter((p) => p.id !== eu.id && D.relacaoDatas(p, eu)).map((p) => p.nome) : [];
}

export interface DadosData { titulo: string; descricao?: string | null; /** site do evento ou compra do ingresso */ link?: string | null; data: string; data_fim?: string | null; tipo?: string; cor?: string; recorrente?: "anual" | "mensal" | null;
  hora?: string | null; hora_fim?: string | null; ocupa?: boolean; lembretes?: number[]; reservada?: boolean }
export interface Destino { alcance?: D.Alcance; donoId?: string | null; todos?: boolean; pessoas?: string[]; /** quem cria já entra como responsável (equipe) */ responsavelId?: string | null }

function validar(b: { data: string; data_fim?: string | null; hora?: string | null; hora_fim?: string | null }) {
  if (b.data_fim && b.data_fim < b.data) throw new AppError(422, "A data final vem antes da inicial.");
  if (b.hora_fim && !b.hora) throw new AppError(422, "Diga também a hora de início.");
  if (b.hora_fim && b.hora && b.hora_fim <= b.hora) throw new AppError(422, "A hora do fim precisa vir depois da hora do início.");
}

export async function criarData(b: DadosData, userId: string, destino: Destino = {}) {
  validar(b);
  const alcance = destino.alcance ?? "empresa", tipo = b.tipo ?? (alcance === "pessoal" ? "pessoal" : "evento");
  const id = await sql.begin(async (tx) => {
    const [d] = await tx<Row[]>`INSERT INTO datas_importantes (titulo, descricao, link, data, data_fim, tipo, cor, recorrente, origem, criado_por, alcance, dono_id, reservada, hora, hora_fim, ocupa, lembretes)
      VALUES (${b.titulo.trim()}, ${b.descricao?.trim() || null}, ${b.link || null}, ${b.data}, ${b.data_fim || null}, ${tipo}, ${b.cor ?? D.tipoDeData(tipo).cor}, ${b.recorrente ?? null}, 'manual', ${userId},
        ${alcance}, ${alcance === "pessoal" ? destino.donoId! : null}, ${alcance === "pessoal" && !!b.reservada}, ${b.hora || null}, ${b.hora_fim || null}, ${alcance !== "empresa" && !!b.ocupa}, ${b.lembretes ?? []}::smallint[])
      RETURNING id`;
    if (alcance === "empresa" && destino.todos) await tx`INSERT INTO datas_pessoas (data_id, especialista_id, papel) SELECT ${d!.id}, id, 'envolvido' FROM especialistas WHERE ativo`;
    if (alcance !== "pessoal" && destino.pessoas?.length) {
      await tx`INSERT INTO datas_pessoas (data_id, especialista_id, papel) SELECT ${d!.id}, id, CASE WHEN id = ${destino.responsavelId ?? null}::uuid THEN 'responsavel' ELSE 'envolvido' END
        FROM especialistas WHERE ativo AND id = ANY(${destino.pessoas}::uuid[]) ON CONFLICT DO NOTHING`;
      // quem foi ligado fica sabendo (menos quem criou)
      if (alcance === "equipe") await tx`INSERT INTO notificacoes (especialista_id, tipo, titulo, texto, link)
        SELECT e.id, 'data_importante', ${`Data nova: ${b.titulo.trim()}`.slice(0, 200)}, ${quando({ data: b.data, data_fim: b.data_fim ?? null }) + (b.hora ? ` às ${b.hora}` : "")}, '/datas-importantes'
        FROM datas_pessoas dp JOIN especialistas e ON e.id = dp.especialista_id WHERE dp.data_id = ${d!.id} AND e.usuario_id IS DISTINCT FROM ${userId}`;
    }
    return d!.id as string;
  });
  return id;
}

export async function atualizarData(id: string, b: Partial<DadosData>) {
  const atual = await buscarData(id);
  if (atual.origem === "ical") throw new AppError(409, "Esta data vem de um calendário importado: altere lá.");
  const n = { ...atual, ...Object.fromEntries(Object.entries(b).filter(([, x]) => x !== undefined)) } as Row;
  validar(n as any);
  await sql`UPDATE datas_importantes SET titulo = ${String(n.titulo).trim()}, descricao = ${n.descricao?.trim?.() || null}, link = ${n.link || null}, data = ${n.data}, data_fim = ${n.data_fim || null},
    tipo = ${n.tipo}, cor = ${n.cor}, recorrente = ${n.recorrente ?? null}, hora = ${n.hora || null}, hora_fim = ${n.hora_fim || null}, ocupa = ${atual.alcance !== "empresa" && !!n.ocupa},
    reservada = ${atual.alcance === "pessoal" && !!n.reservada}, lembretes = ${n.lembretes ?? []}::smallint[], atualizado_em = now() WHERE id = ${id}`;
}

export async function excluirData(id: string) {
  const [d] = await sql<Row[]>`DELETE FROM datas_importantes WHERE id = ${id} RETURNING id`;
  if (!d) throw notFound("Data não encontrada.");
}

/**
 * Quem marcou "não marcar nada comigo" numa data pessoal ou da equipe fica ocupado no agendador (entra no freeBusy, por e-mail).
 * Um intervalo por dia, sem o motivo. Sem hora = o dia inteiro; com hora e sem fim = 1 hora.
 */
export async function ocupadosPorDatas(emails: string[], de: string, ate: string): Promise<Record<string, { inicio: string; fim: string }[]>> {
  const out: Record<string, { inicio: string; fim: string }[]> = {};
  if (!emails.length) return out;
  const porMinusculo = new Map(emails.map((e) => [e.toLowerCase(), e]));
  const d0 = somaDias(todaySP(new Date(de)), 0), d1 = todaySP(new Date(ate));
  const rows = await sql<Row[]>`SELECT DISTINCT lower(e.email_google::text) AS email, ${CAMPOS} FROM datas_importantes d
    JOIN especialistas e ON e.id = d.dono_id OR (d.alcance = 'equipe' AND EXISTS (SELECT 1 FROM datas_pessoas dp WHERE dp.data_id = d.id AND dp.especialista_id = e.id))
    WHERE d.ocupa AND ${NO_PERIODO(d0, d1)} AND lower(e.email_google::text) = ANY(${[...porMinusculo.keys()]})`;
  for (const d of rows) for (const o of ocorrencias(d as any, d0, d1)) for (let x = o.data; x <= (o.data_fim ?? o.data); x = somaDias(x, 1)) {
    const { inicio, fim } = horario(x, d.hora, d.hora_fim);
    if (Date.parse(inicio) < Date.parse(ate) && Date.parse(fim) > Date.parse(de)) (out[porMinusculo.get(d.email)!] ??= []).push({ inicio, fim });
  }
  return out;
}
/** feriados da empresa no período: dia → nome. Ninguém marca nesses dias; apagar a data ou trocar o tipo libera o dia. */
export async function feriados(de: string, ate: string): Promise<Map<string, string>> {
  const rows = await sql<Row[]>`SELECT ${CAMPOS} FROM datas_importantes d WHERE d.alcance = 'empresa' AND d.tipo = 'feriado' AND d.hora IS NULL AND ${NO_PERIODO(de, ate)}`;
  const out = new Map<string, string>();
  for (const d of rows) for (const o of ocorrencias(d as any, de, ate)) for (let x = o.data; x <= (o.data_fim ?? o.data); x = somaDias(x, 1)) if (x >= de && x <= ate) out.set(x, d.titulo);
  return out;
}
/** início e fim de um dia da data, no fuso de São Paulo */
export function horario(dia: string, hora: string | null, horaFim: string | null) {
  if (!hora) return { inicio: horaSP(dia, "00:00"), fim: horaSP(dia, "23:59") };
  const inicio = horaSP(dia, hora);
  return { inicio, fim: horaFim ? horaSP(dia, horaFim) : new Date(Date.parse(inicio) + 3600_000).toISOString() };
}

// ═══════════════ lembretes no sininho ═══════════════

/** job (1 h, das 7h às 21h): toca o sininho de quem está na data, na antecedência escolhida. Uma vez por pessoa e ocorrência. */
export async function rodadaLembretesDatas(agora = new Date()) {
  const h = Number(agora.toLocaleString("en-GB", { timeZone: "America/Sao_Paulo", hour: "2-digit", hour12: false }));
  if (h < 7 || h > 21) return { avisos: 0 };
  const hoje = todaySP(agora);
  const rows = await sql<Row[]>`SELECT ${CAMPOS} FROM datas_importantes d WHERE d.lembretes <> '{}' AND ${NO_PERIODO(hoje, somaDias(hoje, 60))}`;
  let avisos = 0;
  for (const d of rows) for (const n of d.lembretes as number[]) {
    const alvo = somaDias(hoje, n), o = ocorrencias(d as any, alvo, alvo).find((x) => x.data === alvo);
    if (!o) continue;
    // o motivo reservado não vai nem para o sininho (a diretoria pode abrir o painel como a pessoa)
    const titulo = `${d.reservada ? "Compromisso reservado" : d.titulo}: ${D.faltaTxt(n)}`.slice(0, 200);
    const texto = quando(o) + (d.hora ? ` às ${d.hora}` : "");
    const r = await sql`WITH novos AS (
        INSERT INTO datas_lembretes (data_id, especialista_id, ocorrencia, dias_antes)
        SELECT ${d.id}, e.id, ${alvo}, ${n} FROM especialistas e WHERE e.ativo AND (e.id = ${d.dono_id}::uuid OR EXISTS (SELECT 1 FROM datas_pessoas dp WHERE dp.data_id = ${d.id} AND dp.especialista_id = e.id))
        ON CONFLICT DO NOTHING RETURNING especialista_id)
      INSERT INTO notificacoes (especialista_id, tipo, titulo, texto, link) SELECT especialista_id, 'data_importante', ${titulo}, ${texto}, '/datas-importantes' FROM novos RETURNING id`;
    avisos += r.length;
  }
  return { avisos };
}

// ═══════════════ pessoas ═══════════════

export async function vincularPessoa(dataId: string, especialistaId: string, papel: "responsavel" | "envolvido" = "envolvido") {
  await buscarData(dataId);
  await sql`INSERT INTO datas_pessoas (data_id, especialista_id, papel) VALUES (${dataId}, ${especialistaId}, ${papel})
    ON CONFLICT (data_id, especialista_id) DO UPDATE SET papel = EXCLUDED.papel`;
}
export async function desvincularPessoa(dataId: string, especialistaId: string) {
  await sql`DELETE FROM datas_pessoas WHERE data_id = ${dataId} AND especialista_id = ${especialistaId}`;
}
/** a equipe ativa inteira (quem já está ligado mantém o papel) */
export async function vincularTodos(dataId: string) {
  await sql`INSERT INTO datas_pessoas (data_id, especialista_id, papel) SELECT ${dataId}, id, 'envolvido' FROM especialistas WHERE ativo
    ON CONFLICT (data_id, especialista_id) DO NOTHING`;
}

// ═══════════════ Discord (canal de Avisos) ═══════════════

const WEBHOOK_OK = /^https:\/\/(?:ptb\.|canary\.)?discord(?:app)?\.com\/api\/webhooks\/\d+\/[\w-]+$/;

async function webhookAvisos(): Promise<string | null> {
  const [r] = await sql<{ valor: { url_cifrada?: string } }[]>`SELECT valor FROM config WHERE chave = 'discord_avisos'`;
  if (r?.valor?.url_cifrada) return decifrar(r.valor.url_cifrada);
  return process.env.DISCORD_WEBHOOK_AVISOS || null;
}
export async function discordConfigurado() {
  const url = await webhookAvisos();
  return { configurado: !!url, mascara: url ? url.replace(/\/[\w-]+$/, "/••••") : null };
}
export async function configurarDiscord(url: string | null) {
  if (!url) { await sql`DELETE FROM config WHERE chave = 'discord_avisos'`; return; }
  if (!WEBHOOK_OK.test(url.trim())) throw new AppError(422, "Cole a URL do webhook do Discord (https://discord.com/api/webhooks/…).");
  const valor = { url_cifrada: await cifrar(url.trim()) };
  await sql`INSERT INTO config (chave, valor) VALUES ('discord_avisos', ${sql.json(valor)}) ON CONFLICT (chave) DO UPDATE SET valor = EXCLUDED.valor, atualizado_em = now()`;
}

let fetchDiscord: typeof fetch = (...a) => fetch(...a);
export function __usarFetchDiscord(f: typeof fetch | null) { fetchDiscord = f ?? ((...a) => fetch(...a)); }

const fmtData = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString("pt-BR", { weekday: "long", day: "2-digit", month: "long", year: "numeric", timeZone: "UTC" });
const quando = (d: { data: string; data_fim: string | null } | Row) => d.data_fim && d.data_fim !== d.data ? `${fmtData(d.data)} até ${fmtData(d.data_fim)}` : fmtData(d.data);

/** texto padrão do aviso: o que é, quando, quem está envolvido e o pedido de pôr na agenda */
export function textoPadrao(d: Row) {
  const resp = (d.pessoas ?? []).filter((p: Row) => p.papel === "responsavel").map((p: Row) => p.nome.split(" ")[0]);
  return [
    d.descricao?.trim() || null,
    `📅 ${quando(d)}`,
    resp.length ? `👤 Responsável: ${resp.join(", ")}` : null,
    d.link ? `🔗 ${d.link}` : null,
    "",
    "Coloquem na agenda e preparem as ações de vocês e dos clientes para essa data.",
  ].filter((x) => x !== null).join("\n");
}

/** "Enviar para todos": Discord (canal de Avisos) + sininho de cada pessoa ligada à data. Guarda no histórico. */
export async function enviarParaTodos(dataId: string, b: { titulo?: string; texto?: string; ocorrencia?: string }, userId: string) {
  const d = await buscarData(dataId);
  if (d.alcance !== "empresa") throw new AppError(409, "Só as datas da empresa vão para o canal de avisos.");
  const oc = b.ocorrencia && /^\d{4}-\d{2}-\d{2}$/.test(b.ocorrencia) ? { data: b.ocorrencia, data_fim: d.data_fim ? somaDias(b.ocorrencia, diasEntre(d.data, d.data_fim)) : null } : { data: d.data, data_fim: d.data_fim };
  const titulo = (b.titulo?.trim() || `Data importante: ${d.titulo}`).slice(0, 256);
  const texto = (b.texto?.trim() || textoPadrao({ ...d, ...oc })).slice(0, 3800);
  const feed = urlFeedDatas(await tokenFeedDatas());
  const webhook = await webhookAvisos();
  let erro: string | null = null;
  if (!webhook) erro = "Discord não configurado (Datas importantes › Discord).";
  else {
    try {
      const r = await fetchDiscord(webhook, {
        method: "POST", headers: { "Content-Type": "application/json" }, signal: AbortSignal.timeout(10_000),
        body: JSON.stringify({
          allowed_mentions: { parse: [] }, // nada de @everyone por engano
          embeds: [{
            title: titulo, description: texto, color: parseInt(String(d.cor).replace("#", ""), 16) || 0x6366f1,
            fields: [
              { name: "Quando", value: quando(oc), inline: true },
              { name: "Tipo", value: tipoTxt(d.tipo), inline: true },
              ...((d.pessoas ?? []).length ? [{ name: `Envolvidos (${d.pessoas.length})`, value: d.pessoas.slice(0, 25).map((p: Row) => p.nome.split(" ")[0] + (p.papel === "responsavel" ? " ⭐" : "")).join(", ").slice(0, 1000) }] : []),
              { name: "Pôr na agenda", value: `Assine as datas da empresa no celular (iPhone, Outlook, Google): ${feed}`.slice(0, 1000) },
            ],
            footer: { text: "Place Prime · Datas importantes" }, timestamp: new Date().toISOString(),
          }],
        }),
      });
      if (!r.ok) erro = `Discord respondeu HTTP ${r.status}.`;
    } catch (e) { erro = `Discord não respondeu: ${(e as Error).message}`.slice(0, 300); }
  }
  // sininho: cada pessoa ligada à data (todos, se ninguém foi ligado)
  const avisados = await sql`INSERT INTO notificacoes (especialista_id, tipo, titulo, texto, link)
    SELECT e.id, 'data_importante', ${titulo.slice(0, 200)}, ${`${quando(oc)} · ponha na sua agenda`.slice(0, 1000)}, '/agenda'
    FROM especialistas e WHERE e.ativo AND (NOT EXISTS (SELECT 1 FROM datas_pessoas WHERE data_id = ${dataId}) OR e.id IN (SELECT especialista_id FROM datas_pessoas WHERE data_id = ${dataId}))
    RETURNING id`;
  await sql`INSERT INTO comunicados (data_id, titulo, texto, canal, enviado_por, erro) VALUES (${dataId}, ${titulo}, ${texto}, 'discord', ${userId}, ${erro})`;
  return { discord: !erro, erro, notificados: avisados.length };
}

export async function listarComunicados(limite = 50) {
  return sql<Row[]>`SELECT c.id, c.titulo, c.canal, c.enviado_em, c.erro, d.titulo AS data_titulo, u.nome AS enviado_por_nome
    FROM comunicados c LEFT JOIN datas_importantes d ON d.id = c.data_id LEFT JOIN usuarios u ON u.id = c.enviado_por
    ORDER BY c.enviado_em DESC LIMIT ${limite}`;
}

// ═══════════════ calendários iCal de fora ═══════════════

let fetchIcal: typeof fetch = (...a) => fetch(...a);
let conferir = async (url: string) => {
  const host = new URL(url).hostname.replace(/^\[|\]$/g, "");
  const ips = isIP(host) ? [host] : (await lookup(host, { all: true }).catch(() => { throw new AppError(422, "Não encontrei o endereço desse calendário."); })).map((r) => r.address);
  if (!ips.length || ips.some(ipInterno)) throw new AppError(422, "Endereço de calendário não permitido.");
};
export function __usarFetchCalendario(f: typeof fetch | null) { fetchIcal = f ?? ((...a) => fetch(...a)); if (f) conferir = async () => undefined; }

async function baixar(urlBruta: string): Promise<string> {
  let url = ICS.normalizarUrlIcs(urlBruta);
  if (!url) throw new AppError(422, "Cole o link iCal completo (começa com https:// ou webcal://).");
  for (let salto = 0; salto < 4; salto++) {
    await conferir(url);
    const r = await fetchIcal(url, { redirect: "manual", headers: { accept: "text/calendar, text/plain;q=0.9, */*;q=0.5", "user-agent": "PlacePrime-Datas/1.0" }, signal: AbortSignal.timeout(20_000) });
    if (r.status >= 300 && r.status < 400 && r.headers.get("location")) {
      const prox = ICS.normalizarUrlIcs(new URL(r.headers.get("location")!, url).toString());
      if (!prox) throw new AppError(422, "O calendário redirecionou para um endereço sem https.");
      url = prox; continue;
    }
    if (!r.ok) throw new AppError(422, `O calendário respondeu HTTP ${r.status}.`);
    const t = await r.text();
    if (t.length > 5 * 1024 * 1024) throw new AppError(422, "Calendário grande demais (mais de 5 MB).");
    return t;
  }
  throw new AppError(422, "Redirecionamentos demais.");
}

export async function listarCalendarios() {
  return sql<Row[]>`SELECT id, nome, url_mascara, cor, ativo, lida_em, erro, eventos_count, criado_em FROM calendarios_importados ORDER BY criado_em`;
}

export async function adicionarCalendario(b: { nome: string; url: string; cor?: string }, userId: string) {
  const url = ICS.normalizarUrlIcs(b.url);
  if (!url) throw new AppError(422, "Cole o link iCal completo (começa com https:// ou webcal://).");
  const [{ n }] = await sql<{ n: number }[]>`SELECT count(*)::int AS n FROM calendarios_importados`;
  if (n >= 20) throw new AppError(409, "No máximo 20 calendários importados.");
  const texto = await baixar(url); // link errado nem entra
  try { ICS.lerOcupados(texto, new Date(), new Date(Date.now() + 86_400_000), { incluirDiaInteiro: true, incluirLivres: true }); } catch (e) { throw new AppError(422, (e as Error).message); }
  const [c] = await sql<Row[]>`INSERT INTO calendarios_importados (nome, url_cifrada, url_mascara, cor, criado_por)
    VALUES (${b.nome.trim().slice(0, 80)}, ${await cifrar(url)}, ${ICS.mascararUrlIcs(url)}, ${b.cor ?? "#8b5cf6"}, ${userId}) RETURNING id`;
  return { id: c!.id as string, ...(await sincronizarCalendario(c!.id)) };
}

/** lê o calendário e troca as datas dele (transação); evento de vários dias vira data com "até" */
export async function sincronizarCalendario(id: string) {
  const [c] = await sql<Row[]>`SELECT * FROM calendarios_importados WHERE id = ${id}`;
  if (!c) throw notFound("Calendário não encontrado.");
  try {
    const url = await decifrar(c.url_cifrada);
    if (!url) throw new AppError(422, "Não consegui abrir o link guardado: cadastre de novo.");
    const agora = Date.now();
    const evs = ICS.lerOcupados(await baixar(url), new Date(agora - 30 * 86_400_000), new Date(agora + 400 * 86_400_000), { incluirDiaInteiro: true, incluirLivres: true })
      .filter((e) => e.titulo).slice(0, 1000);
    const porUid = new Map(evs.map((e) => [`${id}:${e.inicio.slice(0, 10)}:${e.uid.slice(0, 200)}`, e]));
    await sql.begin(async (tx) => {
      await tx`DELETE FROM datas_importantes WHERE origem = 'ical' AND ical_uid LIKE ${id + ":%"}`;
      for (const [uid, e] of porUid) {
        // dia inteiro no iCal termina no dia seguinte (exclusivo): o último dia é fim - 1 ms
        const ini = dia(new Date(new Date(e.inicio).getTime() - 3 * 3600_000)), fim = dia(new Date(new Date(e.fim).getTime() - 3 * 3600_000 - 1));
        await tx`INSERT INTO datas_importantes (titulo, descricao, data, data_fim, tipo, cor, origem, ical_uid)
          VALUES (${e.titulo!.slice(0, 200)}, ${e.descricao?.slice(0, 1000) ?? null}, ${ini}, ${fim > ini ? fim : null}, 'evento', ${c.cor}, 'ical', ${uid})
          ON CONFLICT (ical_uid) WHERE ical_uid IS NOT NULL DO NOTHING`;
      }
      await tx`UPDATE calendarios_importados SET lida_em = now(), erro = NULL, erros_seguidos = 0, eventos_count = ${porUid.size} WHERE id = ${id}`;
    });
    return { ok: true as const, eventos: porUid.size };
  } catch (e) {
    const msg = (e as Error).message.slice(0, 300);
    await sql`UPDATE calendarios_importados SET erro = ${msg}, erros_seguidos = erros_seguidos + 1 WHERE id = ${id}`;
    return { ok: false as const, erro: msg };
  }
}

export async function excluirCalendario(id: string) {
  await sql`DELETE FROM datas_importantes WHERE origem = 'ical' AND ical_uid LIKE ${id + ":%"}`;
  const [c] = await sql<Row[]>`DELETE FROM calendarios_importados WHERE id = ${id} RETURNING id`;
  if (!c) throw notFound("Calendário não encontrado.");
}

/** job (1 h): calendários ativos; com muitas falhas seguidas, tenta só uma vez a cada 6 h */
export async function rodadaCalendariosImportados() {
  const l = await sql<Row[]>`SELECT id FROM calendarios_importados WHERE ativo AND (erros_seguidos < 6 OR lida_em IS NULL OR extract(hour FROM now())::int % 6 = 0) ORDER BY lida_em NULLS FIRST LIMIT 20`;
  let ok = 0, falhas = 0;
  for (const c of l) ((await sincronizarCalendario(c.id)).ok ? ok++ : falhas++);
  return { ok, falhas };
}

// ═══════════════ saída iCal (iPhone, Outlook, Google) ═══════════════

export async function tokenFeedDatas(): Promise<string> {
  const [t] = await sql<{ valor: string }[]>`SELECT valor FROM config WHERE chave = 'ical_datas_token'`;
  if (typeof t?.valor === "string" && /^[a-f0-9]{64}$/.test(t.valor)) return t.valor;
  await sql`INSERT INTO config (chave, valor) VALUES ('ical_datas_token', ${sql.json(randomBytes(32).toString("hex"))}) ON CONFLICT (chave) DO NOTHING`;
  const [n] = await sql<{ valor: string }[]>`SELECT valor FROM config WHERE chave = 'ical_datas_token'`;
  return n!.valor;
}
export const urlFeedDatas = (token: string) => `${urlBase()}/api/public/datas-importantes/${token}.ics`;

/** eventos para o .ics: no link da empresa, SÓ as datas da empresa; no link da pessoa, as em que ela está ligada e as dela */
export async function eventosIcsDatas(daPessoa?: string): Promise<ICS.EventoParaIcs[]> {
  const hoje = dia(new Date()), de = somaDias(hoje, -60), ate = somaDias(hoje, 400);
  const rows = await sql<Row[]>`SELECT ${CAMPOS} FROM datas_importantes d WHERE ${NO_PERIODO(de, ate)} AND ${daPessoa
    ? sql`(d.dono_id = ${daPessoa} OR EXISTS (SELECT 1 FROM datas_pessoas dp WHERE dp.data_id = d.id AND dp.especialista_id = ${daPessoa}))` : sql`d.alcance = 'empresa'`}`;
  return abrir(rows, de, ate).slice(0, 1500).map((d) => {
    // um dia só e com hora = compromisso com horário; o resto, dia inteiro
    const h = d.hora && !d.data_fim ? horario(d.data, d.hora, d.hora_fim) : null;
    return { uid: `data-${d.id}-${d.data}@placeprime`, titulo: `${d.tipo === "prazo" ? "⏰ " : "⭐ "}${d.titulo}`, descricao: d.descricao ?? null,
      ...(h ?? { inicio: d.data, fim: somaDias(d.data_fim ?? d.data, 1), diaInteiro: true }) };
  });
}

export async function feedDatasImportantes(token: string): Promise<string | null> {
  if (!/^[a-f0-9]{64}$/.test(token)) return null;
  const [t] = await sql<Row[]>`SELECT 1 FROM config WHERE chave = 'ical_datas_token' AND valor = ${sql.json(token)}`;
  if (!t) return null;
  return ICS.gerarIcs({ nome: "Place Prime · Datas importantes", eventos: await eventosIcsDatas() });
}

// ═══════════════ calendário do varejo (um clique) ═══════════════

/** n-ésimo dia da semana do mês (dow 0 = domingo) */
const enesimo = (y: number, m: number, dow: number, n: number) => { const p = new Date(Date.UTC(y, m - 1, 1)).getUTCDay(); return new Date(Date.UTC(y, m - 1, 1 + ((dow - p + 7) % 7) + (n - 1) * 7)).toISOString().slice(0, 10); };

/** domingo de Páscoa (Meeus) */
export function pascoa(y: number): string {
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4, g = Math.floor((8 * b + 13) / 25), h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const n = h + l - 7 * m + 114;
  return `${y}-${String(Math.floor(n / 31)).padStart(2, "0")}-${String((n % 31) + 1).padStart(2, "0")}`;
}
/** eventos do mercado com data divulgada pelo organizador (conferidas em 12/12/2026). Sem data divulgada não entra: cadastra-se quando sair */
export const EVENTOS_MERCADO: { titulo: string; data: string; data_fim: string; descricao: string }[] = [
  { titulo: "E-Commerce Connect Brasil", data: "2027-05-05", data_fim: "2027-05-06", descricao: "Club Med Lake Paradise, Mogi das Cruzes (SP)." },
  { titulo: "VTEX Day", data: "2027-05-31", data_fim: "2027-06-03", descricao: "São Paulo (SP)." },
  { titulo: "Fórum E-Commerce Brasil", data: "2027-07-27", data_fim: "2027-07-29", descricao: "Distrito Anhembi, São Paulo (SP)." },
  { titulo: "Meli XP", data: "2027-10-06", data_fim: "2027-10-08", descricao: "Mercado Livre Experience, no São Paulo Expo. São 2 dias, mas o site do evento mostra 6 e 7 num lugar e 7 e 8 em outro: confirme no ingresso antes de reservar." },
];

/** as datas do varejo que ainda não existem (pelo nome): fixas repetem todo ano; móveis (Mães, Pais, Black Friday) são calculadas para este ano e o próximo */
export async function adicionarVarejo(userId: string) {
  const hoje = dia(new Date()), y = Number(hoje.slice(0, 4));
  const fixas: [string, string, string, string][] = [
    ["Ano Novo", "01-01", "feriado", "Virada: campanhas de começo de ano e liquidação de estoque."],
    ["Dia do Consumidor", "03-15", "campanha", "Semana do Consumidor: cupons e preço competitivo nos marketplaces."],
    ["Dia dos Namorados", "06-12", "evento", "Kits, embalagem para presente e anúncios temáticos."],
    ["9.9 (Shopee)", "09-09", "campanha", "Campanha de data dupla da Shopee: inscrição nas promoções com antecedência."],
    ["10.10 (Shopee)", "10-10", "campanha", "Campanha de data dupla da Shopee."],
    ["Dia das Crianças", "10-12", "feriado", "Feriado nacional (Nossa Senhora Aparecida). Brinquedos e presentes: estoque e anúncios prontos 3 semanas antes."],
    ["11.11", "11-11", "campanha", "Dia dos solteiros: campanhas de Shopee, AliExpress e Mercado Livre."],
    ["12.12", "12-12", "campanha", "Última data dupla do ano: aquecimento para o Natal."],
    ["Natal", "12-25", "feriado", "Prazo de postagem para chegar antes do Natal; frete e estoque."],
    ["Tiradentes", "04-21", "feriado", "Feriado nacional."],
    ["Dia do Trabalho", "05-01", "feriado", "Feriado nacional."],
    ["São João", "06-24", "evento", "Festas juninas."],
    ["Revolução Constitucionalista", "07-09", "feriado", "Feriado no estado de São Paulo."],
    ["Independência do Brasil", "09-07", "feriado", "Feriado nacional."],
    ["Finados", "11-02", "feriado", "Feriado nacional."],
    ["Proclamação da República", "11-15", "feriado", "Feriado nacional."],
    ["Consciência Negra", "11-20", "feriado", "Feriado nacional."],
  ];
  const moveis = (ano: number): [string, string, string, string, string?][] => {
    const p = pascoa(ano);
    const bf = new Date(Date.parse(`${enesimo(ano, 11, 4, 4)}T12:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
    return [
      ["Dia das Mães", enesimo(ano, 5, 0, 2), "evento", "Segunda maior data do varejo: preparar kits, preço e anúncios 30 dias antes."],
      ["Dia dos Pais", enesimo(ano, 8, 0, 2), "evento", "Kits e anúncios temáticos; estoque 3 semanas antes."],
      ["Black Friday", bf, "campanha", "Maior data do ano: estoque, preço, anúncios e inscrição nas campanhas dos marketplaces."],
      ["Cyber Monday", somaDias(bf, 3), "campanha", "Segunda depois da Black Friday: última chance da campanha."],
      ["Carnaval", somaDias(p, -50), "feriado", "De sábado a terça.", somaDias(p, -47)],
      ["Páscoa", somaDias(p, -2), "feriado", "Sexta-feira Santa a domingo de Páscoa.", p],
      ["Corpus Christi", somaDias(p, 60), "feriado", "Ponto facultativo nacional."],
    ];
  };
  const existentes = await sql<{ titulo: string; data: string; recorrente: string | null }[]>`SELECT lower(titulo) AS titulo, to_char(data, 'YYYY-MM-DD') AS data, recorrente FROM datas_importantes WHERE alcance = 'empresa'`;
  const tem = (t: string, d?: string) => existentes.some((e) => e.titulo === t.toLowerCase() && (e.recorrente || !d || e.data === d));
  const COR: Record<string, string> = { campanha: "#f59e0b", feriado: "#16a34a" };
  let criadas = 0;
  for (const [t, md, tipo, desc] of fixas) if (!tem(t)) { await criarData({ titulo: t, data: `${y}-${md}`, tipo, descricao: desc, recorrente: "anual", cor: COR[tipo] ?? "#6366f1" }, userId, { todos: true }); criadas++; }
  for (const ano of [y, y + 1, y + 2, y + 3]) for (const [t, d, tipo, desc, fim] of moveis(ano)) if ((ano <= y + 1 || tipo === "feriado") && (fim ?? d) >= hoje && !tem(t, d)) { await criarData({ titulo: t, data: d, data_fim: fim ?? null, tipo, descricao: desc, cor: COR[tipo] ?? "#ec4899" }, userId, { todos: true }); criadas++; }
  for (const e of EVENTOS_MERCADO) if (e.data_fim >= hoje && !tem(e.titulo, e.data)) { await criarData({ ...e, tipo: "feira", lembretes: [30, 7] }, userId, { todos: true }); criadas++; }
  return { criadas };
}
