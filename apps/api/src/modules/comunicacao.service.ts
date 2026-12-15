/**
 * "Enviar para o cliente": um caminho só para contar ao cliente o que ficou pronto (relatório, plano, entrega, gravação, reunião).
 *  - o status da entrega não muda aqui; esta tabela guarda se o cliente ficou sabendo;
 *  - o destino é sempre um grupo ligado àquele cliente ou o número do cadastro dele, conferido ao pedir e de novo ao enviar;
 *  - só vira "enviado" com o número da mensagem devolvido pelo WhatsApp; na dúvida fica "falhou" e uma pessoa decide;
 *  - é envio pedido por alguém: sai mesmo com o módulo Mensagens desligado, como os outros envios à mão.
 */
import { comunicacao as C, dentroDaJanela, entregaveis as E, mascararDados, relatorio as RS } from "@place2u/domain";
import { sql } from "../db.ts";
import type { Viewer } from "../lib/auth.ts";
import { AppError, notFound } from "../lib/http.ts";
import { audit } from "../lib/audit.ts";
import { urlBase } from "../plataforma/consultorias.service.ts";
import { veTodosClientes, linkPublico } from "./clientes.routes.ts";
import { SEM_HISTORICO } from "./historico.service.ts";
import { telefoneWhats } from "./avisos.service.ts";
import { linkSala } from "./sala.service.ts";

type Row = Record<string, any>;
const REUNIAO = sql`('reuniao_cliente','encontro_consultoria','assessoria')`;
const iso = (d: unknown) => (d instanceof Date ? d.toISOString() : String(d));
const diaSP = (d: unknown) => new Date(iso(d)).toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
const quando = (d: unknown) => new Date(iso(d)).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", weekday: "long", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

/** clientes que a pessoa atende: pelo contrato ou por estar ligada à equipe do cliente */
export const meusClientes = (v: Viewer) => sql`(SELECT k.cliente_id FROM contratos k WHERE k.especialista_id = ${v.especialistaId} UNION SELECT ce.cliente_id FROM cliente_equipe ce WHERE ce.especialista_id = ${v.especialistaId})`;
export async function exigirCliente(v: Viewer, clienteId: string) {
  if (veTodosClientes(v)) return;
  const [m] = await sql`SELECT 1 FROM ${meusClientes(v)} m(cliente_id) WHERE m.cliente_id = ${clienteId}`;
  if (!m) throw new AppError(403, "Este cliente não está na sua carteira.");
}

interface Item { tipo: C.Tipo; ref: string; cliente_id: string; contrato_id: string | null; titulo: string; versao: string; dados: C.Dados; /** por que ainda não pode ir */ falta: string | null; /** o que o sistema já mandou sozinho sobre isto */ automatico: string | null }

