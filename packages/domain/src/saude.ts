/**
 * Saúde do cliente: a cor que a liderança, o CS e o consultor usam para priorizar. Junta duas leituras e vale a PIOR:
 *  - contrato: encontros, lição de casa, tarefas nossas e vendas dos diagnósticos;
 *  - relação: nota do cliente, reclamações, insatisfação dita e faltas.
 * Resultado bom é bandeirinha à parte: não melhora a cor (cliente que vende muito também reclama).
 * O que ainda não foi medido vai para `falta_medir` e nunca vira risco. O cliente nunca vê esta leitura.
 */
import { derivar, LIMIARES, type EstadoContrato } from "./merovingio.ts";

export type Cor = "verde" | "amarelo" | "vermelho";
export const SITUACAO: Record<Cor, string> = { vermelho: "Crítico", amarelo: "Acompanhar", verde: "Em dia" };
export const LIMIARES_SAUDE = { critico_sem_encontro: 30, sem_registro: 7, reclamacoes_critico: 2, nota_critica: 2, nota_atencao: 3 } as const;

export interface Relacao { /** última nota de reunião, de 1 a 5 */ nota: number | null; /** mensagens irritadas ou frustradas em 8 semanas */ reclamacoes: number; /** a equipe registrou que ele disse estar insatisfeito */ insatisfeito: boolean }
export interface Motivo { cor: "amarelo" | "vermelho"; texto: string; /** a nota do cliente só a gestão lê */ reservado?: true }
export interface Saude {
  cor: Cor; contrato: Cor; /** null = ninguém ouviu este cliente ainda */ relacao: Cor | null;
  motivos: Motivo[]; resultado: boolean; falta_medir: string[];
}

const PESO: Record<Cor, number> = { verde: 0, amarelo: 1, vermelho: 2 };
export const pior = (...cs: (Cor | null)[]): Cor => cs.reduce<Cor>((a, c) => (c && PESO[c] > PESO[a] ? c : a), "verde");
const n = (q: number, um: string, varios: string) => `${q} ${q === 1 ? um : varios}`;
const dm = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;
const dias = (de: string, ate: string) => Math.round((Date.parse(`${ate}T12:00:00Z`) - Date.parse(`${de}T12:00:00Z`)) / 86_400_000);

/** `agendaDesde`: primeiro dia que a agenda do sistema enxerga. Antes disso não há registro, então não há o que afirmar. */
export function lerSaude(e: EstadoContrato, r: Relacao, agendaDesde: string): Saude {
  const d = derivar(e), K: Motivo[] = [], R: Motivo[] = [];
  if (e.contrato.reunioes_por_mes > 0 && !e.reunioes.marcadas) {
    const desde = e.contrato.inicio > agendaDesde ? e.contrato.inicio : agendaDesde, sem = d.diasSemEncontro ?? dias(desde, e.hoje);
    const texto = d.ultima ? `${sem} dias sem encontro e nada marcado` : `Nenhum encontro na agenda desde ${dm(desde)} e nada marcado`;
    if (sem >= LIMIARES_SAUDE.critico_sem_encontro) K.push({ cor: "vermelho", texto });
    else if (sem >= (d.ultima ? LIMIARES.dias_sem_encontro : LIMIARES_SAUDE.sem_registro)) K.push({ cor: "amarelo", texto });
  }
  if (d.quedas.length) K.push({ cor: "vermelho", texto: `Queda em ${d.quedas.join(", ")} no último diagnóstico` });
  if (e.licoes.atrasadas >= 2) K.push({ cor: "amarelo", texto: `${e.licoes.atrasadas} lições de casa atrasadas` });
  if (e.equipe.atrasadas >= 3) K.push({ cor: "amarelo", texto: `${e.equipe.atrasadas} tarefas nossas atrasadas` });

  if (r.insatisfeito) R.push({ cor: "vermelho", texto: "Disse à equipe que está insatisfeito" });
  if (r.reclamacoes) R.push({ cor: r.reclamacoes >= LIMIARES_SAUDE.reclamacoes_critico ? "vermelho" : "amarelo", texto: `${n(r.reclamacoes, "reclamação", "reclamações")} em 8 semanas` });
  if (r.nota != null && r.nota <= LIMIARES_SAUDE.nota_atencao) R.push({ cor: r.nota <= LIMIARES_SAUDE.nota_critica ? "vermelho" : "amarelo", texto: `Deu nota ${r.nota} de 5 à última reunião avaliada`, reservado: true });
  if (d.faltasRecentes >= 2) R.push({ cor: "amarelo", texto: `${d.faltasRecentes} faltas em 60 dias` });

  const contrato = pior(...K.map((m) => m.cor)), relacao = R.length ? pior(...R.map((m) => m.cor)) : r.nota != null ? "verde" : null;
  return {
    cor: pior(contrato, relacao), contrato, relacao,
    motivos: [...K, ...R].sort((a, b) => PESO[b.cor] - PESO[a.cor]),
    resultado: d.altas.length > 0 && !d.quedas.length,
    falta_medir: [...(relacao == null ? ["Satisfação do cliente"] : []), ...(!d.diagRecente ? ["Diagnóstico da conta"] : [])],
  };
}

/** a mesma leitura para quem não é da gestão: a cor fica, a nota do cliente não */
export const semReservado = (s: Saude): Saude => ({ ...s, motivos: s.motivos.map((m) => (m.reservado ? { cor: m.cor, texto: "A satisfação pede atenção: converse com o head" } : m)) });
