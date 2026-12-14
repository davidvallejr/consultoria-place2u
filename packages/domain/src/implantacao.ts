/**
 * Implantação D0–D7 (processo PR-01 de docs/processos-had.md). D0 é o dia em que o contrato nasce no sistema.
 * Cada passo tem prazo em dias corridos a partir do D0; alguns se marcam sozinhos (grupo ligado, pré-requisitos completos,
 * kickoff realizado, plano aprovado), os outros o consultor marca.
 */
export type Chave = "grupo" | "boas_vindas" | "prerequisitos" | "acessos" | "apta" | "contexto" | "pendencias" | "kickoff" | "diagnostico" | "plano30";

export const PASSOS: { chave: Chave; titulo: string; dia: number; quem: "consultor" | "cliente" | "cs"; auto?: string }[] = [
  { chave: "grupo", titulo: "Grupo do WhatsApp criado com o nome padrão e ligado ao cliente", dia: 1, quem: "consultor", auto: "marca sozinho quando o grupo é ligado ao cliente na Fila de atendimento" },
  { chave: "boas_vindas", titulo: "Boas-vindas no grupo dizendo quem é o dono da conta e quem é o reserva", dia: 1, quem: "consultor" },
  { chave: "prerequisitos", titulo: "Pré-requisitos completos (CNPJ, IE, certificado A1, regime, acessos, decisor e quem paga)", dia: 3, quem: "cliente", auto: "marca sozinho quando o formulário fica completo" },
  { chave: "acessos", titulo: "Acessos testados pelo consultor", dia: 3, quem: "consultor", auto: "marca sozinho quando o acesso é aprovado na liberação da agenda" },
  { chave: "apta", titulo: "Conta apta a vender: CNPJ, parte fiscal e produtos ativos (ou cadastro com prazo combinado)", dia: 3, quem: "cs", auto: "marca sozinho quando todos os itens da liberação da agenda estão prontos" },
  { chave: "contexto", titulo: "Contexto passado ao consultor: objetivo, dores, metas e o que foi prometido na venda", dia: 3, quem: "cs", auto: "marca sozinho quando o cliente termina a entrada: o resumo vai pronto para o consultor" },
  { chave: "pendencias", titulo: "Pendências do cliente listadas no grupo, com prazo", dia: 3, quem: "consultor" },
  { chave: "kickoff", titulo: "Reunião de kickoff com meta escrita", dia: 3, quem: "consultor", auto: "marca sozinho quando a primeira reunião é realizada" },
  { chave: "diagnostico", titulo: "Primeira entrega visível: diagnóstico em documento (com link)", dia: 7, quem: "consultor" },
  { chave: "plano30", titulo: "Plano dos próximos 30 dias", dia: 7, quem: "consultor", auto: "marca sozinho quando um plano de ação é aprovado" },
];

/** Formulário de pré-requisitos que o cliente preenche no portal (ou o consultor na ficha). Nunca senha. */
export interface PreRequisitos {
  cnpj?: string; inscricao_estadual?: string; certificado_a1?: "tem" | "nao_tem" | "vencido"; regime?: "mei" | "simples" | "presumido" | "real";
  subconta?: boolean; decisor?: string; quem_paga?: string;
}
export const CAMPOS_PRE: { campo: keyof PreRequisitos; rotulo: string }[] = [
  { campo: "cnpj", rotulo: "CNPJ" }, { campo: "inscricao_estadual", rotulo: "Inscrição estadual" }, { campo: "certificado_a1", rotulo: "Certificado digital A1" },
  { campo: "regime", rotulo: "Regime tributário" }, { campo: "subconta", rotulo: "Subconta/acesso da equipe criado" }, { campo: "decisor", rotulo: "Quem decide" }, { campo: "quem_paga", rotulo: "Quem paga" },
];

/** O que ainda falta no formulário. Certificado A1 ausente ou vencido também conta como falta (a operação fiscal depende dele). */
export function faltam(p: PreRequisitos): string[] {
  return CAMPOS_PRE.filter(({ campo }) => {
    const v = p[campo];
    if (campo === "certificado_a1") return v !== "tem";
    if (campo === "subconta") return v !== true;
    if (campo === "cnpj") return String(v ?? "").replace(/\D/g, "").length !== 14;
    return !String(v ?? "").trim();
  }).map((c) => c.rotulo);
}

const dias = (de: string, ate: string) => Math.round((Date.parse(`${ate}T12:00:00Z`) - Date.parse(`${de}T12:00:00Z`)) / 86400_000);
const somar = (d: string, n: number) => new Date(Date.parse(`${d}T12:00:00Z`) + n * 86400_000).toISOString().slice(0, 10);

/** Estado de cada passo. ponytail: dias corridos; dias úteis se fim de semana virar problema. */
export function situacao(feitos: Partial<Record<Chave, boolean>>, d0: string, hoje: string) {
  const dia = dias(d0, hoje);
  const passos = PASSOS.map((p) => ({ ...p, feito: !!feitos[p.chave], vence: somar(d0, p.dia), atrasado: !feitos[p.chave] && dia > p.dia }));
  return { dia, passos, atrasados: passos.filter((p) => p.atrasado).length, feitos: passos.filter((p) => p.feito).length, concluida: passos.every((p) => p.feito) };
}

/** Cobrança do cliente em D2 e D4 enquanto faltar pré-requisito. */
export const diaDeCobrar = (dia: number, falta: string[]) => (falta.length && (dia === 2 || dia === 4) ? `D${dia}` : null);
/** D7 vencido sem a primeira entrega (diagnóstico ou plano): avisa o head. */
export const d7Vencido = (s: ReturnType<typeof situacao>) => s.dia > 7 && s.passos.some((p) => p.dia === 7 && !p.feito);
