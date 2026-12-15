/**
 * WhatsApp "como no Litoral": sessão igual ao WhatsApp Web (biblioteca Baileys), pareada por QR Code no painel (/whatsapp).
 * Uma sessão só (o número da Place2u), credenciais em data/whatsapp. Reconecta sozinha em queda de rede; logout no celular
 * apaga as credenciais e volta a pedir QR. Só envia texto (é o que os avisos precisam).
 * Grupos: mensagens de texto dos grupos marcados em /duvidas entram em mensagens_grupo (duvidas.service), o resto é ignorado.
 */
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { existsSync } from "node:fs";
import QRCode from "qrcode";
import { mascararDados, whatsapp as W } from "@place2u/domain";
import { env } from "../env.ts";
import { descartarAtrasados, mensagensLigadas } from "../lib/mensagens.ts";
import { comTenant, sql, tenantAtual, type Tenant } from "../db.ts";

interface Sessao { sock: any; status: "conectando" | "qr" | "conectado" | "desconectado"; qr: string | null; numero: string | null; erro: string | null }
// white label: uma sessão por consultoria (o número dela), credenciais em data/whatsapp (Place2u) ou data/whatsapp-t/<slug>
const sessoes = new Map<string, Sessao>();
/** abrindo a conexão (antes de o socket existir): dois cliques não abrem duas sessões */
const abrindo = new Set<string>();
const ultimoErro = new Map<string, string>(), tentativas = new Map<string, number>();
const desligandoDeProposito = new Set<string>();
const pastaDe = (t: Tenant) => (t.schema === "public" ? join(env.UPLOAD_DIR, "..", "whatsapp") : join(env.UPLOAD_DIR, "..", "whatsapp-t", t.slug));
const sessaoAtual = () => sessoes.get(tenantAtual().slug) ?? null;

export function statusWhatsApp() {
  const sessao = sessaoAtual();
  return { status: sessao?.status ?? (abrindo.has(tenantAtual().slug) ? "conectando" as const : "desconectado" as const), qr: sessao?.status === "qr" ? sessao.qr : null, numero: sessao?.numero ?? null, erro: sessao?.erro ?? ultimoErro.get(tenantAtual().slug) ?? null };
}
export const whatsappConectado = () => sessaoAtual()?.status === "conectado";

/** Versão do WhatsApp Web para o pareamento: a viva (site do WhatsApp) → a do pacote → a embutida. */
async function versaoWhatsWeb(...fontes: (() => Promise<{ version?: number[] }>)[]): Promise<number[] | undefined> {
  for (const f of fontes) {
    const r = await Promise.race([f().catch(() => null), new Promise<null>((ok) => setTimeout(() => ok(null), 8_000).unref())]);
    if (r?.version?.length) return r.version;
  }
  return undefined;
}

