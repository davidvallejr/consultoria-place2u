/**
 * Painel de integrações: tudo o que o sistema conversa por fora (agenda, canais de mensagem, CRM, pagamentos, IA, avisos)
 * num catálogo só — o que cada uma faz, o que recebe/envia, se está ligada, como configurar e um botão de teste.
 *
 * Credenciais: antes só por variável de ambiente (editar o servidor e reiniciar). Agora também pelo painel: ficam
 * CIFRADAS no banco (AES-256-GCM, chave em data/segredo.key, fora do banco) e são aplicadas na hora — o que veio do
 * servidor continua valendo como padrão; apagar no painel volta para ele. Só a consultoria-casa edita (as credenciais
 * valem para a plataforma inteira); as outras veem o estado.
 *
 * Entrada de canais externos: /api/public/webhooks/meta (Facebook, Instagram, WhatsApp Cloud API — assinatura
 * X-Hub-Signature-256) e /api/public/webhooks/:canal (calendly, calcom, generico — token no endereço). Tudo é
 * registrado em integracoes_eventos e aparece no cartão da integração.
 *  ponytail: por ora REGISTRA o que chega; transformar em lead/conversa/reunião é a próxima fase de cada canal.
 */
import { createCipheriv, createDecipheriv, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { chmod, mkdir, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { sql, ehCasa, tenantAtual } from "../db.ts";
import { smtpUrl } from "../lib/smtp-url.ts";
import { env } from "../env.ts";
import { AppError, notFound } from "../lib/http.ts";
import { urlBase } from "../plataforma/consultorias.service.ts";

type Row = Record<string, any>;
type EnvChave = keyof typeof env;

/* ═══════════════ Cofre ═══════════════ */
const pastaDados = () => dirname(resolve(env.UPLOAD_DIR));
let chaveCofre: Buffer | null = null;
async function cofre(): Promise<Buffer> {
  if (chaveCofre) return chaveCofre;
  const arq = join(pastaDados(), "segredo.key");
  if (!existsSync(arq)) { await mkdir(pastaDados(), { recursive: true }); await writeFile(arq, randomBytes(32).toString("base64"), { mode: 0o600 }); }
  chaveCofre = Buffer.from(readFileSync(arq, "utf8").trim(), "base64");
  return chaveCofre;
}
export async function cifrar(texto: string) {
  const iv = randomBytes(12), c = createCipheriv("aes-256-gcm", await cofre(), iv);
  const dados = Buffer.concat([c.update(texto, "utf8"), c.final()]);
  return `v1:${iv.toString("base64")}:${c.getAuthTag().toString("base64")}:${dados.toString("base64")}`;
}
export async function decifrar(s: string): Promise<string | null> {
  try {
    const [, iv, tag, dados] = s.split(":");
    const d = createDecipheriv("aes-256-gcm", await cofre(), Buffer.from(iv, "base64")); d.setAuthTag(Buffer.from(tag, "base64"));
    return Buffer.concat([d.update(Buffer.from(dados, "base64")), d.final()]).toString("utf8");
  } catch { return null; }
}

/* ═══════════════ Catálogo ═══════════════ */
interface Campo { chave: string; rotulo: string; env?: EnvChave; segredo?: boolean; tipo?: "texto" | "json" | "url" | "email"; ajuda?: string; gerado?: boolean }
interface Integracao {
  id: string; nome: string; categoria: Categoria; descricao: string; recebe?: string[]; envia?: string[];
  campos?: Campo[]; pagina?: { rotulo: string; to: string }; webhook?: (base: string, cfg: Salvo) => { rotulo: string; url: string; ajuda?: string }[];
  emBreve?: string; status: (cfg: Salvo) => Promise<Estado> | Estado; testar?: (cfg: Salvo) => Promise<string>;
}
type Categoria = "agenda" | "mensagens" | "crm" | "pagamentos" | "ia" | "avisos" | "medicao";
type Estado = { status: "conectado" | "configurado" | "parcial" | "desligado" | "em_breve"; detalhe: string };
type Salvo = { campos: Record<string, string>; teste?: { ok: boolean; msg: string; em: string } | null; atualizado_em?: string; por?: string };
export const CATEGORIAS: { id: Categoria; nome: string; descricao: string }[] = [
  { id: "agenda", nome: "Agenda e reuniões", descricao: "De onde vêm os horários, onde as reuniões são criadas e por onde acontecem." },
  { id: "mensagens", nome: "Canais de mensagem", descricao: "WhatsApp, Instagram, Facebook e e-mail: por onde o sistema fala e escuta." },
  { id: "crm", nome: "CRM e vendas", descricao: "O CRM Place2u e o que entra/sai dele." },
  { id: "pagamentos", nome: "Pagamentos, contratos, nota fiscal e financeiro", descricao: "PlacePay, assinatura de contrato, emissão de NFS-e e lançamento financeiro." },
  { id: "ia", nome: "Inteligência artificial", descricao: "Copiloto, leitura ao vivo, plano de ação e transcrição." },
  { id: "avisos", nome: "Avisos e webhooks de saída", descricao: "Para onde o sistema avisa quando algo acontece." },
  { id: "medicao", nome: "Medir o uso do painel", descricao: "Mapa de calor e gravações do painel do cliente." },
];

const tem = (...v: unknown[]) => v.every((x) => typeof x === "string" ? x.trim() !== "" : !!x);
const val = (k: EnvChave) => String(env[k] ?? "");
async function ultimoEvento(canais: string[]) {
  const [e] = await sql<Row[]>`SELECT canal, tipo, recebido_em FROM integracoes_eventos WHERE canal = ANY(${canais}) ORDER BY recebido_em DESC LIMIT 1`.catch(() => []);
  return e ?? null;
}
const quando = (d: Date | string) => new Date(d).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
const testeOk = (cfg: Salvo, base: Estado): Estado => (cfg.teste && !cfg.teste.ok && base.status !== "desligado" ? { status: "parcial", detalhe: `Último teste falhou: ${cfg.teste.msg}` } : base);

export const CATALOGO: Integracao[] = [
  // ── Agenda e reuniões
  { id: "google_workspace", nome: "Google Agenda, Meet e Drive (Workspace)", categoria: "agenda",
    descricao: "Lê os horários ocupados de cada consultor, cria as reuniões com link do Meet na agenda central e guarda as gravações na pasta do cliente no Drive.",
    recebe: ["Horários livres/ocupados (free/busy) de cada pessoa", "Gravações do Meet"], envia: ["Eventos com Meet na agenda central", "Gravações para a pasta do cliente no Drive"],
    campos: [
      { chave: "sa_json", rotulo: "JSON da Service Account", env: "GOOGLE_SA_JSON", segredo: true, tipo: "json", ajuda: "GCP › IAM › Contas de serviço › Chaves › JSON. Ative delegação em todo o domínio no Admin do Workspace com os escopos de Agenda, Drive e Meet." },
      { chave: "hub", rotulo: "Agenda central (e-mail)", env: "GOOGLE_AGENDA_HUB", tipo: "email", ajuda: "Onde as reuniões são criadas, ex.: especialistas@place2u.com.br" },
      { chave: "drive_raiz", rotulo: "ID da pasta “Clientes” no Drive compartilhado", env: "GOOGLE_DRIVE_RAIZ", ajuda: "Opcional. Sem ela, as gravações ficam só no servidor." },
    ],
    status: async (cfg) => { const { googleAtivo } = await import("./google.service.ts"); return testeOk(cfg, googleAtivo() ? { status: val("GOOGLE_DRIVE_RAIZ") ? "conectado" : "parcial", detalhe: val("GOOGLE_DRIVE_RAIZ") ? `Agenda central ${val("GOOGLE_AGENDA_HUB")}` : "Agenda e Meet ok; Drive sem pasta-raiz" } : { status: "desligado", detalhe: "Modo local: sem free/busy, sem link do Meet, sem Drive" }); },
    testar: async () => { const { freeBusy, googleAtivo } = await import("./google.service.ts"); if (!googleAtivo()) throw new Error("Sem Service Account válida."); const agora = new Date(), falhas = new Map<string, string>(); await freeBusy([val("GOOGLE_AGENDA_HUB")], agora.toISOString(), new Date(agora.getTime() + 86_400_000).toISOString(), falhas); for (const m of falhas.values()) throw new Error(`O Google não deixou ler a agenda: ${m}`); return `Li a agenda ${val("GOOGLE_AGENDA_HUB")} ✓`; } },
  { id: "google_oauth", nome: "Google Agenda pessoal (Gmail, fora do Workspace)", categoria: "agenda",
    descricao: "Cada consultor clica em “Conectar minha agenda Google” e o sistema passa a enxergar os horários dele, mesmo com conta Gmail comum.",
    recebe: ["Horários ocupados da agenda pessoal de cada consultor"],
    campos: [
      { chave: "client_id", rotulo: "Client ID (OAuth)", env: "GOOGLE_OAUTH_CLIENT_ID" },
      { chave: "client_secret", rotulo: "Client secret (OAuth)", env: "GOOGLE_OAUTH_CLIENT_SECRET", segredo: true },
    ],
    webhook: (b) => [{ rotulo: "URI de redirecionamento (cadastre no app OAuth do Google Cloud)", url: `${b}/api/public/google/callback` }],
    status: async (cfg) => {
      const [n] = await sql<{ n: number }[]>`SELECT count(*)::int AS n FROM especialistas WHERE google_oauth IS NOT NULL AND ativo`.catch(() => [{ n: 0 }]);
      return testeOk(cfg, tem(val("GOOGLE_OAUTH_CLIENT_ID"), val("GOOGLE_OAUTH_CLIENT_SECRET")) ? { status: n.n ? "conectado" : "configurado", detalhe: `${n.n} pessoa(s) com agenda conectada` } : { status: "desligado", detalhe: "Sem app OAuth: ninguém consegue conectar a agenda pessoal" });
    } },
  { id: "agenda_externa", nome: "Calendly / Cal.com (agendamentos externos)", categoria: "agenda",
    descricao: "Recebe os agendamentos feitos em páginas externas (Calendly, Cal.com) para o time ver no sistema.",
    recebe: ["Agendamento criado, remarcado ou cancelado"],
    campos: [{ chave: "token", rotulo: "Token do webhook", segredo: true, gerado: true, ajuda: "Gerado pelo sistema; já vai dentro do endereço abaixo." }],
    webhook: (b, cfg) => cfg.campos.token ? [{ rotulo: "Calendly › Webhooks", url: `${b}/api/public/webhooks/calendly?token=${cfg.campos.token}` }, { rotulo: "Cal.com › Settings › Webhooks", url: `${b}/api/public/webhooks/calcom?token=${cfg.campos.token}` }] : [],
    status: async (cfg) => { const e = await ultimoEvento(["calendly", "calcom"]); return cfg.campos.token ? { status: e ? "conectado" : "configurado", detalhe: e ? `Último agendamento recebido ${quando(e.recebido_em)} (registrado; criar a reunião sozinho é a próxima fase)` : "Endereço pronto: cole no Calendly/Cal.com" } : { status: "desligado", detalhe: "Gere o token para receber" }; } },
  { id: "video", nome: "Vídeo das reuniões (PlaceMeet)", categoria: "agenda",
    descricao: "A sala de reunião própria: vídeo direto entre os navegadores, relay TURN para redes fechadas e, opcional, LiveKit para salas grandes.",
    campos: [
      { chave: "livekit_url", rotulo: "LiveKit URL (opcional)", env: "LIVEKIT_URL", tipo: "url", ajuda: "wss://… do LiveKit Cloud. Vazio = PlaceMeet P2P (até ~4 pessoas)." },
      { chave: "livekit_key", rotulo: "LiveKit API key", env: "LIVEKIT_API_KEY" },
      { chave: "livekit_secret", rotulo: "LiveKit API secret", env: "LIVEKIT_API_SECRET", segredo: true },
    ],
    status: () => tem(val("LIVEKIT_URL"), val("LIVEKIT_API_KEY"), val("LIVEKIT_API_SECRET")) ? { status: "conectado", detalhe: "LiveKit (servidor de mídia)" } : process.env.TURN_URL ? { status: "conectado", detalhe: "PlaceMeet P2P com relay TURN (UDP+TCP), reconexão automática e gravação à prova de queda" } : { status: "parcial", detalhe: "P2P sem TURN: redes fechadas podem não conectar" } },

  // ── Canais de mensagem
  { id: "whatsapp", nome: "WhatsApp (número da empresa, por QR Code)", categoria: "mensagens",
    descricao: "O número pareado por QR: lembretes, cobranças da régua, aprovação de entrada, jurídico e a caixa de entrada.",
    recebe: ["Mensagens dos clientes (caixa de entrada)", "Respostas SIM/NÃO do gestor e OK/AJUSTE do jurídico"], envia: ["Lembretes de reunião", "Cobranças e régua", "Link de pagamento e de contrato"],
    pagina: { rotulo: "Parear / ver conexão", to: "/whatsapp" },
    status: async () => { const { statusWhatsApp } = await import("./whatsapp.service.ts"); const s = statusWhatsApp() as Row; return s?.status === "conectado" ? { status: "conectado", detalhe: `Conectado${s.numero ? ` · ${s.numero}` : ""}` } : { status: "desligado", detalhe: "Sem sessão: pareie o QR Code" }; } },
  { id: "meta", nome: "Meta API (Facebook, WhatsApp Cloud e Lead Ads)", categoria: "mensagens",
    descricao: "O app da Meta: recebe mensagens da Página do Facebook, do WhatsApp oficial (Cloud API) e os leads dos formulários de anúncio.",
    recebe: ["Mensagens da Página (Messenger)", "Mensagens do WhatsApp Cloud API", "Leads de formulário (Lead Ads)"],
    campos: [
      { chave: "app_secret", rotulo: "App secret do app Meta", segredo: true, ajuda: "developers.facebook.com › seu app › Configurações › Básico. Usado para conferir a assinatura de tudo que chega." },
      { chave: "verify_token", rotulo: "Token de verificação", gerado: true, ajuda: "Gerado pelo sistema: cole no campo “Verify token” do webhook na Meta." },
      { chave: "page_token", rotulo: "Token de acesso da Página / sistema (opcional)", segredo: true, ajuda: "Para responder e buscar os dados do lead (próxima fase)." },
      { chave: "wa_phone_id", rotulo: "WhatsApp Cloud: Phone number ID (opcional)" },
    ],
    webhook: (b) => [{ rotulo: "Callback URL do webhook (Meta › Webhooks)", url: `${b}/api/public/webhooks/meta`, ajuda: "Assine: page (messages, leadgen), whatsapp_business_account (messages), instagram (messages, comments)." }],
    status: async (cfg) => { const e = await ultimoEvento(["meta", "whatsapp_cloud", "facebook"]); return tem(cfg.campos.app_secret, cfg.campos.verify_token) ? { status: e ? "conectado" : "configurado", detalhe: e ? `Último evento ${e.tipo ?? ""} ${quando(e.recebido_em)} (registrado; vira lead/conversa na próxima fase)` : "Pronto: cadastre o webhook na Meta" } : { status: "desligado", detalhe: "Falta o app secret" }; } },
  { id: "instagram", nome: "Instagram (Direct e comentários)", categoria: "mensagens",
    descricao: "Mensagens no Direct e comentários do perfil profissional, pelo mesmo app da Meta.",
    recebe: ["Mensagens do Direct", "Comentários e menções"],
    campos: [
      { chave: "ig_id", rotulo: "ID da conta profissional do Instagram" },
      { chave: "token", rotulo: "Token de acesso do Instagram (opcional)", segredo: true, ajuda: "Para responder pelo sistema (próxima fase)." },
    ],
    webhook: (b) => [{ rotulo: "Mesmo webhook da Meta (assine o objeto instagram)", url: `${b}/api/public/webhooks/meta` }],
    status: async (cfg) => { const meta = await salvo("meta"); const e = await ultimoEvento(["instagram"]); if (!tem(meta.campos.app_secret)) return { status: "desligado", detalhe: "Configure primeiro a Meta API (app secret)" }; return { status: e ? "conectado" : cfg.campos.ig_id ? "configurado" : "parcial", detalhe: e ? `Último evento ${quando(e.recebido_em)} (registrado)` : cfg.campos.ig_id ? "Aguardando o primeiro evento" : "Informe o ID da conta" }; } },
  { id: "email", nome: "E-mail (SMTP)", categoria: "mensagens",
    descricao: "E-mails transacionais: acesso do cliente, avisos e lembretes por e-mail.",
    envia: ["Acesso ao painel", "Avisos e lembretes"],
    campos: [
      { chave: "servidor", rotulo: "Servidor de saída (SMTP)", ajuda: "O que o provedor de e-mail informa, ex.: smtp.hostinger.com" },
      { chave: "porta", rotulo: "Porta", ajuda: "465 (com TLS/SSL) na maioria dos provedores; 587 em alguns." },
      { chave: "usuario", rotulo: "Login (o e-mail completo da caixa)", tipo: "email", ajuda: "A caixa que envia, ex.: rh@suaempresa.com.br" },
      { chave: "senha", rotulo: "Senha da caixa de e-mail", segredo: true, ajuda: "Fica guardada cifrada e nunca volta para a tela." },
      { chave: "from", rotulo: "Nome do remetente", env: "SMTP_FROM", ajuda: "Opcional. Ex.: Place2u <rh@suaempresa.com.br>. Vazio = o próprio login (a maioria dos provedores recusa remetente diferente do login)." },
      { chave: "smtp_url", rotulo: "Endereço SMTP completo (avançado)", env: "SMTP_URL", segredo: true, ajuda: "Só se preferir colar tudo de uma vez: smtps://usuario:senha@servidor:465. Com login e senha preenchidos acima, este campo é ignorado." },
    ],
    status: (cfg) => testeOk(cfg, val("SMTP_URL") ? { status: cfg.teste?.ok ? "conectado" : "configurado", detalhe: val("SMTP_FROM") || "Remetente padrão" } : { status: "desligado", detalhe: "Sem SMTP: e-mails ficam na fila" }),
    testar: async () => { if (!val("SMTP_URL")) throw new Error("Preencha o servidor, o login e a senha primeiro."); const nodemailer = (await import("nodemailer")).default; await nodemailer.createTransport(val("SMTP_URL")).verify(); return "Servidor SMTP aceitou o login ✓"; } },

  // ── CRM e vendas
  { id: "crm_place", nome: "CRM Place2u", categoria: "crm",
    descricao: "Ida e volta com o CRM: o sistema manda o fechamento e move o negócio; o CRM gera links de cobrança e avisa contrato gerado/assinado.",
    envia: ["Fechamento da reunião e etapa do negócio", "Dados do contrato coletados no checkout"], recebe: ["Pedido de link de cobrança por negócio (API PlacePay)", "Contrato gerado / assinado (Autentique via n8n)"],
    campos: [
      { chave: "url", rotulo: "Endereço do CRM (Supabase)", env: "CRM_URL", tipo: "url", ajuda: "https://<projeto>.supabase.co" },
      { chave: "api_key", rotulo: "Chave SDR_AI_API_KEY do CRM", env: "CRM_API_KEY", segredo: true },
    ],
    pagina: { rotulo: "Chave que o CRM usa para chamar o sistema", to: "/placepay?aba=config" },
    webhook: (b) => [{ rotulo: "API que o CRM chama (header x-api-key)", url: `${b}/api/public/integracao/placepay/pedidos`, ajuda: "Contrato gerado/assinado: POST …/integracao/placepay/contrato" }],
    status: async (cfg) => { const { configPP } = await import("./placepay.service.ts"); const entrada = !!(await configPP()).integracao?.final; const saida = tem(val("CRM_URL"), val("CRM_API_KEY")); return testeOk(cfg, saida && entrada ? { status: "conectado", detalhe: "Ida e volta configuradas" } : saida || entrada ? { status: "parcial", detalhe: saida ? "Só a ida (sistema → CRM). Gere a chave da volta no PlacePay." : "Só a volta (CRM → sistema). Falta a chave do CRM para a ida." } : { status: "desligado", detalhe: "Nada configurado" }); },
    testar: async () => { const { etapasCRM } = await import("./crm.service.ts"); await etapasCRM(); return "O CRM respondeu e listou os funis ✓"; } },

  { id: "crm_reunioes", nome: "CRM: reuniões comerciais", categoria: "crm",
    descricao: "Só reuniões de venda (closer e SDR). O CRM avisa reunião agendada, alterada, concluída e cancelada; o sistema devolve a gravação, o copiloto (ficha, resumo, plano e transcrição) e a proposta em PDF. O CRM só preenche campos vazios.",
    recebe: ["Reunião agendada, alterada, concluída e cancelada"], envia: ["Gravação da reunião de venda", "Copiloto: ficha, resumo, plano e transcrição", "Proposta comercial em PDF"],
    campos: [
      { chave: "api_key", rotulo: "Chave \"Reuniões comerciais\" do CRM", env: "CRM_REUNIOES_API_KEY", segredo: true, ajuda: "CRM › Administração › Integrações" },
      { chave: "segredo", rotulo: "Segredo do webhook (x-crm-signature)", env: "CRM_REUNIOES_SEGREDO", segredo: true, ajuda: "O mesmo cadastrado no webhook do CRM" },
    ],
    pagina: { rotulo: "Ver o que chegou e o que saiu", to: "/crm-reunioes" },
    webhook: (b) => [{ rotulo: "Webhook de reuniões (cadastre no CRM)", url: `${b}/api/public/crm/reunioes`, ajuda: "Eventos reuniao.agendada, reuniao.alterada, reuniao.concluida e reuniao.cancelada" }],
    status: async (cfg) => testeOk(cfg, tem(val("CRM_REUNIOES_API_KEY"), val("CRM_REUNIOES_SEGREDO")) ? { status: "conectado", detalhe: "Ida e volta ligadas" } : val("CRM_REUNIOES_API_KEY") ? { status: "configurado", detalhe: "Falta o segredo do webhook: o que o CRM agenda não entra" } : { status: "desligado", detalhe: "Sem a chave: gravação, copiloto e proposta esperam na fila" }),
    testar: async () => { const { chamarReunioes } = await import("./crm-reunioes.service.ts"); const r = await chamarReunioes("campos", {}); return `O CRM respondeu ✓ (${Object.keys(r ?? {}).length} blocos de campos)`; } },

  // ── Pagamentos, contratos e financeiro
  { id: "placepay", nome: "PlacePay (Pix e cartão via Mercado Pago)", categoria: "pagamentos",
    descricao: "Checkout, cobranças, régua automática e baixa do Pix/cartão.", recebe: ["Confirmação de pagamento do Mercado Pago"], envia: ["Links de pagamento", "Lembretes da régua"],
    pagina: { rotulo: "Configurar PlacePay", to: "/placepay?aba=config" },
    status: async () => { const { configPP } = await import("./placepay.service.ts"); const c = await configPP() as Row; const pix = !!c.pix?.chave, mp = !!(c.mp?.access_token || c.mercadopago?.access_token || c.cartao?.access_token); return pix && mp ? { status: "conectado", detalhe: "Pix e cartão" } : pix || mp ? { status: "parcial", detalhe: pix ? "Só Pix na chave (cartão desligado)" : "Só Mercado Pago" } : { status: "desligado", detalhe: "Sem chave Pix nem Mercado Pago" }; } },
  { id: "autentique", nome: "Autentique (assinatura de contrato)", categoria: "pagamentos",
    descricao: "O contrato nasce no CRM, vai à Autentique pelo n8n e volta para cá; o jurídico valida no WhatsApp antes de liberar ao cliente.",
    pagina: { rotulo: "Jurídico e API do CRM", to: "/placepay?aba=config" },
    status: async () => { const { configPP } = await import("./placepay.service.ts"); const c = await configPP(); return c.integracao?.final ? { status: "configurado", detalhe: `Pelo CRM/n8n${c.juridico.ativo ? " · jurídico valida antes" : " · sem etapa do jurídico"}` } : { status: "desligado", detalhe: "Gere a chave da API do CRM no PlacePay" }; } },
  { id: "autentique_api", nome: "Autentique (contratos de prestador, CLT e estágio)", categoria: "pagamentos",
    descricao: "Ligação direta com a Autentique: o contrato, o aditivo e o distrato do prestador saem sozinhos para assinatura; o contrato de CLT e o termo de estágio são enviados pela tela de RH. Assinou lá, o sistema fica sabendo e segue o processo.",
    envia: ["O documento e os signatários (a pessoa e a empresa)"], recebe: ["Quem assinou e quando", "Recusa, com o motivo", "Link do PDF assinado"],
    pagina: { rotulo: "Prestadores PJ", to: "/prestadores" },
    campos: [
      { chave: "token", rotulo: "Chave da API", segredo: true, ajuda: "Autentique › Perfil › API. Fica guardada cifrada." },
      { chave: "modo", rotulo: "Modo", ajuda: "Escreva valendo para os documentos terem valor. Qualquer outra coisa (ou vazio) = teste: a Autentique não cobra e a assinatura não tem valor jurídico." },
      { chave: "empresa_nome", rotulo: "Quem assina pela empresa (nome)" },
      { chave: "empresa_email", rotulo: "Quem assina pela empresa (e-mail)", tipo: "email", ajuda: "Recebe todo documento para assinar. Tem que ser diferente do e-mail da pessoa contratada." },
      { chave: "webhook_segredo", rotulo: "Segredo dos avisos (opcional)", segredo: true, ajuda: "Se a Autentique mostrar um segredo ao cadastrar o endereço dos avisos, cole aqui. Sem ele o sistema ainda confere tudo direto na Autentique antes de acreditar no aviso." },
    ],
    webhook: (b) => [{ rotulo: "Endereço dos avisos (Autentique › Desenvolvedor › Webhooks)", url: `${b}/api/public/webhooks/autentique`, ajuda: "Marque os eventos document.finished, signature.accepted e signature.rejected. Sem isso o sistema ainda consulta a cada 30 minutos." }],
    status: (cfg) => {
      if (!cfg.campos.token) return { status: "desligado", detalhe: "Sem a chave: os documentos seguem pelo aceite no portal" };
      if (!cfg.campos.empresa_email) return { status: "parcial", detalhe: "Falta o e-mail de quem assina pela empresa" };
      const valendo = (cfg.campos.modo ?? "").trim().toLowerCase() === "valendo";
      return testeOk(cfg, { status: cfg.teste?.ok ? "conectado" : "configurado", detalhe: valendo ? "Valendo: documentos com valor jurídico" : "MODO DE TESTE: sem custo e sem valor jurídico. Escreva valendo no campo Modo para valer." });
    },
    testar: async (cfg) => { if (!cfg.campos.token) throw new Error("Cole a chave da API primeiro."); const { testarChave } = await import("../lib/autentique.ts"); const n = await testarChave({ token: cfg.campos.token, sandbox: true, url: val("AUTENTIQUE_URL") || undefined }); return `A Autentique aceitou a chave ✓ (${n} documento(s) na conta)`; } },
  { id: "focus_nfe", nome: "Nota fiscal (Focus NFe)", categoria: "pagamentos",
    descricao: "Um token só para emitir NFS-e: das notas dos prestadores PJ (cada um com o próprio certificado A1) e das empresas da casa (Place2u, Playtodigital…) no Financeiro.",
    envia: ["Cadastro da empresa + certificado A1 no gateway", "DPS da NFS-e Nacional", "Cancelamento"], recebe: ["Número, XML e PDF da nota autorizada"],
    pagina: { rotulo: "Prestadores PJ", to: "/prestadores" },
    campos: [
      { chave: "token", rotulo: "Token da conta Focus NFe", segredo: true, ajuda: "Painel da Focus › Minha conta › Token (o de produção, para notas valendo; o de homologação, para testar)." },
      { chave: "ambiente", rotulo: "Ambiente", ajuda: "Escreva producao (notas valendo) ou homologacao (teste, sem valor fiscal)." },
    ],
    status: async (cfg) => {
      if (!cfg.campos.token) return { status: "desligado", detalhe: "Cole o token da Focus NFe para ligar a emissão" };
      const amb = cfg.campos.ambiente === "producao" ? "produção (notas valendo)" : "homologação (teste)";
      return testeOk(cfg, { status: cfg.teste?.ok ? "conectado" : "configurado", detalhe: `Ambiente: ${amb}. Prestadores enviam o A1 pelo portal; as empresas, em Finanças › Nota fiscal.` });
    },
    testar: async (cfg) => {
      if (!cfg.campos.token) throw new Error("Cole o token primeiro.");
      const base = cfg.campos.ambiente === "producao" ? "https://api.focusnfe.com.br" : "https://homologacao.focusnfe.com.br";
      const r = await fetch(`${base}/v2/empresas`, { headers: { authorization: `Basic ${Buffer.from(`${cfg.campos.token}:`).toString("base64")}` }, signal: AbortSignal.timeout(15_000) });
      if (r.status === 401 || r.status === 403) throw new Error("A Focus recusou o token (confira se é o da conta e do ambiente certo).");
      if (!r.ok) throw new Error(`A Focus respondeu ${r.status}.`);
      const lista = await r.json().catch(() => []);
      return `Token aceito ✓ ${Array.isArray(lista) ? `${lista.length} empresa(s) cadastrada(s) na conta` : ""}`.trim();
    } },
  { id: "conta_azul", nome: "Conta Azul (financeiro)", categoria: "pagamentos", emBreve: "Fase 3: cada pagamento confirmado vira conta a receber + baixa no Conta Azul.",
    descricao: "Lançamento automático do que foi recebido.", status: () => ({ status: "em_breve", detalhe: "Fase 3" }) },
  { id: "vallepay", nome: "VallePay (assinaturas da plataforma)", categoria: "pagamentos",
    descricao: "Assinaturas das consultorias que usam a plataforma (white label).", recebe: ["Assinatura paga/cancelada"],
    campos: [{ chave: "secret", rotulo: "Segredo do webhook (HMAC)", env: "VALLEPAY_WEBHOOK_SECRET", segredo: true }],
    status: () => val("VALLEPAY_WEBHOOK_SECRET") ? { status: "configurado", detalhe: "Assinatura dos avisos conferida" } : { status: "desligado", detalhe: "Só necessário para vender a plataforma" } },

  // ── IA
  { id: "ia", nome: "IA (OpenAI e Anthropic)", categoria: "ia",
    descricao: "OpenAI (barata) para o copiloto e respostas do dia a dia; Anthropic para o plano de ação.",
    pagina: { rotulo: "Chaves e teto de gasto", to: "/ia" },
    status: async () => { const { provedorVivo } = await import("./ao-vivo.service.ts"); const p = await provedorVivo().catch(() => null); return p ? { status: "conectado", detalhe: `Ao vivo: ${p.tipo === "openai" ? "OpenAI" : "Anthropic"}` } : { status: "desligado", detalhe: "Sem chave de IA" }; } },
  { id: "transcricao", nome: "Transcrição das gravações", categoria: "ia",
    descricao: "Transforma o áudio gravado da reunião (todas as pessoas) em texto para gerar o plano de ação. Usa o Whisper do servidor, se instalado, ou a OpenAI (modelo barato de transcrição, com a chave da IA).",
    status: async () => { const { transcricaoDisponivel, SCRIPT_TRANSCRICAO } = await import("../lib/transcricao.ts"); const { access } = await import("node:fs/promises"); const local = await access(SCRIPT_TRANSCRICAO).then(() => true, () => false);
      return local ? { status: "conectado", detalhe: "Whisper instalado no servidor" } : (await transcricaoDisponivel()) ? { status: "conectado", detalhe: "Pela OpenAI (conta no gasto diário de IA)" } : { status: "desligado", detalhe: "Sem Whisper e sem chave da OpenAI: fica a legenda ao vivo da sala ou a transcrição colada à mão" }; } },
  { id: "app_place2u", nome: "APP Place2u (gravações no Drive)", categoria: "agenda",
    descricao: "Cada gravação de reunião é avisada ao APP Place2u, que baixa o áudio por um link assinado, guarda na pasta certa do Drive e devolve o arquivo. O player do sistema passa a tocar pelo Drive.",
    envia: ["Gravação pronta (dados da reunião, cliente, pasta sugerida e link para baixar)"], recebe: ["Confirmação do arquivo no Drive"],
    campos: [
      { chave: "url", rotulo: "Endereço do APP que recebe as gravações", tipo: "url", ajuda: "POST com JSON assinado (X-Place-Assinatura: sha256=HMAC do corpo com o token)." },
      { chave: "token", rotulo: "Token compartilhado", segredo: true, gerado: true, ajuda: "Gerado aqui: o APP usa para conferir a assinatura e para confirmar (Authorization: Bearer)." },
      { chave: "apagar_local_dias", rotulo: "Apagar a cópia do servidor depois de quantos dias no Drive (opcional)", ajuda: "Vazio = mantém no servidor também. Ex.: 7." },
    ],
    webhook: (b, cfg) => cfg.campos.token ? [{ rotulo: "APP Place2u confirma o arquivo no Drive", url: `${b}/api/public/gravacoes/:evento_id/drive`, ajuda: "POST com Authorization: Bearer <token> e { drive_file_id, drive_link }" }] : [],
    status: async (cfg) => { if (!tem(cfg.campos.url, cfg.campos.token)) return { status: "desligado", detalhe: "Sem endereço e token: as gravações ficam no servidor" };
      const { resumoArquivamento } = await import("./app-place2u.service.ts"); const r = await resumoArquivamento();
      return testeOk(cfg, { status: r.confirmadas ? "conectado" : "configurado", detalhe: `${r.confirmadas} no Drive · ${r.andando} a caminho · ${r.falhas} com falha` }); } },

  // ── Avisos
  { id: "discord", nome: "Discord (avisos do time)", categoria: "avisos", descricao: "Avisos internos num canal do Discord.", envia: ["Avisos e escalações"],
    campos: [{ chave: "url", rotulo: "Webhook do canal", env: "DISCORD_WEBHOOK_URL", segredo: true, tipo: "url" }],
    status: (cfg) => testeOk(cfg, val("DISCORD_WEBHOOK_URL") ? { status: "conectado", detalhe: "Canal configurado" } : { status: "desligado", detalhe: "Sem canal" }),
    testar: async () => { if (!val("DISCORD_WEBHOOK_URL")) throw new Error("Preencha o webhook do canal primeiro."); const r = await fetch(val("DISCORD_WEBHOOK_URL"), { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ content: "✅ Teste do painel de integrações da Place Prime." }) }); if (!r.ok) throw new Error(`Discord respondeu ${r.status}`); return "Mensagem de teste enviada ao canal ✓"; } },
  { id: "discord_cs", nome: "Discord do Sucesso do cliente", categoria: "avisos", descricao: "Avisa o canal do Sucesso do cliente quando alguém conclui o onboarding ou pede ajuda.", envia: ["Onboarding concluído", "Pedido de ajuda no onboarding"],
    campos: [{ chave: "url", rotulo: "Webhook do canal", env: "DISCORD_WEBHOOK_CS", segredo: true, tipo: "url", ajuda: "No Discord: engrenagem do canal › Integrações › Webhooks › Novo webhook › Copiar URL." }],
    status: (cfg) => testeOk(cfg, val("DISCORD_WEBHOOK_CS") ? { status: "conectado", detalhe: "Canal configurado" } : { status: "desligado", detalhe: "Sem canal" }),
    testar: async () => { if (!val("DISCORD_WEBHOOK_CS")) throw new Error("Preencha o webhook do canal primeiro."); const r = await fetch(val("DISCORD_WEBHOOK_CS"), { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ content: "✅ Teste: os avisos do onboarding vão chegar aqui." }) }); if (!r.ok) throw new Error(`Discord respondeu ${r.status}`); return "Mensagem de teste enviada ao canal ✓"; } },
  { id: "discord_aquisicao", nome: "Discord da Aquisição", categoria: "avisos", descricao: "Manda para o canal Aquisição os dados que o cliente preenche no link de pagamento. Vão completos, com CPF e endereço: use um canal fechado.", envia: ["Dados do contrato preenchidos pelo cliente"], pagina: { rotulo: "Vendas", to: "/placepay?aba=vendas" },
    campos: [{ chave: "url", rotulo: "Webhook do canal", env: "DISCORD_WEBHOOK_AQUISICAO", segredo: true, tipo: "url", ajuda: "No Discord: engrenagem do canal Aquisição › Integrações › Webhooks › Novo webhook › Copiar URL." }],
    status: (cfg) => testeOk(cfg, val("DISCORD_WEBHOOK_AQUISICAO") ? { status: "conectado", detalhe: "Canal configurado" } : { status: "desligado", detalhe: "Sem canal: os dados ficam só dentro da venda, em Cobranças" }),
    testar: async () => { if (!val("DISCORD_WEBHOOK_AQUISICAO")) throw new Error("Preencha o webhook do canal primeiro."); const r = await fetch(val("DISCORD_WEBHOOK_AQUISICAO"), { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ content: "✅ Teste: os dados preenchidos pelos clientes vão chegar aqui." }) }); if (!r.ok) throw new Error(`Discord respondeu ${r.status}`); return "Mensagem de teste enviada ao canal ✓"; } },
  { id: "clarity", nome: "Microsoft Clarity (mapa de calor e gravações)", categoria: "medicao",
    descricao: "Grava como os clientes usam o painel deles, com mapa de calor, sem o que eles digitam. Só no painel do cliente, nunca nas telas da equipe.", pagina: { rotulo: "Experiência do cliente", to: "/experiencia" },
    campos: [{ chave: "projeto", rotulo: "Código do projeto", env: "CLARITY_PROJETO", tipo: "texto", ajuda: "Em clarity.microsoft.com: novo projeto com o endereço do painel › Configurações › Visão geral › ID do projeto (10 letras e números). Em Configurações › Mascaramento, escolha \"Estrito\"." }],
    status: () => val("CLARITY_PROJETO") ? { status: "conectado", detalhe: "Gravando o painel do cliente" } : { status: "desligado", detalhe: "Sem código do projeto" } },
  { id: "rad", nome: "RAD / Health Score (plano aprovado)", categoria: "avisos", descricao: "Quando um plano de ação é aprovado, o sistema manda para o RAD (Health Score).", envia: ["Plano aprovado"],
    campos: [{ chave: "url", rotulo: "Webhook do RAD", env: "RAD_WEBHOOK_URL", segredo: true, tipo: "url" }],
    status: () => val("RAD_WEBHOOK_URL") ? { status: "configurado", detalhe: "Envia a cada plano aprovado" } : { status: "desligado", detalhe: "Sem endereço" } },
];

