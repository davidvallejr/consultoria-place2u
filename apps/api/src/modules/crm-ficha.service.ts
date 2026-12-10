/**
 * Ficha do negócio → campos personalizados do negócio no CRM (crm.place2u.com.br, Supabase).
 * Mesmo caminho do Oráculo (login de usuário + /rest/v1/custom_field_values), com regras mais duras:
 *  - só preenche campo VAZIO no CRM (nunca troca o que o SDR/closer escreveu);
 *  - campo de opções só recebe valor que bata com uma das opções;
 *  - nunca move etapa, nunca mexe em status/ganho/perda, nunca cria negócio;
 *  - só com o negócio ligado à reunião (eventos.crm.deal_id) e com CRM_EMAIL/CRM_SENHA configurados.
 * Sem usuário configurado: nada sai, a ficha continua no sistema.
 */
import { fichaNegocio as F } from "@place2u/domain";
import { sql } from "../db.ts";
import { env } from "../env.ts";

type Row = Record<string, any>;
export const crmUsuarioConfigurado = () => !!(env.CRM_EMAIL && env.CRM_SENHA);

let anon: string | null = null;
let sessao: { token: string; refresh: string; expira: number; user_id: string } | null = null;

async function chaveAnon() {
  if (anon) return anon;
  const html = await (await fetch(`${env.CRM_URL}/`, { signal: AbortSignal.timeout(15_000) })).text();
  const asset = html.match(/\/assets\/index-[^"]+\.js/)?.[0];
  if (!asset) throw new Error("não achei o app do CRM para ler a chave pública");
  const js = await (await fetch(env.CRM_URL + asset, { signal: AbortSignal.timeout(20_000) })).text();
  anon = js.match(/eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/)?.[0] ?? null;
  if (!anon) throw new Error("chave pública do CRM não encontrada");
  return anon;
}
async function token() {
  if (sessao && sessao.expira * 1000 - Date.now() > 120_000) return sessao.token;
  const k = await chaveAnon();
  const corpo = sessao?.refresh ? { refresh_token: sessao.refresh } : { email: env.CRM_EMAIL, password: env.CRM_SENHA };
  const tipo = sessao?.refresh ? "refresh_token" : "password";
  const r = await fetch(`${env.CRM_URL}/auth/v1/token?grant_type=${tipo}`, { method: "POST", headers: { apikey: k, "content-type": "application/json" }, body: JSON.stringify(corpo), signal: AbortSignal.timeout(15_000) });
  if (!r.ok) { sessao = null; if (tipo === "refresh_token") return token(); throw new Error(`login no CRM recusado (${r.status})`); }
  const j = await r.json() as any;
  sessao = { token: j.access_token, refresh: j.refresh_token, expira: j.expires_at, user_id: j.user?.id };
  return sessao.token;
}
async function rest(metodo: "GET" | "POST", caminho: string, corpo?: unknown, prefer?: string): Promise<any> {
  const h: Record<string, string> = { apikey: await chaveAnon(), authorization: `Bearer ${await token()}`, "content-type": "application/json" };
  if (prefer) h.prefer = prefer;
  const r = await fetch(`${env.CRM_URL}/rest/v1/${caminho}`, { method: metodo, headers: h, body: corpo ? JSON.stringify(corpo) : undefined, signal: AbortSignal.timeout(20_000) });
  if (r.status === 401) { sessao = null; throw new Error("sessão do CRM expirou (tenta de novo no próximo envio)"); }
  if (!r.ok) throw new Error(`CRM ${metodo} ${caminho.split("?")[0]} → ${r.status} ${(await r.text()).slice(0, 160)}`);
  return r.status === 204 || prefer?.includes("return=minimal") ? null : r.json();
}

const norm = (s: unknown) => String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/\s+/g, " ").trim().toLowerCase();
const vazio = (v: unknown) => v == null || (Array.isArray(v) ? !v.length : !String(v).trim() || /^(null|-)$/i.test(String(v).trim()));
function opcoesDe(f: Row): string[] | null {
  const o = f.options ?? f.opcoes ?? f.choices ?? null;
  if (!o) return null;
  const lista = Array.isArray(o) ? o : typeof o === "string" ? (() => { try { return JSON.parse(o); } catch { return o.split(/[\n,;]/); } })() : null;
  return Array.isArray(lista) ? lista.map((x: any) => String(x?.label ?? x?.value ?? x)).filter(Boolean) : null;
}

/** Manda a ficha da reunião para o negócio ligado no CRM. Devolve o que foi escrito e o que ficou de fora (e por quê). */
export async function enviarFichaCRM(eventoId: string, opts: { forcar?: boolean } = {}) {
  const [ev] = await sql<Row[]>`SELECT id, ficha, crm, ficha_crm FROM eventos WHERE id = ${eventoId}`;
  if (!ev) return { ok: false, motivo: "reunião não encontrada" };
  if (!crmUsuarioConfigurado()) return { ok: false, motivo: "sem usuário do CRM configurado (CRM_EMAIL/CRM_SENHA): a ficha fica só no sistema" };
  const dealId = ev.crm?.deal_id as string | undefined;
  if (!dealId) return { ok: false, motivo: "reunião sem negócio do CRM ligado (cole o link do negócio)" };
  const ultimo = ev.ficha_crm?.em ? Date.parse(ev.ficha_crm.em) : 0;
  if (!opts.forcar && Date.now() - ultimo < 5 * 60_000) return { ok: false, motivo: "enviado há menos de 5 min (vai junto no próximo)" };
  const ficha = (ev.ficha ?? {}) as F.Ficha;
  const quer = F.CAMPOS_FICHA.filter((c) => ficha[c.k]?.valor?.trim());
  if (!quer.length) return { ok: false, motivo: "ficha vazia" };
  try {
    const campos = await rest("GET", "custom_fields?select=*") as Row[];
    const doNegocio = campos.filter((f) => !f.entity || f.entity === "deal" || f.entity_type === "deal");
    const atuais = await rest("GET", `custom_field_values?select=field_id,value&entity_id=eq.${dealId}`) as Row[];
    const temValor = new Map(atuais.map((v) => [v.field_id, v.value]));
    const escrever: Row[] = []; const fora: { campo: string; motivo: string }[] = [];
    for (const c of quer) {
      const f = doNegocio.find((x) => norm(x.name ?? x.label) === norm(c.rotulo));
      if (!f) { fora.push({ campo: c.rotulo, motivo: "não existe no CRM" }); continue; }
      if (!vazio(temValor.get(f.id))) { fora.push({ campo: c.rotulo, motivo: "já preenchido no CRM" }); continue; }
      let valor = ficha[c.k].valor.trim();
      const ops = opcoesDe(f);
      if (ops?.length) { const achou = ops.find((o) => norm(o) === norm(valor)); if (!achou) { fora.push({ campo: c.rotulo, motivo: `valor fora das opções do CRM (${ops.slice(0, 6).join(", ")})` }); continue; } valor = achou; }
      escrever.push({ user_id: sessao!.user_id, entity: "deal", entity_id: dealId, field_id: f.id, value: valor });
    }
    // ignore-duplicates: se alguém preencheu no CRM entre a leitura e a escrita, o dele fica
    if (escrever.length) await rest("POST", "custom_field_values?on_conflict=entity_id,field_id", escrever, "resolution=ignore-duplicates,return=minimal");
    const reg = { em: new Date().toISOString(), deal_id: dealId, escritos: escrever.map((e) => quer.find((c) => doNegocio.find((x) => x.id === e.field_id && norm(x.name ?? x.label) === norm(c.rotulo)))?.rotulo).filter(Boolean), fora, erro: null };
    await sql`UPDATE eventos SET ficha_crm = ${sql.json(reg as never)} WHERE id = ${eventoId}`;
    return { ok: true, ...reg };
  } catch (e) {
    const erro = (e as Error).message.slice(0, 300);
    await sql`UPDATE eventos SET ficha_crm = ${sql.json({ ...(ev.ficha_crm ?? {}), em: new Date().toISOString(), erro } as never)} WHERE id = ${eventoId}`;
    console.warn("[ficha→CRM]", erro);
    return { ok: false, motivo: erro };
  }
}
