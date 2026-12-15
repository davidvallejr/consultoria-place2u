/**
 * Plano de ação por IA (seção 7): transcrição + entregáveis padrão do contrato + tarefas abertas → Claude →
 * { resumo, decisoes[], proximos_passos[{titulo, responsavel, prazo_dias}] }. Grava em `planos`; tarefas só nascem
 * quando o especialista aprova (aprovarPlano).
 */
import Anthropic from "@anthropic-ai/sdk";
import { addDaysIso, crm as CRM, historico as H, todaySP, temas as T } from "@place2u/domain";
import { sql } from "../db.ts";
import { env } from "../env.ts";
import { AppError } from "../lib/http.ts";
import { avisar } from "./avisos.service.ts";
import { guiaDaReuniao, guiaEmTexto } from "./guia.service.ts";
import { registrarSemFalhar } from "./evidencias.service.ts";
import { comDNA } from "./dna.service.ts";
import { enviarLicoes } from "./licoes.service.ts";
import { chamarJSON, gastoIAHoje, provedorVivo } from "./ao-vivo.service.ts";
import { adaptar, prefixoTitulo } from "../plataforma/consultorias.service.ts";

type Row = Record<string, any>;
export type Responsavel = "especialista" | "cliente" | "equipe" | "sistema";
export interface Passo { titulo: string; responsavel: Responsavel; prazo_dias?: number; frente?: string | null; passos?: string[] }
export interface Licao { titulo: string; frente?: string | null; passos?: string[] }
export interface Termometro { nota: number; leitura: "vendendo" | "neutro" | "perdendo"; sinais: string[]; riscos: string[]; objecoes: string[] }
export interface PlanoIA { resumo: string; decisoes: string[]; proximos_passos: Passo[]; termometro: Termometro; licao_de_casa: Licao[]; onde_paramos: string; pontos_positivos: string[]; pontos_atencao: string[]; temas_abordados: string[]; temas_proxima: { id: string; motivo: string }[] }
const RESP: Responsavel[] = ["especialista", "cliente", "equipe", "sistema"];

