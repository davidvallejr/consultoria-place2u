/**
 * Conversas do WhatsApp (caixa de Mensagens, como no Litoral): uma conversa por telefone, ligada ao cliente ou à pessoa da
 * equipe pelo número de cadastro (últimos 8 dígitos). Toda mensagem que entra ou sai fica registrada.
 * Resposta automática do cliente: SIM confirma a próxima reunião, REMARCAR manda o link, CANCELAR cancela (se faltam 24 h+).
 */
import { interpretarResposta } from "@place2u/domain";
import { sql } from "../db.ts";
import { env } from "../env.ts";
import { urlBase } from "../plataforma/consultorias.service.ts";
import { cancelarEventoHub } from "./google.service.ts";

type Row = Record<string, any>;
const final8 = (f: string) => f.replace(/\D/g, "").slice(-8);
const fmt = (iso: string | Date) => new Date(iso).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", weekday: "short", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

export async function conversaDoContato(telefone: string, nomeSugerido?: string | null): Promise<Row> {
  const [c] = await sql<Row[]>`SELECT * FROM conversas WHERE telefone = ${telefone}`;
  if (c) return c;
  const fim = final8(telefone);
  const [cli] = fim.length === 8 ? await sql<Row[]>`SELECT id, nome, empresa FROM clientes WHERE right(regexp_replace(coalesce(telefone,''), '\\D', '', 'g'), 8) = ${fim} LIMIT 1` : [];
  const [esp] = fim.length === 8 ? await sql<Row[]>`SELECT id, nome FROM especialistas WHERE right(regexp_replace(coalesce(telefone,''), '\\D', '', 'g'), 8) = ${fim} LIMIT 1` : [];
  const nome = cli ? `${cli.nome}${cli.empresa ? ` · ${cli.empresa}` : ""}` : esp ? `${esp.nome} (equipe)` : nomeSugerido || `+${telefone}`;
  const [novo] = await sql<Row[]>`INSERT INTO conversas (telefone, nome, cliente_id, especialista_id) VALUES (${telefone}, ${nome}, ${cli?.id ?? null}, ${esp?.id ?? null}) ON CONFLICT (telefone) DO UPDATE SET nome = conversas.nome RETURNING *`;
  return novo;
}

export async function registrarMensagem(conversaId: string, m: { direcao: "entrada" | "saida" | "nota"; conteudo: string; status?: string; autor_nome?: string | null; wa_id?: string | null }) {
  const [r] = await sql<Row[]>`INSERT INTO mensagens (conversa_id, direcao, conteudo, status, autor_nome, wa_id) VALUES (${conversaId}, ${m.direcao}, ${m.conteudo}, ${m.status ?? "registrada"}, ${m.autor_nome ?? null}, ${m.wa_id ?? null}) ON CONFLICT DO NOTHING RETURNING id`;
  if (!r) return null;
  await sql`UPDATE conversas SET ultima_mensagem = ${m.conteudo.slice(0, 200)}, ultima_em = now(), nao_lidas = nao_lidas + ${m.direcao === "entrada" ? 1 : 0} WHERE id = ${conversaId}`;
  return r.id as string;
}