export async function conectarWhatsApp(): Promise<void> {
  const t = tenantAtual(), atual = sessoes.get(t.slug);
  if (abrindo.has(t.slug) || (atual && atual.status !== "desconectado")) return;
  abrindo.add(t.slug); ultimoErro.delete(t.slug); desligandoDeProposito.delete(t.slug);
  try { await abrir(t); } catch (e) { ultimoErro.set(t.slug, "Não deu para abrir a conexão agora. Tente de novo."); throw e; } finally { abrindo.delete(t.slug); }
}
async function abrir(t: Tenant): Promise<void> {
  const PASTA = pastaDe(t);
  const baileys: any = await import("@whiskeysockets/baileys");
  const makeWASocket = baileys.default?.default ?? baileys.default ?? baileys.makeWASocket;
  const { useMultiFileAuthState, fetchLatestBaileysVersion, fetchLatestWaWebVersion } = baileys;
  await mkdir(PASTA, { recursive: true });
  const { state, saveCreds } = await useMultiFileAuthState(PASTA);
  // número já pareado usa a versão de sempre (trocar a versão numa sessão viva quebra a criptografia); pareamento novo precisa da versão viva
  const jaPareado = !!state.creds?.me?.id, arqVersao = join(PASTA, "versao.json");
  const guardada = jaPareado ? await readFile(arqVersao, "utf8").then((x) => JSON.parse(x) as number[]).catch(() => null) : null;
  const version = guardada ?? (jaPareado ? await versaoWhatsWeb(fetchLatestBaileysVersion) : await versaoWhatsWeb(fetchLatestWaWebVersion, fetchLatestBaileysVersion));
  if (version && !guardada) await writeFile(arqVersao, JSON.stringify(version)).catch(() => {});
  const silencioso: any = { level: "silent", child: () => silencioso, trace() {}, debug() {}, info() {}, warn() {}, error() {}, fatal() {} };
  const sock = makeWASocket({ auth: state, version, printQRInTerminal: false, browser: [t.schema === "public" ? "Agenda Place2u" : t.nome.slice(0, 40), "Chrome", "1.0"], logger: silencioso, markOnlineOnConnect: false, syncFullHistory: false });
  const s: Sessao = { sock, status: "conectando", qr: null, numero: null, erro: null };
  sessoes.set(t.slug, s);
  // em fila: a conexão só reabre depois que o pareamento foi gravado
  let gravando: Promise<unknown> = Promise.resolve();
  sock.ev.on("creds.update", () => { gravando = gravando.then(() => saveCreds()).catch((e: Error) => console.error("[whatsapp] gravar credenciais:", e.message)); });
  // mensagens recebidas: entram na caixa (conversa pelo número de cadastro) e podem ter resposta automática
  sock.ev.on("messages.upsert", (ev: any) => comTenant(t, async () => { // o que chega do celular volta para o schema desta consultoria
    // venda ganha: o cliente respondeu à apresentação da Place2u → o link do onboarding sai (mesmo com o módulo desligado)
    for (const m of ev.type === "notify" ? ev.messages ?? [] : []) {
      const jid: string = m.key?.remoteJid ?? "";
      if (m.key?.fromMe || !jid.endsWith("@s.whatsapp.net")) continue;
      const msg = m.message ?? {}, texto: string = msg.conversation ?? msg.extendedTextMessage?.text ?? "";
      const fone = (m.key?.senderPn ?? jid).split("@")[0].split(":")[0].replace(/\D/g, "");
      if (fone) await import("./onboarding.service.ts").then((o) => o.respostaAoConvite(fone, texto || "(áudio ou imagem)")).catch((e: Error) => console.error("[whatsapp] convite:", e.message));
    }
    if (!(await mensagensLigadas().catch(() => false))) return; // módulo desligado: nada é guardado nem respondido
    for (const m of ev.messages ?? []) {
      try {
        const jid: string = m.key?.remoteJid ?? "";
        const doNumero = !!m.key?.fromMe; // alguém respondeu pelo próprio celular da Place2u
        if (!jid || (ev.type !== "notify" && !doNumero)) continue;
        const em = m.messageTimestamp ? new Date(Number(m.messageTimestamp) * 1000) : new Date();
        const msg = m.message ?? {};
        const midia = msg.audioMessage ? "(áudio)" : msg.imageMessage ? `(imagem) ${msg.imageMessage.caption ?? ""}`.trim() : msg.videoMessage ? "(vídeo)" : msg.documentMessage ? "(documento)" : "";
        const { aoMensagemCliente, aoRespostaEquipe, clienteDoGrupo } = await import("./atendimento.service.ts");
        if (jid.endsWith("@g.us")) { // grupo: dúvidas (só texto, grupo marcado) + fila de atendimento (grupo vinculado a cliente)
          const texto: string = msg.conversation ?? msg.extendedTextMessage?.text ?? "";
          const autor: string = m.key?.participantPn ?? m.key?.participant ?? "";
          const fone = autor.endsWith("@s.whatsapp.net") ? autor.split("@")[0]!.split(":")[0]! : null;
          const { aoReceberNoGrupo, ehDaEquipe } = await import("./duvidas.service.ts");
          if (texto && !doNumero && ev.type === "notify") await aoReceberNoGrupo({ grupo: jid, texto, autor_nome: m.pushName ?? null, autor_fone: fone, wa_id: m.key?.id ?? null });
          const cliente = await clienteDoGrupo(jid);
          if (cliente && (texto || midia)) { // central de atendimento: o grupo do cliente fica inteiro (cliente, equipe e o número da Place2u)
            const daEquipe = doNumero || (!!fone && (await ehDaEquipe(fone)));
            await sql`INSERT INTO mensagens_grupo (grupo_jid, wa_id, autor_nome, da_equipe, texto, recebida_em) VALUES (${jid}, ${m.key?.id ?? null}, ${doNumero ? "Place2u" : (m.pushName ?? null)}, ${daEquipe}, ${mascararDados(texto || midia).slice(0, 2000)}, ${em})
              ON CONFLICT (wa_id) DO UPDATE SET da_equipe = mensagens_grupo.da_equipe OR EXCLUDED.da_equipe`.catch((e) => console.error("[central] guardar:", (e as Error).message));
          }
          if (cliente && (texto || midia)) {
            if (doNumero && ehComunicado(jid, texto)) continue; // relatório ou plano enviado não responde a pergunta que está aberta
            if (doNumero || (fone && (await ehDaEquipe(fone)))) await aoRespostaEquipe(jid, doNumero ? "Número da Place2u" : m.pushName ?? null, em);
            else if (ev.type === "notify") await aoMensagemCliente({ origem: "grupo", chat: jid, cliente_id: cliente, texto: texto || midia });
          }
          continue;
        }
        if (!jid.endsWith("@s.whatsapp.net")) continue; // status e canais ficam de fora
        const fone = (m.key?.senderPn ?? jid).split("@")[0].split(":")[0].replace(/\D/g, "");
        if (!fone) continue;
        if (doNumero) { // resposta digitada direto no celular: conta como 1ª resposta da conversa
          const [cv] = await sql<{ id: string }[]>`SELECT id FROM conversas WHERE telefone = ${fone}`;
          if (cv && !ehComunicado(fone, msg.conversation ?? msg.extendedTextMessage?.text ?? "")) await aoRespostaEquipe(cv.id, "Número da Place2u", em);
          continue;
        }
        const texto: string = msg.conversation ?? msg.extendedTextMessage?.text ?? msg.imageMessage?.caption ?? "";
        const { aoReceber } = await import("./conversas.service.ts");
        const resposta = await aoReceber(fone, texto || midia || "(mídia)", m.pushName ?? null, m.key?.id ?? null);
        if (resposta) await sock.sendMessage(jid, { text: resposta });
      } catch (e) { console.error("[whatsapp entrada]", (e as Error).message); }
    }
  }));
  // recibos: conversa direta vem com o estado da mensagem (3 entregue, 4 lida, 5 ouvida); grupo vem por participante
  const recibo = (id: string | null | undefined, r: "entregue" | "lido") => import("./comunicacao.service.ts").then((c) => c.reciboDoWhatsApp(id, r)).catch((e: Error) => console.error("[whatsapp] recibo:", e.message));
  sock.ev.on("messages.update", (us: any[]) => comTenant(t, async () => { for (const u of us ?? []) { const st = Number(u.update?.status ?? 0); if (u.key?.fromMe && st >= 3) await recibo(u.key.id, st >= 4 ? "lido" : "entregue"); } }));
  sock.ev.on("message-receipt.update", (us: any[]) => comTenant(t, async () => { for (const u of us ?? []) if (u.key?.fromMe) await recibo(u.key.id, "entregue"); }));
  sock.ev.on("connection.update", (u: any) => comTenant(t, async () => {
    if (u.qr) { s.status = "qr"; s.qr = await QRCode.toDataURL(u.qr, { margin: 1, width: 320 }); }
    if (u.connection === "open") {
      tentativas.delete(t.slug); ultimoErro.delete(t.slug);
      if (!(await readFile(join(PASTA, "estreou")).catch(() => null))) { // 1ª conexão deste número
        await descartarAtrasados().catch((e) => console.error("[whatsapp] atrasados:", (e as Error).message));
        await writeFile(join(PASTA, "estreou"), "1").catch(() => {});
      }
      s.status = "conectado"; s.qr = null; s.erro = null; s.numero = String(sock.user?.id ?? "").split(":")[0].split("@")[0] || null;
      console.log(`[whatsapp] conectado como ${s.numero}`);
      void gruposDoWhatsApp().then(async (gs) => (await import("./duvidas.service.ts")).sincronizarGrupos(gs)).catch((e) => console.error("[whatsapp grupos]", (e as Error).message));
    }
    if (u.connection === "close") {
      await gravando;
      const codigo = u.lastDisconnect?.error?.output?.statusCode as number | undefined;
      const r = W.aoFechar({ codigo, pareado: !!state.creds?.me?.id, proposital: desligandoDeProposito.delete(t.slug) });
      s.status = "desconectado"; s.qr = null;
      if (sessoes.get(t.slug) === s) sessoes.delete(t.slug);
      if (r.erro) ultimoErro.set(t.slug, r.erro);
      console.log(`[whatsapp] fechou (${codigo ?? "sem código"}): ${r.acao}`);
      const voltar = () => conectarWhatsApp().catch((e) => console.error("[whatsapp] reconectar:", (e as Error).message));
      if (r.acao === "apagar") await rm(PASTA, { recursive: true, force: true }).catch(() => {});
      else if (r.acao === "ja") await voltar();
      else if (r.acao === "religar") {
        if (codigo === 405) await rm(arqVersao, { force: true }).catch(() => {}); // versão recusada: busca outra
        const n = tentativas.get(t.slug) ?? 0; tentativas.set(t.slug, n + 1);
        setTimeout(() => void comTenant(t, voltar), W.esperaReligar(n)).unref();
      }
    }
  }));
}

