/**
 * Motor de horários livres (seção 5 do PROMPT-UNICO). Função pura: recebe as janelas do especialista e o que já está
 * ocupado (eventos do sistema + free/busy do Google) e devolve os slots em que cabe um compromisso do tipo pedido.
 * Horários em ISO (UTC). Fuso fixo America/Sao_Paulo.
 */
import { addDaysIso } from "./dates.ts";

export type TipoEvento = "reuniao_cliente" | "gravacao" | "encontro_consultoria" | "assessoria" | "interno" | "pessoal" | "escalacao" | "treinamento" | "fechamento" | "comercial" | "growth";
export const TIPOS_EVENTO: TipoEvento[] = ["reuniao_cliente", "gravacao", "encontro_consultoria", "assessoria", "interno", "pessoal", "escalacao", "treinamento", "fechamento", "comercial", "growth"];
/** tipos que usam a mesma janela da reunião com cliente (não precisam de faixa própria) */
export const COMO_REUNIAO: TipoEvento[] = ["fechamento", "comercial", "growth"];
export const TIPO_TXT: Record<TipoEvento, string> = { reuniao_cliente: "Reunião", gravacao: "Gravação", encontro_consultoria: "Encontro de consultoria", assessoria: "Assessoria", interno: "Reunião interna", pessoal: "Pessoal", escalacao: "Escalação", treinamento: "Capacitação", fechamento: "Fechamento", comercial: "Comercial", growth: "Growth" };
/** Equipe: consultor atende o cliente (reunião, cota, link); especialista resolve problemas (escalação) e treina consultores. */
export type Funcao = "consultor" | "especialista";
export const FUNCAO_TXT: Record<Funcao, string> = { consultor: "Consultor", especialista: "Especialista" };
/** Cargo da pessoa na equipe (todos são prestadores de serviço). É o único campo no painel; a função sai dele (funcaoDoCargo). */
export const CARGOS = ["Diretor", "Gerente", "Head", "Supervisor", "Supervisor técnico", "Sucesso do cliente", "Consultor de consultoria", "Consultor", "Consultor Especialista", "Especialista", "Analista", "Consultor externo", "Atendimento", "Comercial", "Marketing", "Financeiro", "Administrativo", "RH", "TI", "Estagiário"] as const;
export type Cargo = (typeof CARGOS)[number];
/** cargos que o importador do CRM ainda grava: continuam aceitos e aparecem na ficha de quem os tem */
/** Liderança: quem convoca reunião com outras pessoas (link + agenda de todos). Consultor, especialista e afins não convocam. */
export const CARGOS_LIDERANCA = ["Diretor", "Gerente", "Head", "Supervisor técnico", "Supervisor", "Administrador"] as const;
export const ehCargoLideranca = (cargo: string | null | undefined) => !!cargo && (CARGOS_LIDERANCA as readonly string[]).includes(cargo);
export const CARGOS_CRM = ["Administrador", "Supervisor", "Atendimento", "Consultor Especialista", "Analista", "Closer"] as const;
/** Só consultor atende cliente direto (reunião, cota do contrato, carteira, link do cliente); qualquer outro cargo fica como especialista. */
export const funcaoDoCargo = (cargo: string): Funcao => (["Consultor", "Consultor Especialista", "Consultor de consultoria", "Consultor externo"].includes(cargo) ? "consultor" : "especialista");
/** Sucesso do Cliente marca as consultorias: vê e agenda na agenda de todos */
export const CARGOS_AGENDA_DE_TODOS = ["Sucesso do cliente", "Diretor", "Gerente"] as const;

export type DiaSemana = "dom" | "seg" | "ter" | "qua" | "qui" | "sex" | "sab";
export const DIAS_SEMANA: DiaSemana[] = ["dom", "seg", "ter", "qua", "qui", "sex", "sab"];
export interface Faixa { ini: string; fim: string; tipos: TipoEvento[] }
/** { seg:[{ini:"09:00",fim:"12:00",tipos:["reuniao_cliente"]}], ... } */
export type Janelas = Partial<Record<DiaSemana, Faixa[]>>;
export interface Intervalo { inicio: string; fim: string }

