/**
 * Agenda individual por iCal (cada profissional, só a dele):
 *  - feedDaPessoa: o link secreto /api/public/agenda/<token>.ics com os compromissos da pessoa (assinar no Google/Apple/Outlook).
 *  - agendas externas: a pessoa cola o link iCal de outras agendas (Google, Outlook, Apple, Calendly…); o job lê a cada 10 min
 *    e guarda só os intervalos ocupados. ocupadosExternos() entra no freeBusy → o agendador (painel, link do cliente, pré-agenda,
 *    fila das consultorias, central de entrega) não marca em cima.
 * Segurança: a URL de fora é segredo (cifrada, a tela mostra só a máscara); só https; recusa endereço interno (SSRF);
 * no máximo 5 MB e 20 s; redirecionamento conferido de novo.
 */
import { SEM_HISTORICO } from "./historico.service.ts";
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { ical as ICS } from "@place2u/domain";
import { sql } from "../db.ts";
import { AppError, notFound } from "../lib/http.ts";
import { cifrar, decifrar } from "./integracoes.service.ts";
import { urlBase } from "../plataforma/consultorias.service.ts";
import { linkSala } from "./sala.service.ts";

type Row = Record<string, any>;
export const MAX_AGENDAS = 10;
const JANELA_PASSADO_D = 7, JANELA_FUTURO_D = 180;

// ═══════════════ link da própria agenda ═══════════════

export const urlFeed = (token: string) => `${urlBase()}/api/public/agenda/${token}.ics`;

export async function feedDaPessoa(token: string): Promise<string | null> {
  if (!/^[a-f0-9]{64}$/.test(token)) return null;
  const [p] = await sql<Row[]>`SELECT id, nome FROM especialistas WHERE ical_token = ${token} AND ativo`;
  if (!p) return null;
  // os do próprio Google (origem google_sync) ficam de fora: já estão na agenda Google dele e duplicariam
  const evs = await sql<Row[]>`SELECT ev.id, ev.titulo, ev.inicio, ev.fim, ev.status, ev.sala, ev.meet_link, ev.atualizado_em, cl.nome AS cliente, cl.empresa
    FROM eventos ev LEFT JOIN clientes cl ON cl.id = ev.cliente_id
    WHERE (ev.especialista_id = ${p.id} OR ${p.id} = ANY(ev.participantes)) AND ev.origem <> 'google_sync' AND ${SEM_HISTORICO}
      AND ev.inicio > now() - interval '60 days' AND ev.inicio < now() + interval '365 days'
      AND (ev.status <> 'cancelado' OR ev.atualizado_em > now() - interval '30 days')
    ORDER BY ev.inicio LIMIT 3000`;
  // datas importantes em que a pessoa está ligada (Black Friday, Dia das Mães…): dia inteiro, não ocupam horário
  const datas = await import("./datas-importantes.service.ts").then((m) => m.eventosIcsDatas(p.id)).catch((e) => { console.error("[agenda-ical] datas:", (e as Error).message); return []; });
  return ICS.gerarIcs({
    nome: `Place Prime · ${p.nome}`,
    eventos: [...datas, ...evs.map((e) => {
      const sala = linkSala(e.sala);
      return {
        uid: `${e.id}@placeprime`, inicio: e.inicio, fim: e.fim, titulo: e.titulo, atualizado: e.atualizado_em, cancelado: e.status === "cancelado",
        descricao: [e.empresa || e.cliente ? `Cliente: ${e.empresa || e.cliente}` : null, sala ? `Sala PlaceMeet: ${sala}` : null, e.meet_link ? `Meet: ${e.meet_link}` : null].filter(Boolean).join("\n") || null,
        local: sala ?? e.meet_link ?? null, url: sala,
      };
    })],
  });
}

// ═══════════════ leitura segura de URL de fora ═══════════════