/* ═══════════════ Guardar e aplicar ═══════════════ */
const ENV_ORIGINAL: Partial<Record<EnvChave, unknown>> = {};
for (const i of CATALOGO) for (const c of i.campos ?? []) if (c.env) ENV_ORIGINAL[c.env] = env[c.env];

async function tudo(): Promise<Record<string, Salvo>> {
  const [r] = await sql<{ valor: Record<string, Salvo> }[]>`SELECT valor FROM config WHERE chave = 'integracoes'`.catch(() => []);
  return r?.valor ?? {};
}
/** Configuração de uma integração com os segredos já decifrados (só para uso interno). */
export async function salvo(id: string): Promise<Salvo> {
  const s = (await tudo())[id] ?? { campos: {} };
  const campos: Record<string, string> = {};
  for (const [k, v] of Object.entries(s.campos ?? {})) campos[k] = v.startsWith("v1:") ? ((await decifrar(v)) ?? "") : v;
  return { ...s, campos };
}

/** Joga as credenciais do painel por cima do ambiente (vazio = o que veio do servidor) e limpa os caches. Boot e a cada salvar. */
export async function aplicarCredenciais() {
  if (!ehCasa()) return;
  for (const i of CATALOGO) {
    const s = await salvo(i.id);
    for (const c of i.campos ?? []) {
      if (!c.env) continue;
      let v = s.campos[c.chave] || undefined;
      if (v && c.env === "GOOGLE_SA_JSON") { const arq = join(pastaDados(), "google-sa.json"); await writeFile(arq, v, { mode: 0o600 }); await chmod(arq, 0o600); v = arq; }
      (env as Record<string, unknown>)[c.env] = v ?? ENV_ORIGINAL[c.env];
    }
  }
  // e-mail: servidor + porta + login + senha do painel viram o endereço SMTP (e o remetente, se ninguém escolheu outro, é o próprio login)
  const mail = (await salvo("email")).campos, url = smtpUrl(mail);
  if (url) { (env as Record<string, unknown>).SMTP_URL = url; if (!mail.from) (env as Record<string, unknown>).SMTP_FROM = `${tenantAtual().nome} <${mail.usuario!.trim()}>`; }
  const g = await import("./google.service.ts") as Row; g.esquecerCredenciais?.();
  const e = await import("./email.service.ts") as Row; e.esquecerTransporte?.();
  const crm = await import("./crm.service.ts") as Row; crm.esquecerCache?.();
}