/** O item pronto para comunicar, lido do módulo de origem. `falta` explica o que precisa acontecer antes. */
export async function lerItem(tipo: C.Tipo, ref: string): Promise<Item> {
  if (tipo === "relatorio") {
    const [r] = await sql<Row[]>`SELECT r.*, k.cliente_id FROM relatorios_semanais r JOIN contratos k ON k.id = r.contrato_id WHERE r.id = ${ref}`;
    if (!r) throw notFound("Relatório não encontrado.");
    const semana = iso(r.semana).slice(0, 10);
    return { tipo, ref, cliente_id: r.cliente_id, contrato_id: r.contrato_id, titulo: `Relatório da semana de ${semana.slice(8, 10)}/${semana.slice(5, 7)}`, versao: new Date(iso(r.editado_em ?? r.gerado_em)).toISOString(), dados: { tipo, texto: r.texto }, automatico: null,
      falta: RS.pendenteDeRevisao(r.texto) ? "Complete os trechos marcados “antes de enviar” no relatório." : null };
  }
  if (tipo === "plano") {
    const [p] = await sql<Row[]>`SELECT p.*, ev.inicio, k.cliente_id FROM planos p JOIN eventos ev ON ev.id = p.evento_id JOIN contratos k ON k.id = p.contrato_id WHERE p.id = ${ref}`;
    if (!p) throw notFound("Plano não encontrado.");
    const tarefas = await sql<Row[]>`SELECT titulo, responsavel, prazo::text AS prazo FROM tarefas WHERE plano_id = ${ref} AND status <> 'cancelada' ORDER BY prazo NULLS LAST, criado_em`;
    const [auto] = p.aprovado_em ? await sql<Row[]>`SELECT enviado_em FROM fila WHERE automacao_id = 'licao_enviada_cliente' AND status = 'enviado' AND ref->>'contrato_id' = ${p.contrato_id} AND criado_em >= ${p.aprovado_em} ORDER BY criado_em LIMIT 1` : [];
    return { tipo, ref, cliente_id: p.cliente_id, contrato_id: p.contrato_id, titulo: `Plano de ação da reunião de ${diaSP(p.inicio).split("-").reverse().slice(0, 2).join("/")}`, versao: String(p.versao),
      dados: { tipo, resumo: p.resumo, decisoes: (p.decisoes ?? []) as string[], tarefas: tarefas as unknown as C.Tarefa[], dia: diaSP(p.inicio) },
      falta: p.aprovado_em ? null : "O plano ainda não foi aprovado.", automatico: auto ? `As tarefas do cliente já foram para o WhatsApp dele em ${quando(auto.enviado_em)}.` : null };
  }
  if (tipo === "entrega") {
    const [e] = await sql<Row[]>`SELECT en.*, ce.titulo, ce.contrato_id, k.cliente_id FROM entregas en JOIN contrato_entregaveis ce ON ce.id = en.entregavel_id JOIN contratos k ON k.id = ce.contrato_id WHERE en.id = ${ref}`;
    if (!e) throw notFound("Entrega não encontrada.");
    return { tipo, ref, cliente_id: e.cliente_id, contrato_id: e.contrato_id, titulo: e.titulo, versao: "", automatico: null,
      dados: { tipo, titulo: e.titulo, quantidade: e.quantidade, nota: e.nota, link: e.link }, falta: E.ehPublicacao(e.titulo) && !e.validado_em ? "Falta outra pessoa conferir esta publicação." : null };
  }
  // gravação e reunião partem da reunião; quase todas vêm do Google só com o cliente, sem o contrato
  const [ev] = await sql<Row[]>`SELECT ev.*, e.nome AS consultor, g.drive_link, g.status AS gravacao FROM eventos ev JOIN especialistas e ON e.id = ev.especialista_id LEFT JOIN gravacoes g ON g.evento_id = ev.id WHERE ev.id = ${ref} AND ev.tipo IN ${REUNIAO}`;
  if (!ev?.cliente_id) throw notFound("Reunião com cliente não encontrada.");
  const base = { tipo, ref, cliente_id: ev.cliente_id as string, contrato_id: (ev.contrato_id ?? null) as string | null };
  if (tipo === "gravacao") return { ...base, titulo: `Gravação da reunião de ${diaSP(ev.inicio).split("-").reverse().slice(0, 2).join("/")}`, versao: "", dados: { tipo, dia: diaSP(ev.inicio) }, automatico: null,
    falta: !ev.drive_link ? "A gravação ainda não está no painel do cliente." : !ev.contrato_id ? "Ligue a reunião ao contrato: sem isso ela não aparece no painel do cliente." : null };
  const [auto] = await sql<Row[]>`SELECT f.status, f.enviado_em FROM fila f JOIN automacoes a ON a.id = f.automacao_id WHERE f.evento_id = ${ref} AND a.para = 'cliente' AND a.evento IN ('reuniao.marcada','reuniao.remarcada') AND f.status IN ('agendado','enviado') ORDER BY f.criado_em DESC LIMIT 1`;
  return { ...base, titulo: `Reunião de ${quando(ev.inicio)}`, versao: new Date(iso(ev.inicio)).toISOString(), dados: { tipo: "reuniao", consultor: ev.consultor, quando: quando(ev.inicio), sala: linkSala(ev.sala) },
    falta: ev.status !== "marcado" ? "Esta reunião não está mais marcada." : new Date(ev.inicio) < new Date() ? "Esta reunião já começou." : null,
    automatico: !auto ? null : auto.status === "enviado" ? `A confirmação automática já saiu em ${quando(auto.enviado_em)}.` : "A confirmação automática já está na fila." };
}