export function ipInterno(ip: string): boolean {
  if (isIP(ip) === 6) {
    const v = ip.toLowerCase();
    if (v === "::1" || v === "::" || v.startsWith("fc") || v.startsWith("fd") || v.startsWith("fe80")) return true;
    const m = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(v);
    return m ? ipInterno(m[1]!) : false;
  }
  const [a, b] = ip.split(".").map(Number) as [number, number];
  return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224;
}
async function conferirDestino(url: string) {
  const host = new URL(url).hostname.replace(/^\[|\]$/g, "");
  const ips = isIP(host) ? [host] : (await lookup(host, { all: true }).catch(() => { throw new AppError(422, "Não encontrei o endereço dessa agenda."); })).map((r) => r.address);
  if (!ips.length || ips.some(ipInterno)) throw new AppError(422, "Endereço de agenda não permitido.");
}

let fetchFn: typeof fetch = (...a) => fetch(...a);
/** testes: troca o fetch e desliga a checagem de DNS */
let conferir = conferirDestino;
export function __usarFetchIcal(f: typeof fetch | null) { fetchFn = f ?? ((...a) => fetch(...a)); conferir = f ? async () => undefined : conferirDestino; }

export async function baixarIcs(urlBruta: string): Promise<string> {
  let url = ICS.normalizarUrlIcs(urlBruta);
  if (!url) throw new AppError(422, "Cole o link iCal completo (começa com https:// ou webcal://).");
  for (let salto = 0; salto < 4; salto++) {
    await conferir(url);
    const r = await fetchFn(url, { redirect: "manual", headers: { accept: "text/calendar, text/plain;q=0.9, */*;q=0.5", "user-agent": "PlacePrime-Agenda/1.0" }, signal: AbortSignal.timeout(20_000) });
    if (r.status >= 300 && r.status < 400 && r.headers.get("location")) {
      const prox = ICS.normalizarUrlIcs(new URL(r.headers.get("location")!, url).toString());
      if (!prox) throw new AppError(422, "A agenda redirecionou para um endereço sem https.");
      url = prox; continue;
    }
    if (r.status === 401 || r.status === 403 || r.status === 404) throw new AppError(422, `A agenda recusou o link (HTTP ${r.status}). Confira se é o endereço SECRETO/privado em formato iCal.`);
    if (!r.ok) throw new AppError(422, `A agenda respondeu HTTP ${r.status}.`);
    const corpo = r.body?.getReader();
    if (!corpo) return "";
    const partes: Uint8Array[] = []; let total = 0;
    for (;;) {
      const { done, value } = await corpo.read();
      if (done) break;
      total += value.byteLength;
      if (total > 5 * 1024 * 1024) { await corpo.cancel().catch(() => undefined); throw new AppError(422, "Agenda grande demais (mais de 5 MB)."); }
      partes.push(value);
    }
    return new TextDecoder().decode(Buffer.concat(partes));
  }
  throw new AppError(422, "Redirecionamentos demais.");
}

// ═══════════════ agendas de fora ═══════════════

/** tem compromisso e nenhum chegou com nome: o link só libera livre/ocupado */
const semNomes = (titulos: (string | null)[]) => titulos.length > 0 && titulos.every((t) => ICS.semNome(t));
const ehPublico = async (cifrada: string) => !!ICS.linkDoGoogle((await decifrar(cifrada)) ?? "")?.publico;

export async function listarAgendas(especialistaId: string) {
  const l = await sql<Row[]>`SELECT a.id, a.nome, a.url_mascara, a.url_cifrada, a.ativo, a.trabalho, a.lida_em, a.erro, a.ocupados, a.criado_em,
      ARRAY(SELECT DISTINCT o.titulo FROM agendas_externas_ocupados o WHERE o.agenda_id = a.id) AS titulos
    FROM agendas_externas a WHERE a.especialista_id = ${especialistaId} ORDER BY a.criado_em`;
  return Promise.all(l.map(async ({ url_cifrada, titulos, ...a }) => ({ ...a, sem_nomes: semNomes(titulos), publica: await ehPublico(url_cifrada) })));
}

