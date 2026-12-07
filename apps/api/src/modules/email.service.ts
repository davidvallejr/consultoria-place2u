/** E-mail transacional por SMTP (SMTP_URL = smtps://usuario:senha@host:465). Sem SMTP_URL o canal fica desligado e a fila espera. */
import nodemailer from "nodemailer";
import { env } from "../env.ts";

let transporte: nodemailer.Transporter | null = null;
export async function enviarEmail(para: string, assunto: string, texto: string) {
  if (!env.SMTP_URL) throw new Error("canal desligado: SMTP_URL não configurado");
  transporte ??= nodemailer.createTransport(env.SMTP_URL);
  await transporte.sendMail({ from: env.SMTP_FROM || "Place2u <nao-responda@place2u.com.br>", to: para, subject: assunto, text: texto });
}