// ponytail: a spec pedia claude-sonnet-4-5, que foi aposentado em 30/11/2026; o Sonnet atual é o claude-sonnet-5-5. Troque por env se precisar.
const MODELO = process.env.ANTHROPIC_MODEL || "claude-sonnet-5-5";
/** Chave da IA: a que o gestor salvou em Configurações › IA (tabela config, chave "ia") vence a do .env. */
export async function chaveIA(): Promise<{ chave: string; origem: "banco" | "env" } | null> {
  const [r] = await sql<{ valor: { chave?: string } }[]>`SELECT valor FROM config WHERE chave = 'ia'`;
  if (r?.valor?.chave) return { chave: r.valor.chave, origem: "banco" };
  return env.ANTHROPIC_API_KEY ? { chave: env.ANTHROPIC_API_KEY, origem: "env" } : null;
}
/** Testa uma chave com a menor chamada possível; devolve o erro legível ou null. */
export async function testarChaveIA(chave: string): Promise<string | null> {
  try { await new Anthropic({ apiKey: chave }).messages.create({ model: MODELO, max_tokens: 5, messages: [{ role: "user", content: "oi" }] }); return null; }
  catch (e) { const m = (e as Error).message || String(e); return /401|authentication|invalid x-api-key/i.test(m) ? "Chave inválida (a Anthropic recusou)." : /credit|billing|quota/i.test(m) ? "Chave válida, mas sem créditos na conta Anthropic." : `Não deu para usar a chave: ${m.slice(0, 140)}`; }
}
const SYSTEM = () => `Você é o assistente da Place2u, consultoria e assessoria de marketplaces (Mercado Livre, Shopee, Amazon, TikTok). Recebe a transcrição (ou o resumo) de uma reunião entre um consultor da Place2u e um cliente e devolve o registro da reunião em português do Brasil.
Responda SOMENTE com JSON válido neste formato, sem markdown:
{"resumo": "3 a 6 linhas, cada uma começando com '• ', uma por assunto, frases curtas e completas — é o que o consultor relê antes da próxima reunião",
 "decisoes": ["..."],
 "licao_de_casa": [{"titulo": "tarefa que o CLIENTE ficou de fazer até a próxima reunião, curta e acionável", "frente": "frente de trabalho", "passos": ["passo 1 bem concreto", "passo 2"]}],
 "proximos_passos": [{"titulo": "...", "responsavel": "especialista"|"cliente"|"equipe"|"sistema", "prazo_dias": 7, "frente": "frente de trabalho", "passos": ["até 5 passos concretos de como fazer"]}],
 "onde_paramos": "1 a 2 frases: em que ponto da consultoria o cliente está agora",
 "pontos_positivos": ["o que o cliente está fazendo bem: execução, resultados, engajamento, conhecimento"],
 "pontos_atencao": ["o que preocupa ou precisa melhorar, escrito para o consultor agir na próxima reunião"],
 "temas_abordados": ["ids do catálogo realmente trabalhados nesta reunião"],
 "temas_proxima": [{"id": "id do catálogo", "motivo": "frase curta"}],
 "termometro": {"nota": 0-100, "leitura": "vendendo"|"neutro"|"perdendo", "sinais": ["sinal positivo observado"], "riscos": ["sinal de que estamos perdendo o cliente"], "objecoes": ["objeção dita pelo cliente"]}}
Frentes de trabalho possíveis: ${T.FRENTES.join(" | ")}. Cada tarefa é um "treino": os passos dizem exatamente o que clicar/fazer, em ordem, como num tutorial.
Responsáveis dos próximos passos: "especialista" = o consultor da Place2u; "cliente" = o cliente faz; "equipe" = o time de operação da Place2u executa (assessoria: cadastro, anúncios, campanhas); "sistema" = automação da Place2u aplica.
Termômetro: avalie pelo que o cliente DISSE (engajamento, perguntas sobre próximos passos, elogios, compromisso com tarefas = vendendo; silêncio, reclamações de resultado, menção a preço/cancelamento/concorrente, adiamentos = perdendo). Nota 0 = vai cancelar, 100 = renovaria hoje. Cite trechos curtos.
temas_proxima: até 4, priorizando o que ficou combinado, os pontos de atenção e a evolução natural do que foi visto; evite os marcados como já abordados, salvo se precisarem de continuação.
Regras: no máximo 8 próximos passos e 8 lições de casa, títulos de até 80 caracteres, verbos no infinitivo; não repita tarefas já abertas; use os entregáveis padrão do contrato como referência; se algo não aparecer no texto, devolva lista vazia.`;

const frenteOk = (f: unknown) => (typeof f === "string" && T.FRENTES.includes(f) ? f : null);
function extrairJson(texto: string, ids: string[]): PlanoIA {
  const m = texto.match(/\{[\s\S]*\}/);
  if (!m) throw new AppError(500, "A IA não devolveu um plano válido. Tente de novo.");
  const j = JSON.parse(m[0]) as Partial<PlanoIA>;
  const t = (j.termometro ?? {}) as Partial<Termometro>;
  const lista = (x: unknown, n = 10) => (Array.isArray(x) ? x.map(String).map((s) => s.trim()).filter(Boolean).slice(0, n) : []);
  return {
    termometro: { nota: Math.max(0, Math.min(100, Math.round(Number(t.nota ?? 50)))), leitura: t.leitura === "vendendo" || t.leitura === "perdendo" ? t.leitura : "neutro", sinais: lista(t.sinais), riscos: lista(t.riscos), objecoes: lista(t.objecoes) },
    resumo: String(j.resumo ?? "").trim(),
    decisoes: lista(j.decisoes, 20),
    licao_de_casa: ((j.licao_de_casa ?? []) as (string | Licao)[]).map((x) => (typeof x === "string" ? { titulo: x } : x)).filter((x) => x && x.titulo).slice(0, 8)
      .map((x) => ({ titulo: String(x.titulo).slice(0, 120), frente: frenteOk(x.frente), passos: lista(x.passos, 5).map((p) => p.slice(0, 200)) })),
    proximos_passos: (j.proximos_passos ?? []).filter((p) => p && p.titulo).slice(0, 8)
      .map((p) => ({ titulo: String(p.titulo).slice(0, 120), responsavel: RESP.includes(p.responsavel as Responsavel) ? (p.responsavel as Responsavel) : "especialista", prazo_dias: Number.isFinite(p.prazo_dias) ? Math.max(1, Math.min(90, Math.round(p.prazo_dias!))) : 7, frente: frenteOk(p.frente), passos: lista(p.passos, 5).map((x) => x.slice(0, 200)) })),
    onde_paramos: String(j.onde_paramos ?? "").trim().slice(0, 400),
    pontos_positivos: lista(j.pontos_positivos, 8), pontos_atencao: lista(j.pontos_atencao, 8),
    temas_abordados: lista(j.temas_abordados, 12).filter((id) => ids.includes(id)),
    temas_proxima: (j.temas_proxima ?? []).filter((x) => x && ids.includes(String(x.id))).slice(0, 4).map((x) => ({ id: String(x.id), motivo: String(x.motivo ?? "").slice(0, 160) })),
  };
}
const COLS_PLANO = (p: PlanoIA) => ({ resumo: p.resumo, decisoes: sql.json(p.decisoes), proximos_passos: sql.json(p.proximos_passos as never), termometro: sql.json(p.termometro as never), licao_de_casa: sql.json(p.licao_de_casa as never), onde_paramos: p.onde_paramos || null, pontos_positivos: sql.json(p.pontos_positivos), pontos_atencao: sql.json(p.pontos_atencao), temas_abordados: p.temas_abordados, temas_proxima: sql.json(p.temas_proxima as never) });