export type SituacaoAgenda = "certa" | "sem_nomes" | "com_erro" | "nenhuma";
/** a equipe toda de uma vez, para a gestão: quem está com a agenda chegando certa e quem precisa arrumar */
export async function situacaoDasAgendas() {
  const pessoas = await sql<{ id: string; nome: string; cargo: string | null }[]>`SELECT id, nome, cargo FROM especialistas WHERE ativo AND usuario_id IS NOT NULL ORDER BY nome`;
  const agendas = await sql<Row[]>`SELECT a.especialista_id, a.url_cifrada, a.erro, a.lida_em, ARRAY(SELECT DISTINCT o.titulo FROM agendas_externas_ocupados o WHERE o.agenda_id = a.id) AS titulos
    FROM agendas_externas a WHERE a.ativo`;
  return Promise.all(pessoas.map(async (p) => {
    const dela = agendas.filter((a) => a.especialista_id === p.id);
    const situacao: SituacaoAgenda = !dela.length ? "nenhuma" : dela.some((a) => a.erro) ? "com_erro" : dela.some((a) => semNomes(a.titulos)) ? "sem_nomes" : "certa";
    return { ...p, situacao, /** aberta com os nomes à mostra */ publica: situacao !== "sem_nomes" && (await Promise.all(dela.map((a) => ehPublico(a.url_cifrada)))).some(Boolean) };
  }));
}

/** lê uma agenda e troca os ocupados guardados (transação: o agendador nunca vê a lista pela metade) */
export async function sincronizarAgenda(id: string, agora = new Date()) {
  const [a] = await sql<Row[]>`SELECT * FROM agendas_externas WHERE id = ${id}`;
  if (!a) throw notFound("Agenda não encontrada.");
  try {
    const url = await decifrar(a.url_cifrada);
    if (!url) throw new AppError(422, "Não consegui abrir o link guardado: cole de novo.");
    const de = new Date(agora.getTime() - JANELA_PASSADO_D * 86_400_000), ate = new Date(agora.getTime() + JANELA_FUTURO_D * 86_400_000);
    let ocupados: ICS.OcupadoIcs[];
    try { ocupados = ICS.lerOcupados(await baixarIcs(url), de, ate); } catch (e) { throw e instanceof AppError ? e : new AppError(422, (e as Error).message); }
    // uid único por agenda (feeds às vezes repetem): o último vence
    const porUid = new Map(ocupados.slice(0, 5000).map((o) => [o.uid.slice(0, 300), o]));
    await sql.begin(async (tx) => {
      await tx`DELETE FROM agendas_externas_ocupados WHERE agenda_id = ${id}`;
      const linhas = [...porUid.entries()].map(([uid, o]) => ({ agenda_id: id, especialista_id: a.especialista_id, uid, inicio: o.inicio, fim: o.fim, titulo: o.titulo ?? null, descricao: o.descricao ?? null, local: o.local ?? null }));
      for (let i = 0; i < linhas.length; i += 500) await tx`INSERT INTO agendas_externas_ocupados ${tx(linhas.slice(i, i + 500))}`;
      await tx`UPDATE agendas_externas SET lida_em = now(), erro = NULL, erros_seguidos = 0, ocupados = ${linhas.length} WHERE id = ${id}`;
    });
    const eventos = await materializar(a.especialista_id, id, a.trabalho, [...porUid.values()], agora, ate).catch((e) => { console.error("[agenda-ical] eventos:", (e as Error).message); return 0; });
    return { ok: true as const, ocupados: porUid.size, eventos };
  } catch (e) {
    const msg = (e as Error).message.slice(0, 300);
    // falhou: mantém os ocupados da última leitura boa (melhor bloquear a mais que marcar em cima)
    await sql`UPDATE agendas_externas SET erro = ${msg}, erros_seguidos = erros_seguidos + 1 WHERE id = ${id}`;
    return { ok: false as const, erro: msg };
  }
}

