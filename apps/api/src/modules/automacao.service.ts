/**
 * Automações (porta do automation.service do Litoral): emitir(evento) → fila → processarFila (a cada 30 s) → WhatsApp/Discord.
 *  - Fluxos vivem em `automacoes` (os padrão entram sozinhos; o gestor edita texto, destino, horas e liga/desliga).
 *  - Eventos relativos (lembrete, sem confirmação, depois) são agendados quando a reunião nasce ou muda de horário.
 *  - A fila tem chave única (fluxo + compromisso + destino): nunca repete. Falhou → tenta de novo em 2, 10 e 30 min.
 *  - Cada envio ao WhatsApp entra na conversa do contato (caixa de Mensagens).
 */
import { ehHistorico } from "./historico.service.ts";
import { AUTOMACOES_PADRAO, EVENTOS, EVENTOS_DA_ENTRADA, canalDe, dentroDaJanela, preencher, proximaTentativa, type Automacao, type Destino, type Evento } from "@place2u/domain";
import { sql, tenantAtual } from "../db.ts";
import { env } from "../env.ts";
import { enviarAutomatico } from "./whatsapp.service.ts";
import { linkSala } from "./sala.service.ts";
import { telefoneWhats } from "./avisos.service.ts";
import { registrarMensagem, conversaDoContato } from "./conversas.service.ts";
import { registrarSemFalhar } from "./evidencias.service.ts";
import { urlBase } from "../plataforma/consultorias.service.ts";
import { enviarEmail } from "./email.service.ts";

type Row = Record<string, any>;
const fmtData = (iso: string | Date) => new Date(iso).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo", weekday: "short", day: "2-digit", month: "2-digit" });
const fmtHora = (iso: string | Date) => new Date(iso).toLocaleTimeString("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" });

/** Garante os fluxos padrão no banco (novos padrões entram; os editados ficam como estão). */
export async function garantirPadrao() {
  // outra consultoria (white label): os fluxos nascem DESLIGADOS e com o nome dela no lugar de "Place2u"
  const t = tenantAtual(), casa = t.schema === "public";
  for (const a of AUTOMACOES_PADRAO) {
    const nome = casa ? a.nome : a.nome.replaceAll("Place2u", t.nome), msg = casa ? a.mensagem : a.mensagem.replaceAll("Place2u", t.nome);
    await sql`INSERT INTO automacoes (id, nome, ativo, evento, deslocamento_horas, para, mensagem, respeita_janela)
      VALUES (${a.id}, ${nome}, ${casa ? a.ativo : false}, ${a.evento}, ${a.deslocamento_horas ?? null}, ${a.para}, ${msg}, ${!!a.respeita_janela}) ON CONFLICT (id) DO NOTHING`;
  }
}
export async function automacoes(evento?: Evento): Promise<Automacao[]> {
  const rows = await sql<Row[]>`SELECT * FROM automacoes ${evento ? sql`WHERE evento = ${evento}` : sql``} ORDER BY evento, deslocamento_horas NULLS FIRST, para`;
  return rows.map((r) => ({ ...r, deslocamento_horas: r.deslocamento_horas == null ? undefined : Number(r.deslocamento_horas) }) as Automacao);
}

