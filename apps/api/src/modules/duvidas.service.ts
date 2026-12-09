/**
 * Dúvidas frequentes dos clientes a partir dos grupos de atendimento do WhatsApp.
 * Captura: só grupos marcados (whatsapp_grupos.capturar), só texto, sem telefone (nome exibido), dados pessoais mascarados.
 * Retenção: config 'duvidas'.retencao_dias (padrão 90), apagada pelo job de limpeza diária.
 * Análise: IA (chave do painel) agrupa por tema e canal; sem chave, palavras-chave do domínio. Resultado fica em config 'duvidas_ranking'.
 */
import Anthropic from "@anthropic-ai/sdk";
import { agruparDuvidas, mascararDados, pareceDuvida, type MensagemDuvida } from "@place2u/domain";
import { sql } from "../db.ts";
import { chaveIA } from "./plano.service.ts";
import { adaptar, prefixoTitulo } from "../plataforma/consultorias.service.ts";

type Row = Record<string, any>;
const MODELO = process.env.ANTHROPIC_MODEL || "claude-sonnet-5-5";
export const RETENCAO_PADRAO = 90;

export async function configDuvidas(): Promise<{ retencao_dias: number }> {
  const [r] = await sql<{ valor: { retencao_dias?: number } }[]>`SELECT valor FROM config WHERE chave = 'duvidas'`;
  return { retencao_dias: r?.valor?.retencao_dias ?? RETENCAO_PADRAO };
}
export async function salvarRetencao(dias: number) {
  await sql`INSERT INTO config (chave, valor) VALUES ('duvidas', ${sql.json({ retencao_dias: dias })}) ON CONFLICT (chave) DO UPDATE SET valor = EXCLUDED.valor, atualizado_em = now()`;
  await apagarVencidas();
}
export async function apagarVencidas() {
  const { retencao_dias } = await configDuvidas();
  await sql`DELETE FROM mensagens_grupo WHERE recebida_em < now() - make_interval(days => ${retencao_dias})`;
  await sql`UPDATE atendimentos SET texto = '', resumo = '' WHERE texto <> '' AND recebida_em < now() - make_interval(days => ${retencao_dias})`; // fila: fica só o tempo de resposta
  await sql`DELETE FROM config WHERE chave = 'duvidas_ranking' AND atualizado_em < now() - make_interval(days => ${retencao_dias})`; // os exemplos do ranking também vencem
}

/** Grupos em que o número está (vindos do WhatsApp) entram na lista desmarcados; o nome se atualiza. */
export async function sincronizarGrupos(grupos: { jid: string; nome: string }[]) {
  for (const g of grupos) await sql`INSERT INTO whatsapp_grupos (jid, nome) VALUES (${g.jid}, ${g.nome}) ON CONFLICT (jid) DO UPDATE SET nome = EXCLUDED.nome, atualizado_em = now()`;
}

/** O telefone é de alguém da equipe (cadastro de especialistas, últimos 8 dígitos)? */
export async function ehDaEquipe(fone: string) {
  const fim = fone.replace(/\D/g, "").slice(-8);
  if (fim.length !== 8) return false;
  const [eq] = await sql<Row[]>`SELECT 1 FROM especialistas WHERE right(regexp_replace(coalesce(telefone,''), '\\D', '', 'g'), 8) = ${fim} LIMIT 1`;
  return !!eq;
}

/** Mensagem de texto num grupo. Grava só se o grupo estiver marcado. */
export async function aoReceberNoGrupo(m: { grupo: string; texto: string; autor_nome: string | null; autor_fone: string | null; wa_id: string | null }) {
  const [g] = await sql<Row[]>`SELECT capturar FROM whatsapp_grupos WHERE jid = ${m.grupo}`;
  if (!g?.capturar || !m.texto.trim()) return;
  const eq = m.autor_fone ? await ehDaEquipe(m.autor_fone) : false;
  await sql`INSERT INTO mensagens_grupo (grupo_jid, wa_id, autor_nome, da_equipe, texto) VALUES (${m.grupo}, ${m.wa_id}, ${m.autor_nome?.slice(0, 80) ?? null}, ${eq}, ${mascararDados(m.texto).slice(0, 2000)}) ON CONFLICT (wa_id) DO NOTHING`;
}

