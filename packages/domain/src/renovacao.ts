/**
 * Renovação: os prazos (60 preparar, 30 conversar, 15 decidir), o que a equipe registra na ficha do cliente e o que pode ser
 * oferecido. Benefício com custo só é oferecido depois de aprovado na Central de Decisões. O cliente nunca vê esta leitura.
 */
import type { Status } from "./decisoes.ts";

export type Marco = "preparar" | "conversar" | "decidir" | "vencido";
export const MARCOS: Record<Marco, { nome: string; acao: string }> = {
  vencido: { nome: "Vencido", acao: "Renove o contrato ou registre a saída: ele segue ativo depois do fim." },
  decidir: { nome: "Decidir", acao: "Feche com o cliente se ele renova e em quais condições." },
  conversar: { nome: "Conversar", acao: "Marque a conversa de renovação e leve o kit." },
  preparar: { nome: "Preparar", acao: "Complete os registros e reúna os resultados." },
};
export const ORDEM_MARCO: Marco[] = ["vencido", "decidir", "conversar", "preparar"];
export const DIAS_AVISO = 60;

export const diasAte = (fim: string, hoje: string) => Math.round((Date.parse(`${fim.slice(0, 10)}T12:00:00Z`) - Date.parse(`${hoje}T12:00:00Z`)) / 86_400_000);
/** null = ainda longe do fim. O último dia do contrato ainda é "Decidir"; vencido é a partir do dia seguinte */
export function marcoDe(fim: string, hoje: string): Marco | null {
  const d = diasAte(fim, hoje);
  return d < 0 ? "vencido" : d <= 15 ? "decidir" : d <= 30 ? "conversar" : d <= DIAS_AVISO ? "preparar" : null;
}
export const prazoTxt = (dias: number) => (dias < 0 ? `venceu há ${-dias} ${dias === -1 ? "dia" : "dias"}` : dias === 0 ? "termina hoje" : `termina em ${dias} ${dias === 1 ? "dia" : "dias"}`);

export type TipoRegistro = "problema" | "precisa" | "gostaria";
export const REGISTROS: Record<TipoRegistro, { nome: string; dica: string }> = {
  problema: { nome: "Problemas da operação", dica: "O que trava o cliente hoje. Ex.: estoque acaba antes da reposição." },
  precisa: { nome: "Benefícios de que precisa", dica: "O que resolveria um problema dele. Ex.: aula de anúncios para o time." },
  gostaria: { nome: "Benefícios que gostaria", dica: "O que ele pediu ou valorizaria. Ex.: encontro presencial." },
};
export const TIPOS_REGISTRO = Object.keys(REGISTROS) as [TipoRegistro, ...TipoRegistro[]];

export type Oferta = "livre" | "esperando" | "aprovado" | "negado";
export const OFERTA_TXT: Record<Oferta, string> = { livre: "Pode oferecer", esperando: "Espera aprovação: não ofereça ainda", aprovado: "Aprovado: pode oferecer", negado: "Não aprovado: não ofereça" };
/** com custo e sem decisão encontrada (pedido apagado) continua esperando: na dúvida, não oferece */
export function oferta(r: { tem_custo: boolean; decisao: Status | null }): Oferta {
  if (!r.tem_custo) return "livre";
  return r.decisao === "aprovada" || r.decisao === "modificada" ? "aprovado" : r.decisao === "rejeitada" ? "negado" : "esperando";
}

export interface ContratoPerto { cliente: string; marco: Marco; dias: number; registros: number }
/** um aviso só por pessoa, com o mais urgente primeiro (nada de um sino por contrato) */
export function textoAviso(cs: ContratoPerto[]): { titulo: string; texto: string } {
  const o = [...cs].sort((a, b) => a.dias - b.dias), sem = o.filter((c) => !c.registros).length;
  return {
    titulo: o.length === 1 ? `Renovação: ${o[0]!.cliente} ${prazoTxt(o[0]!.dias)}` : `Renovação: ${o.length} contratos pedem ação`,
    texto: [o.length === 1 ? MARCOS[o[0]!.marco].acao : `${o.slice(0, 5).map((c) => `${c.cliente} ${prazoTxt(c.dias)}`).join("; ")}${o.length > 5 ? ` e mais ${o.length - 5}` : ""}.`,
      sem ? (o.length === 1 ? "Nada registrado na ficha: anote os problemas da operação e os benefícios." : `${sem} sem nada registrado na ficha.`) : ""].filter(Boolean).join(" "),
  };
}