/** Gera (ou regenera, versão+1) o plano do evento a partir da gravação pronta. Sem chave de IA (painel ou .env): síntese por palavras-chave (como a agenda do Matheus sem chave). */
export async function gerarPlano(eventoId: string): Promise<Row> {
  const [ev] = await sql<Row[]>`SELECT ev.*, g.transcricao, g.status AS gravacao_status, k.entregaveis_padrao, k.canais, cl.empresa, cl.nome AS cliente_nome, cl.nivel, cl.temas_feitos
    FROM eventos ev LEFT JOIN gravacoes g ON g.evento_id = ev.id LEFT JOIN contratos k ON k.id = ev.contrato_id LEFT JOIN clientes cl ON cl.id = ev.cliente_id WHERE ev.id = ${eventoId}`;
  if (!ev) throw new AppError(404, "Evento não encontrado.");
  if (!ev.contrato_id) throw new AppError(422, "Esta reunião não está ligada a um contrato.");
  if (ev.gravacao_status !== "pronta" || !ev.transcricao) throw new AppError(422, "A transcrição ainda não está pronta.");
  const canais: string[] = ev.canais ?? [], feitos: Record<string, string> = ev.temas_feitos ?? {};
  const catalogo = T.TEMAS.filter((t) => T.temaCabe(t, canais));
  let plano: PlanoIA | null = null;
  // quem conduziu já escreveu em lista, uma tarefa por linha: é o plano, sem IA para reinterpretar
  const lista = H.itensDeLista(String(ev.transcricao));
  if (lista?.length) {
    const item = (i: H.ItemCombinado) => ({ titulo: i.titulo.slice(0, 120), frente: T.frenteDe(i.titulo, ev.nivel, canais), passos: [] });
    plano = { resumo: String(ev.transcricao).trim().slice(0, 2000), decisoes: [], licao_de_casa: lista.filter((i) => i.responsavel === "cliente").map(item),
      proximos_passos: lista.filter((i) => i.responsavel !== "cliente").map((i) => ({ ...item(i), responsavel: i.responsavel as Responsavel, prazo_dias: 7 })), onde_paramos: "", pontos_positivos: [], pontos_atencao: [], temas_abordados: [], temas_proxima: [],
      termometro: { nota: 50, leitura: "neutro", sinais: [], riscos: [], objecoes: [] } };
  }
  const ia = await chaveIA(), barata = ia ? null : await provedorVivo(), gasto = barata ? await gastoIAHoje() : null;
  if (!plano && (ia || (barata && gasto!.usd < gasto!.teto))) {
    const abertas = await sql<{ titulo: string }[]>`SELECT titulo FROM tarefas WHERE contrato_id = ${ev.contrato_id} AND status = 'aberta'`;
    const pedido = `Cliente: ${ev.empresa || ev.cliente_nome} · nível ${ev.nivel ?? "não informado"} · canais ${canais.join(", ") || "—"}\nEntregáveis padrão do contrato: ${JSON.stringify(ev.entregaveis_padrao ?? [])}\nTarefas já abertas: ${JSON.stringify(abertas.map((t) => t.titulo))}\n\nCatálogo de temas (id | nível | título):\n${catalogo.map((t) => `${t.id} | ${t.nivel} | ${t.titulo}${feitos[t.id] ? " (já abordado)" : ""}`).join("\n")}\n\nTranscrição:\n${String(ev.transcricao).slice(0, 120_000)}`;
    const ids = catalogo.map((t) => t.id);
    if (ia) {
      const r = await new Anthropic({ apiKey: ia.chave }).messages.create({ model: MODELO, max_tokens: 8000, system: await comDNA(adaptar(SYSTEM()), "plano"), messages: [{ role: "user", content: pedido }] });
      plano = extrairJson(r.content.filter((b) => b.type === "text").map((b) => (b as { text: string }).text).join("\n"), ids);
    } else try { plano = extrairJson(JSON.stringify(await chamarJSON(barata!, await comDNA(adaptar(SYSTEM()), "plano"), pedido, 6000)), ids); }
    catch (e) { console.error("[plano] IA econômica:", (e as Error).message); } // segue para as palavras-chave
  }
  if (!plano) {
    // ponytail: sem chave, a extração por palavras-chave da agenda do Matheus; o termômetro fica neutro
    const h = T.sintetizarHeuristico(String(ev.transcricao), ev.nivel, canais, feitos);
    plano = { resumo: h.resumo, decisoes: [], licao_de_casa: h.licao_de_casa.map((titulo) => ({ titulo: titulo.slice(0, 120), frente: T.frenteDe(titulo, ev.nivel, canais), passos: [] })), proximos_passos: h.proximos_passos.map((titulo) => ({ titulo: titulo.slice(0, 120), responsavel: "especialista" as Responsavel, prazo_dias: 7, frente: T.frenteDe(titulo, ev.nivel, canais), passos: [] })), onde_paramos: h.onde_paramos,
      pontos_positivos: h.pontos_positivos, pontos_atencao: h.pontos_atencao, temas_abordados: h.temas_abordados, temas_proxima: h.temas_proxima,
      termometro: { nota: 50, leitura: "neutro", sinais: h.pontos_positivos.slice(0, 3), riscos: h.pontos_atencao.slice(0, 3), objecoes: [] } };
  }
  const [existente] = await sql<Row[]>`SELECT id, versao, aprovado_em FROM planos WHERE evento_id = ${eventoId}`;
  if (existente?.aprovado_em) throw new AppError(409, "Este plano já foi aprovado; edite as tarefas diretamente.");
  const [p] = existente
    ? await sql<Row[]>`UPDATE planos SET ${sql(COLS_PLANO(plano) as Row)}, gerado_em = now(), versao = versao + 1 WHERE id = ${existente.id} RETURNING *`
    : await sql<Row[]>`INSERT INTO planos ${sql({ evento_id: eventoId, contrato_id: ev.contrato_id, ...COLS_PLANO(plano) } as Row)} RETURNING *`;
  if (plano.termometro.leitura === "perdendo") void avisar(`perdendo:${eventoId}:${p.versao}`, `🚨 Termômetro ${plano.termometro.nota}/100 — risco de perder ${ev.empresa || ev.cliente_nome}: ${plano.termometro.riscos.slice(0, 3).join("; ")}`, { discord: true });
  return p;
}

