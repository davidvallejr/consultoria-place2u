/** Cores e tipos do acompanhamento de clientes. A paleta é a do Painel do Squad e vem sempre com o nome da situação. */
import type { saude as S } from "@place2u/domain";

export const COR_CLIENTE: Record<S.Cor, { forte: string; fundo: string; texto: string }> = {
  vermelho: { forte: "#A32D2D", fundo: "#F08C8C", texto: "#3D0A0A" },
  amarelo: { forte: "#EF9F27", fundo: "#FAC775", texto: "#5C3704" },
  verde: { forte: "#639922", fundo: "#C0DD97", texto: "#2A4A0C" },
};
export const ORDEM_COR: S.Cor[] = ["vermelho", "amarelo", "verde"];
export interface ClienteNaLista {
  cliente_id: string; cliente: string; especialista_id: string; consultor: string; saude: S.SaudeFinal; motivo: string | null; proxima_acao: string | null;
  ultimo_encontro: string | null; proximo_encontro: string | null;
}
export interface PainelClientes { hoje: string; muda: boolean; time: boolean; clientes: ClienteNaLista[]; decisoes: string[] }
export interface ClienteDetalhe extends ClienteNaLista {
  muda: boolean; pode_em_dia: boolean; caso_aberto: string | null;
  historico: { id: string; cor: S.Cor; motivo: string; proxima_acao: string | null; leitura: S.Cor; por_nome: string; em: string; vale_ate: string; encerrada_em: string | null }[];
}
export const dataCurta = (d: string) => d.slice(0, 10).split("-").reverse().slice(0, 2).join("/");