const mascara = (v: string) => (v.length > 8 ? `••••${v.slice(-4)}` : "••••");
/** Lista para o painel: estado, campos (segredos mascarados), endereços para colar e o último teste. */
export async function painel() {
  const base = urlBase(), todos = await tudo();
  const itens = await Promise.all(CATALOGO.map(async (i) => {
    const s = await salvo(i.id);
    const est = await Promise.resolve(i.status(s)).catch((e) => ({ status: "parcial" as const, detalhe: `Não consegui ler o estado: ${(e as Error).message.slice(0, 120)}` }));
    return {
      id: i.id, nome: i.nome, categoria: i.categoria, descricao: i.descricao, recebe: i.recebe ?? [], envia: i.envia ?? [], pagina: i.pagina ?? null, em_breve: i.emBreve ?? null,
      ...est, teste: todos[i.id]?.teste ?? null, testavel: !!i.testar, atualizado_em: todos[i.id]?.atualizado_em ?? null, por: todos[i.id]?.por ?? null,
      webhooks: i.webhook?.(base, s) ?? [],
      campos: (i.campos ?? []).map((c) => {
        const doPainel = s.campos[c.chave] ?? "";
        const doServidor = c.env && !doPainel ? String(ENV_ORIGINAL[c.env] ?? "") : "";
        const v = doPainel || doServidor;
        return { chave: c.chave, rotulo: c.rotulo, ajuda: c.ajuda ?? null, tipo: c.tipo ?? "texto", segredo: !!c.segredo, gerado: !!c.gerado,
          preenchido: !!v, origem: doPainel ? "painel" : doServidor ? "servidor" : null, valor: !v ? "" : c.segredo ? (c.tipo === "json" ? "JSON guardado" : c.chave === "senha" ? "••••••••" : mascara(v)) : v };
      }),
    };
  }));
  return { editavel: ehCasa(), categorias: CATEGORIAS, itens };
}

