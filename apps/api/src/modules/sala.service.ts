/**
 * PlaceMeet — sala de vídeo própria da Place2u, em cima do LiveKit (WebRTC). Cada evento tem `sala` (código curto); o link é
 * PUBLIC_URL/sala/<codigo>. Aqui só emitimos o token de entrada (a mídia passa pelo servidor LiveKit, não pela API).
 * Sem LIVEKIT_* configurado: `salaAtiva()` = false e a página explica o que falta.
 */
import { AccessToken } from "livekit-server-sdk";
import { urlBase } from "../plataforma/consultorias.service.ts";
import { env } from "../env.ts";

export const salaAtiva = () => !!(env.LIVEKIT_URL && env.LIVEKIT_API_KEY && env.LIVEKIT_API_SECRET);
export const linkSala = (sala: string | null | undefined) => (sala ? `${urlBase()}/sala/${sala}` : null);

/** Token para entrar na sala `codigo` como `nome`. Equipe = pode gravar/admin; cliente = publica e assiste. */
export async function tokenSala(codigo: string, identidade: string, nome: string, equipe: boolean): Promise<string> {
  const at = new AccessToken(env.LIVEKIT_API_KEY!, env.LIVEKIT_API_SECRET!, { identity: identidade, name: nome, ttl: "4h" });
  at.addGrant({ room: codigo, roomJoin: true, canPublish: true, canSubscribe: true, canPublishData: true, roomAdmin: equipe, roomRecord: equipe, canUpdateOwnMetadata: equipe }); // metadata: avisar a sala de que está gravando
  return at.toJwt();
}