/** Aprovar = próximos passos e lição de casa viram tarefas do contrato; o cliente ganha "onde paramos" e os temas abordados; o RAD recebe o plano (Health Score). */
export async function aprovarPlano(planoId: string, usuarioId: string) {
  const [p] = await sql<Row[]>`SELECT p.*, ev.cliente_id, ev.inicio FROM planos p JOIN eventos ev ON ev.id = p.evento_id WHERE p.id = ${planoId}`;
  if (!p) throw new AppError(404, "Plano não encontrado.");
  if (p.aprovado_em) throw new AppError(409, "Plano já aprovado.");
  const hoje = todaySP();
  const passos: Passo[] = [...(p.proximos_passos as Passo[]), ...((p.licao_de_casa ?? []) as (string | Licao)[]).map((x) => (typeof x === "string" ? { titulo: x } : x)).map((x) => ({ titulo: x.titulo, responsavel: "cliente" as Responsavel, prazo_dias: 7, frente: x.frente ?? null, passos: x.passos ?? [] }))];
  const criadas: string[] = [];
  await sql.begin(async (tx) => {
    for (const passo of passos) { const [t] = await tx<Row[]>`INSERT INTO tarefas (contrato_id, plano_id, titulo, responsavel, prazo, frente, passos, evento_id) VALUES (${p.contrato_id}, ${p.id}, ${passo.titulo}, ${passo.responsavel}, ${addDaysIso(hoje, passo.prazo_dias ?? 7)}, ${passo.frente ?? null}, ${tx.json((passo.passos ?? []).map((texto) => ({ texto, feito: false })))}, ${p.evento_id}) RETURNING id`; criadas.push(t.id); }
    // tarefas puxadas pelo "+" na pauta da reunião entram neste plano
    await tx`UPDATE tarefas SET plano_id = ${p.id} WHERE evento_id = ${p.evento_id} AND plano_id IS NULL`;
    await tx`UPDATE planos SET aprovado_em = now(), aprovado_por = ${usuarioId} WHERE id = ${p.id}`;
    if (p.cliente_id) {
      const dia = String(p.inicio instanceof Date ? p.inicio.toISOString() : p.inicio).slice(0, 10);
      const feitos = Object.fromEntries(((p.temas_abordados ?? []) as string[]).map((id) => [id, dia]));
      await tx`UPDATE clientes SET temas_feitos = ${tx.json(feitos as never)} || temas_feitos, onde_paramos = coalesce(${p.onde_paramos || null}, onde_paramos) WHERE id = ${p.cliente_id}`;
    }
  });
  const [quem] = await sql<Row[]>`SELECT nome FROM usuarios WHERE id = ${usuarioId}`;
  for (const id of criadas) await registrarSemFalhar(id, "criada", { tipo: "consultor", nome: quem?.nome ?? null }, { plano_id: p.id }, p.evento_id);
  // deveres de casa do cliente (do plano e da pauta desta reunião) vão para o WhatsApp dele
  const doCliente = await sql<Row[]>`SELECT id FROM tarefas WHERE evento_id = ${p.evento_id} AND responsavel = 'cliente' AND status = 'aberta'`;
  if (doCliente.length) void enviarLicoes(p.contrato_id, doCliente.map((t) => t.id)).catch((e) => console.error("[licoes]", (e as Error).message));
  void enviarAoRad(p).catch((e) => console.error("[rad]", (e as Error).message));
  return passos.length;
}