// ponytail: o Brasil não tem mais horário de verão, então São Paulo é sempre UTC-3. Se voltar, trocar por Intl.
const OFFSET = "-03:00";
/** "2026-03-10" + "09:00" (hora de São Paulo) → ISO UTC */
export const horaSP = (dia: string, hhmm: string) => new Date(`${dia}T${hhmm}:00${OFFSET}`).toISOString();
export const diaSemanaDe = (dia: string): DiaSemana => DIAS_SEMANA[new Date(`${dia}T12:00:00${OFFSET}`).getUTCDay()];
/** data YYYY-MM-DD (São Paulo) de um instante ISO */
export const diaSP = (iso: string) => new Date(new Date(iso).getTime() - 3 * 3600_000).toISOString().slice(0, 10);
/** "HH:mm" (São Paulo) de um instante ISO */
export const hhmmSP = (iso: string) => new Date(new Date(iso).getTime() - 3 * 3600_000).toISOString().slice(11, 16);

/** Buffer depois de um ocupado quando o novo compromisso é reunião de cliente (ponytail: fixo; vira campo do especialista se alguém pedir). */
export const BUFFER_REUNIAO_MIN = 15;

export function slotsLivres(p: {
  janelas: Janelas; tipo: TipoEvento; duracaoMin: number;
  /** primeiro e último dia (YYYY-MM-DD), inclusive */
  de: string; ate: string;
  ocupados: Intervalo[];
  /** instante atual (ISO) — nada antes de agora + antecedência */
  agora: string;
  antecedenciaMinH?: number; passoMin?: number;
  /** dias (YYYY-MM-DD) em que ninguém atende: feriados da empresa */
  feriados?: Iterable<string>;
}): Intervalo[] {
  const passo = p.passoMin ?? 30, antecedencia = p.antecedenciaMinH ?? 24;
  const minimo = new Date(p.agora).getTime() + antecedencia * 3600_000;
  // ponytail: buffer só DEPOIS do ocupado (sair de uma reunião e entrar em outra); o teste da spec exige 09:00–10:00 livre com ocupado às 10:00.
  const buffer = p.tipo === "reuniao_cliente" || p.tipo === "fechamento" || p.tipo === "comercial" || p.tipo === "growth" ? BUFFER_REUNIAO_MIN * 60_000 : 0;
  const ocupados = p.ocupados.map((o) => ({ a: new Date(o.inicio).getTime(), b: new Date(o.fim).getTime() + buffer }));
  const out: Intervalo[] = [], fechados = new Set(p.feriados ?? []);
  for (let dia = p.de; dia <= p.ate; dia = addDaysIso(dia, 1)) {
    if (fechados.has(dia)) continue;
    for (const f of p.janelas[diaSemanaDe(dia)] ?? []) {
      // ponytail: fechamento usa as janelas de reunião com cliente (closer não tem janela própria)
      if (!f.tipos.includes(p.tipo) && !(COMO_REUNIAO.includes(p.tipo) && f.tipos.includes("reuniao_cliente"))) continue;
      const fimJanela = new Date(horaSP(dia, f.fim)).getTime();
      for (let ini = new Date(horaSP(dia, f.ini)).getTime(); ini + p.duracaoMin * 60_000 <= fimJanela; ini += passo * 60_000) {
        const fim = ini + p.duracaoMin * 60_000;
        if (ini < minimo) continue;
        if (ocupados.some((o) => ini < o.b && fim > o.a)) continue;
        out.push({ inicio: new Date(ini).toISOString(), fim: new Date(fim).toISOString() });
      }
    }
  }
  return out;
}
