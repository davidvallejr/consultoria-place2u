/**
 * Motor de automações (mesmo desenho do Litoral Reservas: gatilho → espera → ação). Regras puras:
 * catálogo de eventos com variáveis, fluxos padrão, preenchimento do texto, janela de envio, tentativas e leitura das respostas.
 */
export type Destino = "cliente" | "consultor" | "participantes" | "gestor" | "discord";
export type Evento =
  | "reuniao.marcada" | "reuniao.remarcada" | "reuniao.cancelada"
  | "reuniao.lembrete"            // relativo ao início (deslocamento em horas: -24, -1)
  | "reuniao.sem_confirmacao"     // relativo ao início; só sai se o cliente ainda não confirmou
  | "reuniao.depois"              // relativo ao fim (+1 h): como foi, próximo passo
  | "escalacao.marcada" | "treinamento.marcado" | "gravacao.marcada"
  | "gravacao.pendente" | "tarefa.atrasada" | "cota.parada"
  | "contrato.pendente" | "contrato.assinado"; // assinatura eletrônica do contrato (portada do fork)

export const EVENTOS: Record<Evento, { nome: string; grupo: string; relativo?: "inicio" | "fim"; variaveis: string[] }> = {
  "reuniao.marcada": { nome: "Reunião marcada", grupo: "Reunião com cliente", variaveis: ["cliente", "empresa", "consultor", "data", "hora", "link_sala", "link_cliente", "titulo"] },
  "reuniao.remarcada": { nome: "Reunião remarcada", grupo: "Reunião com cliente", variaveis: ["cliente", "empresa", "consultor", "data", "hora", "link_sala", "link_cliente"] },
  "reuniao.cancelada": { nome: "Reunião cancelada", grupo: "Reunião com cliente", variaveis: ["cliente", "empresa", "consultor", "data", "hora", "link_cliente"] },
  "reuniao.lembrete": { nome: "Lembrete antes da reunião", grupo: "Reunião com cliente", relativo: "inicio", variaveis: ["cliente", "empresa", "consultor", "data", "hora", "link_sala", "link_cliente"] },
  "reuniao.sem_confirmacao": { nome: "Cliente ainda não confirmou", grupo: "Reunião com cliente", relativo: "inicio", variaveis: ["cliente", "empresa", "consultor", "data", "hora", "link_cliente"] },
  "reuniao.depois": { nome: "Depois da reunião", grupo: "Reunião com cliente", relativo: "fim", variaveis: ["cliente", "empresa", "consultor", "data", "link_cliente"] },
  "escalacao.marcada": { nome: "Escalação marcada", grupo: "Equipe", variaveis: ["consultor", "especialista", "empresa", "data", "hora", "link_sala", "titulo"] },
  "treinamento.marcado": { nome: "Treinamento marcado", grupo: "Equipe", variaveis: ["especialista", "participantes", "data", "hora", "link_sala", "titulo"] },
  "gravacao.marcada": { nome: "Gravação marcada", grupo: "Equipe", variaveis: ["consultor", "data", "hora", "link_sala", "titulo"] },
  "gravacao.pendente": { nome: "Gravação/transcrição pendente há 24 h", grupo: "Rotina", variaveis: ["consultor", "empresa", "data"] },
  "tarefa.atrasada": { nome: "Tarefas atrasadas (resumo 9h)", grupo: "Rotina", variaveis: ["consultor", "quantidade", "lista"] },
  "cota.parada": { nome: "Contrato sem reunião no mês (dia 20+)", grupo: "Rotina", variaveis: ["consultor", "empresa", "mes", "cota"] },
  "contrato.pendente": { nome: "Contrato aguardando assinatura", grupo: "Contrato", variaveis: ["cliente", "empresa", "consultor", "codigo", "link_contrato"] },
  "contrato.assinado": { nome: "Contrato assinado", grupo: "Contrato", variaveis: ["cliente", "empresa", "consultor", "codigo", "link_verificacao", "link_cliente"] },
};
export const DESTINOS: Record<Destino, string> = { cliente: "Cliente (WhatsApp)", consultor: "Quem conduz (WhatsApp)", participantes: "Participantes (WhatsApp)", gestor: "Gestores (WhatsApp)", discord: "Canal do Discord" };

export interface Automacao {
  id: string; nome: string; ativo: boolean; evento: Evento;
  /** eventos relativos: horas antes (-) ou depois (+) do início/fim */
  deslocamento_horas?: number;
  para: Destino;
  mensagem: string;
  /** mensagens não urgentes só saem entre 08:00 e 20:00 (São Paulo); fora disso esperam */
  respeita_janela?: boolean;
}

export function preencher(modelo: string, vars: Record<string, unknown>): string {
  return modelo.replace(/\{\{\s*([\w.]+)\s*\}\}/g, (_, k) => { const v = vars[k]; return v == null ? "" : String(v); }).replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
}
export const variaveisUsadas = (modelo: string) => [...new Set([...modelo.matchAll(/\{\{\s*([\w.]+)\s*\}\}/g)].map((m) => m[1]))];

