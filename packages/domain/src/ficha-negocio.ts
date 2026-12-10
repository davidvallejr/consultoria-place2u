/**
 * Ficha do negócio — as perguntas do CRM respondidas durante a reunião (comercial, growth, fechamento).
 * Fica no evento (eventos.ficha). Duas origens: o copiloto (IA lendo a conversa) e quem conduz (digitando).
 * Regra: o que a pessoa escreveu nunca é sobrescrito pela IA; a IA só preenche o vazio ou melhora o que ela mesma escreveu.
 * Os rótulos são os mesmos do CRM (crm.place2u.com.br) para a ida ao CRM casar campo a campo.
 */

export interface CampoFicha { k: string; rotulo: string; dica: string; longo?: boolean }

export const CAMPOS_FICHA: CampoFicha[] = [
  { k: "dor", rotulo: "DOR", dica: "o problema principal que ele contou", longo: true },
  { k: "objetivos", rotulo: "Objetivos", dica: "onde quer chegar (meta, prazo)", longo: true },
  { k: "produto_ideal", rotulo: "Produto Ideal", dica: "Consultoria, Assessoria, PlacePrime…" },
  { k: "justificativa_produto", rotulo: "Justificativa do Produto", dica: "por que esse produto serve para ele", longo: true },
  { k: "nicho", rotulo: "Nicho em que atua", dica: "o que vende" },
  { k: "faturamento", rotulo: "Faturamento mensal?", dica: "faixa ou valor dito" },
  { k: "ja_vende", rotulo: "Já vende nos marketplaces? Se sim, quais?", dica: "Mercado Livre, Shopee, Amazon…" },
  { k: "marketplace_escolhido", rotulo: "Marketplace escolhido", dica: "onde quer começar ou crescer" },
  { k: "funcionarios", rotulo: "Quantos funcionários tem na empresa?", dica: "faixa" },
  { k: "objecao", rotulo: "Objeção", dica: "o que travou ou pode travar a decisão", longo: true },
  { k: "forma_pagamento", rotulo: "Forma de pagamento", dica: "Pix, cartão, parcelado…" },
  { k: "prazo_contrato", rotulo: "Prazo do contrato", dica: "meses combinados" },
  { k: "valor", rotulo: "Valor", dica: "valor fechado ou proposto" },
  { k: "data_inicio", rotulo: "Data de início", dica: "quando começa" },
  { k: "proximos_passos", rotulo: "Próximos passos", dica: "o que ficou combinado e quando", longo: true },
  { k: "resultado_prova", rotulo: "Resultado/Prova", dica: "case ou prova mostrada", longo: true },
  { k: "observacoes", rotulo: "Observações", dica: "qualquer coisa importante", longo: true },
];
export const CHAVES_FICHA = CAMPOS_FICHA.map((c) => c.k);

export interface ValorFicha { valor: string; origem: "ia" | "manual"; em: string }
export type Ficha = Record<string, ValorFicha>;

/** Resultado da reunião, escolhido por quem conduziu. */
export type Resultado = "fechou" | "proposta" | "follow_up" | "remarcar" | "nao_fechou" | "no_show";
export const RESULTADOS: { k: Resultado; rotulo: string }[] = [
  { k: "fechou", rotulo: "Fechou" }, { k: "proposta", rotulo: "Proposta enviada" }, { k: "follow_up", rotulo: "Follow-up marcado" },
  { k: "remarcar", rotulo: "Remarcar" }, { k: "nao_fechou", rotulo: "Não fechou" }, { k: "no_show", rotulo: "Não compareceu" },
];

/** o que a IA escreve quando não sabe: não é resposta, não entra na ficha nem no CRM */
export const SEM_RESPOSTA = /^(n\/?a|null|none|undefined|-+|\?+|nenhum[a]?|desconhecid[oa]|sem (informa[çc][ãa]o|dados|resposta)|n[ãa]o (foi )?(informad[oa]|dit[oa]|mencionad[oa]|especificad[oa]|definid[oa]|discutid[oa]|abordad[oa]|citad[oa]|sabe)|indefinid[oa]|a definir|não se aplica)\.?$/i;
const limpo = (v: unknown, max = 600) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, max);

/** Junta o que a IA leu na ficha atual: só campos conhecidos, só texto útil, nunca por cima do que foi digitado. */
export function mesclarIA(atual: Ficha, daIA: Record<string, unknown> | null | undefined, agora: string): { ficha: Ficha; mudou: string[] } {
  const ficha: Ficha = { ...atual }; const mudou: string[] = [];
  for (const k of CHAVES_FICHA) {
    const v = limpo(daIA?.[k]);
    if (!v || v.length < 2 || SEM_RESPOSTA.test(v)) continue;
    const ja = ficha[k];
    if (ja?.origem === "manual" && ja.valor.trim()) continue; // a pessoa manda
    if (ja?.valor === v) continue;
    ficha[k] = { valor: v, origem: "ia", em: agora }; mudou.push(k);
  }
  return { ficha, mudou };
}

/** O que a pessoa digitou: vazio apaga (e libera para a IA de novo). */
export function mesclarManual(atual: Ficha, campos: Record<string, string | null | undefined>, agora: string): Ficha {
  const ficha: Ficha = { ...atual };
  for (const k of CHAVES_FICHA) {
    if (!(k in campos)) continue;
    const v = limpo(campos[k], 2000);
    if (!v) delete ficha[k];
    else if (ficha[k]?.valor !== v) ficha[k] = { valor: v, origem: "manual", em: agora };
  }
  return ficha;
}

export const preenchidos = (f: Ficha | null | undefined) => CHAVES_FICHA.filter((k) => f?.[k]?.valor?.trim()).length;

/** Instrução curta para a IA do copiloto (vai no mesmo JSON da leitura ao vivo — custo extra quase zero). */
export const INSTRUCAO_FICHA = `Também preencha "ficha" com o que o CLIENTE disse claramente na conversa, para estas chaves: ${CAMPOS_FICHA.map((c) => `${c.k} (${c.dica})`).join("; ")}. Só o que foi dito; se não foi dito, NÃO inclua a chave (nunca escreva "não especificado"). Frases curtas.`;