/** Mensagem recebida no número da Place2u → conversa + resposta automática quando faz sentido. Devolve o texto a responder (ou null). */
export async function aoReceber(telefone: string, texto: string, pushName: string | null, waId: string | null): Promise<string | null> {
  const cv = await conversaDoContato(telefone, pushName);
  const mid = await registrarMensagem(cv.id, { direcao: "entrada", conteudo: texto, wa_id: waId });
  if (!mid) return null; // repetido
  if (cv.cliente_id) { // fila de atendimento: dono e prazo
    const { aoMensagemCliente } = await import("./atendimento.service.ts");
    await aoMensagemCliente({ origem: "conversa", chat: cv.id, cliente_id: cv.cliente_id, texto }).catch((e) => console.error("[atendimento]", (e as Error).message));
  }
  // gestor/jurídico respondendo uma aprovação do PlacePay ("SIM 4821", "OK 4821")
  if (!cv.cliente_id) {
    const { respostaDeAprovador } = await import("./cobrancas.service.ts");
    const r = await respostaDeAprovador(telefone, texto).catch((e) => { console.error("[aprovação]", (e as Error).message); return null; });
    const { respostaDoJuridico } = await import("./contrato-fluxo.service.ts");
    const rj = r ? null : await respostaDoJuridico(telefone, texto).catch((e) => { console.error("[jurídico]", (e as Error).message); return null; });
    if (rj) { await registrarMensagem(cv.id, { direcao: "saida", conteudo: rj, status: "enviada", autor_nome: "Resposta automática" }); return rj; }
    if (r) { await registrarMensagem(cv.id, { direcao: "saida", conteudo: r, status: "enviada", autor_nome: "Resposta automática" }); return r; }
  }
  if (!cv.cliente_id) return null; // equipe ou desconhecido: só entra na caixa, humano responde
  // "ACEITO" / "ASSINAR CT-XXXX" do número cadastrado assina o contrato pendente (como no fork)
  const { aceitePeloWhatsApp } = await import("./contrato.service.ts");
  const assinatura = await aceitePeloWhatsApp(telefone, texto, waId).catch((e) => { console.error("[contrato aceite]", (e as Error).message); return null; });
  if (assinatura) { await registrarMensagem(cv.id, { direcao: "saida", conteudo: assinatura, status: "enviada", autor_nome: "Resposta automática" }); return assinatura; }
  const acao = interpretarResposta(texto);
  if (!acao) { // ainda no onboarding: o cobrador responde com o que falta; se não for com ele, chama uma pessoa
    const { responderCobrador, AUTOR } = await import("./cobrador.service.ts");
    const r = await responderCobrador(cv.cliente_id, cv.id).catch((e) => { console.error("[cobrador]", (e as Error).message); return null; });
    if (!r) return null;
    await registrarMensagem(cv.id, { direcao: "saida", conteudo: r.texto, status: "enviada", autor_nome: AUTOR });
    if (r.resolveu) await (await import("./atendimento.service.ts")).aoRespostaEquipe(cv.id, AUTOR).catch(() => undefined);
    return r.texto;
  }
  const [prox] = await sql<Row[]>`SELECT ev.*, e.nome AS consultor FROM eventos ev JOIN especialistas e ON e.id = ev.especialista_id WHERE ev.cliente_id = ${cv.cliente_id} AND ev.status = 'marcado' AND ev.inicio > now() ORDER BY ev.inicio LIMIT 1`;
  const [cli] = await sql<Row[]>`SELECT token_publico FROM clientes WHERE id = ${cv.cliente_id}`;
  const link = `${urlBase()}/c/${cli?.token_publico}`;
  let resposta: string;
  if (!prox) resposta = `Não encontrei reunião marcada para você. Para marcar uma: ${link}`;
  else if (acao === "confirmar") {
    await sql`UPDATE eventos SET confirmacao = 'confirmado', atualizado_em = now() WHERE id = ${prox.id}`;
    resposta = `✅ Confirmado! Reunião com ${prox.consultor} em ${fmt(prox.inicio)}. Até lá!`;
  } else if (acao === "remarcar") resposta = `Sem problema. Escolha outro horário com ${prox.consultor} por aqui: ${link}`;
  else {
    if (new Date(prox.inicio).getTime() - Date.now() < 24 * 3600_000) resposta = `A reunião de ${fmt(prox.inicio)} começa em menos de 24 h, então não consigo cancelar por aqui — ${prox.consultor} vai falar com você.`;
    else {
      if (prox.google_event_id) await cancelarEventoHub(prox.google_event_id).catch(() => undefined);
      await sql`UPDATE eventos SET status = 'cancelado', atualizado_em = now() WHERE id = ${prox.id}`;
      const { emitir } = await import("./automacao.service.ts");
      void emitir("reuniao.cancelada", prox.id);
      resposta = `Reunião de ${fmt(prox.inicio)} cancelada. Quando quiser marcar outra: ${link}`;
    }
  }
  await registrarMensagem(cv.id, { direcao: "saida", conteudo: resposta, status: "enviada", autor_nome: "Resposta automática" });
  return resposta;
}
