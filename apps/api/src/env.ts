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
  /** avisos: webhook de um canal do Discord e API oficial do WhatsApp (Meta Cloud API) */
  DISCORD_WEBHOOK_URL: z.string().url().optional().or(z.literal("")),
  WHATSAPP_TOKEN: z.string().optional().or(z.literal("")),
  WHATSAPP_PHONE_ID: z.string().optional().or(z.literal("")),
  /** nome do modelo aprovado na Meta para lembretes fora da janela de 24 h (1 parâmetro: o texto); vazio = texto livre */
  WHATSAPP_MODELO: z.string().optional().or(z.literal("")),
  /** plano de ação por IA (passo 7) */
  ANTHROPIC_API_KEY: z.string().optional().or(z.literal("")),
});

export const env = schema.parse(process.env);
export const isProd = env.NODE_ENV === "production";
