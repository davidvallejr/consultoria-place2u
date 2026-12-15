/**
 * Reuniões comerciais com o CRM Place2u (grupo 12 da API do CRM, rota única `reunioes-api` com `action`).
 * Só reuniões de VENDA conduzidas por vendedor (closer, SDR, growth). Consultoria, CS e atendimento não vão ao CRM.
 * O CRM preenche só campos vazios do negócio e guarda tudo no histórico; `external_id` evita duplicar.
 */
import { CAMPOS_FICHA } from "./ficha-negocio.ts";

export const TIPOS_VENDA = ["fechamento", "comercial", "growth"] as const;
export const EVENTOS_CRM = ["reuniao.agendada", "reuniao.alterada", "reuniao.concluida", "reuniao.cancelada"] as const;
export type EventoCRM = (typeof EVENTOS_CRM)[number];

/** quem é vendedor: papel closer, tipo de uso closer/sdr/growth/head_comercial ou cargo comercial */
export function ehVendedor(p: { papel?: string | null; tipo_uso?: string | null; cargo?: string | null }): boolean {
  return p.papel === "closer" || ["closer", "sdr", "growth", "head_comercial"].includes(p.tipo_uso ?? "") || /comercial|closer|\bsdr\b|vendas|vendedor/i.test(p.cargo ?? "");
}
export const ehReuniaoDeVenda = (tipo: string, conduz: Parameters<typeof ehVendedor>[0]) => (TIPOS_VENDA as readonly string[]).includes(tipo) && ehVendedor(conduz);

type O = Record<string, unknown>;
const obj = (x: unknown): O => (x && typeof x === "object" && !Array.isArray(x) ? (x as O) : {});
const txt = (...xs: unknown[]) => { for (const x of xs) if (typeof x === "string" && x.trim()) return x.trim(); else if (typeof x === "number") return String(x); return null; };
const data = (x: string | null) => (x && !Number.isNaN(Date.parse(x)) ? new Date(x).toISOString() : null);

export interface WebhookCRM {
  evento: EventoCRM | null; deal_id: string | null; reuniao_id: string | null; inicio: string | null; duracao_min: number; titulo: string | null;
  responsavel: { email: string | null; nome: string | null }; contato: { nome: string | null; email: string | null; telefone: string | null };
  empresa: { nome: string | null; cnpj: string | null }; link: string | null;
}
/** Lê o webhook do CRM sem depender de um formato só (a documentação de saída ainda não é pública): procura os nomes usuais. */
export function lerWebhook(corpo: unknown): WebhookCRM {
  const p = obj(corpo), d = { ...p, ...obj(p.data), ...obj(p.payload) };
  const deal = obj(d.deal ?? d.negocio), m = obj(d.meeting ?? d.reuniao ?? d.activity ?? d.atividade);
  const contato = obj(d.contact ?? d.contato ?? deal.contact), empresa = obj(d.organization ?? d.empresa ?? d.company ?? deal.organization);
  const resp = d.responsible ?? m.responsible ?? m.responsavel ?? d.responsavel ?? deal.responsible ?? d.user ?? m.user;
  const r = typeof resp === "string" ? (resp.includes("@") ? { email: resp, nome: null } : { email: null, nome: resp }) : { email: txt(obj(resp).email), nome: txt(obj(resp).name, obj(resp).nome) };
  const ev = txt(p.event, p.evento, p.type, p.action)?.toLowerCase().replace(/^meeting\./, "reuniao.") ?? null;
  const inicio = data(txt(m.date_time, m.start, m.start_at, m.inicio, m.data, d.date_time, d.meeting_at, d.inicio));
  const fim = data(txt(m.end, m.end_at, m.fim));
  const dur = Number(m.duration ?? m.duration_min ?? m.duracao_min ?? m.duracao ?? d.duration ?? NaN);
  const dealId = txt(deal.id, d.deal_id, m.deal_id), reuniaoId = txt(m.id, d.meeting_id, d.activity_id, d.reuniao_id);
  return {
    evento: (EVENTOS_CRM as readonly string[]).includes(ev ?? "") ? (ev as EventoCRM) : null, deal_id: dealId, reuniao_id: reuniaoId, inicio,
    duracao_min: Number.isFinite(dur) && dur >= 15 && dur <= 480 ? Math.round(dur) : inicio && fim && Date.parse(fim) > Date.parse(inicio) ? Math.min(480, Math.round((Date.parse(fim) - Date.parse(inicio)) / 60_000)) : 60,
    titulo: txt(m.title, m.titulo, deal.title, deal.titulo), responsavel: { email: r.email?.toLowerCase() ?? null, nome: r.nome },
    contato: { nome: txt(contato.name, contato.nome), email: txt(contato.email)?.toLowerCase() ?? null, telefone: txt(contato.phone, contato.telefone) },
    empresa: { nome: txt(empresa.name, empresa.nome), cnpj: txt(empresa.cnpj) }, link: txt(deal.link, d.link, d.deal_url) ?? (dealId ? `https://crm.place2u.com.br/deal/${dealId}` : null),
  };
}

/** Copiloto → campos do CRM: a ficha usa os mesmos nomes de campo do CRM; "valor" vai no nativo (número). */
export function camposDaFicha(ficha: Record<string, { valor?: unknown } | undefined> | null | undefined): Record<string, string | number> {
  const out: Record<string, string | number> = {};
  for (const c of CAMPOS_FICHA) {
    const v = ficha?.[c.k]?.valor, t = typeof v === "number" ? String(v) : typeof v === "string" ? v.trim() : "";
    if (!t) continue;
    if (c.k === "valor") { const n = Number(t.replace(/[^\d,.-]/g, "").replace(/\.(?=\d{3}(\D|$))/g, "").replace(",", ".")); if (Number.isFinite(n) && n > 0) out.valor = n; continue; }
    out[c.rotulo] = t.slice(0, 4000);
  }
  return out;
}
/** chave estável: o mesmo conteúdo reenviado não duplica; conteúdo novo vira nova versão */
export function hashCurto(x: unknown): string {
  const s = JSON.stringify(x); let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return (h >>> 0).toString(36);
}