export const JANELA = { inicio: "08:00", fim: "20:00" };
/** Empurra para dentro da janela de envio (hora de São Paulo, UTC-3 fixo). */
export function dentroDaJanela(quando: Date, janela = JANELA): Date {
  const sp = new Date(quando.getTime() - 3 * 3600_000);
  const hhmm = sp.toISOString().slice(11, 16);
  if (hhmm >= janela.inicio && hhmm < janela.fim) return quando;
  const dia = hhmm >= janela.fim ? new Date(sp.getTime() + 86400_000).toISOString().slice(0, 10) : sp.toISOString().slice(0, 10);
  return new Date(`${dia}T${janela.inicio}:00-03:00`);
}
/** Minutos até a próxima tentativa (1 → 2 min, 2 → 10, 3 → 30); null = desiste. */
export const proximaTentativa = (tentativas: number) => [2, 10, 30][tentativas - 1] ?? null;

/** Resposta do cliente/consultor no WhatsApp. */
export function interpretarResposta(texto: string): "confirmar" | "remarcar" | "cancelar" | null {
  const t = texto.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
  if (/^(sim|ok|confirmo|confirmado|confirmar|pode ser|fechado|combinado|1|👍)\b/.test(t) || /\bconfirm/.test(t)) return "confirmar";
  if (/remarc|outro hor|mudar|adiar|trocar/.test(t) || t === "2") return "remarcar";
  if (/cancel|nao vou|não vou|desmarc/.test(t) || t === "3") return "cancelar";
  return null;
}

