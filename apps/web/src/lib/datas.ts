/** Datas importantes da empresa (Black Friday, Dia das Mães, Amazon SPN…): tipos e chamadas. */
import { api } from "@/lib/api";

export type TipoData = "evento" | "campanha" | "prazo" | "lancamento" | "tendencia";
export interface PessoaData { id: string; nome: string; foto_url: string | null; cor: string; papel: "responsavel" | "envolvido" }
export interface DataImportante {
  id: string; titulo: string; descricao: string | null;
  /** ocorrência (as anuais/mensais já vêm abertas no período pedido) */
  data: string; data_fim: string | null; data_base?: string;
  tipo: TipoData; cor: string; recorrente: "anual" | "mensal" | null; origem: "manual" | "ical" | null;
  pessoas: PessoaData[]; avisado_em?: string | null;
}

export const TIPOS_DATA: { value: TipoData; label: string; cor: string }[] = [
  { value: "evento", label: "Data comemorativa", cor: "#6366f1" },
  { value: "campanha", label: "Campanha", cor: "#f59e0b" },
  { value: "prazo", label: "Prazo", cor: "#ef4444" },
  { value: "lancamento", label: "Lançamento", cor: "#10b981" },
  { value: "tendencia", label: "Tendência", cor: "#8b5cf6" },
];
export const CORES_DATA = ["#6366f1", "#f59e0b", "#ef4444", "#10b981", "#8b5cf6", "#ec4899", "#06b6d4", "#84cc16"];
export const tipoTxt = (t: string) => TIPOS_DATA.find((x) => x.value === t)?.label ?? t;

export const datasQuery = (de: string, ate: string) => ({
  queryKey: ["datas-importantes", de, ate],
  queryFn: () => api.get<{ datas: DataImportante[]; pode_gerir: boolean }>(`/api/datas-importantes?de=${de}&ate=${ate}`),
  staleTime: 60_000,
});

const MES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
/** "25 nov" ou "24 – 28 nov" */
export function periodoCurto(d: { data: string; data_fim: string | null }) {
  const [, m1, d1] = d.data.split("-").map(Number);
  if (!d.data_fim || d.data_fim === d.data) return `${d1} ${MES[m1! - 1]}`;
  const [, m2, d2] = d.data_fim.split("-").map(Number);
  return m1 === m2 ? `${d1} – ${d2} ${MES[m1! - 1]}` : `${d1} ${MES[m1! - 1]} – ${d2} ${MES[m2! - 1]}`;
}
/** quantos dias faltam (0 = hoje; negativo = já começou) */
export const faltam = (iso: string, hoje: string) => Math.round((Date.parse(`${iso}T12:00:00Z`) - Date.parse(`${hoje}T12:00:00Z`)) / 86_400_000);
