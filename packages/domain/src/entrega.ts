/**
 * Central de entrega — regras puras (sem banco, sem rede).
 *  - buracos: horas de janela de atendimento que ninguém ocupou (próximos dias)
 *  - prestador: quanto da cota da carteira virou encontro de verdade, quanto ficou registrado, quem está parado
 *  - cliente: consome demais × precisa de estímulo × em dia
 * Horários em ISO (UTC); fuso fixo America/Sao_Paulo (igual ao motor de horários livres).
 */
import { addDaysIso } from "./dates.ts";
import { diaSemanaDe, horaSP, type Intervalo, type Janelas } from "./slots.ts";

const H = 3_600_000;
const DIA = 86_400_000;
/** tipos de evento que contam como encontro com o cliente (cota do contrato) */
export const TIPOS_ENCONTRO = ["reuniao_cliente", "encontro_consultoria", "assessoria"] as const;

/* ───────── buracos na agenda ───────── */

export interface Buracos {
  /** horas abertas para cliente nas janelas do período */
  horas_janela: number;
  /** dessas, quantas estão ocupadas */
  horas_ocupadas: number;
  /** horas livres (janela − ocupado) */
  horas_livres: number;
  /** trechos livres contínuos com pelo menos `minimoMin` (cabe um encontro) */
  buracos: Intervalo[];
  /** ocupação da janela (0–1); null quando não há janela */
  ocupacao: number | null;
}

/**
 * Janela de atendimento (faixas que aceitam reunião com cliente) menos o que está ocupado.
 * `de`/`ate` inclusive (YYYY-MM-DD). Só conta a partir de `agora`.
 */
export function buracosDaAgenda(p: { janelas: Janelas | null | undefined; ocupados: Intervalo[]; de: string; ate: string; agora: string; minimoMin?: number; /** dias sem atendimento */ feriados?: Iterable<string> }): Buracos {
  const fechados = new Set(p.feriados ?? []);
  const minimo = (p.minimoMin ?? 60) * 60_000;
  const agora = new Date(p.agora).getTime();
  const busy = p.ocupados.map((o) => ({ a: new Date(o.inicio).getTime(), b: new Date(o.fim).getTime() })).filter((o) => o.b > o.a).sort((x, y) => x.a - y.a);
  let janela = 0, livre = 0;
  const buracos: Intervalo[] = [];
  for (let dia = p.de; dia <= p.ate; dia = addDaysIso(dia, 1)) {
    if (fechados.has(dia)) continue;
    const faixas = (p.janelas?.[diaSemanaDe(dia)] ?? []).filter((f) => !f.tipos?.length || f.tipos.some((t) => (TIPOS_ENCONTRO as readonly string[]).includes(t)));
    for (const f of juntarFaixas(faixas.map((f) => ({ a: new Date(horaSP(dia, f.ini)).getTime(), b: new Date(horaSP(dia, f.fim)).getTime() })))) {
      const a0 = Math.max(f.a, agora);
      if (f.b <= a0) continue;
      janela += f.b - a0;
      // percorre os ocupados que cruzam a faixa e guarda os trechos livres
      let cursor = a0;
      for (const o of busy) {
        if (o.b <= cursor || o.a >= f.b) continue;
        if (o.a > cursor) { livre += o.a - cursor; if (o.a - cursor >= minimo) buracos.push(iv(cursor, o.a)); }
        cursor = Math.max(cursor, o.b);
        if (cursor >= f.b) break;
      }
      if (cursor < f.b) { livre += f.b - cursor; if (f.b - cursor >= minimo) buracos.push(iv(cursor, f.b)); }
    }
  }
  const r1 = (ms: number) => Math.round((ms / H) * 10) / 10;
  return { horas_janela: r1(janela), horas_ocupadas: r1(janela - livre), horas_livres: r1(livre), buracos, ocupacao: janela > 0 ? Math.round(((janela - livre) / janela) * 100) / 100 : null };
}
const iv = (a: number, b: number): Intervalo => ({ inicio: new Date(a).toISOString(), fim: new Date(b).toISOString() });
function juntarFaixas(fs: { a: number; b: number }[]) {
  const s = fs.filter((f) => f.b > f.a).sort((x, y) => x.a - y.a);
  const out: { a: number; b: number }[] = [];
  for (const f of s) { const u = out[out.length - 1]; if (u && f.a <= u.b) u.b = Math.max(u.b, f.b); else out.push({ ...f }); }
  return out;
}

/* ───────── cota no período ───────── */

/** Encontros devidos no período: reuniões/mês × dias do contrato dentro do período ÷ 30. */
export function cotaNoPeriodo(k: { reunioes_por_mes: number; inicio: string | null; fim: string | null }, de: string, ate: string): number {
  const a = Math.max(Date.parse(de), k.inicio ? Date.parse(k.inicio) : -Infinity);
  const b = Math.min(Date.parse(ate), k.fim ? Date.parse(k.fim) : Infinity);
  if (b < a) return 0;
  const dias = Math.round((b - a) / DIA) + 1;
  return Math.round(((k.reunioes_por_mes || 0) * dias) / 30 * 10) / 10;
}

/* ───────── cliente ───────── */

export type SituacaoCliente = "consome_demais" | "estimular" | "em_dia" | "novo";
export const SITUACAO_CLIENTE: Record<SituacaoCliente, string> = { consome_demais: "Consome além da cota", estimular: "Precisa de estímulo", em_dia: "Em dia", novo: "Começou agora" };

export interface LeituraCliente { situacao: SituacaoCliente; motivo: string; uso: number | null; dias_sem_encontro: number | null }