/** Variáveis e telefones de um compromisso. */
export async function contexto(eventoId: string) {
  const [ev] = await sql<Row[]>`SELECT ev.*, e.nome AS dono_nome, e.telefone AS dono_fone, e.funcao AS dono_funcao, cl.nome AS cliente_nome, cl.empresa, cl.telefone AS cliente_fone, cl.email AS cliente_email, cl.token_publico
    FROM eventos ev JOIN especialistas e ON e.id = ev.especialista_id LEFT JOIN clientes cl ON cl.id = ev.cliente_id WHERE ev.id = ${eventoId}`;
  if (!ev) return null;
  const parts = ev.participantes?.length ? await sql<Row[]>`SELECT id, nome, telefone, funcao FROM especialistas WHERE id = ANY(${ev.participantes})` : [];
  const gestores = await sql<Row[]>`SELECT e.nome, e.telefone FROM especialistas e JOIN usuarios u ON u.id = e.usuario_id WHERE u.papel = 'admin' AND e.ativo`;
  const consultor = ev.dono_funcao === "especialista" ? parts.find((p) => p.funcao !== "especialista") ?? null : null; // escalação: quem pediu
  const vars: Record<string, unknown> = {
    cliente: (ev.cliente_nome ?? "").split(" ")[0], empresa: ev.empresa || ev.cliente_nome || "", consultor: consultor?.nome ?? ev.dono_nome, especialista: ev.dono_funcao === "especialista" ? ev.dono_nome : "",
    participantes: parts.map((p) => p.nome.split(" ")[0]).join(", "), data: fmtData(ev.inicio), hora: fmtHora(ev.inicio), titulo: String(ev.titulo).replace(/^\[Place2u\]\s*/, ""),
    link_sala: linkSala(ev.sala) ?? "", link_cliente: ev.token_publico ? `${urlBase()}/c/${ev.token_publico}` : "",
  };
  const fones: Record<Destino, { fone: string | null; nome: string }[]> = {
    cliente: [{ fone: telefoneWhats(ev.cliente_fone), nome: ev.cliente_nome ?? "cliente" }],
    cliente_email: [{ fone: ev.cliente_email ?? null, nome: ev.cliente_nome ?? "cliente" }],
    consultor: [{ fone: telefoneWhats(ev.dono_fone), nome: ev.dono_nome }],
    participantes: [{ fone: telefoneWhats(ev.dono_fone), nome: ev.dono_nome }, ...parts.map((p) => ({ fone: telefoneWhats(p.telefone), nome: p.nome }))],
    gestor: gestores.map((g) => ({ fone: telefoneWhats(g.telefone), nome: g.nome })),
    discord: [{ fone: "discord", nome: "Discord" }],
  };
  return { ev, vars, fones };
}

/** Decisão do David (16/12/2026): nada de WhatsApp automático no celular de quem conduz/participa. O aviso fica no painel. */
const semWhatsEquipe = (para: string) => para === "consultor" || para === "participantes";

async function enfileirar(a: Automacao, eventoId: string | null, quando: Date, fones: { fone: string | null; nome: string }[], sufixo = "") {
  if (semWhatsEquipe(a.para)) return 0;
  const q = a.respeita_janela ? dentroDaJanela(quando) : quando;
  let n = 0;
  for (const d of fones) {
    if (!d.fone) continue;
    const [r] = await sql`INSERT INTO fila (automacao_id, evento_id, chave, canal, destino, destino_nome, agendado_para)
      VALUES (${a.id}, ${eventoId}, ${`${a.id}:${eventoId ?? "-"}${sufixo}:${d.fone}`}, ${canalDe(a.para)}, ${d.fone}, ${d.nome}, ${q}) ON CONFLICT (chave) DO NOTHING RETURNING id`;
    if (r) n++;
  }
  return n;
}

/** Evento imediato (marcada/remarcada/cancelada/escalação/…): entra na fila agora. */
export async function emitir(evento: Evento, eventoId: string) {
  // chamada sem await em vários lugares: erro aqui (ex.: o evento foi apagado no meio) é registrado, nunca derruba o servidor
  try { await emitirJa(evento, eventoId); } catch (e) { console.error(`[automacao] ${evento} ${eventoId}:`, (e as Error).message); }
}
async function emitirJa(evento: Evento, eventoId: string) {
  const ctx = await contexto(eventoId); if (!ctx || ehHistorico(ctx.ev)) return;
  for (const a of await automacoes(evento)) { if (!a.ativo) continue; await enfileirar(a, eventoId, new Date(), ctx.fones[a.para]); }
  if (evento === "reuniao.remarcada" || evento === "reuniao.marcada") await agendarRelativos(eventoId);
  if (evento === "reuniao.cancelada") await sql`UPDATE fila SET status = 'cancelado', erro = 'compromisso cancelado' WHERE evento_id = ${eventoId} AND status = 'agendado'`;
}

