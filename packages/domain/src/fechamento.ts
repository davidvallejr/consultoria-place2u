/**
 * Fechamento na call (checkout PlacePay → contrato → financeiro): os dados mínimos do contrato que o cliente preenche
 * na tela antes de pagar, a validação deles e a data-limite das parcelas pelo último encontro de consultoria.
 * Regras puras: o servidor valida aqui, a tela usa as mesmas funções para avisar antes de enviar.
 */
import { addDaysIso } from "./dates.ts";

export type EstadoCivil = "solteiro" | "casado" | "uniao_estavel" | "divorciado" | "separado" | "viuvo";
export const ESTADOS_CIVIS: { id: EstadoCivil; rotulo: string }[] = [
  { id: "solteiro", rotulo: "Solteiro(a)" }, { id: "casado", rotulo: "Casado(a)" }, { id: "uniao_estavel", rotulo: "União estável" },
  { id: "divorciado", rotulo: "Divorciado(a)" }, { id: "separado", rotulo: "Separado(a)" }, { id: "viuvo", rotulo: "Viúvo(a)" },
];
export const UFS = ["AC", "AL", "AP", "AM", "BA", "CE", "DF", "ES", "GO", "MA", "MT", "MS", "MG", "PA", "PB", "PR", "PE", "PI", "RJ", "RN", "RS", "RO", "RR", "SC", "SP", "SE", "TO"];

export interface Endereco { cep: string; logradouro: string; numero: string; complemento: string | null; bairro: string; cidade: string; uf: string }
/** O que o financeiro pede para o contrato. `tem_cnpj = false` = contrato no CPF (sem CNPJ e razão social). */
export interface DadosContrato {
  tem_cnpj: boolean; cnpj: string | null; razao_social: string | null;
  nome: string; cpf: string; nascimento: string; email: string; estado_civil: EstadoCivil; endereco: Endereco;
}
export type CampoDados = "cnpj" | "razao_social" | "nome" | "cpf" | "nascimento" | "email" | "estado_civil" | "cep" | "logradouro" | "numero" | "bairro" | "cidade" | "uf";

export const soDigitos = (s: unknown) => String(s ?? "").replace(/\D/g, "");

export function cpfValido(s: unknown): boolean {
  const d = soDigitos(s);
  if (d.length !== 11 || /^(\d)\1+$/.test(d)) return false;
  const dv = (n: number) => { let t = 0; for (let i = 0; i < n; i++) t += Number(d[i]) * (n + 1 - i); const r = (t * 10) % 11; return r === 10 ? 0 : r; };
  return dv(9) === Number(d[9]) && dv(10) === Number(d[10]);
}
export function cnpjValido(s: unknown): boolean {
  const d = soDigitos(s);
  if (d.length !== 14 || /^(\d)\1+$/.test(d)) return false;
  const pesos = (n: number) => (n === 12 ? [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2] : [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]);
  const dv = (n: number) => { const p = pesos(n); let t = 0; for (let i = 0; i < n; i++) t += Number(d[i]) * p[i]; const r = t % 11; return r < 2 ? 0 : 11 - r; };
  return dv(12) === Number(d[12]) && dv(13) === Number(d[13]);
}
export const formatarCpf = (s: string) => soDigitos(s).replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, "$1.$2.$3-$4");
export const formatarCnpj = (s: string) => soDigitos(s).replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, "$1.$2.$3/$4-$5");
export const formatarCep = (s: string) => soDigitos(s).replace(/^(\d{5})(\d{3})$/, "$1-$2");

/** Idade completa em `hoje` (datas YYYY-MM-DD). */
export function idade(nascimento: string, hoje: string): number {
  const [a, m, d] = nascimento.split("-").map(Number), [ha, hm, hd] = hoje.split("-").map(Number);
  return ha - a - (hm < m || (hm === m && hd < d) ? 1 : 0);
}
const dataValida = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && new Date(`${s}T12:00:00Z`).toISOString().slice(0, 10) === s;
const texto = (s: unknown, max = 160) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, max);

/**
 * Valida e normaliza o que o cliente digitou. Devolve os dados limpos (documentos só com dígitos, UF maiúscula)
 * ou a lista de erros por campo, com a frase que a tela mostra ao lado do campo.
 */
