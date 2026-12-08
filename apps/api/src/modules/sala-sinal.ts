/**
 * PlaceMeet nativo — sinalização WebRTC (quando não há LiveKit): os navegadores conversam ponto a ponto; a API só troca
 * ofertas/respostas/candidatos ICE entre quem está na mesma sala. Nada de mídia passa por aqui.
 *  ws://…/api/public/sala/<codigo>/sinal?nome=…   (equipe: cookie de sessão identifica)
 *  mensagens: {t:"bem-vindo", eu, pares:[{id,nome,equipe,consente}]} · {t:"entrou", par} · {t:"saiu", id} · {t:"sinal", de, dados}
 *  leitura ao vivo: ?consente=1 = o convidado autorizou a leitura automática (fala, voz e expressão);
 *   {t:"fala", texto} → só para a equipe, e só de quem consentiu · {t:"consente", valor} → muda e avisa a sala
 *  PlacePay: o servidor empurra {t:"placepay", token|null} aos convidados (abre/fecha o checkout por cima do vídeo) e
 *   {t:"placepay-status", token, status, msg} a todos (pago, "já paguei"). Quem entra depois recebe o checkout aberto.
 *  ponytail: malha P2P serve bem até ~4 pessoas (reunião de cliente). Sala grande/gravação de vídeo composto = LiveKit.
 */
import type { Server as HttpServer } from "node:http";
import { WebSocketServer, type WebSocket } from "ws";
import { sql } from "../db.ts";
import { loadViewer, COOKIE } from "../lib/auth.ts";

interface Par { id: string; nome: string; equipe: boolean; consente: boolean; ws: WebSocket }
const info = (p: Par) => ({ id: p.id, nome: p.nome, equipe: p.equipe, consente: p.consente });
const salas = new Map<string, Map<string, Par>>();
const envia = (ws: WebSocket, m: unknown) => { if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(m)); };
/** checkout do PlacePay aberto na tela do cliente, por sala (some quando fecha ou a sala esvazia) */
const checkoutAberto = new Map<string, string>();

/** PlacePay → sala: abre (token) ou fecha (null) o checkout na tela dos convidados. Devolve quantos convidados receberam. */
export function mostrarCheckoutNaSala(codigo: string, token: string | null): number {
  if (token) checkoutAberto.set(codigo, token); else checkoutAberto.delete(codigo);
  let n = 0;
  for (const p of salas.get(codigo)?.values() ?? []) { envia(p.ws, { t: "placepay", token }); if (!p.equipe) n++; }
  return n;
}
/** PlacePay → sala: avisa todos (equipe e cliente) de uma mudança de status do pagamento. */
export function avisarSalaPlacePay(codigo: string, m: { token: string; status: string; msg: string }) {
  for (const p of salas.get(codigo)?.values() ?? []) envia(p.ws, { t: "placepay-status", ...m });
}
export const convidadosNaSala = (codigo: string) => [...(salas.get(codigo)?.values() ?? [])].filter((p) => !p.equipe).length;

export function ligarSinalizacao(server: HttpServer) {
  const wss = new WebSocketServer({ noServer: true });
  server.on("upgrade", async (req, socket, head) => {
    const url = new URL(req.url ?? "/", "http://x");
    const m = /^\/api\/public\/sala\/([A-Za-z0-9]+)\/sinal$/.exec(url.pathname);
    if (!m) return; // não é nosso (o Vite dev não passa por aqui)
    const codigo = m[1];
    const [ev] = await sql`SELECT 1 FROM eventos WHERE sala = ${codigo} AND status <> 'cancelado'`.catch(() => []);
    if (!ev) { socket.write("HTTP/1.1 404 Not Found\r\n\r\n"); socket.destroy(); return; }
    const cookie = /(?:^|;\s*)p2u_session=([^;]+)/.exec(req.headers.cookie ?? "")?.[1];
    const v = cookie ? await loadViewer(decodeURIComponent(cookie)).catch(() => null) : null;
    const nome = (v?.nome ?? url.searchParams.get("nome") ?? "Convidado").slice(0, 80);
    wss.handleUpgrade(req, socket, head, (ws) => {
      const sala = salas.get(codigo) ?? new Map<string, Par>(); salas.set(codigo, sala);
      const eu: Par = { id: Math.random().toString(36).slice(2, 10), nome, equipe: !!v, consente: url.searchParams.get("consente") === "1", ws };
      envia(ws, { t: "bem-vindo", eu: info(eu), pares: [...sala.values()].map(info) });
      for (const p of sala.values()) envia(p.ws, { t: "entrou", par: info(eu) });
      sala.set(eu.id, eu);
      const aberto = checkoutAberto.get(codigo); if (aberto) envia(ws, { t: "placepay", token: aberto });
      ws.on("message", (raw) => {
        let msg: any; try { msg = JSON.parse(String(raw)); } catch { return; }
        if (msg?.t === "sinal" && typeof msg.para === "string") { const alvo = sala.get(msg.para); if (alvo) envia(alvo.ws, { t: "sinal", de: eu.id, dados: msg.dados }); }
        else if (msg?.t === "fala" && typeof msg.texto === "string" && (eu.consente || eu.equipe)) { const texto = msg.texto.slice(0, 2000); for (const p of sala.values()) if (p.equipe && p !== eu) envia(p.ws, { t: "fala", de: eu.id, nome: eu.nome, texto }); }
        else if (msg?.t === "consente" && typeof msg.valor === "boolean") { eu.consente = msg.valor; for (const p of sala.values()) if (p !== eu) envia(p.ws, { t: "consente", id: eu.id, valor: eu.consente }); }
      });
      ws.on("close", () => { sala.delete(eu.id); for (const p of sala.values()) envia(p.ws, { t: "saiu", id: eu.id }); if (!sala.size) { salas.delete(codigo); checkoutAberto.delete(codigo); } });
    });
  });
  void COOKIE;
}
