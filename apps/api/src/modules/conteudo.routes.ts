/**
 * Conteúdo em vídeo → passo a passo: transcrever um vídeo enviado à plataforma (Whisper local, se instalado) e transformar
 * a transcrição em passos + checklist (IA com a chave do painel; sem chave, heurística por frases de ação).
 */
import { Hono } from "hono";
import { z } from "zod";
import { join } from "node:path";
import Anthropic from "@anthropic-ai/sdk";
import { passosDaTranscricao } from "@place2u/domain";
import { env } from "../env.ts";
import { body, AppError } from "../lib/http.ts";
import { transcrever, transcricaoDisponivel } from "../lib/transcricao.ts";
import { pastaUploads } from "../plataforma/consultorias.service.ts";
import { chaveIA } from "./plano.service.ts";
import { adaptar, prefixoTitulo } from "../plataforma/consultorias.service.ts";

export const conteudoRoutes = new Hono();
const MODELO = process.env.ANTHROPIC_MODEL || "claude-sonnet-5-5";
const semAcesso = (c: any) => { if (["marketing", "cliente"].includes(c.get("viewer").papel)) throw new AppError(403, "Sem acesso."); };

conteudoRoutes.get("/status", async (c) => c.json({ transcricao: await transcricaoDisponivel(), ia: !!(await chaveIA()) }));

/** Só vídeos que estão na própria plataforma (/files/treinos|tarefas/…): os de YouTube/Vimeo/Panda não têm o arquivo aqui. */
conteudoRoutes.post("/transcrever", async (c) => {
  semAcesso(c);
  const b = await body(c, z.object({ url: z.string().regex(/^\/files\/(treinos|tarefas)\/[\w-]+\/[\w-]+\.\w{2,5}$/, "Só vídeos enviados à plataforma podem ser transcritos aqui; para os externos, cole a transcrição.") }));
  if (!(await transcricaoDisponivel())) throw new AppError(422, "A transcrição automática (Whisper) não está instalada neste servidor. Cole a transcrição no campo e gere o passo a passo.");
  const texto = await transcrever(join(pastaUploads(), b.url.replace(/^\/files\//, "")));
  if (!texto) throw new AppError(422, "Não deu para transcrever este vídeo (muito longo ou sem áudio). Cole a transcrição.");
  return c.json({ texto });
});

/** Transcrição → { passos (vão como blocos "passo"), checklist (vai para o checklist) , origem }. */
conteudoRoutes.post("/passos", async (c) => {
  semAcesso(c);
  const b = await body(c, z.object({ texto: z.string().trim().min(40, "Transcrição curta demais.").max(60_000), titulo: z.string().max(200).optional() }));
  const chave = await chaveIA();
  if (!chave) return c.json({ ...passosDaTranscricao(b.texto), origem: "heuristica" });
  const r = await new Anthropic({ apiKey: chave.chave }).messages.create({
    model: MODELO, max_tokens: 3000,
    system: adaptar("Você transforma a transcrição de um vídeo de treinamento da Place2u (assessoria de marketplace: Mercado Livre, Shopee, Amazon, TikTok Shop) num passo a passo prático em português do Brasil. Responda só com JSON: {\")passos\": [\"...\"], \"checklist\": [\"...\"]}. passos: 3 a 12 instruções claras e acionáveis, na ordem, cada uma começando por um verbo (onde clicar, o que preencher, o que conferir). checklist: 3 a 8 itens curtos e verificáveis do que precisa estar feito ao final. Não invente nada que não esteja na transcrição."),
    messages: [{ role: "user", content: `${b.titulo ? `Aula: ${b.titulo}\n\n` : ""}Transcrição:\n${b.texto.slice(0, 40_000)}` }],
  });
  const t = r.content.filter((x) => x.type === "text").map((x) => (x as { text: string }).text).join("\n");
  const m = t.match(/\{[\s\S]*\}/);
  if (!m) return c.json({ ...passosDaTranscricao(b.texto), origem: "heuristica" });
  const j = JSON.parse(m[0]) as { passos?: unknown; checklist?: unknown };
  const lista = (x: unknown, n: number) => (Array.isArray(x) ? x.map(String).map((s) => s.trim()).filter(Boolean).slice(0, n) : []);
  return c.json({ passos: lista(j.passos, 12), checklist: lista(j.checklist, 8).map((s) => s.slice(0, 200)), origem: "ia" });
});
