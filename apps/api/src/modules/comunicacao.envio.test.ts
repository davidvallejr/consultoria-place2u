/** Envio de verdade num banco descartável, com o WhatsApp trocado por um falso. Roda dentro de `npm run test:rotas` (TESTE_ENVIO_DB). */
import { beforeAll, describe, expect, it, vi } from "vitest";

const f = vi.hoisted(() => ({ h: {} as Record<string, any>, enviadas: [] as { para: string; texto: string }[], resposta: "ok" as "ok" | "sem_id" | "erro" }));
vi.mock("../env.ts", async (orig) => { const { mkdtempSync } = await import("node:fs"); const m = await orig<any>(); return { ...m, env: { ...m.env, UPLOAD_DIR: `${mkdtempSync("/tmp/envio-")}/uploads` } }; });
vi.mock("../lib/mensagens.ts", () => ({ mensagensLigadas: async () => true, descartarAtrasados: async () => 0 }));
vi.mock("@whiskeysockets/baileys", () => ({
  default: () => ({
    user: { id: "5513999990000:1@s.whatsapp.net" }, ev: { on: (n: string, fn: any) => { f.h[n] = fn; } }, logout: async () => {}, groupFetchAllParticipating: async () => ({}),
    onWhatsApp: async (n: string) => [{ exists: true, jid: `${n}@s.whatsapp.net` }],
    sendMessage: async (para: string, m: { text: string }) => {
      if (f.resposta === "erro") throw new Error("Timed Out");
      f.enviadas.push({ para, texto: m.text }); await new Promise((r) => setTimeout(r, 40));
      return f.resposta === "sem_id" ? undefined : { key: { id: `wa-${f.enviadas.length}-${Date.now()}` } };
    },
  }),
  useMultiFileAuthState: async () => ({ state: { creds: {} }, saveCreds: async () => {} }),
  fetchLatestBaileysVersion: async () => ({ version: [1, 0, 0] }), fetchLatestWaWebVersion: async () => ({ version: [2, 0, 0] }),
}));

