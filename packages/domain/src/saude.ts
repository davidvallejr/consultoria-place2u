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

/**
 * `agendaDesde`: primeiro dia que a agenda do sistema enxerga. Antes disso não há registro, então não há o que afirmar.
 * `com`: o consultor deste contrato, quando o cliente tem mais de um (ele pode ter falado com o outro ontem).
 */
export function lerSaude(e: EstadoContrato, r: Relacao, agendaDesde: string, com?: string): Saude {
  const d = derivar(e), K: Motivo[] = [], R: Motivo[] = [];
  if (e.contrato.reunioes_por_mes > 0 && !e.reunioes.marcadas) {
    const desde = e.contrato.inicio > agendaDesde ? e.contrato.inicio : agendaDesde, sem = d.diasSemEncontro ?? dias(desde, e.hoje);
    const texto = d.ultima ? `${sem} dias sem encontro${com ? ` com ${com}` : ""} e nada marcado` : `Nenhum encontro${com ? ` com ${com}` : ""} na agenda desde ${dm(desde)} e nada marcado`;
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
export const semReservado = <T extends Saude>(s: T): T => ({ ...s, motivos: s.motivos.map((m) => (m.reservado ? { cor: m.cor, texto: "A satisfação pede atenção: converse com o head" } : m)) });

/* ───────── situação marcada pela equipe ───────── */

/** a marcação vale por este prazo; depois volta a leitura do sistema, para ninguém ficar esquecido numa cor antiga */
export const DIAS_SITUACAO = 14;
export interface Situacao { cor: Cor; motivo: string; proxima_acao: string | null; por_nome: string; em: string; vale_ate: string }
/** `cor` = a que vale (equipe por cima do sistema); `calculada` = a do sistema */
export interface SaudeFinal extends Saude { calculada: Cor; situacao: Situacao | null }

/** cliente que está reclamando nunca fica "Em dia", mesmo com resultado bom ou marcação da equipe */
export const podeEmDia = (s: Pick<Saude, "relacao">) => s.relacao == null || s.relacao === "verde";
export function comSituacao(s: Saude, sit: Situacao | null, hoje: string): SaudeFinal {
  const vale = sit && sit.vale_ate >= hoje ? sit : null;
  const cor = !vale ? s.cor : vale.cor === "verde" && !podeEmDia(s) ? "amarelo" : vale.cor;
  return { ...s, cor, calculada: s.cor, situacao: vale };
}
/** o motivo da cor que vale: o que a equipe escreveu ou o principal sinal do sistema */
export const motivoDaCor = (s: SaudeFinal): string | null => s.situacao?.motivo ?? s.motivos[0]?.texto ?? null;

/* ───────── o que precisa de decisão hoje ───────── */

export interface ClienteSaude { cliente_id: string; cliente: string; especialista_id: string; consultor: string; saude: SaudeFinal }
const pct = (x: number) => `${Math.round(x * 100)}%`;
/** até quatro frases, da mais urgente para a menos. `time` = compara consultores (só a gestão) */
export function decisoesDoDia(cs: ClienteSaude[], hoje: string, time: boolean): string[] {
  const out: string[] = [], nomes = (xs: string[]) => xs.slice(0, 3).join(", ") + (xs.length > 3 ? ` e mais ${xs.length - 3}` : "");
  const semAcao = cs.filter((c) => c.saude.cor === "vermelho" && !c.saude.situacao?.proxima_acao);
  if (semAcao.length) out.push(`${n(semAcao.length, "cliente crítico", "clientes críticos")} sem próxima ação definida: ${nomes(semAcao.map((c) => c.cliente))}.`);
  const vencendo = cs.filter((c) => c.saude.situacao && dias(hoje, c.saude.situacao.vale_ate) <= 2);
  if (vencendo.length) out.push(`${n(vencendo.length, "situação marcada vence", "situações marcadas vencem")} em até 2 dias: ${nomes(vencendo.map((c) => c.cliente))}.`);
  if (time) {
    const pede = (xs: ClienteSaude[]) => xs.filter((c) => c.saude.cor !== "verde").length / xs.length, media = cs.length ? pede(cs) : 0, por = new Map<string, ClienteSaude[]>();
    for (const c of cs) por.set(c.especialista_id, [...(por.get(c.especialista_id) ?? []), c]);
    const acima = [...por.values()].filter((xs) => xs.length >= 3 && media > 0 && pede(xs) > media * 1.3).sort((a, b) => pede(b) - pede(a))[0];
    if (acima) out.push(`${acima[0]!.consultor} tem ${pct(pede(acima))} dos clientes pedindo atenção; a média é ${pct(media)}. Veja se falta apoio.`);
  }
  const mudos = cs.filter((c) => c.saude.relacao == null && !c.saude.situacao).length;
  if (mudos) out.push(`${mudos} de ${n(cs.length, "cliente", "clientes")} sem nenhuma medida de satisfação: pergunte na próxima conversa e marque a situação.`);
  return out;
}
