/**
 * Distribuição das consultorias por NÍVEL (a cadência da casa). O Sucesso do Cliente marca a consultoria; o sistema diz quem atende.
 *  1. Consultor de consultoria — só faz consultoria: prioridade, qualquer horário da disponibilidade.
 *  2. Especialista            — só antes das 09:00 ou a partir das 16:00 (o dia é da assessoria, que sustenta a casa).
 *  3. Consultor de assessoria / marketplace — mesma restrição de horário; só quando os especialistas estão cheios.
 *  4. Head.
 *  5. Analista.
 *  6. Consultor externo — último recurso, aparece só como opção ("passar para externo").
 * "Cheio" = sem a disponibilidade no horário, com compromisso no horário, fora do horário permitido ao nível ou com a cota do mês batida.
 * Função pura: a API carrega pessoas, janelas, ocupados e contagens; aqui só se decide e se explica.
 */
import { diaSemanaDe, diaSP, hhmmSP, type Janelas, type Intervalo } from "./slots.ts";

export const NIVEIS = ["consultoria", "especialista", "assessoria", "head", "analista", "externo"] as const;
export type Nivel = (typeof NIVEIS)[number];
export const NIVEL_TXT: Record<Nivel, string> = {
  consultoria: "Consultor de consultoria",
  especialista: "Especialista",
  assessoria: "Consultor de assessoria / marketplace",
  head: "Head",
  analista: "Analista",
  externo: "Consultor externo",
};
/** níveis cujo dia é da assessoria: consultoria só antes das 09:00 ou a partir das 16:00 */
export const NIVEIS_HORARIO_RESTRITO: Nivel[] = ["especialista", "assessoria"];
export const RESTRITO_ATE = "09:00";
export const RESTRITO_DESDE = "16:00";

/** a consultoria cabe no horário permitido ao nível? (termina até 09:00 ou começa às 16:00 ou depois, no mesmo dia) */
export function horarioPermitido(nivel: Nivel, inicio: string, fim: string): boolean {
  if (!NIVEIS_HORARIO_RESTRITO.includes(nivel)) return true;
  const ini = hhmmSP(inicio), f = hhmmSP(fim), mesmoDia = diaSP(inicio) === diaSP(new Date(new Date(fim).getTime() - 1).toISOString());
  return mesmoDia && (f <= RESTRITO_ATE || ini >= RESTRITO_DESDE);
}

/** o horário inteiro cabe numa faixa da disponibilidade (sem olhar tipo: a regra de tipo é o nível) */
export function dentroDaDisponibilidade(janelas: Janelas | null | undefined, inicio: string, fim: string): boolean {
  const faixas = janelas?.[diaSemanaDe(diaSP(inicio))] ?? [];
  const ini = hhmmSP(inicio), f = hhmmSP(fim);
  return diaSP(inicio) === diaSP(new Date(new Date(fim).getTime() - 1).toISOString()) && faixas.some((x) => x.ini <= ini && (f <= x.fim || (f === "00:00" && x.fim === "24:00")));
}

export interface Candidato {
  id: string; nome: string; nivel: Nivel | null;
  janelas: Janelas | null;
  ocupados: Intervalo[];
  /** consultorias já marcadas no mês do horário pedido; cota = capacidade_consultoria (null = sem teto) */
  no_mes: number; cota: number | null;
}
export type Motivo = "livre" | "sem_nivel" | "sem_disponibilidade" | "ocupado" | "fora_do_horario" | "cota_cheia";
export const MOTIVO_TXT: Record<Motivo, string> = {
  livre: "livre",
  sem_nivel: "sem nível na fila",
  sem_disponibilidade: "fora da disponibilidade",
  ocupado: "já tem compromisso",
  fora_do_horario: "só antes das 09:00 ou a partir das 16:00",
  cota_cheia: "cota de consultorias do mês cheia",
};
export interface Avaliado { id: string; nome: string; nivel: Nivel | null; motivo: Motivo; no_mes: number; cota: number | null }
export interface Resultado {
  /** o nível que atende agora (o primeiro da cadência com alguém livre); null = ninguém interno livre */
  nivel_da_vez: Nivel | null;
  /** quem pode atender, na ordem de sugestão (menos consultorias no mês primeiro) */
  sugeridos: Avaliado[];
  /** por nível, todo mundo e o motivo (para o Sucesso do Cliente entender por que caiu no próximo) */
  porNivel: { nivel: Nivel; pessoas: Avaliado[] }[];
  /** sem ninguém interno livre: oferecer passar para consultor externo */
  oferecer_externo: boolean;
}

export function avaliar(c: Candidato, inicio: string, fim: string): Avaliado {
  const base = { id: c.id, nome: c.nome, nivel: c.nivel, no_mes: c.no_mes, cota: c.cota };
  const m: Motivo = !c.nivel ? "sem_nivel"
    : !horarioPermitido(c.nivel, inicio, fim) ? "fora_do_horario"
    : !dentroDaDisponibilidade(c.janelas, inicio, fim) ? "sem_disponibilidade"
    : c.ocupados.some((o) => inicio < o.fim && fim > o.inicio) ? "ocupado"
    : c.cota != null && c.no_mes >= c.cota ? "cota_cheia"
    : "livre";
  return { ...base, motivo: m };
}

export function distribuir(candidatos: Candidato[], inicio: string, fim: string): Resultado {
  const av = candidatos.map((c) => avaliar(c, inicio, fim));
  const internos = NIVEIS.filter((n) => n !== "externo");
  const porNivel = NIVEIS.map((nivel) => ({ nivel, pessoas: av.filter((a) => a.nivel === nivel).sort((a, b) => Number(b.motivo === "livre") - Number(a.motivo === "livre") || a.no_mes - b.no_mes || a.nome.localeCompare(b.nome)) }));
  const vez = internos.find((n) => av.some((a) => a.nivel === n && a.motivo === "livre")) ?? null;
  const sugeridos = vez ? porNivel.find((p) => p.nivel === vez)!.pessoas.filter((a) => a.motivo === "livre") : [];
  return { nivel_da_vez: vez, sugeridos, porNivel, oferecer_externo: !vez };
}

/** Consultor de um contrato novo: o primeiro nível da cadência com vaga e, nele, quem tem menos encontros por mês. Externo só à mão. */
export function escolherConsultor(gente: { id: string; nome: string; nivel: Nivel | null; janelas: Janelas | null; por_mes: number; cota: number | null }[], reunioesPorMes: number): string | null {
  const ordem = (n: Nivel | null) => (n ? NIVEIS.indexOf(n) : 99);
  return gente.filter((g) => g.nivel && g.nivel !== "externo" && Object.values(g.janelas ?? {}).some((f) => f?.length) && (g.cota == null || g.por_mes + reunioesPorMes <= g.cota))
    .sort((a, b) => ordem(a.nivel) - ordem(b.nivel) || a.por_mes - b.por_mes || a.nome.localeCompare(b.nome))[0]?.id ?? null;
}

/** De cargo para nível na fila (sugestão inicial; a gestão ajusta na ficha). */
export function nivelDoCargo(cargo: string | null | undefined): Nivel | null {
  switch (cargo) {
    case "Consultor de consultoria": return "consultoria";
    case "Consultor Especialista": case "Especialista": return "especialista";
    case "Consultor": return "assessoria";
    case "Head": return "head";
    case "Analista": return "analista";
    case "Consultor externo": return "externo";
    default: return null;
  }
}