/** Salva campos (string = troca; "" = mantém; null = apaga e volta ao do servidor). Campos "gerado" ganham valor sozinhos. */
export async function salvar(id: string, campos: Record<string, string | null>, por: string, gerar: string[] = []) {
  if (!ehCasa()) throw new AppError(403, "As integrações são da plataforma: só a Place2u edita.");
  const i = CATALOGO.find((x) => x.id === id); if (!i) throw notFound("Integração não encontrada.");
  const todos = await tudo();
  const atual = todos[id] ?? { campos: {} };
  for (const c of i.campos ?? []) {
    let v = campos[c.chave];
    if (gerar.includes(c.chave) && c.gerado) v = randomBytes(18).toString("base64url");
    if (v === undefined || v === "") continue;
    if (v === null) { delete atual.campos[c.chave]; continue; }
    v = v.trim();
    if (c.tipo === "json") { try { const j = JSON.parse(v); if (id === "google_workspace" && (!j.client_email || !j.private_key)) throw new Error(); } catch { throw new AppError(422, `${c.rotulo}: cole o arquivo JSON inteiro da Service Account.`); } }
    if (c.tipo === "url" && !/^(https?|wss?):\/\//.test(v)) throw new AppError(422, `${c.rotulo}: precisa começar com https:// (ou wss://).`);
    // vai dado pessoal de cliente: só aceita endereço de webhook do próprio Discord
    if (c.env === "DISCORD_WEBHOOK_AQUISICAO" && !/^https:\/\/(?:ptb\.|canary\.)?discord(?:app)?\.com\/api\/webhooks\/\d+\/[\w-]+$/.test(v)) throw new AppError(422, `${c.rotulo}: cole a URL copiada do Discord (https://discord.com/api/webhooks/…).`);
    if (c.tipo === "email" && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v)) throw new AppError(422, `${c.rotulo}: e-mail inválido.`);
    atual.campos[c.chave] = c.segredo ? await cifrar(v) : v;
  }
  todos[id] = { ...atual, teste: null, atualizado_em: new Date().toISOString(), por };
  await sql`INSERT INTO config (chave, valor) VALUES ('integracoes', ${sql.json(todos as never)}) ON CONFLICT (chave) DO UPDATE SET valor = EXCLUDED.valor, atualizado_em = now()`;
  await aplicarCredenciais();
}

