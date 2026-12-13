/** Histórico de alterações em português claro e a leitura, sem IA, do que foi combinado com o cliente. */
export interface Mudanca { campo: string; de: unknown; para: unknown }

const ROTULO: Record<string, string> = {
  titulo: "Título", prazo: "Prazo", responsavel: "Quem faz", descricao: "Objetivo", passos: "Checklist", blocos: "Conteúdo", midias: "Anexos", frente: "Frente", prioridade: "Prioridade",
  resumo: "Resumo", decisoes: "Decisões", onde_paramos: "Onde paramos", proximos_passos: "Próximos passos", licao_de_casa: "Lição de casa", pontos_positivos: "Pontos positivos", pontos_atencao: "Pontos de atenção",
  publicado: "Publicado", incluso_no_contrato: "Incluso no contrato", secao: "Seção", publicos: "Quem vê", produtos: "Produtos", capa_url: "Capa", capa_vertical_url: "Pôster", chave: "Aula-chave", ativo: "Na biblioteca",
  modulo: "Módulo", aula: "Aula", ordem: "Ordem", prazo_dias: "Prazo em dias", canais: "Canais", tipo: "Tipo", erros: "Erros que resolve", fase: "Fase", nivel: "Nível",
  resultado: "Resultado", resultado_obs: "Observação do resultado", anotacoes: "Anotações", contato: "Contato", ficha: "Ficha", crm_link: "Link do CRM", proposta: "Proposta",
  nome: "Nome", meses: "Meses", tabela: "Valor de tabela", condicao: "Condição especial", entrada: "Entrada", parcelas: "Parcelas", inclui: "O que inclui", cidade: "Cidade",
};
const VALOR: Record<string, string> = { especialista: "consultor", equipe: "equipe", cliente: "cliente", sistema: "sistema", aberta: "aberta", feita: "feita", cancelada: "excluída" };
const igual = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
/** data que vem do banco como Date ou "AAAA-MM-DD…" vira só o dia, para não parecer que mudou */
const limpo = (campo: string, v: unknown) => (campo === "prazo" && v ? (v instanceof Date ? v.toISOString() : String(v)).slice(0, 10) : v ?? null);

/** só o que mudou de verdade, entre os campos enviados */
export function mudancas(antes: Record<string, unknown>, depois: Record<string, unknown>): Mudanca[] {
  return Object.keys(depois).filter((k) => depois[k] !== undefined).map((campo) => ({ campo, de: limpo(campo, antes[campo]), para: limpo(campo, depois[campo]) })).filter((m) => !igual(m.de, m.para));
}
function curto(v: unknown): string | null {
  if (v == null || v === "") return "vazio";
  if (typeof v === "boolean") return v ? "sim" : "não";
  if (typeof v === "number") return String(v);
  if (typeof v !== "string") return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(v)) return `${v.slice(8, 10)}/${v.slice(5, 7)}/${v.slice(0, 4)}`;
  return v.length > 70 ? null : VALOR[v] ?? `“${v}”`;
}
/** "Prazo: de 10/12/2026 para 15/12/2026" · texto longo ou lista vira "Resumo alterado" */
export function descreverMudanca(m: Mudanca): string {
  const nome = ROTULO[m.campo] ?? m.campo;
  const de = curto(m.de), para = curto(m.para);
  if (de == null || para == null) return `${nome}: alterado`;
  return de === "vazio" ? `${nome}: ${para}` : `${nome}: de ${de} para ${para}`;
}

export type QuemFaz = "cliente" | "especialista" | "equipe";
export interface ItemCombinado { titulo: string; responsavel: QuemFaz; prazo: string | null; passos: string[] }
const MARCADOR = /^\s*(?:[-•*·–—▪➡✅☐]+|\d{1,2}[.)-])\s*/u;
const semAcento = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
function quemFaz(frase: string): QuemFaz {
  const t = semAcento(frase);
  if (/^(eu|consultor|consultora|especialista)\b/.test(t)) return "especialista";
  if (/^(equipe|time|nos|a gente|place2u|assessoria)\b/.test(t)) return "equipe";
  return "cliente";
}
/**
 * Anotação já em lista (uma tarefa por linha) vira uma linha de plano cada, sem passar pela IA.
 * Devolve null quando o texto é conversa corrida: aí quem lê é a IA (ou a leitura por palavras).
 */
export function itensDeLista(texto: string): ItemCombinado[] | null {
  const linhas = texto.replace(/\r/g, "").split("\n").map((l) => l.trim()).filter(Boolean);
  const itens = linhas.filter((l) => !/:$/.test(l));
  if (!itens.length || itens.length > 25 || itens.some((l) => l.length > 160)) return null;
  // conversa transcrita ("Maria: …", "00:12") não é lista
  const fala = itens.filter((l) => !MARCADOR.test(l) && (/^\[?\d{1,2}:\d{2}/.test(l) || /^(?!cliente|consultor|especialista|equipe|time)[\p{L} ]{2,30}:\s/iu.test(l))).length;
  if (fala >= 2) return null;
  // uma linha só com mais de uma frase também é conversa
  if (itens.length === 1 && /[.!?;]\s+\S/.test(itens[0]!)) return null;
  return itens.map((l) => {
    const t = l.replace(MARCADOR, "").trim();
    const titulo = t.replace(/^(cliente|consultora?|especialista|equipe|time)\s*[:–-]\s*/i, "").trim();
    return { titulo: (titulo.charAt(0).toUpperCase() + titulo.slice(1)).slice(0, 160), responsavel: quemFaz(t), prazo: null, passos: [] };
  }).filter((x) => x.titulo.length > 1);
}