export function validarDadosContrato(bruto: Record<string, any>, hoje: string): { ok: true; dados: DadosContrato } | { ok: false; erros: Partial<Record<CampoDados, string>> } {
  const e: Partial<Record<CampoDados, string>> = {};
  const temCnpj = bruto.tem_cnpj !== false;
  const end = (bruto.endereco ?? {}) as Record<string, unknown>;
  const d: DadosContrato = {
    tem_cnpj: temCnpj,
    cnpj: temCnpj ? soDigitos(bruto.cnpj) : null,
    razao_social: temCnpj ? texto(bruto.razao_social) : null,
    nome: texto(bruto.nome, 120), cpf: soDigitos(bruto.cpf), nascimento: String(bruto.nascimento ?? "").slice(0, 10),
    email: texto(bruto.email, 160).toLowerCase(), estado_civil: bruto.estado_civil as EstadoCivil,
    endereco: { cep: soDigitos(end.cep), logradouro: texto(end.logradouro), numero: texto(end.numero, 20), complemento: texto(end.complemento, 80) || null, bairro: texto(end.bairro, 80), cidade: texto(end.cidade, 80), uf: texto(end.uf, 2).toUpperCase() },
  };
  if (temCnpj && !cnpjValido(d.cnpj)) e.cnpj = "CNPJ inválido.";
  if (temCnpj && (d.razao_social ?? "").length < 3) e.razao_social = "Informe a razão social.";
  if (d.nome.split(" ").filter(Boolean).length < 2) e.nome = "Informe o nome completo.";
  if (!cpfValido(d.cpf)) e.cpf = "CPF inválido.";
  if (!dataValida(d.nascimento)) e.nascimento = "Data de nascimento inválida.";
  else { const i = idade(d.nascimento, hoje); if (i < 18) e.nascimento = "O responsável pelo contrato precisa ter 18 anos ou mais."; else if (i > 110) e.nascimento = "Confira a data de nascimento."; }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(d.email)) e.email = "E-mail inválido.";
  if (!ESTADOS_CIVIS.some((x) => x.id === d.estado_civil)) e.estado_civil = "Escolha o estado civil.";
  if (d.endereco.cep.length !== 8) e.cep = "CEP inválido.";
  if (d.endereco.logradouro.length < 3) e.logradouro = "Informe a rua.";
  if (!d.endereco.numero) e.numero = "Informe o número (ou S/N).";
  if (d.endereco.bairro.length < 2) e.bairro = "Informe o bairro.";
  if (d.endereco.cidade.length < 2) e.cidade = "Informe a cidade.";
  if (!UFS.includes(d.endereco.uf)) e.uf = "UF inválida.";
  return Object.keys(e).length ? { ok: false, erros: e } : { ok: true, dados: d };
}

/** Endereço em uma linha, como vai no contrato e no cadastro. */
export function enderecoEmLinha(x: Endereco): string {
  return `${x.logradouro}, ${x.numero}${x.complemento ? `, ${x.complemento}` : ""} — ${x.bairro}, ${x.cidade}/${x.uf}, CEP ${formatarCep(x.cep)}`;
}

/** O que o cliente preencheu, em rótulo e valor: a tela de Cobranças e o aviso no Discord mostram a mesma lista. */
export function linhasDadosContrato(d: DadosContrato): { rotulo: string; valor: string }[] {
  const [a, m, dia] = d.nascimento.split("-");
  return [
    ...(d.tem_cnpj ? [{ rotulo: "Razão social", valor: d.razao_social ?? "" }, { rotulo: "CNPJ", valor: formatarCnpj(d.cnpj ?? "") }] : []),
    { rotulo: d.tem_cnpj ? "Responsável" : "Nome completo", valor: d.nome },
    { rotulo: "CPF", valor: formatarCpf(d.cpf) },
    { rotulo: "Nascimento", valor: `${dia}/${m}/${a}` },
    { rotulo: "Estado civil", valor: ESTADOS_CIVIS.find((x) => x.id === d.estado_civil)?.rotulo ?? d.estado_civil },
    { rotulo: "E-mail", valor: d.email },
    { rotulo: "Endereço", valor: enderecoEmLinha(d.endereco) },
  ];
}

/** Folga padrão: a última parcela vence 7 dias antes do último encontro de consultoria (decisão de 08/12/2026). */
export const FOLGA_ULTIMO_ENCONTRO_DIAS = 7;
/** Data-limite das parcelas: último encontro menos a folga. Sem encontro conhecido, usa o fim do contrato. */
export function dataLimiteParcelas(o: { ultimoEncontro?: string | null; fimContrato?: string | null; folgaDias?: number }): string | null {
  const base = o.ultimoEncontro || o.fimContrato;
  return base ? addDaysIso(base.slice(0, 10), -(o.folgaDias ?? FOLGA_ULTIMO_ENCONTRO_DIAS)) : null;
}

/* ═══════════════ Etapa do contrato no checkout ═══════════════ */

/** Onde o pedido está no fechamento (o que a tela do cliente mostra depois do pagamento). */
export type EtapaContrato = "sem_contrato" | "aguardando_dados" | "aguardando_pagamento" | "preparando" | "aguardando_assinatura" | "assinado" | "erro";
/**
 * Status interno do contrato no pedido (pp_pedidos.contrato.status):
 * preparando → (CRM gera o PDF e manda à Autentique) → analise_juridica (jurídico valida no WhatsApp) → aguardando_assinatura
 * (o cliente vê o botão) → assinado. ajuste_juridico = o jurídico pediu correção (volta para o time). O cliente vê "preparando"
 * em tudo que vem antes da liberação.
 */
export type StatusContrato = "preparando" | "analise_juridica" | "ajuste_juridico" | "aguardando_assinatura" | "assinado" | "erro";
export function etapaContrato(p: { exigir_dados: boolean; tem_dados: boolean; algum_pago: boolean; contrato_status?: string | null }): EtapaContrato {
  if (!p.exigir_dados) return "sem_contrato";
  if (!p.tem_dados) return "aguardando_dados";
  if (!p.algum_pago) return "aguardando_pagamento";
  const s = p.contrato_status;
  return s === "aguardando_assinatura" || s === "assinado" || s === "erro" ? s : "preparando";
}