export async function testar(id: string) {
  const i = CATALOGO.find((x) => x.id === id); if (!i?.testar) throw new AppError(422, "Esta integração não tem teste automático.");
  const s = await salvo(id);
  let teste: Salvo["teste"];
  try { teste = { ok: true, msg: await i.testar(s), em: new Date().toISOString() }; }
  catch (e) { teste = { ok: false, msg: (e as Error).message.slice(0, 200), em: new Date().toISOString() }; }
  if (ehCasa()) { const todos = await tudo(); todos[id] = { ...(todos[id] ?? { campos: {} }), teste }; await sql`INSERT INTO config (chave, valor) VALUES ('integracoes', ${sql.json(todos as never)}) ON CONFLICT (chave) DO UPDATE SET valor = EXCLUDED.valor, atualizado_em = now()`; }
  return teste;
}

export async function eventos(id: string) {
  const canais: Record<string, string[]> = { meta: ["meta", "whatsapp_cloud", "facebook"], instagram: ["instagram"], agenda_externa: ["calendly", "calcom", "generico"] };
  return sql<Row[]>`SELECT id, canal, tipo, verificado, recebido_em, left(payload::text, 600) AS resumo FROM integracoes_eventos WHERE canal = ANY(${canais[id] ?? [id]}) ORDER BY recebido_em DESC LIMIT 20`;
}