export const AUTOMACOES_PADRAO: Automacao[] = [
  { id: "marcada_cliente", nome: "Confirmação da reunião para o cliente", ativo: true, evento: "reuniao.marcada", para: "cliente",
    mensagem: "Olá, {{cliente}}! 👋 Sua reunião com {{consultor}} ficou marcada para {{data}} às {{hora}}.\nEntrar: {{link_sala}}\n\nResponda *SIM* para confirmar, *REMARCAR* para escolher outro horário ou veja tudo em {{link_cliente}}." },
  { id: "marcada_consultor", nome: "Aviso de reunião marcada para quem conduz", ativo: true, evento: "reuniao.marcada", para: "consultor",
    mensagem: "📅 Reunião marcada: {{empresa}} em {{data}} às {{hora}}.\n{{link_sala}}" },
  { id: "marcada_discord", nome: "Reunião marcada no Discord", ativo: true, evento: "reuniao.marcada", para: "discord", mensagem: "📅 Reunião marcada: {{empresa}} × {{consultor}} — {{data}} {{hora}}\n{{link_sala}}" },
  { id: "remarcada_cliente", nome: "Reunião remarcada (cliente)", ativo: true, evento: "reuniao.remarcada", para: "cliente", mensagem: "{{cliente}}, sua reunião com {{consultor}} mudou para {{data}} às {{hora}}. Entrar: {{link_sala}}\nResponda *SIM* para confirmar." },
  { id: "remarcada_consultor", nome: "Reunião remarcada (quem conduz)", ativo: true, evento: "reuniao.remarcada", para: "consultor", mensagem: "🔁 Reunião com {{empresa}} remarcada para {{data}} às {{hora}}." },
  { id: "cancelada_cliente", nome: "Reunião cancelada (cliente)", ativo: true, evento: "reuniao.cancelada", para: "cliente", mensagem: "{{cliente}}, a reunião de {{data}} às {{hora}} com {{consultor}} foi cancelada. Para marcar outra: {{link_cliente}}" },
  { id: "cancelada_consultor", nome: "Reunião cancelada (quem conduz)", ativo: true, evento: "reuniao.cancelada", para: "consultor", mensagem: "❌ Reunião com {{empresa}} de {{data}} {{hora}} foi cancelada." },
  { id: "lembrete_24h_cliente", nome: "Lembrete 24 h antes (cliente)", ativo: true, evento: "reuniao.lembrete", deslocamento_horas: -24, para: "cliente", respeita_janela: true,
    mensagem: "Lembrete: amanhã, {{data}} às {{hora}}, você tem reunião com {{consultor}}. 😉\nEntrar: {{link_sala}}\nPrecisa mudar? {{link_cliente}}" },
  { id: "lembrete_1h_cliente", nome: "Lembrete 1 h antes (cliente)", ativo: true, evento: "reuniao.lembrete", deslocamento_horas: -1, para: "cliente", mensagem: "⏰ Em 1 hora: reunião com {{consultor}} às {{hora}}. Entrar: {{link_sala}}" },
  { id: "lembrete_1h_consultor", nome: "Lembrete 1 h antes (quem conduz)", ativo: true, evento: "reuniao.lembrete", deslocamento_horas: -1, para: "consultor", mensagem: "⏰ Em 1 hora: {{empresa}} às {{hora}}. {{link_sala}}" },
  { id: "lembrete_24h_discord", nome: "Lembrete 24 h antes (Discord)", ativo: true, evento: "reuniao.lembrete", deslocamento_horas: -24, para: "discord", mensagem: "⏰ Amanhã {{hora}}: {{empresa}} × {{consultor}}" },
  { id: "sem_confirmacao_cliente", nome: "Cliente não confirmou (48 h antes)", ativo: true, evento: "reuniao.sem_confirmacao", deslocamento_horas: -48, para: "cliente", respeita_janela: true,
    mensagem: "{{cliente}}, ainda não vi sua confirmação para a reunião de {{data}} às {{hora}} com {{consultor}}. Responda *SIM* para confirmar ou *REMARCAR* para trocar o horário." },
  { id: "sem_confirmacao_consultor", nome: "Cliente não confirmou (aviso a quem conduz, 24 h antes)", ativo: true, evento: "reuniao.sem_confirmacao", deslocamento_horas: -24, para: "consultor", respeita_janela: true,
    mensagem: "⚠️ {{empresa}} ainda não confirmou a reunião de {{data}} {{hora}}. Vale um toque." },
  { id: "depois_cliente", nome: "Depois da reunião (cliente)", ativo: false, evento: "reuniao.depois", deslocamento_horas: 1, para: "cliente", respeita_janela: true,
    mensagem: "{{cliente}}, obrigado pela reunião de hoje! O plano de ação e as próximas tarefas ficam em {{link_cliente}}. Qualquer dúvida, é só responder aqui." },
  { id: "escalacao_especialista", nome: "Escalação marcada (especialista e consultor)", ativo: true, evento: "escalacao.marcada", para: "participantes", mensagem: "🆘 Escalação marcada: {{titulo}} — {{data}} às {{hora}}. {{link_sala}}" },
  { id: "escalacao_discord", nome: "Escalação no Discord", ativo: true, evento: "escalacao.marcada", para: "discord", mensagem: "🆘 {{titulo}} — {{data}} {{hora}} ({{consultor}} com {{especialista}})" },
  { id: "treinamento_participantes", nome: "Treinamento marcado (participantes)", ativo: true, evento: "treinamento.marcado", para: "participantes", mensagem: "🎓 Treinamento com {{especialista}}: {{titulo}} — {{data}} às {{hora}}. {{link_sala}}" },
  { id: "gravacao_consultor", nome: "Gravação marcada (quem grava)", ativo: true, evento: "gravacao.marcada", para: "consultor", mensagem: "🎬 Gravação marcada pelo Marketing: {{titulo}} — {{data}} às {{hora}}." },
  { id: "gravacao_pendente", nome: "Gravação pendente (quem conduz)", ativo: true, evento: "gravacao.pendente", para: "consultor", mensagem: "🎙️ Sem gravação/transcrição da reunião com {{empresa}} ({{data}}). Suba o arquivo ou cole a transcrição no painel." },
  { id: "tarefa_atrasada", nome: "Tarefas atrasadas (quem conduz, 9h)", ativo: true, evento: "tarefa.atrasada", para: "consultor", mensagem: "⚠️ {{consultor}}: {{quantidade}} tarefa(s) atrasada(s) — {{lista}}" },
  { id: "tarefa_atrasada_discord", nome: "Tarefas atrasadas (Discord)", ativo: true, evento: "tarefa.atrasada", para: "discord", mensagem: "⚠️ {{consultor}}: {{quantidade}} tarefa(s) atrasada(s) — {{lista}}" },
  { id: "cota_parada", nome: "Contrato sem reunião no mês", ativo: true, evento: "cota.parada", para: "consultor", mensagem: "📉 {{empresa}} ainda não marcou reunião em {{mes}} ({{cota}}/mês). Mande o link do cliente." },
  { id: "contrato_pendente_cliente", nome: "Link do contrato para assinar", ativo: true, evento: "contrato.pendente", para: "cliente",
    mensagem: "Olá, {{cliente}}! Seu contrato de {{empresa}} com a Place2u ({{codigo}}) está pronto para assinatura: {{link_contrato}}\n\nAbra, leia e assine com o código que chega aqui no WhatsApp — ou responda *ACEITO* por aqui mesmo." },
  { id: "contrato_assinado_cliente", nome: "Contrato assinado (cliente)", ativo: true, evento: "contrato.assinado", para: "cliente",
    mensagem: "✅ Contrato {{codigo}} assinado, {{cliente}}! Guarde o código de verificação: {{link_verificacao}}\nSeu link para marcar reuniões e acompanhar o plano: {{link_cliente}}" },
  { id: "contrato_assinado_consultor", nome: "Contrato assinado (consultor)", ativo: true, evento: "contrato.assinado", para: "consultor", mensagem: "✍️ {{empresa}} assinou o contrato {{codigo}}. Já está ativo na sua carteira." },
  { id: "cota_parada_discord", nome: "Contrato sem reunião no mês (Discord)", ativo: true, evento: "cota.parada", para: "discord", mensagem: "📉 {{empresa}} sem reunião em {{mes}} ({{cota}}/mês, {{consultor}})." },
];