export async function adicionarAgenda(especialistaId: string, b: { nome: string; url: string; trabalho?: boolean }, userId: string | null) {
  const url = ICS.normalizarUrlIcs(b.url);
  if (!url) throw new AppError(422, "Cole o link iCal completo (começa com https:// ou webcal://).");
  const [{ n }] = await sql<{ n: number }[]>`SELECT count(*)::int AS n FROM agendas_externas WHERE especialista_id = ${especialistaId}`;
  // confere antes de guardar: link errado nem entra
  const texto = await baixarIcs(url);
  let amostra: ICS.OcupadoIcs[];
  try { amostra = ICS.lerOcupados(texto, new Date(Date.now() - 30 * 86_400_000), new Date(Date.now() + JANELA_FUTURO_D * 86_400_000)); } catch (e) { throw new AppError(422, (e as Error).message); }
  // agenda de trabalho precisa vir com os nomes: o endereço público do Google costuma trazer só "Busy"
  if (b.trabalho && semNomes(amostra.map((o) => o.titulo ?? null)))
    throw new AppError(422, "Este link só mostra “ocupado”, sem o nome das reuniões. No Google Agenda, em Configurações › sua agenda › Integrar agenda, copie o “Endereço secreto no formato iCal” (não o público) e cole aqui.");
  // a mesma agenda do Google colada de novo (trocou o público pelo secreto): troca o link no lugar, sem duplicar
  const g = ICS.linkDoGoogle(url);
  if (g) for (const x of await sql<Row[]>`SELECT id, url_cifrada FROM agendas_externas WHERE especialista_id = ${especialistaId}`) {
    if (ICS.linkDoGoogle((await decifrar(x.url_cifrada)) ?? "")?.agenda !== g.agenda) continue;
    await sql`UPDATE agendas_externas SET nome = ${b.nome.trim().slice(0, 80)}, url_cifrada = ${await cifrar(url)}, url_mascara = ${ICS.mascararUrlIcs(url)}, trabalho = ${b.trabalho ?? false}, ativo = true, erro = NULL, erros_seguidos = 0 WHERE id = ${x.id}`;
    return { id: x.id as string, trocou: true, ...(await sincronizarAgenda(x.id)) };
  }
  if (n >= MAX_AGENDAS) throw new AppError(409, `No máximo ${MAX_AGENDAS} agendas por pessoa.`);
  const [a] = await sql<Row[]>`INSERT INTO agendas_externas (especialista_id, nome, url_cifrada, url_mascara, trabalho, criado_por)
    VALUES (${especialistaId}, ${b.nome.trim().slice(0, 80)}, ${await cifrar(url)}, ${ICS.mascararUrlIcs(url)}, ${b.trabalho ?? false}, ${userId}) RETURNING id`;
  const r = await sincronizarAgenda(a!.id);
  return { id: a!.id as string, ...r };
}

/** job (10 min, por consultoria): lê as agendas ativas; com muitas falhas seguidas, espaça as tentativas */
export async function rodadaAgendasExternas() {
  const l = await sql<Row[]>`SELECT id FROM agendas_externas WHERE ativo AND (erros_seguidos < 6 OR lida_em IS NULL OR extract(minute FROM now())::int < 10) ORDER BY lida_em NULLS FIRST LIMIT 200`;
  let ok = 0, falhas = 0;
  for (const a of l) ((await sincronizarAgenda(a.id)).ok ? ok++ : falhas++);
  return { ok, falhas };
}