export interface DestinoEnvio { id: string; nome: string; grupo: boolean }
/** Para onde dá para mandar: só grupos ligados a este cliente e o WhatsApp do cadastro dele. */
export async function destinosDe(clienteId: string): Promise<DestinoEnvio[]> {
  const gs = await sql<Row[]>`SELECT jid, nome FROM whatsapp_grupos WHERE cliente_id = ${clienteId} AND tipo = 'cliente' ORDER BY nome`;
  const [cl] = await sql<Row[]>`SELECT nome, telefone FROM clientes WHERE id = ${clienteId}`;
  return [...gs.map((g) => ({ id: `grupo:${g.jid}`, nome: g.nome as string, grupo: true })), ...(telefoneWhats(cl?.telefone) ? [{ id: "direto", nome: `Conversa direta com ${cl!.nome}`, grupo: false }] : [])];
}

const enviosDe = (tipo: C.Tipo, ref: string) => sql<Row[]>`SELECT id, status, versao, destino_nome, texto, agendado_para, enviado_em, entregue_em, lido_em, erro, criado_por_nome, criado_em FROM comunicacoes WHERE tipo = ${tipo} AND ref_id = ${ref} ORDER BY criado_em DESC LIMIT 20`;

/** Tudo o que a janela mostra: mensagem pronta (uma para grupo, outra para conversa direta), destinos, histórico e o que falta. */
export async function previa(v: Viewer, tipo: C.Tipo, ref: string) {
  const i = await lerItem(tipo, ref);
  await exigirCliente(v, i.cliente_id);
  const [cl] = await sql<Row[]>`SELECT nome, empresa, token_publico FROM clientes WHERE id = ${i.cliente_id}`;
  const [k] = i.contrato_id ? await sql<Row[]>`SELECT tipo FROM contratos WHERE id = ${i.contrato_id}` : await sql<Row[]>`SELECT tipo FROM contratos WHERE cliente_id = ${i.cliente_id} ORDER BY status = 'ativo' DESC, inicio DESC LIMIT 1`;
  const texto = (link: string) => C.montar(i.dados, { cliente: cl!.nome, contrato: k?.tipo === "assessoria" ? "assessoria" : "consultoria", link });
  const envios = await enviosDe(tipo, ref), destinos = await destinosDe(i.cliente_id);
  return {
    titulo: i.titulo, tipo, ref, cliente: { id: i.cliente_id, nome: cl!.empresa || cl!.nome }, falta: i.falta, automatico: i.automatico, destinos,
    // no grupo vai o endereço com login; o link sem senha só na conversa direta com o cliente
    textos: { grupo: texto(`${urlBase()}/meu`), direto: texto(linkPublico(cl!.token_publico)) },
    situacao: C.situacao(envios as unknown as C.Envio[], i.versao), envios, pode_vincular: veTodosClientes(v),
  };
}

