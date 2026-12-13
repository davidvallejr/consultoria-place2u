/** Datas importantes (da empresa, da equipe e pessoais): tipos, chamada e ajudas de exibição. Regras: packages/domain/src/datas.ts */
import { keepPreviousData } from "@tanstack/react-query";
import { datas as D } from "@place2u/domain";
import { api } from "@/lib/api";
import { addDays } from "@/lib/format";

export type Alcance = D.Alcance;
export interface PessoaData { id: string; nome: string; foto_url: string | null; cor: string; papel: "responsavel" | "envolvido" }
export interface DataImportante {
  id: string; titulo: string; descricao: string | null; link?: string | null;
  /** ocorrência (as anuais/mensais já vêm abertas no período pedido) */
  data: string; data_fim: string | null; data_base?: string;
  hora: string | null; hora_fim: string | null;
  tipo: string; cor: string; recorrente: "anual" | "mensal" | null; origem: "manual" | "ical" | null;
  alcance: Alcance;
  /** para quem está olhando: da empresa, minha, de alguém da minha equipe ou de quem está acima */
  relacao: "empresa" | "eu" | "abaixo" | "acima";
  /** de quem é (só pessoal) */
  dono: { id: string; nome: string; foto_url: string | null; cor: string } | null;
  dono_id: string | null;
  reservada: boolean; /** o motivo foi escondido de quem está olhando */ oculta?: boolean;
  ocupa: boolean; lembretes: number[]; pode_editar: boolean;
  pessoas: PessoaData[]; avisado_em?: string | null;
}
export interface RespostaDatas { datas: DataImportante[]; pessoas: { id: string; nome: string; foto_url: string | null; relacao: "abaixo" | "acima" }[]; pode_gerir: boolean; pode_criar: boolean }

export const TIPOS_DATA = D.TIPOS_DE_DATA;
export const tipoDe = D.tipoDeData;
export const tipoTxt = (t: string) => D.tipoDeData(t).label;
export const CORES_DATA = ["#6366f1", "#f59e0b", "#ef4444", "#10b981", "#8b5cf6", "#ec4899", "#06b6d4", "#84cc16"];

export const datasQuery = (de: string, ate: string) => ({
  queryKey: ["datas-importantes", de, ate],
  queryFn: () => api.get<RespostaDatas>(`/api/datas-importantes?de=${de}&ate=${ate}`),
  staleTime: 60_000, placeholderData: keepPreviousData,
});

const MES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
export const mes3 = (iso: string) => MES[Number(iso.slice(5, 7)) - 1]!;
/** "25 nov" ou "24 – 28 nov" */
export function periodoCurto(d: { data: string; data_fim: string | null }) {
  const d1 = Number(d.data.slice(8, 10));
  if (!d.data_fim || d.data_fim === d.data) return `${d1} ${mes3(d.data)}`;
  const d2 = Number(d.data_fim.slice(8, 10));
  return d.data.slice(0, 7) === d.data_fim.slice(0, 7) ? `${d1} – ${d2} ${mes3(d.data)}` : `${d1} ${mes3(d.data)} – ${d2} ${mes3(d.data_fim)}`;
}
export const horaTxt = (d: { hora: string | null; hora_fim: string | null }) => (d.hora ? d.hora + (d.hora_fim ? `–${d.hora_fim}` : "") : "");
/** quantos dias faltam (0 = hoje; negativo = já começou) */
export const faltam = (iso: string, hoje: string) => Math.round((Date.parse(`${iso}T12:00:00Z`) - Date.parse(`${hoje}T12:00:00Z`)) / 86_400_000);
export const fimDe = (d: DataImportante) => d.data_fim ?? d.data;
export const cobre = (d: DataImportante, dia: string) => d.data <= dia && fimDe(d) >= dia;
export const ehHoje = cobre;
export function rotuloFalta(d: DataImportante, hoje: string) {
  const n = faltam(d.data, hoje);
  if (cobre(d, hoje)) return d.data === fimDe(d) ? "hoje" : "acontecendo";
  return n > 1 ? `em ${n} dias` : n === 1 ? "amanhã" : "passou";
}
/** é desta pessoa: pessoal dela, ou da equipe em que ela está ligada */
export const daPessoa = (d: DataImportante, id: string | null | undefined) => !!id && (d.dono_id === id || (d.alcance === "equipe" && d.pessoas.some((p) => p.id === id)));
/** "Minha", "Marcos", "Empresa"… em uma palavra */
export const deQuem = (d: DataImportante) => d.alcance === "empresa" ? "Empresa" : d.alcance === "equipe" ? "Equipe" : d.relacao === "eu" ? "Minha" : d.dono?.nome.split(" ")[0] ?? "";

/** dia → datas daquele dia (as de vários dias entram em cada um) */
export function porDia(datas: DataImportante[], de: string, ate: string) {
  const m = new Map<string, DataImportante[]>();
  for (const d of datas) for (let x = d.data < de ? de : d.data; x <= fimDe(d) && x <= ate; x = addDays(x, 1)) { const l = m.get(x); l ? l.push(d) : m.set(x, [d]); }
  return m;
}

/** O visual diz o que a data é: placa escura = evento presencial (reserve os dias); hachura = feriado (agenda fechada);
 *  laranja no traço = campanha; traço neutro = comemorativa. A cor escolhida só aparece nas pessoais e nas da equipe. */
export type Natureza = "presencial" | "feriado" | "campanha" | "comemorativa" | "propria";
export function naturezaDe(d: DataImportante): Natureza {
  if (d.oculta || d.alcance === "pessoal") return "propria";
  if (d.tipo === "feira") return "presencial";
  if (d.alcance === "equipe") return "propria";
  return d.tipo === "feriado" ? "feriado" : d.tipo === "campanha" || d.tipo === "lancamento" || d.tipo === "tendencia" ? "campanha" : "comemorativa";
}
export const NATUREZA_TXT: Record<Natureza, string> = { presencial: "Evento presencial", feriado: "Feriado, agenda fechada", campanha: "Campanha", comemorativa: "Data comemorativa", propria: "" };
/** o dia em destaque: { dias: "14–16", mes: "dez" } ou { dias: "31–3", mes: "mai a jun" } */
export function diaGrande(d: { data: string; data_fim: string | null }) {
  const n = (iso: string) => String(Number(iso.slice(8, 10)));
  if (!d.data_fim || d.data_fim === d.data) return { dias: n(d.data), mes: mes3(d.data) };
  return { dias: `${n(d.data)}–${n(d.data_fim)}`, mes: d.data.slice(0, 7) === d.data_fim.slice(0, 7) ? mes3(d.data) : `${mes3(d.data)} a ${mes3(d.data_fim)}` };
}