/** Mensagens dos clientes (sem a equipe) dentro do período, já filtradas pelo que parece dúvida. */
async function mensagensDoPeriodo(dias: number): Promise<MensagemDuvida[]> {
  const rs = await sql<Row[]>`SELECT m.id, m.texto, g.nome AS grupo, m.recebida_em FROM mensagens_grupo m JOIN whatsapp_grupos g ON g.jid = m.grupo_jid
    WHERE NOT m.da_equipe AND m.recebida_em > now() - make_interval(days => ${dias}) ORDER BY m.recebida_em DESC LIMIT 3000`;
  return rs.map((r) => ({ id: r.id, texto: r.texto, grupo: r.grupo, recebida_em: new Date(r.recebida_em).toISOString() })).filter((m) => pareceDuvida(m.texto));
}

/** IA: dá a cada dúvida um tema curto (vira a etiqueta de erro do treino) e o canal. Reaproveita as etiquetas que já existem. */
async function temasPorIA(chave: string, msgs: MensagemDuvida[], etiquetas: string[]): Promise<Map<string, { tema: string; canal: string | null }> | null> {
  // ponytail: até 400 dúvidas por análise numa chamada só; lotes se o volume passar disso
  const lote = msgs.slice(0, 400);
  const r = await new Anthropic({ apiKey: chave }).messages.create({
    model: MODELO, max_tokens: 8000,
    system: adaptar(`Você organiza as dúvidas que clientes da Place2u (assessoria de marketplace: Mercado Livre, Shopee, Amazon, TikTok Shop) mandam nos grupos de atendimento do WhatsApp. Agrupe as dúvidas parecidas num mesmo tema. O tema é uma etiqueta curta (2 a 6 palavras, em português, sem o nome do canal), do jeito que uma aula ou processo resolveria: "Anúncio pausado por infração", "Como emitir nota fiscal". Quando servir, use exatamente uma destas etiquetas já existentes: ${etiquetas.slice(0, 80).join(" | ") || "(nenhuma)"}.
Canal: "ML", "SHO", "AMZ", "TTK" ou null quando não dá para saber. Ignore o que não for dúvida (agradecimento, saudação, aviso).
Responda só com JSON: {"itens": [{"i": número da mensagem, "tema": "...", "canal": "ML"|null}]}`),
    messages: [{ role: "user", content: lote.map((m, i) => `${i}. ${m.texto.replace(/\s+/g, " ").slice(0, 300)}`).join("\n") }],
  });
  const t = r.content.filter((x) => x.type === "text").map((x) => (x as { text: string }).text).join("\n");
  const j = t.match(/\{[\s\S]*\}/);
  if (!j) return null;
  const itens = (JSON.parse(j[0]) as { itens?: { i: number; tema: string; canal: string | null }[] }).itens ?? [];
  const mapa = new Map<string, { tema: string; canal: string | null }>();
  for (const x of itens) { const m = lote[x.i]; if (m && x.tema) mapa.set(m.id, { tema: String(x.tema).slice(0, 80), canal: ["ML", "SHO", "AMZ", "TTK"].includes(String(x.canal)) ? String(x.canal) : null }); }
  return mapa;
}

/** Roda a análise e guarda o ranking. */
export async function analisarDuvidas(dias: number) {
  const msgs = await mensagensDoPeriodo(dias);
  const chave = msgs.length ? await chaveIA() : null;
  let ranking = agruparDuvidas(msgs);
  let origem: "ia" | "palavras-chave" = "palavras-chave";
  if (chave) {
    const etiquetas = (await sql<{ e: string }[]>`SELECT DISTINCT unnest(erros) AS e FROM treinos WHERE ativo`).map((r) => r.e);
    const mapa = await temasPorIA(chave.chave, msgs, etiquetas).catch((e) => { console.error("[duvidas ia]", (e as Error).message); return null; });
    if (mapa?.size) { ranking = agruparDuvidas(msgs, (m) => mapa.get(m.id) ?? null); origem = "ia"; }
  }
  const resultado = { gerado_em: new Date().toISOString(), dias, origem, mensagens: msgs.length, itens: ranking.slice(0, 60).map(({ ids: _ids, ...r }) => r) };
  await sql`INSERT INTO config (chave, valor) VALUES ('duvidas_ranking', ${sql.json(resultado)}) ON CONFLICT (chave) DO UPDATE SET valor = EXCLUDED.valor, atualizado_em = now()`;
  return resultado;
}
