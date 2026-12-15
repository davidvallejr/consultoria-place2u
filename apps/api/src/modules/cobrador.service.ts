/**
 * O cobrador: quando o cliente responde no WhatsApp e ainda tem pendência do onboarding, o sistema responde com o que falta e como fazer.
 * Guardas: só cliente sem primeiro encontro e com pendência; só com as automações em envio real e com o lembrete do onboarding ligado
 * (desligar o lembrete em Automações desliga também o cobrador); no máximo O.COBRADOR_POR_DIA respostas por conversa por dia; sem chave
 * de IA não responde (a mensagem segue na fila de atendimento, como sempre). Regras e texto em domain/onboarding.ts.
 */
import Anthropic from "@anthropic-ai/sdk";
import { liberacao as L, onboarding as O } from "@place2u/domain";
import { sql } from "../db.ts";
import { adaptar, urlBase } from "../plataforma/consultorias.service.ts";
import { automacoes, modoAutomacoes } from "./automacao.service.ts";
import { alvoDoCliente, chamarPessoa, pendencias } from "./onboarding.service.ts";
import { comDNA } from "./dna.service.ts";
import { chaveIA } from "./plano.service.ts";

const MODELO = process.env.ANTHROPIC_MODEL || "claude-sonnet-5-5";
export const AUTOR = "Cobrador";

/** devolve o texto a enviar, ou null quando não é caso dele. `resolveu` = ninguém da equipe precisa responder. */
export async function responderCobrador(clienteId: string, conversaId: string): Promise<{ texto: string; resolveu: boolean } | null> {
  if ((await modoAutomacoes()) !== "real" || !(await automacoes("onboarding.lembrete")).some((f) => f.ativo)) return null;
  const chave = await chaveIA(), a = chave && (await alvoDoCliente(clienteId));
  if (!a) return null;
  const { l, falta } = await pendencias(a);
  if (!l || !falta.length) return null;
  const msgs = await sql<{ direcao: string; conteudo: string; autor_nome: string | null; hoje: boolean }[]>`SELECT direcao, conteudo, autor_nome, criado_em > now() - interval '24 hours' AS hoje FROM mensagens WHERE conversa_id = ${conversaId} AND direcao <> 'nota' ORDER BY criado_em DESC LIMIT 10`;
  if (msgs.filter((m) => m.hoje && m.autor_nome === AUTOR).length >= O.COBRADOR_POR_DIA) return null;
  const conversa = msgs.reverse().map((m) => `${m.direcao === "entrada" ? "Cliente" : "Place2u"}: ${m.conteudo.slice(0, 800)}`).join("\n");
  const r = await new Anthropic({ apiKey: chave.chave }).messages.create({
    model: MODELO, max_tokens: 2000, output_config: { effort: "low" },
    system: await comDNA(adaptar(O.promptCobrador({ nome: String(a.cliente.nome).split(" ")[0]!, falta, link: `${urlBase()}/c/${a.cliente.token_publico}`, consultor: l.consultor?.split(" ")[0] ?? null, acessos: ((a.contrato?.canais ?? []) as string[]).map((c) => L.COMO_ACESSO[c]).filter((x): x is string => !!x) })), "cobrador"),
    messages: [{ role: "user", content: `As últimas mensagens desta conversa, da mais antiga para a mais nova. Responda à última do cliente.\n\n${conversa}` }],
  });
  // recusou ou cortou: não manda meia resposta, chama gente
  const lido = r.stop_reason === "end_turn" ? O.lerCobrador(r.content.filter((x) => x.type === "text").map((x) => (x as { text: string }).text).join("")) : { pessoa: "O assistente não conseguiu responder" };
  if ("resposta" in lido) return { texto: lido.resposta, resolveu: true };
  await chamarPessoa(a, `No WhatsApp: ${lido.pessoa}`);
  return { texto: "Entendi. Vou chamar alguém da equipe para falar com você por aqui.", resolveu: false };
}