/* ═══════════════ Entrada dos canais externos ═══════════════ */
const iguais = (a: string, b: string) => { const x = Buffer.from(a), y = Buffer.from(b); return x.length === y.length && timingSafeEqual(x, y); };
async function registrar(canal: string, tipo: string | null, verificado: boolean, payload: unknown) {
  const texto = JSON.stringify(payload ?? {});
  await sql`INSERT INTO integracoes_eventos (canal, tipo, verificado, payload) VALUES (${canal}, ${tipo}, ${verificado}, ${sql.json(JSON.parse(texto.length > 50_000 ? JSON.stringify({ cortado: true, inicio: texto.slice(0, 50_000) }) : texto))})`;
  await sql`DELETE FROM integracoes_eventos WHERE canal = ${canal} AND id < (SELECT min(id) FROM (SELECT id FROM integracoes_eventos WHERE canal = ${canal} ORDER BY id DESC LIMIT 500) x)`; // guarda os 500 últimos por canal
}

/** Meta: GET de verificação (hub.challenge) */
export async function metaVerificar(modo: string | undefined, token: string | undefined, desafio: string | undefined) {
  const s = await salvo("meta");
  if (modo === "subscribe" && token && s.campos.verify_token && iguais(token, s.campos.verify_token)) return desafio ?? "";
  return null;
}
/** Meta: POST assinado (X-Hub-Signature-256 = sha256=HMAC(app_secret, corpo cru)). */
export async function metaReceber(corpo: string, assinatura: string | undefined) {
  const s = await salvo("meta");
  if (!s.campos.app_secret) throw new AppError(503, "Meta API não configurada no painel de integrações.");
  const esperado = `sha256=${createHmac("sha256", s.campos.app_secret).update(corpo).digest("hex")}`;
  if (!assinatura || !iguais(assinatura, esperado)) throw new AppError(401, "Assinatura inválida.");
  const j = JSON.parse(corpo) as { object?: string; entry?: { changes?: { field?: string }[]; messaging?: unknown[] }[] };
  const canal = j.object === "instagram" ? "instagram" : j.object === "whatsapp_business_account" ? "whatsapp_cloud" : j.object === "page" ? "facebook" : "meta";
  const tipo = j.entry?.[0]?.changes?.[0]?.field ?? (j.entry?.[0]?.messaging ? "messages" : null);
  await registrar(canal, tipo, true, j);
}
/** Calendly / Cal.com / genérico: token no endereço (?token=). */
export async function webhookAgenda(canal: string, token: string | undefined, payload: unknown) {
  if (!["calendly", "calcom", "generico"].includes(canal)) throw notFound("Canal desconhecido.");
  const s = await salvo("agenda_externa");
  if (!s.campos.token || !token || !iguais(token, s.campos.token)) throw new AppError(401, "Token inválido.");
  const p = payload as Row;
  await registrar(canal, String(p?.event ?? p?.triggerEvent ?? p?.tipo ?? "evento").slice(0, 60), true, payload);
}