/** Lembretes, "sem confirmação" e "depois": recalcula a partir do horário atual do compromisso. */
export async function agendarRelativos(eventoId: string) {
  const ctx = await contexto(eventoId); if (!ctx || ctx.ev.status !== "marcado") return;
  await sql`UPDATE fila f SET status = 'cancelado', erro = 'horário mudou' FROM automacoes a WHERE a.id = f.automacao_id AND f.evento_id = ${eventoId} AND f.status = 'agendado' AND a.deslocamento_horas IS NOT NULL`;
  const tipoEv = ctx.ev.tipo as string;
  const ehReuniao = tipoEv === "reuniao_cliente" || tipoEv === "encontro_consultoria" || tipoEv === "assessoria";
  for (const a of await automacoes()) {
    if (!a.ativo || a.deslocamento_horas == null) continue;
    const def = EVENTOS[a.evento]; if (!def.relativo) continue;
    if (a.evento.startsWith("reuniao.") && !ehReuniao && a.para === "cliente") continue; // cliente só recebe sobre reuniões de cliente
    if (a.evento === "reuniao.sem_confirmacao" && (!ctx.ev.cliente_id || ctx.ev.confirmacao === "confirmado")) continue;
    const base = new Date(def.relativo === "fim" ? ctx.ev.fim : ctx.ev.inicio).getTime() + a.deslocamento_horas * 3600_000;
    if (base < Date.now() - 5 * 60_000) continue; // já passou
    await enfileirar(a, eventoId, new Date(base), ctx.fones[a.para], `:${new Date(ctx.ev.inicio).getTime()}`); // chave muda quando o horário muda
  }
}

/** Rotina (gravação pendente, tarefas atrasadas, cota parada): texto do fluxo + variáveis prontas, chave própria. */
export async function emitirRotina(evento: Evento, chave: string, vars: Record<string, unknown>, fones: Partial<Record<Destino, { fone: string | null; nome: string }[]>>, ref: { contrato_id: string; tarefas: string[] } | null = null) {
  for (const a of await automacoes(evento)) {
    if (!a.ativo || semWhatsEquipe(a.para)) continue;
    const destinos = a.para === "discord" ? [{ fone: "discord", nome: "Discord" }] : fones[a.para] ?? [];
    for (const d of destinos) {
      if (!d.fone) continue;
      await sql`INSERT INTO fila (automacao_id, chave, canal, destino, destino_nome, agendado_para, texto, ref) VALUES (${a.id}, ${`${a.id}:${chave}:${d.fone}`}, ${canalDe(a.para)}, ${d.fone}, ${d.nome}, ${a.respeita_janela ? dentroDaJanela(new Date()) : new Date()}, ${preencher(a.mensagem, vars)}, ${ref ? sql.json(ref as never) : null}) ON CONFLICT (chave) DO NOTHING`;
    }
  }
}

async function discord(texto: string) {
  if (!env.DISCORD_WEBHOOK_URL) throw new Error("canal desligado (DISCORD_WEBHOOK_URL)");
  const r = await fetch(env.DISCORD_WEBHOOK_URL, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ content: texto.slice(0, 1900) }) });
  if (!r.ok) throw new Error(`Discord respondeu ${r.status}`);
}

/** "simulacao" (padrão) = registra na fila e na conversa, mas não envia; "real" = envia de verdade. */
export async function modoAutomacoes(): Promise<"simulacao" | "real"> {
  const [c] = await sql<{ valor: string }[]>`SELECT valor FROM config WHERE chave = 'automacoes_modo'`;
  return (c?.valor as unknown as string) === "real" ? "real" : "simulacao";
}
export async function definirModo(modo: "simulacao" | "real") {
  await sql`INSERT INTO config (chave, valor) VALUES ('automacoes_modo', ${sql.json(modo as never)}) ON CONFLICT (chave) DO UPDATE SET valor = EXCLUDED.valor, atualizado_em = now()`;
}

/** Orientação que saiu para o cliente → prova em cada tarefa citada (texto exato, número, fluxo). */
async function provaDoEnvio(f: Row, texto: string, simulado: boolean) {
  for (const id of (f.ref?.tarefas ?? []) as string[]) await registrarSemFalhar(id, "orientacao_enviada", { tipo: "sistema", nome: `${f.canal === "email" ? "E-mail" : f.canal === "discord" ? "Discord" : "WhatsApp"} · ${f.automacao_id}` }, { texto, destino: f.destino, canal: f.canal, fluxo: f.automacao_id, simulado });
}