export async function desconectarWhatsApp() {
  const t = tenantAtual(), sessao = sessoes.get(t.slug);
  ultimoErro.delete(t.slug);
  if (!sessao) return;
  desligandoDeProposito.add(t.slug);
  try { await sessao.sock.logout(); } catch { /* já caiu */ }
  sessoes.delete(t.slug);
  await rm(pastaDe(t), { recursive: true, force: true }).catch(() => {});
}

/** No boot: cada consultoria com credenciais salvas religa sem pedir QR. */
export async function religarWhatsApp() {
  const { consultoriasEmUso } = await import("../plataforma/consultorias.service.ts");
  for (const t of await consultoriasEmUso().catch(() => [] as Tenant[]))
    if (existsSync(join(pastaDe(t), "creds.json"))) void comTenant(t, () => conectarWhatsApp()).catch((e) => console.error(`[whatsapp] religar ${t.slug}:`, (e as Error).message));
}

/** Comunicados do sistema (Enviar para o cliente) voltam como mensagem do próprio número; sem isto fechariam a pergunta aberta do cliente. */
const comunicados = new Map<string, number>();
const chaveComunicado = (destino: string, texto: string) => `${tenantAtual().slug}|${destino}|${texto.trim()}`;
export function semContarComoResposta(destino: string, texto: string) {
  const agora = Date.now();
  for (const [k, ate] of comunicados) if (ate < agora) comunicados.delete(k);
  comunicados.set(chaveComunicado(destino, texto), agora + 2 * 60_000);
}
const ehComunicado = (destino: string, texto: string) => (comunicados.get(chaveComunicado(destino, texto)) ?? 0) > Date.now();

