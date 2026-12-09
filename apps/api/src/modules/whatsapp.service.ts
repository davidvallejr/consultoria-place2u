/**
 * WhatsApp "como no Litoral": sessão igual ao WhatsApp Web (biblioteca Baileys), pareada por QR Code no painel (/whatsapp).
 * Uma sessão só (o número da Place2u), credenciais em data/whatsapp. Reconecta sozinha em queda de rede; logout no celular
 * apaga as credenciais e volta a pedir QR. Só envia texto (é o que os avisos precisam).
 * Grupos: mensagens de texto dos grupos marcados em /duvidas entram em mensagens_grupo (duvidas.service), o resto é ignorado.
 */
import { mkdir, rm } from "node:fs/promises";
import { join } from "node:path";
import { existsSync } from "node:fs";
import QRCode from "qrcode";
import { env } from "../env.ts";
import { comTenant, sql, tenantAtual, type Tenant } from "../db.ts";

interface Sessao { sock: any; status: "conectando" | "qr" | "conectado" | "desconectado"; qr: string | null; numero: string | null; erro: string | null }
// white label: uma sessão por consultoria (o número dela), credenciais em data/whatsapp (Place2u) ou data/whatsapp-t/<slug>
const sessoes = new Map<string, Sessao>();
const desligandoDeProposito = new Set<string>();
const pastaDe = (t: Tenant) => (t.schema === "public" ? join(env.UPLOAD_DIR, "..", "whatsapp") : join(env.UPLOAD_DIR, "..", "whatsapp-t", t.slug));
const sessaoAtual = () => sessoes.get(tenantAtual().slug) ?? null;

export function statusWhatsApp() {
  const sessao = sessaoAtual();
  return { status: sessao?.status ?? "desconectado", qr: sessao?.status === "qr" ? sessao.qr : null, numero: sessao?.numero ?? null, erro: sessao?.erro ?? null };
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
  const t = tenantAtual(), PASTA = pastaDe(t);
  const atual = sessoes.get(t.slug);
  if (atual && atual.status !== "desconectado") return;
  const baileys: any = await import("@whiskeysockets/baileys");
  const makeWASocket = baileys.default?.default ?? baileys.default ?? baileys.makeWASocket;
  const { useMultiFileAuthState, DisconnectReason, fetchLatestBaileysVersion, fetchLatestWaWebVersion } = baileys;
  await mkdir(PASTA, { recursive: true });
  const { state, saveCreds } = await useMultiFileAuthState(PASTA);
  // número já pareado usa a versão de sempre (trocar a versão numa sessão viva quebra a criptografia); pareamento novo precisa da versão viva
  const version = state.creds?.me?.id ? await versaoWhatsWeb(fetchLatestBaileysVersion) : await versaoWhatsWeb(fetchLatestWaWebVersion, fetchLatestBaileysVersion);
  const silencioso: any = { level: "silent", child: () => silencioso, trace() {}, debug() {}, info() {}, warn() {}, error() {}, fatal() {} };
  const sock = makeWASocket({ auth: state, version, printQRInTerminal: false, browser: [t.schema === "public" ? "Agenda Place2u" : t.nome.slice(0, 40), "Chrome", "1.0"], logger: silencioso, markOnlineOnConnect: false, syncFullHistory: false });
  const s: Sessao = { sock, status: "conectando", qr: null, numero: null, erro: null };
  let jaConectou = false;
  sessoes.set(t.slug, s);
  sock.ev.on("creds.update", saveCreds);
  // mensagens recebidas: entram na caixa (conversa pelo número de cadastro) e podem ter resposta automática
  sock.ev.on("messages.upsert", (ev: any) => comTenant(t, async () => { // o que chega do celular volta para o schema desta consultoria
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
          if (cliente && (texto || midia)) {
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
          if (cv) await aoRespostaEquipe(cv.id, "Número da Place2u", em);
          continue;
        }
        const texto: string = msg.conversation ?? msg.extendedTextMessage?.text ?? msg.imageMessage?.caption ?? "";
        const { aoReceber } = await import("./conversas.service.ts");
        const resposta = await aoReceber(fone, texto || midia || "(mídia)", m.pushName ?? null, m.key?.id ?? null);
        if (resposta) await sock.sendMessage(jid, { text: resposta });
      } catch (e) { console.error("[whatsapp entrada]", (e as Error).message); }
    }
  }));
  sock.ev.on("connection.update", (u: any) => comTenant(t, async () => {
    if (u.qr) { s.status = "qr"; s.qr = await QRCode.toDataURL(u.qr, { margin: 1, width: 320 }); }
    if (u.connection === "open") {
      jaConectou = true;
      s.status = "conectado"; s.qr = null; s.erro = null; s.numero = String(sock.user?.id ?? "").split(":")[0].split("@")[0] || null;
      console.log(`[whatsapp] conectado como ${s.numero}`);
      void gruposDoWhatsApp().then(async (gs) => (await import("./duvidas.service.ts")).sincronizarGrupos(gs)).catch((e) => console.error("[whatsapp grupos]", (e as Error).message));
    }
    if (u.connection === "close") {
      const saiu = u.lastDisconnect?.error?.output?.statusCode === DisconnectReason?.loggedOut;
      s.status = "desconectado"; s.qr = null; s.erro = saiu ? "O número foi desconectado no celular. Conecte de novo." : null;
      sessoes.delete(t.slug);
      const proposital = desligandoDeProposito.delete(t.slug);
      // logout ou QR nunca lido: esquece as credenciais (senão fica em laço gerando código); queda de rede: reconecta em 5 s
      if (saiu || !jaConectou) await rm(PASTA, { recursive: true, force: true }).catch(() => {});
      else if (!proposital) setTimeout(() => void comTenant(t, () => conectarWhatsApp()).catch((e) => console.error("[whatsapp] reconectar:", (e as Error).message)), 5_000);
    }
  }));
}

export async function desconectarWhatsApp() {
  const t = tenantAtual(), sessao = sessoes.get(t.slug);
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

/** Grupos em que o número da Place2u participa. */
export async function gruposDoWhatsApp(): Promise<{ jid: string; nome: string }[]> {
  const sessao = sessaoAtual(), sock = sessao?.status === "conectado" ? sessao.sock : null;
  if (!sock) throw new Error("WhatsApp desconectado: conecte o número em Configurações › WhatsApp.");
  const gs: Record<string, { id: string; subject?: string }> = await sock.groupFetchAllParticipating();
  return Object.values(gs).map((g) => ({ jid: g.id, nome: g.subject || g.id }));
}