/** ocupados das agendas de fora por e-mail do Google do profissional (a chave que o freeBusy usa) */
export async function ocupadosExternos(emails: string[], de: string, ate: string): Promise<Record<string, { inicio: string; fim: string }[]>> {
  const out: Record<string, { inicio: string; fim: string }[]> = {};
  if (!emails.length) return out;
  const porMinusculo = new Map(emails.map((e) => [e.toLowerCase(), e]));
  const rows = await sql<Row[]>`SELECT lower(e.email_google) AS email, o.inicio, o.fim FROM agendas_externas_ocupados o
    JOIN agendas_externas a ON a.id = o.agenda_id AND a.ativo JOIN especialistas e ON e.id = o.especialista_id
    WHERE lower(e.email_google) = ANY(${[...porMinusculo.keys()]}) AND o.inicio < ${ate} AND o.fim > ${de} ORDER BY o.inicio`;
  for (const r of rows) {
    const k = porMinusculo.get(r.email)!;
    (out[k] ??= []).push({ inicio: new Date(r.inicio).toISOString(), fim: new Date(r.fim).toISOString() });
  }
  return out;
}

/** título do que ficou só como ocupado por choque de horário (duas coisas na mesma hora na agenda dela) */
export async function titulosDosOcupados(ids: string[], de: string, ate: string): Promise<Map<string, string>> {
  const rows = await sql<Row[]>`SELECT o.especialista_id, o.inicio, o.fim, o.titulo, o.descricao, o.local, a.trabalho FROM agendas_externas_ocupados o JOIN agendas_externas a ON a.id = o.agenda_id AND a.ativo
    WHERE o.especialista_id = ANY(${ids}) AND o.titulo IS NOT NULL AND o.inicio < ${ate} AND o.fim > ${de}`;
  return new Map(rows.filter((r) => !ICS.semNome(r.titulo) && ICS.ehReuniao({ titulo: r.titulo, descricao: r.descricao, local: r.local }, null, r.trabalho))
    .map((r) => [`${r.especialista_id}|${new Date(r.inicio).toISOString()}|${new Date(r.fim).toISOString()}`, r.titulo as string]));
}

/**
 * Cada compromisso de fora (com título) vira evento do sistema, com sala PlaceMeet própria (link gerado na hora):
 *  - reunião (tem convidado, link de vídeo, título de reunião ou nome de cliente; em agenda de trabalho, tudo que não é particular) → tipo pelo título (comercial, growth, consultoria…), com a
 *    descrição que o SDR escreveu e o contato (cliente da base pelo e-mail do convidado, ou o e-mail do lead);
 *  - o resto (médico, academia) → "pessoal" (para os outros aparece só "Ocupado").
 * Origem google_sync: não se edita aqui (altera no Google) e não volta no feed .ics (não duplica no Google).
 * Mudou lá → atualiza aqui; sumiu ou foi cancelado lá → cancela aqui (só os futuros). Choque com outro compromisso do
 * sistema: fica só como ocupado.
 */
