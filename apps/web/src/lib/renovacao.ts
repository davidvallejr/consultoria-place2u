import type { renovacao as R } from "@place2u/domain";

/** vencido e decidir em vermelho, conversar em amarelo, preparar neutro: a mesma paleta da saúde do cliente */
export const COR_MARCO: Record<R.Marco, { fundo: string; texto: string }> = {
  vencido: { fundo: "#F08C8C", texto: "#3D0A0A" }, decidir: { fundo: "#F08C8C", texto: "#3D0A0A" }, conversar: { fundo: "#FAC775", texto: "#5C3704" }, preparar: { fundo: "#E4E7EC", texto: "#344054" },
};
export interface ContratoPerto { contrato_id: string; cliente_id: string; cliente: string; especialista_id: string; consultor: string; tipo: string; fim: string; dias: number; marco: R.Marco; problemas: number; beneficios: number }
export interface PainelRenovacoes { hoje: string; muda: boolean; contratos: ContratoPerto[] }
export interface Registro { id: string; tipo: R.TipoRegistro; texto: string; tem_custo: boolean; decisao_id: string | null; por_nome: string; em: string; encerrado_em: string | null; encerrado_por: string | null; oferta: R.Oferta | null; ajuste: string | null }
export interface FichaRenovacao { cliente_id: string; cliente: string; muda: boolean; registros: Registro[]; contratos: { id: string; tipo: string; fim: string; consultor: string; dias: number; marco: R.Marco | null }[] }
export interface Kit { ciclo: string | null; agenda_desde: string | null; proxima_etapa: { nome: string; descricao: string } | null; pendentes: string[]; citado: { texto: string; em: string }[] }
