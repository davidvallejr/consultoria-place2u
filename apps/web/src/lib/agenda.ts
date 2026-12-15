/** Tipos e rótulos compartilhados pelas telas da agenda (espelham packages/domain). */
export type TipoEvento = "reuniao_cliente" | "gravacao" | "encontro_consultoria" | "assessoria" | "interno" | "pessoal" | "escalacao" | "treinamento" | "fechamento" | "comercial" | "growth";
export type Funcao = "consultor" | "especialista";
/** cargos como no CRM da Place2u (Gestão → Usuários) */
/** cargo da equipe (único campo no painel) e a regra "só Consultor atende cliente" vêm do domínio, iguais à API */
export { CARGOS, CARGOS_LIDERANCA, funcaoDoCargo } from "@place2u/domain";
export const FUNCAO_TXT: Record<Funcao, string> = { consultor: "Consultor", especialista: "Especialista" };
/** Cores da Place2u: consultoria = azul-petróleo, assessoria = laranja. */
export const AZUL = "#0d607d", LARANJA = "#ea580c";
export const TIPOS: { value: TipoEvento; label: string; cor: string }[] = [
  { value: "reuniao_cliente", label: "Reunião com cliente", cor: AZUL },
  { value: "encontro_consultoria", label: "Encontro de consultoria", cor: AZUL },
  { value: "assessoria", label: "Assessoria", cor: LARANJA },
  { value: "gravacao", label: "Gravação de conteúdo", cor: "#6d28d9" },
  { value: "escalacao", label: "Escalação (ajuda do especialista)", cor: "#dc2626" },
  { value: "treinamento", label: "Treinamento de consultores", cor: "#0891b2" },
  { value: "fechamento", label: "Fechamento (closer × lead)", cor: "#16a34a" },
  { value: "comercial", label: "Comercial (lead ou cliente)", cor: "#16a34a" },
  { value: "growth", label: "Growth (lead ou cliente)", cor: "#c026d3" },
  { value: "interno", label: "Reunião interna", cor: "#475569" },
  { value: "pessoal", label: "Pessoal / ocupado", cor: "#9ca3af" },
];
export const TIPO = Object.fromEntries(TIPOS.map((t) => [t.value, t])) as Record<TipoEvento, (typeof TIPOS)[number]>;
/** Categoria que pinta o chip e alimenta o filtro: o tipo do CONTRATO manda (reunião de um contrato de assessoria é laranja). */
export type Categoria = "consultoria" | "assessoria" | "gravacao" | "escalacao" | "treinamento" | "fechamento" | "comercial" | "growth" | "interno" | "pessoal";
export const CATEGORIAS: { value: Categoria; label: string; cor: string }[] = [
  { value: "consultoria", label: "Consultoria", cor: AZUL }, { value: "assessoria", label: "Assessoria", cor: LARANJA },
  { value: "gravacao", label: "Gravação", cor: "#6d28d9" }, { value: "escalacao", label: "Escalação", cor: "#dc2626" }, { value: "treinamento", label: "Capacitação", cor: "#0891b2" }, { value: "fechamento", label: "Fechamento", cor: "#16a34a" },
  { value: "comercial", label: "Comercial", cor: "#15803d" }, { value: "growth", label: "Growth", cor: "#c026d3" },
  { value: "interno", label: "Reunião interna", cor: "#475569" }, { value: "pessoal", label: "Pessoal", cor: "#9ca3af" },
];
export function categoriaDe(e: { tipo: TipoEvento; contrato_tipo?: string | null; origem?: string }): Categoria {
  if (e.tipo === "pessoal" || e.origem === "google_busy") return "pessoal";
  if (e.tipo === "escalacao" || e.tipo === "treinamento" || e.tipo === "fechamento" || e.tipo === "comercial" || e.tipo === "growth") return e.tipo;
  if (e.contrato_tipo === "assessoria" || e.tipo === "assessoria") return "assessoria";
  if (e.contrato_tipo === "consultoria" || e.tipo === "reuniao_cliente" || e.tipo === "encontro_consultoria") return "consultoria";
  return e.tipo === "gravacao" ? "gravacao" : "interno";
}
export const corDe = (e: { tipo: TipoEvento; contrato_tipo?: string | null; origem?: string }) => CATEGORIAS.find((c) => c.value === categoriaDe(e))!.cor;

export type DiaSemana = "dom" | "seg" | "ter" | "qua" | "qui" | "sex" | "sab";
export const DIAS: { key: DiaSemana; label: string }[] = [
  { key: "seg", label: "Segunda" }, { key: "ter", label: "Terça" }, { key: "qua", label: "Quarta" }, { key: "qui", label: "Quinta" },
  { key: "sex", label: "Sexta" }, { key: "sab", label: "Sábado" }, { key: "dom", label: "Domingo" },
];
export interface Faixa { ini: string; fim: string; tipos: TipoEvento[] }
export type Janelas = Partial<Record<DiaSemana, Faixa[]>>;

