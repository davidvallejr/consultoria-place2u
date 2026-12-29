/** Prestadores PJ — tipos e utilidades do front. */
import { prestadores as PJ, esteiraPJ } from "@place2u/domain";

export { PJ };
export const CAMPOS_MODELO = esteiraPJ.CAMPOS_MODELO;

export interface Prestador {
  id: string; vinculo: "rotina" | "avulso"; grupo: string; grupo_rotulo: string; status: "pendente" | "ativo" | "inativo";
  nome: string; cpf: string | null; data_nascimento: string | null; email: string | null; telefone: string | null; cargo: string | null; atividade: string | null; area: string | null;
  cnpj: string | null; razao_social: string | null; regime: "mei" | "me_epp" | "nao_optante" | null; inscricao_municipal: string | null;
  cep: string | null; logradouro: string | null; numero: string | null; complemento: string | null; bairro: string | null; cidade: string | null; uf: string | null; codigo_municipio: string | null;
  pix_tipo: string | null; pix_chave: string | null; pix_no_cpf_autorizado: boolean;
  inicio_em: string | null; fim_em: string | null; motivo_saida: string | null; valor_mensal_centavos: number | null; descricao_servico: string | null; codigo_tributacao: string | null;
  emissao_automatica: boolean; certificado_validade: string | null; certificado_status: "sem" | "enviado" | "valido" | "vencido" | "erro"; certificado_erro: string | null;
  origem: string; observacoes: string | null; pendencias: string[]; link_portal: string; ultima_nota?: string | null;
  encerramento: { iniciado_em: string; por: string; feitos: string[] } | null;
  especialista_id: string | null; pessoa_nome?: string | null; valor_por_cliente_centavos: number | null; clientes_ativos?: number | null;
}
export interface DocumentoPJ { id: string; tipo: "contrato" | "aditivo" | "distrato"; titulo: string; status: "pendente" | "aceito" | "cancelado"; hash: string; criado_em: string; criado_por?: string; aceito_em: string | null; aceito_por?: string | null; conteudo?: string | null;
  /** quando o documento foi para a Autentique */ assinatura?: "enviado" | "assinado" | "recusado" | "cancelado" | null; sandbox?: boolean | null; via?: string | null; pdf_assinado?: string | null; assinatura_id?: string | null; link_assinatura?: string | null;
  signatarios?: { nome: string | null; email: string | null; assinou_em: string | null; recusou_em: string | null; motivo: string | null }[] | null }
export interface EntregaPJ { id: string; competencia: string; descricao: string; evidencias: { tipo: "link" | "texto"; valor: string }[]; hash: string; status: "enviada" | "conferida" | "ajuste"; enviada_em: string; conferida_por: string | null; conferida_em: string | null; observacao: string | null }
export interface SinalPJ { k: string; grau: "alto" | "medio"; texto: string; corrigir: string }
export const STATUS_ENTREGA: Record<EntregaPJ["status"], [string, string]> = { enviada: ["aguardando conferência", "alerta"], conferida: ["conferida", "ok"], ajuste: ["ajuste pedido", "erro"] };
export interface EtapaIntegracao { k: string; rotulo: string; feito: boolean; de: "prestador" | "gestao" | "sistema" }
export const STATUS_DOC: Record<DocumentoPJ["status"], [string, string]> = { pendente: ["aguardando aceite", "alerta"], aceito: ["aceito", "ok"], cancelado: ["cancelado", "neutro"] };
export interface Sugestao { id: string; prestador_id: string; competencia: string; tipo: string; descricao: string; valor_centavos: number; prazo: string; status: "rascunho" | "enviada" | "faturada" | "cancelada" }
export interface Divergencia { campo: string; esperado: string; recebido: string }
export interface Nota {
  id: string; prestador_id: string; prestador_nome?: string; sugestao_id: string | null; origem: "emitida" | "xml" | "manual"; competencia: string; numero: string | null; chave: string | null; emitida_em: string | null;
  descricao: string | null; valor_bruto_centavos: number; valor_liquido_centavos: number; retencoes: Record<string, number>; xml_url: string | null; pdf_url: string | null;
  status_fiscal: "processando" | "autorizada" | "rejeitada" | "cancelada"; erro_fiscal: string | null; divergencias: Divergencia[];
  aprovacao: "pendente" | "aprovada" | "reprovada"; aprovacao_motivo: string | null; pagamento: "pendente" | "pago"; pago_em: string | null;
}
export interface Evento { id: number; tipo: string; detalhe: string | null; por: string; em: string }

export const reais = (cent: number | null | undefined) => ((cent ?? 0) / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
/** "1.234,56" / "1234.56" / "1234" → centavos */
export const centavosDe = (s: string) => { const t = s.replace(/[^\d,.-]/g, ""); const n = Number(t.includes(",") ? t.replace(/\./g, "").replace(",", ".") : t); return Number.isFinite(n) ? Math.round(n * 100) : 0; };
export const mesAtual = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-01`; };
export const mesVizinho = (comp: string, delta: number) => { const [a, m] = comp.split("-").map(Number) as [number, number]; const d = new Date(a, m - 1 + delta, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-01`; };

export const TOM = {
  ok: "bg-emerald-950/50 text-emerald-300 ring-emerald-900",
  alerta: "bg-amber-950/50 text-amber-300 ring-amber-900",
  erro: "bg-coral-950 text-coral-700 ring-coral-900",
  neutro: "bg-surface text-ink-muted ring-line",
};
export const CERTIFICADO = { sem: ["sem certificado", TOM.neutro], enviado: ["certificado enviado", TOM.alerta], valido: ["emissão automática", TOM.ok], vencido: ["certificado vencido", TOM.erro], erro: ["certificado com erro", TOM.erro] } as const;
export const APROVACAO = { pendente: ["para aprovar", TOM.alerta], aprovada: ["aprovada", TOM.ok], reprovada: ["reprovada", TOM.erro] } as const;
export const FISCAL = { processando: ["emitindo…", TOM.alerta], autorizada: ["autorizada", TOM.ok], rejeitada: ["rejeitada", TOM.erro], cancelada: ["cancelada", TOM.neutro] } as const;
export const REGIMES = [{ k: "mei", rotulo: "MEI" }, { k: "me_epp", rotulo: "Simples Nacional (ME/EPP)" }, { k: "nao_optante", rotulo: "Lucro presumido / real" }] as const;
export const PIX_TIPOS = [{ k: "cnpj", rotulo: "CNPJ" }, { k: "email", rotulo: "E-mail" }, { k: "telefone", rotulo: "Telefone" }, { k: "aleatoria", rotulo: "Chave aleatória" }, { k: "cpf", rotulo: "CPF (precisa de autorização)" }] as const;

/** "dezembro de 2026" → "Dezembro de 2026" */
export const mesTitulo = (comp: string) => { const t = PJ.rotuloCompetencia(comp); return t.charAt(0).toUpperCase() + t.slice(1); };
export interface Pessoa { id: string; nome: string; email: string | null; email_google: string | null; cargo: string | null; ativo: boolean; prestador_id: string | null }
export interface ClienteCarteira { contrato_id: string; cliente_id: string; nome: string; empresa: string | null; tipo: string; fim: string }
