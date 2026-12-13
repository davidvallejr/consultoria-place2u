import type { jogo as J } from "@place2u/domain";
export type PecaResumo = { id: J.PecaId; nivel: number };
export interface JogoC extends Omit<J.Jogo, "desenvolver"> {
  contrato_id: string; nome: string; ativo: boolean; avatar: string | null; personagem: J.Personagem | null; sugestao: { canais: string[]; uf: string | null; nicho: string | null };
  aliados: { consultor: string; especialista: string | null; validada: boolean }; semana: { semana: string; resposta: { nota: number; comentario: string | null } | null } | null;
}
export interface JogoE extends JogoC {
  /** orientação para quem atende: o servidor só manda para a equipe */
  desenvolver: J.Jogo["desenvolver"];
  consultor_id: string; cliente: string; dica: string | null; confere: boolean; semanas: { semana: string; nota: number; comentario: string | null }[];
  validacao: { situacao: "montando" | "pedida" | "validada"; apoio_id: string | null; apoio: string | null; por: string | null; em: string | null } | null;
}
export interface ClienteP { contrato_id: string; cliente_id: string; nome: string; consultor_id: string; consultor: string; tem_personagem: boolean; avatar: string | null; nivel: number; titulo: string; forma: number; estagio: number; praticando: number; dominadas: number; treinando: string | null; pecas: PecaResumo[]; etapa: string; etapa_feitas: number; etapa_total: number; feitas: number; total: number; pct: number;
  etapas_vencidas: number; medalhas: number; atrasadas: number; proxima: string | null; ultima_missao: string | null; parado: boolean; semana: { semana: string; nota: number; comentario: string | null } | null; validacao: string | null; apoio_id: string | null; apoio: string | null }
export interface ConsultorP { id: string; nome: string; clientes: number; com_personagem: number; validadas: number; missoes: number; etapas: number; reunioes: number; entregas: number; semanas: number; semanas_boas: number; parados: number; missoes_30: number; pct_medio: number; nota_semana: number | null; atrasadas: number;
  forca: number; nivel: number; titulo: string; forma: number; no_nivel: { feito: number; total: number }; medalhas: J.Medalha[] }
export const semanaTxt = (s: string) => `${s.slice(8, 10)}/${s.slice(5, 7)}`;
