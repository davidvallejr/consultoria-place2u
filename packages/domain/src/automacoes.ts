/**
 * Motor de automações (mesmo desenho do Litoral Reservas: gatilho → espera → ação). Regras puras:
 * catálogo de eventos com variáveis, fluxos padrão, preenchimento do texto, janela de envio, tentativas e leitura das respostas.
 */
export type Destino = "cliente" | "cliente_email" | "consultor" | "participantes" | "gestor" | "discord";
/** canal pelo destino: Discord, e-mail do cliente ou WhatsApp */
export const canalDe = (para: Destino) => (para === "discord" ? "discord" : para === "cliente_email" ? "email" : "whatsapp") as "discord" | "email" | "whatsapp";
export type Evento =
  | "reuniao.marcada" | "reuniao.remarcada" | "reuniao.cancelada"
  | "reuniao.lembrete"            // relativo ao início (deslocamento em horas: -24, -1)
  | "reuniao.sem_confirmacao"     // relativo ao início; só sai se o cliente ainda não confirmou
  | "reuniao.depois"              // relativo ao fim (+1 h): como foi, próximo passo
  | "escalacao.marcada" | "treinamento.marcado" | "gravacao.marcada"
  | "gravacao.pendente" | "tarefa.atrasada" | "cota.parada"
  | "contrato.pendente" | "contrato.assinado" // assinatura eletrônica do contrato (portada do fork)
  | "licao.enviada" | "licao.lembrete" | "licao.antes_reuniao" | "plano.tarefa_nova" // deveres de casa do plano no WhatsApp do cliente
  | "implantacao.cobrar_cliente" | "implantacao.atrasada"
  | "cliente.sinal" // PR-07/PR-11/C2: risco, saída ou pausa detectados na mensagem
  | "cliente.aguardando" | "cliente.aguardando_decisor" // PR-09: pendência do cliente parada (3 e 5 dias úteis; 7 = decisor)
  | "contrato.renovacao" // PR-11: D-30 do fim do contrato
  | "contrato.retomado" // PR-08: pausa programada chegou na data de retorno
  | "acesso.senha_no_grupo" // PR-10: cliente mandou senha na conversa (aviso só para quem conduz, sem repetir a senha) // PR-01: pré-requisitos em D2/D4 e D7 sem a primeira entrega
  | "onboarding.convite" | "onboarding.boas_vindas" | "onboarding.lembrete" | "onboarding.liberado" // a entrada do cliente sem ninguém no caminho: link, lembrete do que falta e agenda aberta
  | "video.incompleto"; // vídeo aberto e não assistido até o fim (ou "concluí" sem ter visto 85%)

