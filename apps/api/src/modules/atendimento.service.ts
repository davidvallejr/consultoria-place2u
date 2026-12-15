/**
 * Fila de atendimento (PR-04): cada bloco de mensagens seguidas de um cliente (grupo vinculado ou conversa direta) vira um
 * item com tipo, dono (o consultor da carteira) e prazo em horário útil. A resposta de alguém da equipe fecha o item e
 * grava a 1ª resposta. Palavras-chave classificam na hora; com chave de IA, a IA refina logo depois.
 */
import Anthropic from "@anthropic-ai/sdk";
import { crise as C, atendimento as A, mascararDados } from "@place2u/domain";
import { sql } from "../db.ts";
import { chaveIA } from "./plano.service.ts";
import { adaptar } from "../plataforma/consultorias.service.ts";
import { comDNA } from "./dna.service.ts";

type Row = Record<string, any>;
const MODELO = process.env.ANTHROPIC_MODEL || "claude-sonnet-5-5";
const MIDIA = /^\((áudio|mídia|imagem|vídeo|documento)\)/;
const prazoDe = (tipo: A.Tipo, recebida: Date) => { const s = A.SLA_MIN[tipo]; return s === null ? null : A.somarMinutosUteis(recebida, s); };

/** Mensagem de cliente: abre um item ou junta no item aberto da mesma conversa. */
export async function aoMensagemCliente(m: { origem: "grupo" | "conversa"; chat: string; cliente_id: string; texto: string }) {
  const texto = A.mascararSenha(mascararDados(m.texto)).slice(0, 1500);
  const [aberto] = await sql<Row[]>`SELECT * FROM atendimentos WHERE chat = ${m.chat} AND status = 'aberto' ORDER BY recebida_em DESC LIMIT 1`;
  if (aberto) {
    const junto = `${aberto.texto}\n${texto}`.slice(-1500);
    const c = A.classificar(junto);
    // ponytail: no bloco já aberto só sobe para urgente (a IA lê de novo só itens novos); reler tudo a cada mensagem custa chamada
    const rot = aberto.roteiro ?? C.escolherRoteiro(junto)?.id ?? null; // PR-06: crise de plataforma vira urgente com roteiro
    const vira = (c.tipo === "urgente" || !!rot) && aberto.tipo !== "urgente";
    if (c.sinais.includes("contem_senha") && !aberto.sinais.includes("contem_senha")) void avisarSenha(aberto.id, m.cliente_id);
    if (rot && !aberto.roteiro) void avisarSinal(aberto.id, m.cliente_id, rot, texto);
    await sql`UPDATE atendimentos SET texto = ${junto}, roteiro = ${rot}, sinais = ${sql.array([...new Set([...aberto.sinais, ...c.sinais])])},
      ${vira ? sql`tipo = 'urgente', prazo_em = ${prazoDe("urgente", new Date(aberto.recebida_em))},` : sql``} sentimento = ${c.sentimento === "neutro" ? aberto.sentimento : c.sentimento}
      WHERE id = ${aberto.id}`;
    return aberto.id as string;
  }
  let c = A.classificar(m.texto);
  const rot = C.escolherRoteiro(m.texto)?.id ?? null;
  if (rot) c = { ...c, tipo: "urgente" }; // PR-06: suspensão, Full, NF, marca… sempre urgente, com o roteiro na fila
  if (MIDIA.test(m.texto) && !A.entraNaFila(c.tipo)) c = { ...c, tipo: "duvida", resumo: `${m.texto.slice(1).split(")")[0]} do cliente: abrir no WhatsApp` };
  if (!A.entraNaFila(c.tipo)) return null; // "ok", "obrigado", resposta automática do cliente
  // dono = consultor do contrato do cliente (o ativo; sem ativo, o mais recente)
  const [cli] = await sql<Row[]>`SELECT especialista_id FROM contratos WHERE cliente_id = ${m.cliente_id} ORDER BY (status = 'ativo') DESC, inicio DESC LIMIT 1`;
  const agora = new Date();
  const [novo] = await sql<Row[]>`INSERT INTO atendimentos (chat, origem, cliente_id, dono_id, tipo, tema, sentimento, sinais, resumo, texto, recebida_em, prazo_em, roteiro)
    VALUES (${m.chat}, ${m.origem}, ${m.cliente_id}, ${cli?.especialista_id ?? null}, ${c.tipo}, ${c.tema}, ${c.sentimento}, ${sql.array(c.sinais)}, ${A.mascararSenha(mascararDados(c.resumo))}, ${texto}, ${agora}, ${prazoDe(c.tipo, agora)}, ${rot})
    RETURNING id`;
  if (c.sinais.includes("contem_senha")) void avisarSenha(novo!.id, m.cliente_id);
  if (rot) void avisarSinal(novo!.id, m.cliente_id, rot, texto);
  void refinarComIA(novo!.id).catch((e) => console.error("[atendimento ia]", (e as Error).message));
  return novo!.id as string;
}