describe.skipIf(!process.env.TESTE_ENVIO_DB)("envio para o cliente", async () => {
  if (!process.env.TESTE_ENVIO_DB) return;
  const { sql } = await import("../db.ts"), S = await import("./comunicacao.service.ts"), W = await import("./whatsapp.service.ts");
  const G = "grupo:envio@g.us";
  let v: any, k: any, outro: any, item: string;
  const ultima = async (ref: string) => (await sql`SELECT * FROM comunicacoes WHERE ref_id = ${ref} ORDER BY criado_em DESC LIMIT 1`)[0]!;
  const nova = async () => (await sql`INSERT INTO entregas (entregavel_id, por, nota) VALUES (${item}, 'Teste', 'nota') RETURNING id`)[0]!.id as string;
  const pedir = (ref: string, mais: object = {}) => S.pedirEnvio(v, { tipo: "entrega", ref, destino: G, texto: `Entrega pronta ${ref}`, ...mais });
  const vencer = (ref: string, intervalo = "1 minute") => sql`UPDATE comunicacoes SET agendado_para = now() - ${intervalo}::interval WHERE ref_id = ${ref} AND status = 'na_fila'`;
  const amanha = () => new Date(Date.now() + 86400_000).toISOString();

  beforeAll(async () => {
    const [u] = await sql`SELECT id, nome FROM usuarios WHERE papel = 'admin' LIMIT 1`;
    v = { userId: u!.id, nome: u!.nome, papel: "admin", especialistaId: null, agendaDeTodos: true, coordena: [] };
    const ks = await sql`SELECT DISTINCT ON (cliente_id) id, cliente_id FROM contratos WHERE status = 'ativo' ORDER BY cliente_id`;
    [k, outro] = ks as any;
    item = (await sql`INSERT INTO contrato_entregaveis (contrato_id, titulo) VALUES (${k.id}, 'Mapa da conta') RETURNING id`)[0]!.id;
    await sql`INSERT INTO whatsapp_grupos (jid, nome, cliente_id) VALUES ('envio@g.us', 'Do cliente', ${k.cliente_id}), ('alheio@g.us', 'De outro', ${outro.cliente_id})`;
    await W.conectarWhatsApp(); await f.h["connection.update"]({ connection: "open" });
  });

  it("envia ao grupo certo, só marca enviado com o número da mensagem, e não repete sem pedir", async () => {
    const ref = await nova(), r = await pedir(ref);
    expect(r.status).toBe("enviado"); expect(f.enviadas.at(-1)!.para).toBe("envio@g.us");
    expect((await ultima(ref)).wa_id).toBeTruthy();
    await expect(pedir(ref)).rejects.toThrow(/já recebeu/);
    expect((await pedir(ref, { reenviar: true })).status).toBe("enviado");
    expect((await sql`SELECT autor_usuario FROM mensagens_grupo WHERE wa_id = ${(await ultima(ref)).wa_id}`)[0]!.autor_usuario).toBe(v.userId);
  });
  it("dois cliques ao mesmo tempo saem uma vez", async () => {
    const ref = await nova(), antes = f.enviadas.length;
    const rs = await Promise.allSettled([pedir(ref), pedir(ref), pedir(ref)]);
    expect(rs.filter((x) => x.status === "fulfilled").length).toBe(1); expect(f.enviadas.length).toBe(antes + 1);
  });
  it("grupo de outro cliente, grupo interno e link sem senha no grupo são recusados", async () => {
    const ref = await nova(), antes = f.enviadas.length;
    await expect(pedir(ref, { destino: "grupo:alheio@g.us" })).rejects.toThrow(/não está ligado/);
    await expect(pedir(ref, { texto: "veja https://x.test/c/AbCd123456" })).rejects.toThrow(/sem senha/);
    await sql`UPDATE whatsapp_grupos SET tipo = 'interno' WHERE jid = 'envio@g.us'`;
    await expect(pedir(ref)).rejects.toThrow(/não está ligado/);
    await sql`UPDATE whatsapp_grupos SET tipo = 'cliente' WHERE jid = 'envio@g.us'`;
    await expect(S.pedirEnvio({ ...v, papel: "especialista", agendaDeTodos: false, especialistaId: "00000000-0000-0000-0000-000000000000" }, { tipo: "entrega", ref, destino: G, texto: "Entrega pronta" })).rejects.toThrow(/carteira/);
    expect(f.enviadas.length).toBe(antes);
  });
  it("agendado: duas rodadas juntas enviam uma vez; grupo que trocou de cliente não recebe", async () => {
    const a = await nova(); expect((await pedir(a, { agendado_para: amanha() })).status).toBe("na_fila"); await vencer(a);
    const antes = f.enviadas.length; await Promise.all([S.rodadaComunicacoes(), S.rodadaComunicacoes()]);
    expect(f.enviadas.length).toBe(antes + 1); expect((await ultima(a)).status).toBe("enviado");
    const b = await nova(); await pedir(b, { agendado_para: amanha() }); await vencer(b);
    await sql`UPDATE whatsapp_grupos SET cliente_id = ${outro.cliente_id} WHERE jid = 'envio@g.us'`;
    await S.rodadaComunicacoes(); expect((await ultima(b)).status).toBe("falhou"); expect(f.enviadas.length).toBe(antes + 1);
    await sql`UPDATE whatsapp_grupos SET cliente_id = ${k.cliente_id} WHERE jid = 'envio@g.us'`;
  });
  it("reunião remarcada ou cancelada derruba o aviso agendado com o horário antigo", async () => {
    const [esp] = await sql`SELECT especialista_id FROM contratos WHERE id = ${k.id}`;
    const ev = async (d: number) => (await sql`INSERT INTO eventos (tipo, titulo, especialista_id, cliente_id, contrato_id, inicio, fim, status) VALUES ('reuniao_cliente', 'Reunião', ${esp!.especialista_id}, ${k.cliente_id}, ${k.id}, now() + make_interval(days => ${d}), now() + make_interval(days => ${d}, hours => 1), 'marcado') RETURNING id`)[0]!.id as string;
    const antes = f.enviadas.length, a = await ev(400), b = await ev(401);
    for (const ref of [a, b]) { await S.pedirEnvio(v, { tipo: "reuniao", ref, destino: G, texto: "Sua reunião está marcada" , agendado_para: amanha() }); await vencer(ref); }
    await sql`UPDATE eventos SET inicio = inicio + interval '2 hours', fim = fim + interval '2 hours' WHERE id = ${a}`; await sql`UPDATE eventos SET status = 'cancelado' WHERE id = ${b}`;
    await S.rodadaComunicacoes();
    expect((await ultima(a)).erro).toMatch(/horário/); expect((await ultima(a)).status).toBe("cancelado"); expect((await ultima(b)).status).toBe("cancelado"); expect(f.enviadas.length).toBe(antes);
  });
  it("erro, falta de confirmação e queda no meio viram falha e nunca reenviam sozinhos", async () => {
    for (const r of ["erro", "sem_id"] as const) { f.resposta = r; const ref = await nova(); expect((await pedir(ref)).status).toBe("falhou"); }
    f.resposta = "ok"; const antes = f.enviadas.length, ref = await nova();
    await pedir(ref, { agendado_para: amanha() }); await sql`UPDATE comunicacoes SET status = 'enviando', iniciado_em = now() - interval '10 minutes' WHERE ref_id = ${ref}`;
    await S.rodadaComunicacoes(); expect((await ultima(ref)).status).toBe("falhou"); expect(f.enviadas.length).toBe(antes);
  });
  it("o comunicado não fecha a pergunta aberta do cliente; resposta de gente fecha; recibo do grupo é entrega, não leitura", async () => {
    await sql`INSERT INTO atendimentos (chat, origem, cliente_id, tipo, tema, sentimento, sinais, resumo, texto, classificado_por, status, recebida_em, prazo_em) VALUES ('envio@g.us', 'grupo', ${k.cliente_id}, 'duvida', 'plano', 'neutro', '{}', 'r', 't', 'regras', 'aberto', now() - interval '1 hour', now())`;
    const aberto = async () => (await sql`SELECT status FROM atendimentos WHERE chat = 'envio@g.us'`)[0]!.status;
    const ref = await nova(); await pedir(ref); const c = await ultima(ref);
    const eco = (id: string, texto: string) => f.h["messages.upsert"]({ type: "append", messages: [{ key: { remoteJid: "envio@g.us", fromMe: true, id }, message: { extendedTextMessage: { text: texto } }, messageTimestamp: Date.now() / 1000 }] });
    await eco(c.wa_id, c.texto); expect(await aberto()).toBe("aberto");
    expect((await sql`SELECT count(*)::int AS n FROM mensagens_grupo WHERE wa_id = ${c.wa_id}`)[0]!.n).toBe(1);
    await f.h["message-receipt.update"]([{ key: { fromMe: true, id: c.wa_id }, receipt: { readTimestamp: 1 } }]); await f.h["messages.update"]([{ key: { fromMe: true, id: c.wa_id }, update: { status: 4 } }]);
    const d = await ultima(ref); expect(d.entregue_em).toBeTruthy(); expect(d.lido_em).toBeNull();
    await eco("gente-1", "Oi, já te respondo"); expect(await aberto()).toBe("respondido");
  });
  it("WhatsApp fora do ar: na hora avisa; agendado espera, sai uma vez quando volta, e não vai com mais de um dia de atraso", async () => {
    await W.desconectarWhatsApp(); const antes = f.enviadas.length;
    const a = await nova(); expect((await pedir(a)).erro).toMatch(/desconectado/);
    const b = await nova(), c = await nova(); for (const x of [b, c]) await pedir(x, { agendado_para: amanha() });
    await vencer(b); await vencer(c, "2 days"); await S.rodadaComunicacoes();
    expect((await ultima(b)).status).toBe("na_fila"); expect((await ultima(c)).status).toBe("falhou");
    await W.conectarWhatsApp(); await f.h["connection.update"]({ connection: "open" });
    await S.rodadaComunicacoes(); await S.rodadaComunicacoes();
    expect((await ultima(b)).status).toBe("enviado"); expect((await ultima(a)).status).toBe("falhou"); expect(f.enviadas.length).toBe(antes + 1);
  });
});