/** Pede o envio: agora (tenta na hora) ou agendado. Reenviar o que já chegou precisa ser dito. */
export async function pedirEnvio(v: Viewer, b: { tipo: C.Tipo; ref: string; destino: string; texto: string; agendado_para?: string | null; reenviar?: boolean }) {
  const i = await lerItem(b.tipo, b.ref);
  await exigirCliente(v, i.cliente_id);
  if (i.falta) throw new AppError(422, i.falta);
  const d = (await destinosDe(i.cliente_id)).find((x) => x.id === b.destino);
  if (!d) throw new AppError(422, "Este destino não está ligado a este cliente. Escolha outro ou ligue o grupo.");
  if (d.grupo && C.temLinkSemSenha(b.texto)) throw new AppError(422, "Este texto tem o link sem senha do painel, que abre os dados do cliente para todo o grupo. Use o endereço com login.");
  if (b.tipo === "relatorio" && RS.pendenteDeRevisao(b.texto)) throw new AppError(422, "Complete os trechos marcados “antes de enviar” no texto.");
  const s = C.situacao((await enviosDe(b.tipo, b.ref)) as unknown as C.Envio[], i.versao);
  if (s.status === "na_fila" || s.status === "enviando") throw new AppError(409, "Já há um envio em andamento para este item.");
  if (s.status === "enviado" && !b.reenviar) throw new AppError(409, "O cliente já recebeu este item. Para mandar outra vez, marque “Enviar de novo”.");
  const agora = new Date(), pedido = b.agendado_para ? new Date(b.agendado_para) : null;
  if (pedido && pedido.getTime() < agora.getTime() - 60_000) throw new AppError(422, "Escolha um horário que ainda não passou.");
  const em = pedido ? dentroDaJanela(pedido) : agora;
  const [r] = await sql<Row[]>`INSERT INTO comunicacoes (cliente_id, contrato_id, tipo, ref_id, versao, destino, destino_nome, texto, status, agendado_para, criado_por, criado_por_nome)
    VALUES (${i.cliente_id}, ${i.contrato_id}, ${b.tipo}, ${b.ref}, ${i.versao}, ${d.id}, ${d.nome}, ${b.texto}, 'na_fila', ${em}, ${v.userId}, ${v.nome})
    ON CONFLICT (tipo, ref_id) WHERE status IN ('na_fila','enviando') DO NOTHING RETURNING id`;
  if (!r) throw new AppError(409, "Já há um envio em andamento para este item.");
  await audit(sql, { userId: v.userId, entidade: "comunicacao", entidadeId: r.id, acao: pedido ? "agendar" : "enviar", depois: { tipo: b.tipo, ref: b.ref, destino: d.nome } });
  if (pedido) return { id: r.id as string, status: "na_fila" as C.Status, agendado_para: em.toISOString(), erro: null };
  return enviarUma(r.id, true);
}

/** destino → endereço do WhatsApp, relido do banco na hora do envio (o grupo pode ter sido desligado do cliente) */
async function enderecoDe(c: Row): Promise<string | null> {
  if (!(await destinosDe(c.cliente_id)).some((d) => d.id === c.destino)) return null;
  if (c.destino !== "direto") return String(c.destino).slice("grupo:".length);
  const [cl] = await sql<Row[]>`SELECT telefone FROM clientes WHERE id = ${c.cliente_id}`;
  return telefoneWhats(cl?.telefone);
}

async function enviarUma(id: string, naHora: boolean): Promise<{ id: string; status: C.Status; agendado_para: string | null; erro: string | null }> {
  const fim = async (status: C.Status, erro: string | null = null) => { await sql`UPDATE comunicacoes SET status = ${status}, erro = ${erro} WHERE id = ${id}`; return { id, status, agendado_para: null, erro }; };
  // quem conseguir mudar para "enviando" é o único que envia
  const [c] = await sql<Row[]>`UPDATE comunicacoes SET status = 'enviando', iniciado_em = now(), tentativas = tentativas + 1 WHERE id = ${id} AND status = 'na_fila' RETURNING *`;
  if (!c) throw new AppError(409, "Este envio já foi tratado.");
  let endereco: string | null;
  try {
    const i = await lerItem(c.tipo, c.ref_id).catch((e) => { if (e instanceof AppError && e.status === 404) return null; throw e; });
    if (!i) return await fim("cancelado", "O item foi apagado antes do envio.");
    if (i.cliente_id !== c.cliente_id) return await fim("cancelado", "O item passou para outro cliente.");
    if (i.falta) return await fim("cancelado", i.falta);
    if (i.versao !== c.versao) return await fim("cancelado", c.tipo === "reuniao" ? "O horário da reunião mudou depois do agendamento." : "O conteúdo mudou depois do agendamento. Confira e envie de novo.");
    if (!naHora && C.venceu(c.agendado_para, new Date())) return await fim("falhou", "O WhatsApp ficou fora do ar por mais de um dia. Confira se ainda faz sentido enviar.");
    endereco = await enderecoDe(c);
    if (!endereco) return await fim("falhou", "O destino não está mais ligado a este cliente.");
  } catch (e) { return fim("falhou", (e as Error).message.slice(0, 300)); } // nada saiu ainda
  const { enviarWhatsApp, semContarComoResposta } = await import("./whatsapp.service.ts");
  let waId: string | null;
  try { semContarComoResposta(endereco, c.texto); waId = await enviarWhatsApp(endereco, c.texto); }
  catch (e) {
    const msg = (e as Error).message.slice(0, 300), desligado = /canal desligado/.test(msg);
    // agendado com o número fora do ar espera e tenta de novo; pedido na hora avisa quem pediu, para não sair depois sem ninguém saber
    if (desligado && !naHora) { await sql`UPDATE comunicacoes SET status = 'na_fila', erro = 'WhatsApp desconectado: tenta de novo quando voltar' WHERE id = ${id}`; return { id, status: "na_fila", agendado_para: null, erro: msg }; }
    return fim("falhou", desligado ? "O WhatsApp da Place2u está desconectado. Conecte em Configurações › WhatsApp e mensagens." : msg);
  }
  if (!waId) return fim("falhou", "O WhatsApp não confirmou o envio. Confira na conversa antes de mandar de novo.");
  await sql`UPDATE comunicacoes SET status = 'enviado', enviado_em = now(), wa_id = ${waId}, erro = NULL WHERE id = ${id}`;
  // a mensagem saiu: falha daqui em diante é só de registro, não pode virar "não enviado"
  await registrarNaConversa(c, endereco, waId).catch((e) => console.error("[comunicacao] registrar:", (e as Error).message));
  return { id, status: "enviado", agendado_para: null, erro: null };
}