/**
 * `usadas` = realizadas + marcadas no período (o que já gastou da cota).
 * Estimular: sem próximo encontro marcado E (uso abaixo de metade da cota OU 30+ dias sem encontro OU 2+ faltas).
 * Consumo alto: usou 25 % a mais que a cota e pelo menos 1 encontro a mais.
 */
export function lerCliente(p: { hoje: string; inicio_contrato: string | null; cota: number; realizadas: number; marcadas: number; faltas: number; ultimo: string | null; proximo: string | null }): LeituraCliente {
  const usadas = p.realizadas + p.marcadas;
  const uso = p.cota > 0 ? Math.round((usadas / p.cota) * 100) / 100 : null;
  const dias = p.ultimo ? Math.max(0, Math.round((Date.parse(p.hoje) - Date.parse(p.ultimo.slice(0, 10))) / DIA)) : null;
  const idadeContrato = p.inicio_contrato ? Math.round((Date.parse(p.hoje) - Date.parse(p.inicio_contrato)) / DIA) : 999;
  // contrato recém-começado: encontro de partida é normal, não é excesso nem falta
  if (idadeContrato < 14) return { situacao: "novo", motivo: "contrato com menos de 14 dias", uso, dias_sem_encontro: dias };
  // cota proporcional pequena (contrato começou no fim do período) compara com pelo menos 1 encontro
  const base = Math.max(p.cota, 1);
  if (p.cota > 0 && usadas - base >= 1 && usadas >= base * 1.25)
    return { situacao: "consome_demais", motivo: `${usadas} encontros para uma cota de ${fmt(p.cota)} no período`, uso, dias_sem_encontro: dias };
  if (!p.proximo) {
    if (p.faltas >= 2) return { situacao: "estimular", motivo: `faltou ${p.faltas} vezes e não tem encontro marcado`, uso, dias_sem_encontro: dias };
    if (dias === null) return { situacao: "estimular", motivo: "nunca teve encontro registrado e nada marcado", uso, dias_sem_encontro: dias };
    if (dias >= 30) return { situacao: "estimular", motivo: `${dias} dias sem encontro e nada marcado`, uso, dias_sem_encontro: dias };
    if (uso !== null && uso < 0.5) return { situacao: "estimular", motivo: `usou ${Math.round(uso * 100)}% da cota e nada marcado`, uso, dias_sem_encontro: dias };
  }
  return { situacao: "em_dia", motivo: p.proximo ? "próximo encontro marcado" : "dentro da cota", uso, dias_sem_encontro: dias };
}
const fmt = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1).replace(".", ","));

/** Mensagem pronta para o cliente marcar o encontro (copiar ou abrir no WhatsApp — nada é enviado sozinho). */
export function convite(p: { cliente: string; consultor: string | null; link: string }): string {
  const primeiro = p.cliente.trim().split(/\s+/)[0] || "";
  return `Oi ${primeiro}! Tudo bem? Seu próximo encontro${p.consultor ? ` com ${p.consultor.split(/\s+/)[0]}` : ""} ainda não está marcado. É só escolher o melhor horário por aqui: ${p.link}`;
}

/* ───────── prestador ───────── */

export type Sinal = "verde" | "amarelo" | "vermelho" | "cinza";
export interface LeituraPrestador { sinal: Sinal; motivos: string[]; entrega: number | null; registro: number | null }

/**
 * Entrega = encontros realizados ÷ cota da carteira no período.
 * Registro = encontros realizados com ata, gravação ou entregáveis ÷ realizados.
 * Vermelho: entrega < 50 % ou 3+ clientes parados. Amarelo: entrega < 80 %, registro < 50 %, 1+ parado, ou sem janela com carteira.
 */
export function lerPrestador(p: { carteira: number; cota: number; realizadas: number; registradas: number; parados: number; tem_janela: boolean; ocupacao: number | null }): LeituraPrestador {
  const entrega = p.cota > 0 ? Math.round((p.realizadas / p.cota) * 100) / 100 : null;
  const registro = p.realizadas > 0 ? Math.round((p.registradas / p.realizadas) * 100) / 100 : null;
  if (!p.carteira && !p.realizadas) return { sinal: "cinza", motivos: ["sem carteira de clientes"], entrega, registro };
  const vermelho: string[] = [], amarelo: string[] = [];
  if (entrega !== null && entrega < 0.5) vermelho.push(`entregou ${Math.round(entrega * 100)}% da cota`);
  else if (entrega !== null && entrega < 0.8) amarelo.push(`entregou ${Math.round(entrega * 100)}% da cota`);
  if (p.parados >= 3) vermelho.push(`${p.parados} clientes parados`);
  else if (p.parados > 0) amarelo.push(`${p.parados} cliente${p.parados > 1 ? "s" : ""} parado${p.parados > 1 ? "s" : ""}`);
  if (registro !== null && registro < 0.5) amarelo.push(`só ${Math.round(registro * 100)}% dos encontros com ata/gravação`);
  if (p.carteira > 0 && !p.tem_janela) amarelo.push("sem janela de atendimento cadastrada");
  if (p.ocupacao !== null && p.ocupacao < 0.3 && p.parados > 0) amarelo.push("agenda com espaço e cliente parado — dá para encaixar");
  if (vermelho.length) return { sinal: "vermelho", motivos: [...vermelho, ...amarelo], entrega, registro };
  if (amarelo.length) return { sinal: "amarelo", motivos: amarelo, entrega, registro };
  return { sinal: "verde", motivos: ["entrega e registro em dia"], entrega, registro };
}