/** Envia o que está devido. Revalida o compromisso na hora (cancelado → cancela; cliente confirmou → "sem confirmação" cai). */
export async function processarFila(limite = 30) {
  const modo = await modoAutomacoes();
  const devidos = await sql<Row[]>`SELECT f.*, a.mensagem, a.evento, a.ativo, a.para, a.nome AS automacao_nome FROM fila f JOIN automacoes a ON a.id = f.automacao_id WHERE f.status = 'agendado' AND f.agendado_para <= now() ORDER BY f.agendado_para LIMIT ${limite}`;
  const resumo = { enviados: 0, simulados: 0, cancelados: 0, erros: 0, modo };
  for (const f of devidos) {
    const cancelar = async (motivo: string) => { await sql`UPDATE fila SET status = 'cancelado', erro = ${motivo} WHERE id = ${f.id}`; resumo.cancelados++; };
    if (!f.ativo) { await cancelar("automação desligada"); continue; }
    if (f.canal === "whatsapp" && semWhatsEquipe(f.para)) { await cancelar("sem WhatsApp para a equipe"); continue; }
    let texto = f.texto as string | null;
    if (f.evento_id) {
      const ctx = await contexto(f.evento_id);
      if (!ctx || ctx.ev.status === "cancelado") { await cancelar("compromisso cancelado"); continue; }
      if (f.evento === "reuniao.sem_confirmacao" && ctx.ev.confirmacao === "confirmado") { await cancelar("cliente confirmou"); continue; }
      if (f.evento === "reuniao.lembrete" && new Date(ctx.ev.inicio).getTime() < Date.now()) { await cancelar("reunião já começou"); continue; }
      texto = preencher(f.mensagem, ctx.vars);
    }
    if (!texto) { await cancelar("sem texto"); continue; }
    if (modo === "simulacao") {
      if (f.canal === "whatsapp") { const cv = await conversaDoContato(f.destino, f.destino_nome); await registrarMensagem(cv.id, { direcao: "nota", conteudo: texto, status: "simulada", autor_nome: `Simulação · ${f.automacao_id}` }); }
      await sql`UPDATE fila SET status = 'simulado', enviado_em = now(), texto = ${texto} WHERE id = ${f.id}`; resumo.simulados++;
      await provaDoEnvio(f, texto, true);
      continue;
    }
    try {
      if (f.canal === "discord") await discord(texto);
      else if (f.canal === "email") await enviarEmail(f.destino, `${tenantAtual().nome} · ${f.automacao_nome}`, texto);
      else {
        const waId = await enviarAutomatico(f.destino, texto, EVENTOS_DA_ENTRADA.includes(f.evento));
        const cv = await conversaDoContato(f.destino, f.destino_nome);
        await registrarMensagem(cv.id, { direcao: "saida", conteudo: texto, status: "enviada", autor_nome: `Automação · ${f.automacao_id}`, wa_id: waId });
      }
      await sql`UPDATE fila SET status = 'enviado', enviado_em = now(), texto = ${texto}, erro = NULL WHERE id = ${f.id}`; resumo.enviados++;
      await provaDoEnvio(f, texto, false);
    } catch (e) {
      const msg = (e as Error).message.slice(0, 300);
      const t = (f.tentativas ?? 0) + 1, prox = proximaTentativa(t);
      // canal desligado (WhatsApp sem sessão / Discord sem webhook): fica agendado e tenta de novo em 10 min, sem contar tentativa
      if (/canal desligado/.test(msg)) { await sql`UPDATE fila SET agendado_para = now() + interval '10 minutes', erro = ${msg}, texto = ${texto} WHERE id = ${f.id}`; continue; }
      if (prox) await sql`UPDATE fila SET tentativas = ${t}, agendado_para = now() + make_interval(mins => ${prox}), erro = ${msg}, texto = ${texto} WHERE id = ${f.id}`;
      else { await sql`UPDATE fila SET status = 'erro', tentativas = ${t}, erro = ${msg}, texto = ${texto} WHERE id = ${f.id}`; resumo.erros++; }
    }
  }
  return resumo;
}
