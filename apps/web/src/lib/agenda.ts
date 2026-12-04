/** Tipos e rótulos compartilhados pelas telas da agenda (espelham packages/domain). */
export type TipoEvento = "reuniao_cliente" | "gravacao" | "encontro_consultoria" | "assessoria" | "interno" | "pessoal";
export const TIPOS: { value: TipoEvento; label: string; cor: string }[] = [
  { value: "reuniao_cliente", label: "Reunião com cliente", cor: "#0d607d" },
  { value: "gravacao", label: "Gravação de conteúdo", cor: "#b45309" },
  { value: "encontro_consultoria", label: "Encontro da consultoria", cor: "#6d28d9" },
  { value: "assessoria", label: "Assessoria", cor: "#047857" },
  { value: "interno", label: "Interno", cor: "#475569" },
  { value: "pessoal", label: "Pessoal / ocupado", cor: "#9ca3af" },
];
export const TIPO = Object.fromEntries(TIPOS.map((t) => [t.value, t])) as Record<TipoEvento, (typeof TIPOS)[number]>;

export type DiaSemana = "dom" | "seg" | "ter" | "qua" | "qui" | "sex" | "sab";
export const DIAS: { key: DiaSemana; label: string }[] = [
  { key: "seg", label: "Segunda" }, { key: "ter", label: "Terça" }, { key: "qua", label: "Quarta" }, { key: "qui", label: "Quinta" },
  { key: "sex", label: "Sexta" }, { key: "sab", label: "Sábado" }, { key: "dom", label: "Domingo" },
];
export interface Faixa { ini: string; fim: string; tipos: TipoEvento[] }
export type Janelas = Partial<Record<DiaSemana, Faixa[]>>;

export interface Especialista { id: string; nome: string; email_google: string; telefone: string | null; cor: string; foto_url: string | null; ativo: boolean; ordem: number; janelas: Janelas; usuario_id: string | null; login_email: string | null }
export interface Evento {
  id: string; especialista_id: string; tipo: TipoEvento; titulo: string; inicio: string; fim: string;
  contrato_id: string | null; cliente_id: string | null; cliente_nome: string | null; cliente_empresa: string | null; meet_link: string | null;
  origem: "painel" | "cliente" | "marketing" | "google_sync" | "google_busy"; status: "marcado" | "realizado" | "cancelado" | "faltou";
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

export interface Agenda { de: string; ate: string; especialistas: Pick<Especialista, "id" | "nome" | "email_google" | "cor" | "foto_url" | "ordem">[]; eventos: Evento[] }
export const agendaQuery = (m: string) => ({ queryKey: ["agenda", m], queryFn: () => import("@/lib/api").then(({ api }) => api.get<Agenda>(`/api/agenda?de=${m}&dias=${diasNoMes(m)}`)), refetchInterval: 60_000, staleTime: 30_000 });