/** PR-07/PR-11/C2: risco, saída ou pausa na conversa → quem conduz e os gestores sabem na hora (uma vez por item). */
async function avisarSinal(atendimentoId: string, clienteId: string, rot: string, texto: string) {
  if (!(C.AVISA_NA_HORA as readonly string[]).includes(rot)) return;
  try {
    const [k] = await sql<Row[]>`SELECT e.nome, e.telefone, coalesce(cl.empresa, cl.nome) AS empresa FROM contratos k JOIN especialistas e ON e.id = k.especialista_id JOIN clientes cl ON cl.id = k.cliente_id
      WHERE k.cliente_id = ${clienteId} ORDER BY (k.status = 'ativo') DESC, k.inicio DESC LIMIT 1`;
    if (!k) return;
    const gs = await sql<Row[]>`SELECT e.nome, e.telefone FROM especialistas e JOIN usuarios u ON u.id = e.usuario_id WHERE u.papel = 'admin' AND e.ativo`;
    const { emitirRotina } = await import("./automacao.service.ts");
    const { telefoneWhats } = await import("./avisos.service.ts");
    await emitirRotina("cliente.sinal", `sinal:${atendimentoId}`, { consultor: k.nome.split(" ")[0], empresa: k.empresa, sinal: C.roteiro(rot)!.titulo, trecho: texto.slice(0, 160) },
      { consultor: [{ fone: telefoneWhats(k.telefone), nome: k.nome }], gestor: gs.map((g) => ({ fone: telefoneWhats(g.telefone), nome: g.nome })) });
  } catch (e) { console.error("[atendimento sinal]", (e as Error).message); }
}

/** PR-10: senha na conversa → aviso em privado para quem conduz (uma vez por item; a senha nunca vai no aviso). */
async function avisarSenha(atendimentoId: string, clienteId: string) {
  try {
    const [k] = await sql<Row[]>`SELECT e.nome, e.telefone, coalesce(cl.empresa, cl.nome) AS empresa FROM contratos k JOIN especialistas e ON e.id = k.especialista_id JOIN clientes cl ON cl.id = k.cliente_id
      WHERE k.cliente_id = ${clienteId} ORDER BY (k.status = 'ativo') DESC, k.inicio DESC LIMIT 1`;
    if (!k) return;
    const { emitirRotina } = await import("./automacao.service.ts");
    const { telefoneWhats } = await import("./avisos.service.ts");
    await emitirRotina("acesso.senha_no_grupo", `senha:${atendimentoId}`, { consultor: k.nome.split(" ")[0], empresa: k.empresa }, { consultor: [{ fone: telefoneWhats(k.telefone), nome: k.nome }] });
  } catch (e) { console.error("[atendimento senha]", (e as Error).message); }
}

/** Alguém da equipe falou na conversa: fecha o que estava aberto e grava a 1ª resposta. */
export async function aoRespostaEquipe(chat: string, autor: string | null, em = new Date()) {
  // só fecha o que chegou antes desta resposta (histórico sincronizado não fecha item novo)
  await sql`UPDATE atendimentos SET status = 'respondido', respondida_em = ${em}, respondido_por = ${autor?.slice(0, 80) ?? null} WHERE chat = ${chat} AND status = 'aberto' AND recebida_em <= ${em}`;
}

/** Grupo vinculado a um cliente? (só esses entram na fila; grupo sem vínculo aparece na tela para vincular) */
export async function clienteDoGrupo(jid: string): Promise<string | null> {
  const [g] = await sql<Row[]>`SELECT cliente_id FROM whatsapp_grupos WHERE jid = ${jid}`;
  return g?.cliente_id ?? null;
}