async function registrarNaConversa(c: Row, endereco: string, waId: string) {
  const autor = c.criado_por_nome ?? "Place2u";
  if (c.destino === "direto") {
    const { conversaDoContato, registrarMensagem } = await import("./conversas.service.ts");
    await registrarMensagem((await conversaDoContato(endereco)).id, { direcao: "saida", conteudo: c.texto, status: "enviada", autor_nome: autor, wa_id: waId });
  } else await sql`INSERT INTO mensagens_grupo (grupo_jid, wa_id, autor_nome, da_equipe, texto, autor_usuario) VALUES (${endereco}, ${waId}, ${autor}, true, ${mascararDados(c.texto)}, ${c.criado_por})
    ON CONFLICT (wa_id) DO UPDATE SET autor_nome = EXCLUDED.autor_nome, autor_usuario = EXCLUDED.autor_usuario`; // o próprio WhatsApp pode ter avisado antes
  if (c.tipo === "relatorio") await sql`UPDATE relatorios_semanais SET status = 'enviado', texto = ${c.texto}, enviado_em = now(), enviado_por = ${autor}, canal = ${c.destino === "direto" ? "direto" : "grupo"} WHERE id = ${c.ref_id}`;
}

/** Job: envia os agendados que venceram; o que travou no meio vira "falhou" (nunca reenvia sozinho). */
export async function rodadaComunicacoes() {
  await sql`UPDATE comunicacoes SET status = 'falhou', erro = 'O servidor reiniciou durante o envio. Confira na conversa se chegou antes de mandar de novo.' WHERE status = 'enviando' AND iniciado_em < now() - make_interval(mins => ${C.TRAVADO_MIN})`;
  const ids = await sql<{ id: string }[]>`SELECT id FROM comunicacoes WHERE status = 'na_fila' AND agendado_para <= now() ORDER BY agendado_para LIMIT 20`;
  for (const { id } of ids) await enviarUma(id, false).catch((e) => console.error("[comunicacao]", id, (e as Error).message));
  return ids.length;
}

/** Recibo do WhatsApp. No grupo só vale "entregue": quem leu pode ser alguém da própria equipe. */
export async function reciboDoWhatsApp(waId: string | null | undefined, r: "entregue" | "lido") {
  if (!waId) return;
  await (r === "lido" ? sql`UPDATE comunicacoes SET lido_em = coalesce(lido_em, now()), entregue_em = coalesce(entregue_em, now()) WHERE wa_id = ${waId} AND destino = 'direto'`
    : sql`UPDATE comunicacoes SET entregue_em = coalesce(entregue_em, now()) WHERE wa_id = ${waId}`);
}