/** Envia texto para um número (E.164 sem "+") ou para um grupo (jid "…@g.us"). Lança se desconectado ou se o número não tem WhatsApp. */
export async function enviarWhatsApp(destino: string, texto: string): Promise<string | null> {
  const sessao = sessaoAtual(), sock = sessao?.status === "conectado" ? sessao.sock : null;
  if (!sock) throw new Error("canal desligado (WhatsApp sem sessão: conecte em /whatsapp)");
  if (destino.endsWith("@g.us")) return (await sock.sendMessage(destino, { text: texto }))?.key?.id ?? null; // grupo do cliente
  const [r] = await sock.onWhatsApp(destino);
  if (!r?.exists) throw new Error(`O número ${destino} não tem WhatsApp.`);
  const msg = await sock.sendMessage(r.jid, { text: texto });
  return msg?.key?.id ?? null;
}

/** O que sai sozinho (automações, régua de cobrança, avisos): só com o módulo Mensagens ligado, menos a entrada do cliente. */
export async function enviarAutomatico(destino: string, texto: string, entrada = false): Promise<string | null> {
  // a entrada do cliente (apresentação, link do onboarding, lembretes e agenda aberta) sai mesmo com o módulo desligado
  if (!entrada && !(await mensagensLigadas())) throw new Error("canal desligado (módulo Mensagens desligado)");
  return enviarWhatsApp(destino, texto);
}

/** Grupos em que o número da Place2u participa. */
export async function gruposDoWhatsApp(): Promise<{ jid: string; nome: string }[]> {
  const sessao = sessaoAtual(), sock = sessao?.status === "conectado" ? sessao.sock : null;
  if (!sock) throw new Error("WhatsApp desconectado: conecte o número em Configurações › WhatsApp.");
  const gs: Record<string, { id: string; subject?: string }> = await sock.groupFetchAllParticipating();
  return Object.values(gs).map((g) => ({ jid: g.id, nome: g.subject || g.id }));
}
