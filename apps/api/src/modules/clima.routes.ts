/**
 * O dia lá fora, no fundo do Início. Só consulta o serviço de previsão depois que a gestão escolhe a cidade da casa;
 * o que sai daqui é a coordenada da cidade, uma vez por hora (o resultado fica guardado na memória). Falhou, a tela segue sem previsão.
 *  GET /  { cidade, tempo, edita, cidades? }   PUT / { cidade: id | null }  (gestão)
 */
import { Hono } from "hono";
import { z } from "zod";
import { clima as C } from "@place2u/domain";
import { sql } from "../db.ts";
import { audit } from "../lib/audit.ts";
import { pessoaDe } from "../lib/auth.ts";
import { AppError, body, forbidden } from "../lib/http.ts";
import { urlBase } from "../plataforma/consultorias.service.ts";

export const climaRoutes = new Hono();
type Buscar = (url: string) => Promise<unknown>;
const padrao: Buscar = async (url) => {
  const r = await fetch(url, { headers: { "user-agent": `PlacePrime/1.0 ${urlBase()}` }, signal: AbortSignal.timeout(5000) });
  if (!r.ok) throw new Error(`previsão ${r.status}`);
  return r.json();
};
let buscar = padrao;
/** testes: troca a consulta externa */
export const definirBuscaClima = (f: Buscar | null) => { buscar = f ?? padrao; memoria.clear(); };
const HORA = 3_600_000, memoria = new Map<string, { em: number; dados: unknown; tentou: number }>();

async function tempoDe(id: string): Promise<C.Tempo | null> {
  const cid = C.CIDADES.find((c) => c.id === id); if (!cid) return null;
  const agora = Date.now(), m = memoria.get(id) ?? { em: 0, dados: null, tentou: 0 };
  if (agora - m.em > HORA && agora - m.tentou > 5 * 60_000) {
    memoria.set(id, { ...m, tentou: agora }); // quem chega junto não repete a consulta
    try { memoria.set(id, { em: agora, dados: await buscar(`https://api.met.no/weatherapi/locationforecast/2.0/compact?lat=${cid.lat}&lon=${cid.lon}`), tentou: agora }); }
    catch (e) { console.warn("[clima]", (e as Error).message); }
  }
  return C.lerPrevisao(memoria.get(id)?.dados, new Date());
}
const escolhida = async () => ((await sql<{ valor: { cidade?: string } }[]>`SELECT valor FROM config WHERE chave = 'clima'`)[0]?.valor?.cidade ?? null);

climaRoutes.get("/", async (c) => {
  const id = await escolhida(), edita = pessoaDe(c.get("viewer")).gestao;
  return c.json({ cidade: C.CIDADES.find((x) => x.id === id)?.nome ?? null, cidade_id: id, tempo: id ? await tempoDe(id) : null, edita, cidades: edita ? C.CIDADES.map(({ id, nome }) => ({ id, nome })) : undefined });
});
climaRoutes.put("/", async (c) => {
  const v = c.get("viewer"); if (!pessoaDe(v).gestao) throw forbidden("Só a gestão escolhe a cidade.");
  const { cidade } = await body(c, z.object({ cidade: z.string().max(40).nullable() }));
  if (cidade && !C.CIDADES.some((x) => x.id === cidade)) throw new AppError(422, "Escolha uma cidade da lista.");
  const antes = await escolhida();
  await sql`INSERT INTO config (chave, valor) VALUES ('clima', ${sql.json({ cidade })}) ON CONFLICT (chave) DO UPDATE SET valor = EXCLUDED.valor`;
  await audit(sql, { userId: v.userId, entidade: "config", entidadeId: "clima", acao: "editar", antes: { cidade: antes }, depois: { cidade } });
  return c.json({ ok: true });
});