export async function cancelarEnvio(v: Viewer, id: string) {
  const [c] = await sql<Row[]>`SELECT cliente_id FROM comunicacoes WHERE id = ${id}`;
  if (!c) throw notFound("Envio não encontrado.");
  await exigirCliente(v, c.cliente_id);
  const [r] = await sql`UPDATE comunicacoes SET status = 'cancelado', erro = ${`Cancelado por ${v.nome}`} WHERE id = ${id} AND status = 'na_fila' RETURNING id`;
  if (!r) throw new AppError(409, "Este envio já saiu ou já foi tratado.");
  await audit(sql, { userId: v.userId, entidade: "comunicacao", entidadeId: id, acao: "cancelar" });
}
/** Nem todo trabalho interno interessa ao cliente: sai da lista, com o nome de quem decidiu. */
export async function dispensar(v: Viewer, tipo: C.Tipo, ref: string) {
  const i = await lerItem(tipo, ref);
  await exigirCliente(v, i.cliente_id);
  const s = C.situacao((await enviosDe(tipo, ref)) as unknown as C.Envio[], i.versao);
  if (!["nao_comunicado", "falhou"].includes(s.status)) throw new AppError(409, "Este item já foi comunicado ou está na fila.");
  await sql`INSERT INTO comunicacoes (cliente_id, contrato_id, tipo, ref_id, versao, status, criado_por, criado_por_nome) VALUES (${i.cliente_id}, ${i.contrato_id}, ${tipo}, ${ref}, ${i.versao}, 'dispensado', ${v.userId}, ${v.nome})`;
}