/** a entrada do cliente: sai pelo WhatsApp mesmo com o módulo Mensagens desligado (pedido do David, 15/12/2026) */
export const EVENTOS_DA_ENTRADA: Evento[] = ["onboarding.convite", "onboarding.boas_vindas", "onboarding.lembrete", "onboarding.liberado"];
export const EVENTOS: Record<Evento, { nome: string; grupo: string; relativo?: "inicio" | "fim"; variaveis: string[] }> = {
  "onboarding.convite": { nome: "Venda ganha: apresentação da Place2u, pedindo para mandar o link", grupo: "Onboarding", variaveis: ["cliente", "empresa"] },
  "onboarding.boas_vindas": { nome: "Cliente respondeu: o link do onboarding", grupo: "Onboarding", variaveis: ["cliente", "empresa", "link_cliente"] },
  "onboarding.lembrete": { nome: "Onboarding parado: lembrete do que falta (1, 2 e 4 dias)", grupo: "Onboarding", variaveis: ["cliente", "empresa", "lista", "link_cliente"] },
  "onboarding.liberado": { nome: "Conta pronta: a agenda abriu", grupo: "Onboarding", variaveis: ["cliente", "empresa", "consultor", "resumo", "link_cliente"] },
  "reuniao.marcada": { nome: "Reunião marcada", grupo: "Reunião com cliente", variaveis: ["cliente", "empresa", "consultor", "data", "hora", "link_sala", "link_cliente", "titulo"] },
  "reuniao.remarcada": { nome: "Reunião remarcada", grupo: "Reunião com cliente", variaveis: ["cliente", "empresa", "consultor", "data", "hora", "link_sala", "link_cliente"] },
  "reuniao.cancelada": { nome: "Reunião cancelada", grupo: "Reunião com cliente", variaveis: ["cliente", "empresa", "consultor", "data", "hora", "link_cliente"] },
  "reuniao.lembrete": { nome: "Lembrete antes da reunião", grupo: "Reunião com cliente", relativo: "inicio", variaveis: ["cliente", "empresa", "consultor", "data", "hora", "link_sala", "link_cliente"] },
  "reuniao.sem_confirmacao": { nome: "Cliente ainda não confirmou", grupo: "Reunião com cliente", relativo: "inicio", variaveis: ["cliente", "empresa", "consultor", "data", "hora", "link_cliente"] },
  "reuniao.depois": { nome: "Depois da reunião", grupo: "Reunião com cliente", relativo: "fim", variaveis: ["cliente", "empresa", "consultor", "data", "link_cliente"] },
  "escalacao.marcada": { nome: "Escalação marcada", grupo: "Equipe", variaveis: ["consultor", "especialista", "empresa", "data", "hora", "link_sala", "titulo"] },
  "treinamento.marcado": { nome: "Treinamento marcado", grupo: "Equipe", variaveis: ["especialista", "participantes", "data", "hora", "link_sala", "titulo"] },
  "gravacao.marcada": { nome: "Gravação pedida pelo Marketing", grupo: "Equipe", variaveis: ["consultor", "data", "hora", "link_sala", "titulo"] },
  "gravacao.pendente": { nome: "Gravação/transcrição pendente há 24 h", grupo: "Rotina", variaveis: ["consultor", "empresa", "data"] },
  "tarefa.atrasada": { nome: "Tarefas atrasadas (resumo 9h)", grupo: "Rotina", variaveis: ["consultor", "quantidade", "lista"] },
  "cota.parada": { nome: "Contrato sem reunião no mês (dia 20+)", grupo: "Rotina", variaveis: ["consultor", "empresa", "mes", "cota", "cliente", "link_cliente"] },
  "contrato.pendente": { nome: "Contrato aguardando assinatura", grupo: "Contrato", variaveis: ["cliente", "empresa", "consultor", "codigo", "link_contrato"] },
  "contrato.assinado": { nome: "Contrato assinado", grupo: "Contrato", variaveis: ["cliente", "empresa", "consultor", "codigo", "link_verificacao", "link_cliente"] },
  "licao.enviada": { nome: "Plano aprovado: deveres de casa enviados", grupo: "Plano do cliente", variaveis: ["cliente", "empresa", "consultor", "quantidade", "lista", "link_cliente"] },
  "plano.tarefa_nova": { nome: "Tarefa nova no plano (quem adicionou marcou avisar)", grupo: "Plano do cliente", variaveis: ["cliente", "empresa", "consultor", "quem", "quantidade", "lista", "link_cliente"] },
  "licao.lembrete": { nome: "Dever de casa vencendo ou atrasado (9h)", grupo: "Plano do cliente", variaveis: ["cliente", "empresa", "consultor", "quantidade", "lista", "link_cliente"] },
  "video.incompleto": { nome: "Vídeo não assistido até o fim", grupo: "Plano do cliente", variaveis: ["cliente", "empresa", "pessoa", "video", "percentual", "assistido", "duracao", "parou_em", "motivo", "link_cliente"] },
  "implantacao.cobrar_cliente": { nome: "Implantação: pré-requisitos faltando (D2 e D4)", grupo: "Implantação", variaveis: ["cliente", "empresa", "consultor", "dia", "lista", "link_cliente"] },
  "implantacao.atrasada": { nome: "Implantação: D7 vencido sem a primeira entrega", grupo: "Implantação", variaveis: ["consultor", "empresa", "dia", "lista"] },
  "cliente.sinal": { nome: "Sinal de risco, saída ou pausa na conversa", grupo: "Atendimento", variaveis: ["consultor", "empresa", "sinal", "trecho"] },
  "cliente.aguardando": { nome: "Pendência do cliente parada (3 e 5 dias úteis)", grupo: "Plano do cliente", variaveis: ["cliente", "empresa", "consultor", "dias", "lista", "link_cliente"] },
  "cliente.aguardando_decisor": { nome: "Pendência do cliente parada 7 dias úteis", grupo: "Plano do cliente", variaveis: ["empresa", "consultor", "dias", "lista", "decisor"] },
  "contrato.renovacao": { nome: "Renovação: 30 dias para o fim do contrato", grupo: "Contrato", variaveis: ["consultor", "empresa", "fim"] },
  "contrato.retomado": { nome: "Pausa terminou: contrato voltou a ativo", grupo: "Contrato", variaveis: ["consultor", "empresa", "data"] },
  "acesso.senha_no_grupo": { nome: "Cliente mandou senha na conversa", grupo: "Atendimento", variaveis: ["consultor", "empresa"] },
  "licao.antes_reuniao": { nome: "Antes da próxima reunião: concluir os deveres", grupo: "Plano do cliente", variaveis: ["cliente", "empresa", "consultor", "data", "hora", "quantidade", "lista", "link_cliente"] },
};
export const DESTINOS: Record<Destino, string> = { cliente: "Cliente (WhatsApp)", cliente_email: "Cliente (e-mail)", consultor: "Quem conduz (WhatsApp)", participantes: "Participantes (WhatsApp)", gestor: "Gestores (WhatsApp)", discord: "Canal do Discord" };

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
  { id: "cota_parada_cliente", nome: "Contrato sem reunião no mês (cliente)", ativo: true, evento: "cota.parada", para: "cliente", respeita_janela: true,
    mensagem: "{{cliente}}, você ainda não marcou encontro em {{mes}} e tem {{cota}} no seu plano. Escolha o horário com {{consultor}}: {{link_cliente}}" },
  { id: "onboarding_convite_cliente", nome: "Apresentação da Place2u pedindo para mandar o link (cliente)", ativo: true, evento: "onboarding.convite", para: "cliente", respeita_janela: true,
    mensagem: "Oi, {{cliente}}! Aqui é da Place2u 👋\n\nParabéns por começar a consultoria com a gente. Este é o nosso número oficial: é por aqui que vamos te acompanhar.\n\nPosso te mandar o link do seu onboarding? Nele você assiste a um vídeo curto de como a consultoria funciona e deixa tudo pronto para o primeiro encontro. É só responder SIM." },
  { id: "onboarding_boas_vindas_cliente", nome: "O link do onboarding, depois que o cliente respondeu (cliente)", ativo: true, evento: "onboarding.boas_vindas", para: "cliente",
    mensagem: "Combinado, {{cliente}}! 🎉 Aqui está o seu onboarding: {{link_cliente}}\n\nComece pelo vídeo de 2 minutos que explica como a consultoria funciona. Depois são poucos passos, e cada um fica salvo." },
  { id: "onboarding_lembrete_cliente", nome: "Lembrete do que falta no onboarding (cliente)", ativo: true, evento: "onboarding.lembrete", para: "cliente", respeita_janela: true,
    mensagem: "{{cliente}}, falta pouco para o seu primeiro encontro. Ainda está pendente:\n{{lista}}\n\nLeva poucos minutos: {{link_cliente}}" },
  { id: "onboarding_liberado_cliente", nome: "A agenda abriu (cliente)", ativo: true, evento: "onboarding.liberado", para: "cliente", respeita_janela: true,
    mensagem: "{{cliente}}, tudo pronto ✅ A agenda de {{consultor}} abriu para você. Escolha o horário do primeiro encontro: {{link_cliente}}" },
  { id: "onboarding_liberado_consultor", nome: "Cliente pronto, com o resumo (quem conduz)", ativo: true, evento: "onboarding.liberado", para: "consultor",
    mensagem: "🔓 {{empresa}} terminou o onboarding e já pode marcar o primeiro encontro.\n\n{{resumo}}" },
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
  { id: "gravacao_consultor", nome: "Gravação pedida (quem grava)", ativo: true, evento: "gravacao.marcada", para: "consultor", mensagem: "🎬 O Marketing pediu uma gravação com você: {{titulo}} — {{data}} às {{hora}}. Ela só entra na sua agenda quando você aceitar no painel (Início › Pedidos de gravação)." },
  { id: "gravacao_pendente", nome: "Gravação pendente (quem conduz)", ativo: true, evento: "gravacao.pendente", para: "consultor", mensagem: "🎙️ Sem gravação/transcrição da reunião com {{empresa}} ({{data}}). Suba o arquivo ou cole a transcrição no painel." },
  { id: "tarefa_atrasada", nome: "Tarefas atrasadas (quem conduz, 9h)", ativo: true, evento: "tarefa.atrasada", para: "consultor", mensagem: "⚠️ {{consultor}}: {{quantidade}} tarefa(s) atrasada(s) — {{lista}}" },
  { id: "tarefa_atrasada_discord", nome: "Tarefas atrasadas (Discord)", ativo: true, evento: "tarefa.atrasada", para: "discord", mensagem: "⚠️ {{consultor}}: {{quantidade}} tarefa(s) atrasada(s) — {{lista}}" },
  { id: "cota_parada", nome: "Contrato sem reunião no mês", ativo: true, evento: "cota.parada", para: "consultor", mensagem: "📉 {{empresa}} ainda não marcou reunião em {{mes}} ({{cota}}/mês). Mande o link do cliente." },
  { id: "contrato_pendente_cliente", nome: "Link do contrato para assinar", ativo: true, evento: "contrato.pendente", para: "cliente",
    mensagem: "Olá, {{cliente}}! Seu contrato de {{empresa}} com a Place2u ({{codigo}}) está pronto para assinatura: {{link_contrato}}\n\nAbra, leia e assine com o código que chega aqui no WhatsApp — ou responda *ACEITO* por aqui mesmo." },
  { id: "contrato_assinado_cliente", nome: "Contrato assinado (cliente)", ativo: true, evento: "contrato.assinado", para: "cliente",
    mensagem: "✅ Contrato {{codigo}} assinado, {{cliente}}! Guarde o código de verificação: {{link_verificacao}}\nSeu link para marcar reuniões e acompanhar o plano: {{link_cliente}}" },
  { id: "contrato_assinado_consultor", nome: "Contrato assinado (consultor)", ativo: true, evento: "contrato.assinado", para: "consultor", mensagem: "✍️ {{empresa}} assinou o contrato {{codigo}}. Já está ativo na sua carteira." },
  { id: "licao_enviada_cliente", nome: "Tarefas do plano (cliente)", ativo: true, evento: "licao.enviada", para: "cliente", respeita_janela: true,
    mensagem: "{{cliente}}, aqui estão as suas tarefas depois da reunião com {{consultor}} 📋\n\nSão {{quantidade}}:\n{{lista}}\n\nCada uma desenvolve uma competência de quem comanda o próprio e-commerce e tem o passo a passo no painel. Marque o que for concluindo. Na próxima reunião vemos juntos o que você já faz sem ajuda.\nSua evolução: {{link_cliente}}" },
  { id: "plano_tarefa_nova_cliente", nome: "Tarefa nova no plano (cliente)", ativo: true, evento: "plano.tarefa_nova", para: "cliente", respeita_janela: true,
    mensagem: "{{cliente}}, uma tarefa nova foi adicionada ao seu plano por {{quem}} 📌\n\n{{lista}}\n\nO passo a passo está no seu painel: {{link_cliente}}" },
  { id: "licao_lembrete_cliente", nome: "Tarefa vencendo ou atrasada (cliente)", ativo: true, evento: "licao.lembrete", para: "cliente", respeita_janela: true,
    mensagem: "Bom dia, {{cliente}}! ⏳ Tarefas vencendo ou atrasadas ({{quantidade}}):\n{{lista}}\n\nConcluir estas abre as próximas da sua trilha. Se algo travou, fale com {{consultor}}: a gente resolve junto." },
  { id: "licao_antes_reuniao_cliente", nome: "Antes da reunião: concluir as tarefas (cliente, 24 h antes)", ativo: true, evento: "licao.antes_reuniao", para: "cliente", respeita_janela: true,
    mensagem: "{{cliente}}, nossa reunião é {{data}} às {{hora}}. Antes dela, conclua as tarefas combinadas ({{quantidade}}):\n{{lista}}\n\nAssim usamos o encontro para o próximo passo do seu negócio. Sua evolução: {{link_cliente}}" },
  { id: "cota_parada_discord", nome: "Contrato sem reunião no mês (Discord)", ativo: true, evento: "cota.parada", para: "discord", mensagem: "📉 {{empresa}} sem reunião em {{mes}} ({{cota}}/mês, {{consultor}})." },
  // implantação D0–D7: a cobrança do cliente nasce DESLIGADA (o gestor liga em Automações); o aviso interno nasce ligado
  { id: "implantacao_cobrar_cliente", nome: "Implantação: pré-requisitos faltando (cliente, D2 e D4)", ativo: false, evento: "implantacao.cobrar_cliente", para: "cliente", respeita_janela: true,
    mensagem: "{{cliente}}, para começarmos a operar a sua conta ainda falta:\n{{lista}}\n\nPreencha aqui em 2 minutos: {{link_cliente}}\nQualquer dúvida, fale com {{consultor}}." },
  { id: "implantacao_atrasada_consultor", nome: "Implantação: D7 vencido (quem conduz)", ativo: true, evento: "implantacao.atrasada", para: "consultor", mensagem: "⏰ Implantação de {{empresa}} no {{dia}} sem a primeira entrega: {{lista}}." },
  { id: "implantacao_atrasada_gestor", nome: "Implantação: D7 vencido (gestores)", ativo: true, evento: "implantacao.atrasada", para: "gestor", mensagem: "⏰ {{empresa}} ({{consultor}}): implantação no {{dia}} sem a primeira entrega. Falta: {{lista}}." },
  { id: "sinal_consultor", nome: "Sinal de risco/saída/pausa (quem conduz)", ativo: true, evento: "cliente.sinal", para: "consultor", mensagem: "🚨 {{empresa}}: {{sinal}}. \"{{trecho}}\" Abra a Fila: o roteiro está lá. Ligue hoje." },
  { id: "sinal_gestor", nome: "Sinal de risco/saída/pausa (gestores)", ativo: true, evento: "cliente.sinal", para: "gestor", mensagem: "🚨 {{empresa}} ({{consultor}}): {{sinal}}. \"{{trecho}}\"" },
  { id: "aguardando_cliente", nome: "Pendência parada: lembrete ao cliente (3 e 5 dias úteis)", ativo: false, evento: "cliente.aguardando", para: "cliente", mensagem: "Oi, {{cliente}}! Para seguirmos, falta do seu lado: {{lista}}. Consegue ver isso hoje? Qualquer dúvida, me chame. {{link_cliente}}" },
  { id: "aguardando_decisor", nome: "Pendência parada 7 dias úteis: acionar o decisor (quem conduz)", ativo: true, evento: "cliente.aguardando_decisor", para: "consultor", mensagem: "⏳ {{empresa}}: {{dias}} dias úteis sem retorno em {{lista}}. Hora de falar com quem decide: {{decisor}}." },
  { id: "renovacao_consultor", nome: "Renovação D-30 (quem conduz)", ativo: false, evento: "contrato.renovacao", para: "consultor", mensagem: "📅 O contrato de {{empresa}} termina em {{fim}}. Gere o relatório do ciclo na ficha e marque a conversa de renovação." },
  { id: "renovacao_gestor", nome: "Renovação D-30 (gestores)", ativo: false, evento: "contrato.renovacao", para: "gestor", mensagem: "📅 {{empresa}} ({{consultor}}) termina em {{fim}}: renovação em andamento." },
  { id: "contrato_retomado_consultor", nome: "Pausa terminou (quem conduz)", ativo: true, evento: "contrato.retomado", para: "consultor", mensagem: "▶️ {{empresa}} voltou da pausa hoje ({{data}}). Marque a reunião de retomada e confira as cobranças no PlacePay." },
  { id: "senha_no_grupo_consultor", nome: "Senha mandada na conversa (quem conduz, em privado)", ativo: true, evento: "acesso.senha_no_grupo", para: "consultor",
    mensagem: "🔐 {{empresa}} mandou uma senha na conversa. Peça para apagar a mensagem e trocar a senha; se precisar do login, guarde no cofre da ficha (aba Acesso). No sistema ela já ficou mascarada." },
  // vídeo medido: nascem DESLIGADOS — o gestor liga canal por canal em Automações
  { id: "video_incompleto_cliente", nome: "Vídeo não assistido até o fim (WhatsApp do cliente)", ativo: false, evento: "video.incompleto", para: "cliente", respeita_janela: true, mensagem: "{{cliente}}, registramos que {{pessoa}} abriu o vídeo “{{video}}” e assistiu {{percentual}}% ({{assistido}} de {{duracao}}), parando em {{parou_em}}. {{motivo}}\nSem assistir até o fim não dá para absorver o conteúdo — e o acompanhamento fica registrado no seu painel. Para concluir é preciso assistir pelo menos 85%: {{link_cliente}}" },
  { id: "video_incompleto_email", nome: "Vídeo não assistido até o fim (e-mail do cliente)", ativo: false, evento: "video.incompleto", para: "cliente_email", respeita_janela: true, mensagem: "Olá, {{cliente}}.\n\nRegistramos que {{pessoa}} abriu o vídeo “{{video}}” e assistiu {{percentual}}% ({{assistido}} de {{duracao}}), parando em {{parou_em}}. {{motivo}}\n\nSem assistir até o fim não dá para absorver o conteúdo. Estamos registrando o acompanhamento no seu painel, e o vídeo só conta como concluído com pelo menos 85% assistido.\n\nContinue de onde parou: {{link_cliente}}\n\nEquipe Place2u" },
  { id: "video_incompleto_discord", nome: "Vídeo não assistido até o fim (Discord)", ativo: false, evento: "video.incompleto", para: "discord", mensagem: "🎬 {{empresa}} · {{pessoa}}: “{{video}}” {{percentual}}% ({{assistido}} de {{duracao}}), parou em {{parou_em}}. {{motivo}}" },
];