async function refinarComIA(id: string) {
  const chave = await chaveIA();
  if (!chave) return;
  const [i] = await sql<Row[]>`SELECT texto, recebida_em, roteiro FROM atendimentos WHERE id = ${id}`;
  if (!i) return;
  const r = await new Anthropic({ apiKey: chave.chave }).messages.create({
    model: MODELO, max_tokens: 400,
    system: await comDNA(adaptar(`Você faz a triagem das mensagens que clientes da Place2u (assessoria de marketplace: Mercado Livre, Shopee, Amazon, TikTok Shop) mandam no WhatsApp. Classifique a mensagem.
tipo: "urgente" (conta suspensa, venda parada, prejuízo acontecendo, cliente muito irritado), "pedido" (pede que a equipe faça algo), "duvida", "financeiro" (pagamento à Place2u, boleto, NF da mensalidade), "social" (cumprimento, ok, agradecimento, nada a fazer), "automatica" (mensagem automática do sistema do cliente).
tema: 2 a 5 palavras. sentimento: "positivo", "neutro", "frustrado" ou "irritado". sinais: lista com os que se aplicam entre "risco_churn", "pede_dono", "contem_senha", "internalizar". resumo: uma frase curta do que o cliente quer, sem dados pessoais.
Responda só com JSON: {"tipo": "...", "tema": "...", "sentimento": "...", "sinais": [], "resumo": "..."}`), "atendimento"),
    messages: [{ role: "user", content: String(i.texto).slice(0, 1500) }],
  });
  const t = r.content.filter((x) => x.type === "text").map((x) => (x as { text: string }).text).join("");
  const j = t.match(/\{[\s\S]*\}/);
  if (!j) return;
  const o = JSON.parse(j[0]) as Row;
  const tipo = i.roteiro ? "urgente" : (A.TIPOS as readonly string[]).includes(o.tipo) ? (o.tipo as A.Tipo) : null; // roteiro de crise não desce de urgente
  if (!tipo) return;
  const sentimento = (A.SENTIMENTOS as readonly string[]).includes(o.sentimento) ? o.sentimento : "neutro";
  const sinais = (Array.isArray(o.sinais) ? o.sinais : []).filter((s: string) => (A.SINAIS as readonly string[]).includes(s));
  await sql`UPDATE atendimentos SET tipo = ${tipo}, tema = ${String(o.tema || "Outros").slice(0, 60)}, sentimento = ${sentimento}, sinais = ${sql.array(sinais)},
    resumo = ${A.mascararSenha(mascararDados(String(o.resumo || ""))).slice(0, 200)}, classificado_por = 'ia', prazo_em = ${prazoDe(tipo, new Date(i.recebida_em))},
    status = CASE WHEN status = 'aberto' AND ${!A.entraNaFila(tipo)} THEN 'ignorado' ELSE status END
    WHERE id = ${id}`;
}

/** Itens que pedem ação (abertos, ou urgente/pedido respondido e ainda sem solução) com nível de escalonamento. */
export async function itensDaFila(especialistaId: string | null) {
  const rs = await sql<Row[]>`SELECT a.*, cl.nome AS cliente, cl.empresa, e.nome AS dono, g.nome AS grupo
    FROM atendimentos a LEFT JOIN clientes cl ON cl.id = a.cliente_id LEFT JOIN especialistas e ON e.id = a.dono_id LEFT JOIN whatsapp_grupos g ON g.jid = a.chat
    WHERE (a.status = 'aberto' OR (a.status = 'respondido' AND a.tipo IN ('urgente','pedido') AND a.recebida_em > now() - interval '30 days'))
      ${especialistaId ? sql`AND (a.dono_id = ${especialistaId} OR EXISTS (SELECT 1 FROM contratos k WHERE k.cliente_id = a.cliente_id AND k.especialista_id = ${especialistaId}))` : sql``}
    ORDER BY a.prazo_em NULLS LAST LIMIT 500`;
  const agora = new Date();
  return rs.map((r) => {
    const prazo = r.prazo_em ? new Date(r.prazo_em) : null;
    const nivel = A.nivelEscalonamento({ tipo: r.tipo, recebida_em: new Date(r.recebida_em), respondida_em: r.respondida_em ? new Date(r.respondida_em) : null }, agora);
    const restam = !prazo || r.status !== "aberto" ? null : prazo > agora ? A.minutosUteisEntre(agora, prazo) : -A.minutosUteisEntre(prazo, agora);
    return { ...r, nivel, restam } as Row & { nivel: number; restam: number | null };
  });
}

/** Últimos 7 dias: quanto entrou, quanto foi respondido no prazo e a mediana da 1ª resposta (minutos úteis). */
export async function metricasDaFila(especialistaId: string | null) {
  const rs = await sql<Row[]>`SELECT a.recebida_em, a.respondida_em, a.prazo_em, a.status FROM atendimentos a LEFT JOIN clientes cl ON cl.id = a.cliente_id
    WHERE a.recebida_em > now() - interval '7 days' AND a.status <> 'ignorado'
      ${especialistaId ? sql`AND (a.dono_id = ${especialistaId} OR EXISTS (SELECT 1 FROM contratos k WHERE k.cliente_id = a.cliente_id AND k.especialista_id = ${especialistaId}))` : sql``}`;
  const resp = rs.filter((r) => r.respondida_em);
  return {
    recebidas: rs.length,
    respondidas: resp.length,
    no_prazo: resp.filter((r) => !r.prazo_em || new Date(r.respondida_em) <= new Date(r.prazo_em)).length,
    mediana_min: A.mediana(resp.map((r) => A.minutosUteisEntre(new Date(r.recebida_em), new Date(r.respondida_em)))),
    abertas: rs.filter((r) => r.status === "aberto").length,
  };
}

/** Sino: os atrasados que são meus + os que subiram para o meu nível (head: 2+, diretoria: 3). */
export async function contadorDoSino(v: { especialistaId: string | null; papel: string; isAdmin: boolean }) {
  const itens = (await itensDaFila(null)).filter((i) => i.status === "aberto" && i.nivel > 0);
  return itens.filter((i) => (v.especialistaId && i.dono_id === v.especialistaId) || (v.isAdmin && i.nivel >= 3) || (v.papel === "head" && i.nivel >= 2)).length;
}
