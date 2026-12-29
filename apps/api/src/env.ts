import { z } from "zod";

const schema = z.object({
  NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
  DATABASE_URL: z.string().url(),
  PORT: z.coerce.number().default(3110),
  /** endereço de escuta (padrão: 127.0.0.1 em dev, 0.0.0.0 em produção) */
  HOST: z.string().optional(),
  /** URL pública do sistema (links do cliente) */
  PUBLIC_URL: z.string().url().default("http://localhost:5183"),
  UPLOAD_DIR: z.string().default("./data/uploads"),
  /** pasta do front compilado (produção: a API serve o site) */
  WEB_DIST: z.string().optional(),
  /** liga os jobs (sync Google, gravações) neste processo */
  JOBS_ENABLED: z.enum(["true", "false"]).default("true"),
  /** caminho do JSON da Service Account do Google (vazio = modo local, sem Google) */
  GOOGLE_SA_JSON: z.string().optional().or(z.literal("")),
  /** agenda compartilhada onde as reuniões são criadas (com Meet) */
  GOOGLE_AGENDA_HUB: z.string().default("especialistas@place2u.com.br"),
  /** OAuth "Conectar minha agenda Google" por pessoa (contas fora do Workspace): credenciais de um app OAuth no GCP, redirect PUBLIC_URL/api/public/google/callback */
  GOOGLE_OAUTH_CLIENT_ID: z.string().optional().or(z.literal("")),
  GOOGLE_OAUTH_CLIENT_SECRET: z.string().optional().or(z.literal("")),
  /** id da pasta-raiz "Clientes" num Drive compartilhado: gravações vão para a subpasta de cada cliente (vazio = só local) */
  GOOGLE_DRIVE_RAIZ: z.string().optional().or(z.literal("")),
  /** avisos: webhook de um canal do Discord (o WhatsApp é pareado por QR em /whatsapp, credenciais em data/whatsapp) */
  DISCORD_WEBHOOK_URL: z.string().url().optional().or(z.literal("")),
  /** canal do Sucesso do cliente: onboarding concluído e pedido de ajuda */
  DISCORD_WEBHOOK_CS: z.string().url().optional().or(z.literal("")),
  /** canal Aquisição: os dados que o cliente preenche no checkout do PlacePay */
  DISCORD_WEBHOOK_AQUISICAO: z.string().url().optional().or(z.literal("")),
  /** Microsoft Clarity no painel do cliente (mapa de calor e gravações): o código do projeto */
  CLARITY_PROJETO: z.string().regex(/^[a-z0-9]{4,20}$/i, "Código do projeto do Clarity inválido.").optional().or(z.literal("")),
  /** PlaceMeet: servidor LiveKit (Cloud ou próprio). Sem as três variáveis a sala mostra "não configurada" (o link continua existindo). */
  LIVEKIT_URL: z.string().optional().or(z.literal("")),
  LIVEKIT_API_KEY: z.string().optional().or(z.literal("")),
  LIVEKIT_API_SECRET: z.string().optional().or(z.literal("")),
  /** plano de ação por IA (passo 7) */
  ANTHROPIC_API_KEY: z.string().optional().or(z.literal("")),
  /** leitura ao vivo econômica: OpenAI (padrão gpt-6-luna; o gpt-5-mini foi desligado em 11/12/2026), chamada poucas vezes por reunião, com teto diário em US$ */
  OPENAI_API_KEY: z.string().optional().or(z.literal("")),
  OPENAI_MODEL: z.string().default("gpt-6-luna"),
  /** entra sozinho se a OpenAI aposentar o modelo acima */
  OPENAI_MODEL_RESERVA: z.string().default("gpt-5.4-mini"),
  OPENAI_BASE_URL: z.string().url().default("https://api.openai.com/v1"),
  /** transcrição do áudio gravado das reuniões (as duas pontas, depois da reunião) */
  OPENAI_TRANSCRICAO_MODELO: z.string().default("gpt-4o-mini-transcribe"),
  /** US$ por minuto de áudio transcrito (conta no gasto diário de IA) */
  OPENAI_PRECO_TRANSCRICAO_MIN: z.coerce.number().default(0.003),
  /** preço por 1 milhão de tokens (US$) — só para o teto diário; ajuste se a tabela mudar */
  OPENAI_PRECO_ENTRADA: z.coerce.number().default(0.1),
  OPENAI_PRECO_CACHE: z.coerce.number().default(0.01),
  OPENAI_PRECO_SAIDA: z.coerce.number().default(0.5),
  IA_VIVO_TETO_USD_DIA: z.coerce.number().default(3),
  /** CRM Place2u (crm.place2u.com.br): chave da API "SDR IA" (secret SDR_AI_API_KEY do CRM). Vazio = o fechamento fica guardado na fila, nada sai. */
  CRM_URL: z.string().url().default("https://crm.place2u.com.br"),
  CRM_API_KEY: z.string().optional().or(z.literal("")),
  /** usuário do CRM só para o sistema (ficha do negócio → campos do negócio). Vazio = a ficha fica só aqui. */
  /** CRM › Administração › Integrações › "Reuniões comerciais": chave da rota reunioes-api (gravação, copiloto e proposta de venda). */
  CRM_REUNIOES_API_KEY: z.string().optional().or(z.literal("")),
  /** segredo com que o CRM assina o webhook de reuniões (header x-crm-signature) */
  CRM_REUNIOES_SEGREDO: z.string().optional().or(z.literal("")),
  CRM_EMAIL: z.string().optional().or(z.literal("")),
  CRM_SENHA: z.string().optional().or(z.literal("")),
  /** e-mail das automações (ex.: smtps://usuario:senha@smtp.gmail.com:465) e o remetente */
  SMTP_URL: z.string().optional().or(z.literal("")),
  SMTP_FROM: z.string().optional().or(z.literal("")),
  /** white label: domínio das consultorias (subdomínio = consultoria: minha.DOMINIO). Vazio = só *.localhost em dev */
  PLATAFORMA_DOMINIO: z.string().optional().or(z.literal("")),
  /** segredo do webhook da VallePay (HMAC-SHA256 do corpo, cabeçalho X-Litoral-Signature) */
  VALLEPAY_WEBHOOK_SECRET: z.string().optional().or(z.literal("")),
  /** só para teste: troca o endereço da API da Autentique (padrão: o oficial) */
  AUTENTIQUE_URL: z.string().optional().or(z.literal("")),
  /** Minhas finanças: o Financeiro (stack "financeiro") na rede do docker, ex.: http://financeiro-app:3200. Vazio = desligado. */
  FINANCEIRO_URL: z.string().url().optional().or(z.literal("")),
  /** segredo compartilhado com o Financeiro (SSO_PLACE_PRIME_SEGREDO lá), mínimo 32 caracteres */
  FINANCEIRO_SSO_SEGREDO: z.string().optional().or(z.literal("")),
  RAD_WEBHOOK_URL: z.string().url().optional().or(z.literal("")), // plano aprovado → RAD (Health Score)
});

export const env = schema.parse(process.env);
export const isProd = env.NODE_ENV === "production";