export type Canal = "ML" | "SHO" | "AMZ" | "TTK" | "Legacy";
/** badge do canal como na agenda do Matheus (ML amarelo, Shopee laranja) */
export const CANAL_TONE: Record<Canal, string> = { ML: "bg-[#3d3200] text-[#ffe066] ring-[#5c4b00]", SHO: "bg-[#4a1d12] text-[#ff9b7a] ring-[#6b2a1a]", AMZ: "bg-[#13244a] text-[#8ab4ff] ring-[#1d3a7a]", TTK: "bg-[#262626] text-[#fafafa] ring-[#3a3a3a]", Legacy: "bg-[#262626] text-[#a3a3a3] ring-[#3a3a3a]" };
export const CANAIS: { value: Canal; label: string }[] = [{ value: "ML", label: "Mercado Livre" }, { value: "SHO", label: "Shopee" }, { value: "AMZ", label: "Amazon" }, { value: "TTK", label: "TikTok" }, { value: "Legacy", label: "Legacy" }];
export interface Especialista { nivel_fila?: string | null; capacidade_consultoria?: number | null; id: string; nome: string; email_google: string | null; telefone: string | null; funcao: Funcao; canais: Canal[]; cor: string; foto_url: string | null; ativo: boolean; ordem: number; janelas: Janelas; usuario_id: string | null; login_email: string | null; cargo: string | null; area: string | null; capacidade: number | null; responde_a: string | null; clientes_ativos?: number; papel?: string | null; google_conectado?: boolean; setores?: string[]; coordena?: string[] }
export interface Evento {
  id: string; especialista_id: string; tipo: TipoEvento; titulo: string; inicio: string; fim: string;
  contrato_id: string | null; cliente_id: string | null; cliente_nome: string | null; cliente_empresa: string | null; meet_link: string | null;
  origem: "painel" | "cliente" | "marketing" | "google_sync" | "google_busy"; status: "marcado" | "realizado" | "cancelado" | "faltou";
  confirmacao: "pendente" | "confirmado" | "recusado"; /** quem marcou: pode corrigir (remarcar ou excluir) */ criado_por?: string | null; contrato_tipo: "consultoria" | "assessoria" | null; contrato_canais?: Canal[] | null; sala: string | null; participantes?: string[];
  /** última leitura do copiloto ao vivo (termômetro) e quando foi */
  leitura_ao_vivo?: { nota: number; leitura: "vendendo" | "neutro" | "perdendo"; sugestao?: string; riscos?: string[] } | null; leitura_em?: string | null;
  /** fechamento: negócio/lead do CRM e, depois de encerrar, o resultado */
  /** Comercial/Growth e compromissos do Google: o que vai ser tratado (descrição do SDR) e com quem (lead ou cliente) */
  descricao?: string | null; contato?: { nome?: string; email?: string; telefone?: string; empresa?: string; site?: string; origem?: string; cliente?: string } | null;
  crm?: { deal_id?: string; lead_id?: string; link?: string; email?: string; fechamento?: { resultado: string; versao: number } } | null;
}

/** "HH:mm" em São Paulo */
export const hora = (iso: string) => new Date(iso).toLocaleTimeString("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" });
/** YYYY-MM-DD em São Paulo */
export const diaDe = (iso: string) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(iso));
/** dia YYYY-MM-DD + "HH:mm" (São Paulo, UTC-3 fixo) → ISO */
export const isoSP = (dia: string, hhmm: string) => new Date(`${dia}T${hhmm}:00-03:00`).toISOString();

// ── meses ("AAAA-MM-01"), iguais ao CalendarPage do Litoral
export const mesDe = (d: string) => `${d.slice(0, 7)}-01`;
export const somaMes = (m: string, n: number) => { const [y, mo] = m.split("-").map(Number); return new Date(Date.UTC(y, mo - 1 + n, 1)).toISOString().slice(0, 10); };
export const diasNoMes = (m: string) => Math.round((Date.parse(`${somaMes(m, 1)}T00:00:00Z`) - Date.parse(`${m}T00:00:00Z`)) / 86400000);
export const mesesEntorno = (d: string) => [-1, 0, 1, 2].map((n) => somaMes(mesDe(d), n));

export interface ContratoBarra { id: string; especialista_id: string; cliente_id: string; tipo: "consultoria" | "assessoria"; inicio: string; fim: string; status: string; reunioes_por_mes: number; cliente_nome: string; cliente_empresa: string | null }
export interface Agenda { de: string; ate: string; /** nomes de quem o Google não respondeu: o que está vazio pode estar ocupado */ sem_google?: string[]; contratos?: ContratoBarra[]; especialistas: (Pick<Especialista, "id" | "nome" | "email_google" | "cor" | "foto_url" | "ordem" | "funcao" | "cargo" | "canais"> & { gestor?: boolean; pode_gravar?: boolean })[]; eventos: Evento[] }
export const agendaQuery = (m: string) => ({ queryKey: ["agenda", m], queryFn: () => import("@/lib/api").then(({ api }) => api.get<Agenda>(`/api/agenda?de=${m}&dias=${diasNoMes(m)}`)), refetchInterval: 60_000, staleTime: 30_000 });
