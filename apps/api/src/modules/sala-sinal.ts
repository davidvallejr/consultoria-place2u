/**
 * PlaceMeet nativo — sinalização WebRTC (quando não há LiveKit): os navegadores conversam ponto a ponto; a API só troca
 * ofertas/respostas/candidatos ICE entre quem está na mesma sala. Nada de mídia passa por aqui.
 *  ws://…/api/public/sala/<codigo>/sinal?nome=…   (equipe: cookie de sessão identifica)
 *  mensagens: {t:"bem-vindo", eu, pares:[{id,nome,equipe}]} · {t:"entrou", par} · {t:"saiu", id} · {t:"sinal", de, dados}
 *  ponytail: malha P2P serve bem até ~4 pessoas (reunião de cliente). Sala grande/gravação de vídeo composto = LiveKit.
 */
import type { Server as HttpServer } from "node:http";
import { WebSocketServer, type WebSocket } from "ws";
import { sql } from "../db.ts";
import { loadViewer, COOKIE } from "../lib/auth.ts";

interface Par { id: string; nome: string; equipe: boolean; ws: WebSocket }
const salas = new Map<string, Map<string, Par>>();
const envia = (ws: WebSocket, m: unknown) => { if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(m)); };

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
      const eu: Par = { id: Math.random().toString(36).slice(2, 10), nome, equipe: !!v, ws };
      envia(ws, { t: "bem-vindo", eu: { id: eu.id, nome, equipe: eu.equipe }, pares: [...sala.values()].map((p) => ({ id: p.id, nome: p.nome, equipe: p.equipe })) });
      for (const p of sala.values()) envia(p.ws, { t: "entrou", par: { id: eu.id, nome, equipe: eu.equipe } });
      sala.set(eu.id, eu);
      ws.on("message", (raw) => {
        let msg: any; try { msg = JSON.parse(String(raw)); } catch { return; }
        if (msg?.t === "sinal" && typeof msg.para === "string") { const alvo = sala.get(msg.para); if (alvo) envia(alvo.ws, { t: "sinal", de: eu.id, dados: msg.dados }); }
      });
      ws.on("close", () => { sala.delete(eu.id); for (const p of sala.values()) envia(p.ws, { t: "saiu", id: eu.id }); if (!sala.size) salas.delete(codigo); });
    });
  });
  void COOKIE;
}