export interface Pendencia { motivo: C.Motivo; tipo: C.Tipo | null; ref: string | null; titulo: string; cliente_id: string; cliente: string; responsavel: string | null; desde: string | null }
/** O que pede ação antes de virar problema: feito e não contado, envio que falhou, reunião sem plano, sem próxima reunião… */
export async function pendencias(v: Viewer, clienteId?: string): Promise<Pendencia[]> {
  const meus = clienteId ? sql`AND k.cliente_id = ${clienteId}` : veTodosClientes(v) ? sql`` : sql`AND k.cliente_id IN ${meusClientes(v)}`;
  const base = sql`k.cliente_id, coalesce(cl.empresa, cl.nome) AS cliente, e.nome AS responsavel FROM contratos k JOIN clientes cl ON cl.id = k.cliente_id JOIN especialistas e ON e.id = k.especialista_id`;
  // último estado que conta: cancelado não conta; enviado, na fila e dispensado tiram o item da lista
  const aberto = (tipo: C.Tipo, ref: ReturnType<typeof sql>) => sql`NOT EXISTS (SELECT 1 FROM comunicacoes c WHERE c.tipo = ${tipo} AND c.ref_id = ${ref} AND c.status IN ('na_fila','enviando','enviado','dispensado'))`;
  const motivoDe = (tipo: C.Tipo, ref: ReturnType<typeof sql>) => sql`CASE WHEN EXISTS (SELECT 1 FROM comunicacoes c WHERE c.tipo = ${tipo} AND c.ref_id = ${ref} AND c.status = 'falhou') THEN 'falhou' ELSE 'nao_comunicado' END AS motivo`;
  const feitos = await sql<Row[]>`
    SELECT ${motivoDe("relatorio", sql`r.id`)}, 'relatorio' AS tipo, r.id AS ref, 'Relatório da semana de ' || to_char(r.semana, 'DD/MM') AS titulo, r.gerado_em AS desde, ${base} JOIN relatorios_semanais r ON r.contrato_id = k.id
      WHERE k.status = 'ativo' AND r.status <> 'enviado' AND r.semana >= current_date - 13 AND ${aberto("relatorio", sql`r.id`)} ${meus}
    UNION ALL
    SELECT ${motivoDe("plano", sql`p.id`)}, 'plano', p.id, 'Plano de ação aprovado', p.aprovado_em, ${base} JOIN planos p ON p.contrato_id = k.id
      WHERE k.status = 'ativo' AND p.aprovado_em > now() - interval '60 days' AND ${aberto("plano", sql`p.id`)} ${meus}
    UNION ALL
    SELECT ${motivoDe("entrega", sql`en.id`)}, 'entrega', en.id, ce.titulo, en.feito_em, ${base} JOIN contrato_entregaveis ce ON ce.contrato_id = k.id JOIN entregas en ON en.entregavel_id = ce.id
      WHERE k.status = 'ativo' AND en.feito_em > now() - interval '30 days' AND ${aberto("entrega", sql`en.id`)} ${meus}
        AND NOT EXISTS (SELECT 1 FROM relatorios_semanais r WHERE r.contrato_id = k.id AND r.status = 'enviado' AND r.enviado_em > en.feito_em AND r.semana >= date_trunc('week', en.feito_em AT TIME ZONE 'America/Sao_Paulo')::date)`; // já foi dentro do relatório da semana: não repete
  const semPlano = await sql<Row[]>`SELECT 'sem_plano' AS motivo, NULL AS tipo, NULL AS ref, 'Reunião de ' || to_char(ev.inicio AT TIME ZONE 'America/Sao_Paulo', 'DD/MM') AS titulo, ev.fim AS desde, ${base} JOIN eventos ev ON ev.contrato_id = k.id
    WHERE k.status = 'ativo' AND ev.tipo IN ${REUNIAO} AND ev.status = 'realizado' AND ev.fim BETWEEN now() - interval '14 days' AND now() - interval '1 day' AND ${SEM_HISTORICO}
      AND NOT EXISTS (SELECT 1 FROM planos p WHERE p.evento_id = ev.id AND p.aprovado_em IS NOT NULL) AND NOT EXISTS (SELECT 1 FROM tarefas t WHERE t.evento_id = ev.id) ${meus}`;
  const doCliente = await sql<Row[]>`SELECT DISTINCT ON (k.cliente_id) k.fim::text AS fim, k.fim BETWEEN current_date AND current_date + 30 AS vencendo,
      NOT EXISTS (SELECT 1 FROM eventos ev WHERE ev.cliente_id = k.cliente_id AND ev.tipo IN ${REUNIAO} AND ev.status = 'marcado' AND ev.inicio > now()) AS sem_reuniao,
      NOT EXISTS (SELECT 1 FROM whatsapp_grupos g WHERE g.cliente_id = k.cliente_id) AS sem_grupo, ${base} WHERE k.status = 'ativo' ${meus} ORDER BY k.cliente_id, k.fim DESC`;
  const mais: Row[] = doCliente.flatMap((k) => [
    ...(k.sem_reuniao ? [{ ...k, motivo: "sem_reuniao", titulo: "Nenhuma reunião marcada" }] : []),
    ...(k.vencendo ? [{ ...k, motivo: "vencendo", titulo: `Termina em ${k.fim.split("-").reverse().join("/")}` }] : []),
    ...(k.sem_grupo ? [{ ...k, motivo: "sem_grupo", titulo: "Nenhum grupo ligado" }] : []),
  ]);
  return [...feitos, ...semPlano, ...mais].map((x) => ({ motivo: x.motivo, tipo: x.tipo ?? null, ref: x.ref ?? null, titulo: x.titulo, cliente_id: x.cliente_id, cliente: x.cliente, responsavel: x.responsavel, desde: x.desde ? iso(x.desde) : null }))
    .sort((a, b) => String(a.desde ?? "9").localeCompare(String(b.desde ?? "9")));
}

export async function historicoDoCliente(clienteId: string) {
  return sql<Row[]>`SELECT id, tipo, ref_id AS ref, status, destino_nome, texto, agendado_para, enviado_em, entregue_em, lido_em, erro, criado_por_nome, criado_em FROM comunicacoes WHERE cliente_id = ${clienteId} ORDER BY criado_em DESC LIMIT 50`;
}
/** status de vários itens do mesmo tipo de uma vez (listas). Devolve só os dos clientes que a pessoa atende. */
export async function situacoes(v: Viewer, tipo: C.Tipo, refs: string[]) {
  const rs = await sql<Row[]>`SELECT ref_id, status, versao, entregue_em, lido_em FROM comunicacoes WHERE tipo = ${tipo} AND ref_id = ANY(${refs}) ${veTodosClientes(v) ? sql`` : sql`AND cliente_id IN ${meusClientes(v)}`} ORDER BY criado_em DESC`;
  return Object.fromEntries(refs.map((id) => { const es = rs.filter((r) => r.ref_id === id); const s = C.situacao(es as unknown as C.Envio[], es[0]?.versao ?? ""); return [id, { status: s.status, rotulo: s.rotulo }]; }));
}