// ── deveres de casa no WhatsApp
export interface LicaoItem { id: string; titulo: string; prazo: string | Date | null; status: string; responsavel: string }
const diaIso = (d: string | Date | null) => (d == null ? null : (d instanceof Date ? d.toISOString() : String(d)).slice(0, 10));
/** Deveres do cliente que vencem em até `dias` dias (ou já venceram). */
export function licoesParaLembrar<T extends LicaoItem>(ts: T[], hoje: string, dias = 2): T[] {
  const limite = new Date(Date.parse(`${hoje}T12:00:00Z`) + dias * 86400_000).toISOString().slice(0, 10);
  return ts.filter((t) => t.status === "aberta" && t.responsavel === "cliente" && diaIso(t.prazo) != null && diaIso(t.prazo)! <= limite);
}
/** "1. Título (até 12/12)\n   link" — um por linha, com o link do passo a passo. */
export function listaLicoes(ts: LicaoItem[], link: (id: string) => string, hoje?: string): string {
  return ts.map((t, i) => { const d = diaIso(t.prazo); const quando = d ? ` (${hoje && d < hoje ? "atrasado desde" : "até"} ${d.slice(8, 10)}/${d.slice(5, 7)})` : ""; return `${i + 1}. ${t.titulo}${quando}\n   ${link(t.id)}`; }).join("\n");
}