/** RAD (Health Score): POST do plano aprovado em RAD_WEBHOOK_URL. Sem URL: nada acontece. */
async function enviarAoRad(p: Row) {
  if (!env.RAD_WEBHOOK_URL) return;
  const [ctx] = await sql<Row[]>`SELECT cl.id AS cliente_id, cl.nome AS cliente_nome, cl.empresa, cl.email, cl.telefone, cl.notion_url, k.tipo AS contrato_tipo, k.canais, e.nome AS consultor, ev.inicio, ev.fim
    FROM eventos ev JOIN clientes cl ON cl.id = ev.cliente_id JOIN contratos k ON k.id = ev.contrato_id JOIN especialistas e ON e.id = ev.especialista_id WHERE ev.id = ${p.evento_id}`;
  const corpo = { origem: "place2u-agenda", evento: "plano.aprovado", plano_id: p.id, reuniao: { id: p.evento_id, inicio: ctx?.inicio, fim: ctx?.fim, consultor: ctx?.consultor }, cliente: { id: ctx?.cliente_id, nome: ctx?.cliente_nome, empresa: ctx?.empresa, email: ctx?.email, telefone: ctx?.telefone, notion_url: ctx?.notion_url, contrato_tipo: ctx?.contrato_tipo, canais: ctx?.canais },
    resumo: p.resumo, decisoes: p.decisoes, licao_de_casa: p.licao_de_casa, proximos_passos: p.proximos_passos, onde_paramos: p.onde_paramos, pontos_positivos: p.pontos_positivos, pontos_atencao: p.pontos_atencao, temas_abordados: p.temas_abordados, temas_proxima: p.temas_proxima, termometro: p.termometro, aprovado_em: new Date().toISOString() };
  const r = await fetch(env.RAD_WEBHOOK_URL, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(corpo) });
  if (!r.ok) throw new Error(`RAD respondeu ${r.status}`);
}

