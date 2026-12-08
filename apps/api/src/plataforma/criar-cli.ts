/** npm run consultoria:criar -- <slug> "<Nome>" <plano> <email do dono>  (senha em SENHA=..., senão gera e mostra uma vez; USOS=equipe para só treinar a equipe) */
import { randomBytes } from "node:crypto";
import { hashPassword } from "../lib/auth.ts";
import { fecharPools } from "../db.ts";
import { migratePlataforma } from "../migrate.ts";
import { criarConsultoria } from "./consultorias.service.ts";

const [slug, nome, plano, email] = process.argv.slice(2);
if (!slug || !nome || !email) { console.error('uso: npm run consultoria:criar -- <slug> "<Nome>" <plano|-> <email>'); process.exit(1); }
const senha = process.env.SENHA || randomBytes(9).toString("base64url");
await migratePlataforma();
const r = await criarConsultoria({ slug, nome, plano: plano && plano !== "-" ? plano : "essencial", status: "ativa", usos: process.env.USOS?.split(",") ?? null, dono: { nome, email, senha_hash: await hashPassword(senha) } });
console.log(`consultoria criada: ${r.url}\nlogin: ${email}${process.env.SENHA ? "" : `\nsenha: ${senha}`}`);
await fecharPools();