async function materializar(especialistaId: string, agendaId: string, trabalho: boolean, ocupados: ICS.OcupadoIcs[], agora: Date, ate: Date): Promise<number> {
  const [p] = await sql<Row[]>`SELECT email_google, cargo FROM especialistas WHERE id = ${especialistaId}`;
  if (!p) return 0;
  const dono = (p.email_google ?? "").toLowerCase();
  const comercial = /comercial|closer|sdr|vendas/i.test(p.cargo ?? "");
  const desde = agora.getTime() - JANELA_PASSADO_D * 86_400_000;
  const clientes = await sql<{ id: string; nome: string; empresa: string | null; email: string | null; telefone: string | null }[]>`SELECT id, nome, empresa, email, telefone FROM clientes`;
  const prefixo = `${agendaId}:`;
  const vistos: string[] = [];
  let n = 0;
  // o que entrou como "Busy" antes desta regra contava como reunião com cliente: sai (o horário segue bloqueado pelos ocupados)
  await sql`UPDATE eventos SET status = 'cancelado', atualizado_em = now() WHERE especialista_id = ${especialistaId} AND origem = 'google_sync' AND ical_uid LIKE ${prefixo + "%"} AND status = 'marcado' AND titulo ~* '^\\s*(busy|ocupad[oa])\\s*$'`;
  for (const o of ocupados) {
    if (!o.titulo || ICS.semNome(o.titulo) || ICS.veioDoSistema(o) || new Date(o.fim).getTime() < desde) continue;
    if (vistos.length >= 800) break;
    const chave = prefixo + o.uid.slice(0, 300);
    vistos.push(chave);
    const peloTitulo = ICS.clientePeloTitulo(o.titulo, clientes);
    const reuniao = !!peloTitulo || ICS.ehReuniao(o, dono, trabalho);
    const externos = [...(o.convidados ?? []), o.organizador ?? ""].filter((e) => e && e !== dono && !/@place2u\.com\.br$/i.test(e));
    const cli = (reuniao && externos.length ? clientes.find((c) => c.email && externos.includes(c.email.toLowerCase())) : undefined) ?? peloTitulo;
    const pelaPalavra = ICS.tipoDoCompromisso(o.titulo, reuniao, comercial);
    const tipo = cli && pelaPalavra === "interno" ? "reuniao_cliente" : pelaPalavra; // "Loja X - Alinhamento" é com o cliente
    const contato = !reuniao ? null : cli ? Object.fromEntries(Object.entries({ nome: cli.nome, empresa: cli.empresa, email: cli.email, telefone: cli.telefone, cliente: "sim" }).filter(([, x]) => !!x))
      : externos[0] ? { email: externos[0] } : null;
    const descricao = [o.descricao, o.local && !/^https?:/i.test(o.local) ? `Local: ${o.local}` : null].filter(Boolean).join("\n\n") || null;
    try {
      await sql`INSERT INTO eventos (especialista_id, tipo, titulo, inicio, fim, cliente_id, origem, status, confirmacao, descricao, contato, ical_uid, meet_link)
        VALUES (${especialistaId}, ${tipo}, ${o.titulo}, ${o.inicio}, ${o.fim}, ${cli?.id ?? null}, 'google_sync', 'marcado', 'confirmado', ${descricao},
          ${contato ? sql.json(contato) : null}, ${chave}, ${/meet\.google\.com/i.test(o.local ?? "") ? o.local : null})
        ON CONFLICT (especialista_id, ical_uid) WHERE ical_uid IS NOT NULL DO UPDATE SET titulo = EXCLUDED.titulo, inicio = EXCLUDED.inicio, fim = EXCLUDED.fim,
          tipo = EXCLUDED.tipo, descricao = EXCLUDED.descricao, contato = coalesce(EXCLUDED.contato, eventos.contato), cliente_id = coalesce(eventos.cliente_id, EXCLUDED.cliente_id),
          status = CASE WHEN eventos.status = 'cancelado' THEN 'marcado' ELSE eventos.status END, atualizado_em = now()
        WHERE (eventos.titulo, eventos.inicio, eventos.fim, eventos.tipo, coalesce(eventos.descricao, ''), eventos.cliente_id, eventos.status) IS DISTINCT FROM (EXCLUDED.titulo, EXCLUDED.inicio, EXCLUDED.fim, EXCLUDED.tipo, coalesce(EXCLUDED.descricao, ''), coalesce(eventos.cliente_id, EXCLUDED.cliente_id), CASE WHEN eventos.status = 'cancelado' THEN 'marcado' ELSE eventos.status END)`;
      n++;
    } catch { /* choque com outro compromisso do sistema no mesmo horário: fica só como ocupado */ }
  }
  // sumiu do Google (apagado/cancelado): cancela aqui — só os que ainda não aconteceram e estão dentro da janela lida
  await sql`UPDATE eventos SET status = 'cancelado', atualizado_em = now() WHERE especialista_id = ${especialistaId} AND origem = 'google_sync'
    AND ical_uid LIKE ${prefixo + "%"} AND status = 'marcado' AND inicio > now() AND inicio < ${ate.toISOString()} AND NOT (ical_uid = ANY(${vistos}))`;
  return n;
}