// ── copiloto ao vivo: a cada poucos minutos a tela manda a transcrição parcial e recebe o termômetro + o que falar agora
export interface LeituraAoVivo extends Termometro { sugestao: string; proximo_passo: string; cumprindo_objetivo: boolean; falta: string[]; /** quem leu: a IA ou a heurística por palavras-chave */ origem?: "ia" | "heuristica" }
const SYSTEM_VIVO = `Você é o "personal trainer" que acompanha AO VIVO uma reunião entre um consultor da Place2u (consultoria e assessoria de marketplaces) e um cliente. Recebe o guia da reunião (onde paramos, lição de casa a cobrar, temas sugeridos) e a transcrição parcial (feita pelo navegador, pode ter erros) e devolve SOMENTE JSON:
{"nota": 0-100, "leitura": "vendendo"|"neutro"|"perdendo", "sinais": ["..."], "riscos": ["..."], "objecoes": ["..."], "sugestao": "1 frase: o que o consultor deve falar/fazer AGORA (cobrar lição de casa pendente, puxar um tema sugerido, tratar uma objeção)", "proximo_passo": "1 frase: como fechar a reunião com compromisso", "cumprindo_objetivo": true|false, "falta": ["o que do guia ainda não foi coberto"]}
Nota 0 = vai cancelar, 100 = renovaria hoje. Seja direto, português do Brasil, no máximo 4 itens por lista, sem markdown.`;
// fechamento: o mesmo JSON, mas a nota é a chance de fechar e o objetivo é sair com o "sim" (ou com data de retorno)
const SYSTEM_FECHAMENTO = `Você é o coach que acompanha AO VIVO uma reunião de FECHAMENTO entre um closer da Place2u (assessoria e consultoria de marketplaces: Mercado Livre, Shopee, Amazon, TikTok Shop) e um lead. A Place2u vende pela Jornada de Entregáveis (mês 1 Setup, mês 2 Calibragem), opera com o método P.L.A.C.E. e faz a ronda diária R.A.D.A.R. Não invente preço, prazo ou garantia de resultado. Recebe o roteiro do fechamento e a transcrição parcial (feita pelo navegador, pode ter erros) e devolve SOMENTE JSON:
{"nota": 0-100, "leitura": "vendendo"|"neutro"|"perdendo", "sinais": ["sinais de compra"], "riscos": ["..."], "objecoes": ["objeção em 2-4 palavras"], "sugestao": "1 frase: o que o closer fala AGORA (pergunta do roteiro que falta, resposta à objeção ou pedido do sim)", "proximo_passo": "1 frase: como sair com compromisso (contrato hoje, data de início ou retorno marcado)", "cumprindo_objetivo": true|false, "falta": ["itens do roteiro ainda não cobertos"]}
Nota 0 = não fecha, 100 = assina hoje. Seja direto, português do Brasil, no máximo 4 itens por lista, sem markdown.`;
export async function lerAoVivo(eventoId: string, texto: string): Promise<LeituraAoVivo> {
  const [ev] = await sql<Row[]>`SELECT ev.titulo, ev.tipo AS evento_tipo, ev.leitura_ao_vivo, cl.empresa, cl.nome AS cliente_nome, k.tipo, k.entregaveis_padrao FROM eventos ev LEFT JOIN clientes cl ON cl.id = ev.cliente_id LEFT JOIN contratos k ON k.id = ev.contrato_id WHERE ev.id = ${eventoId}`;
  const ia = await chaveIA();
  if (ev?.evento_tipo === "fechamento") {
    const roteiro = CRM.ROTEIRO_FECHAMENTO.map((e) => `- ${e.titulo} (pergunta: ${e.pergunta})`).join("\n");
    const leitura: LeituraAoVivo = ia ? { ...(await lerComIA(await comDNA(adaptar(SYSTEM_FECHAMENTO), "ao_vivo"), `Reunião: ${String(ev.titulo).replace(/^\[Place2u\]\s*/, "")}\n\nRoteiro do fechamento:\n${roteiro}`, texto, ia.chave)), origem: "ia" } : { ...CRM.lerFechamentoHeuristico(texto), origem: "heuristica" };
    await sql`UPDATE eventos SET leitura_ao_vivo = ${sql.json(leitura as never)}, leitura_em = now() WHERE id = ${eventoId}`;
    return leitura;
  }
  const g = await guiaDaReuniao(eventoId);
  const leitura: LeituraAoVivo = ia ? { ...(await lerComIA(await comDNA(adaptar(SYSTEM_VIVO), "ao_vivo"), `Cliente: ${ev?.empresa || ev?.cliente_nome || "?"} (${ev?.tipo ?? "reunião"})\nEntregáveis do contrato: ${JSON.stringify(ev?.entregaveis_padrao ?? [])}\n\nGuia da reunião:\n${guiaEmTexto(g)}`, texto, ia.chave)), origem: "ia" } : { ...T.lerAoVivoHeuristico(texto, { temas: g.temas_sugeridos.map((t) => ({ id: t.id, titulo: t.tema!.titulo })), licoes: g.tarefas.filter((t) => t.responsavel === "cliente" && t.status === "aberta").map((t) => t.titulo), nivel: g.cliente?.nivel, canais: g.cliente?.canais ?? [] }), origem: "heuristica" };
  // fica no evento: o gestor vê no Início em tempo real e o Merovíngio avisa quando esfria
  await sql`UPDATE eventos SET leitura_ao_vivo = ${sql.json(leitura as never)}, leitura_em = now() WHERE id = ${eventoId}`;
  const antes = (ev?.leitura_ao_vivo as Partial<Termometro> | null)?.leitura;
  if (leitura.leitura === "perdendo" && antes !== "perdendo") void avisar(`vivo-perdendo:${eventoId}:${new Date().toISOString().slice(0, 13)}`, `🚨 Agora: a reunião com ${ev?.empresa || ev?.cliente_nome || ev?.titulo} está esfriando (termômetro ${leitura.nota}/100). ${leitura.sugestao}`, { discord: true });
  return leitura;
}
async function lerComIA(system: string, contexto: string, texto: string, chave: string): Promise<Omit<LeituraAoVivo, "origem">> {
  const client = new Anthropic({ apiKey: chave });
  const r = await client.messages.create({
    model: MODELO, max_tokens: 1024, system,
    messages: [{ role: "user", content: `${contexto}\n\nTranscrição até agora (últimos minutos por último):\n${texto.slice(-12_000)}` }],
  });
  const t = r.content.filter((b) => b.type === "text").map((b) => (b as { text: string }).text).join("\n");
  const m = t.match(/\{[\s\S]*\}/);
  if (!m) throw new AppError(500, "A IA não devolveu uma leitura válida.");
  const j = JSON.parse(m[0]) as Partial<LeituraAoVivo>;
  const lista = (x: unknown) => (Array.isArray(x) ? x.map(String).filter(Boolean).slice(0, 6) : []);
  return { nota: Math.max(0, Math.min(100, Math.round(Number(j.nota ?? 50)))), leitura: j.leitura === "vendendo" || j.leitura === "perdendo" ? j.leitura : "neutro",
    sinais: lista(j.sinais), riscos: lista(j.riscos), objecoes: lista(j.objecoes), sugestao: String(j.sugestao ?? "").trim(), proximo_passo: String(j.proximo_passo ?? "").trim(), cumprindo_objetivo: j.cumprindo_objetivo !== false, falta: lista(j.falta) };
}
