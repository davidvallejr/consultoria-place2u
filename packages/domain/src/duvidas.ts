/**
 * Dúvidas frequentes dos clientes (mensagens dos grupos de atendimento do WhatsApp): o que é pergunta, de qual canal,
 * de qual tema — e o ranking que diz que treino/aula precisa existir. Sem IA: palavras-chave. Com IA, a API agrupa melhor.
 */
const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
/** Etiqueta de erro comparável (treinos.erros × tema da dúvida). */
export const normErro = (s: string) => norm(s).replace(/[^a-z0-9]+/g, " ").trim();

/** LGPD: tira telefone, e-mail e CPF/CNPJ do texto antes de guardar. */
export const mascararDados = (t: string) =>
  t.replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, "[e-mail]").replace(/\d{2,3}\.?\d{3}\.?\d{3}\/?\d{0,4}-?\d{2}/g, "[documento]").replace(/\+?\d[\d\s().-]{7,}\d/g, "[telefone]");

/** Parece pergunta/pedido de ajuda (e não "ok", "obrigado", bom dia). */
export function pareceDuvida(texto: string) {
  const t = norm(texto).trim();
  if (t.length < 12) return false;
  if (t.includes("?")) return true;
  return /^(como|qual|quais|quando|onde|por ?que|pq|quanto|alguem|consigo|posso|da pra|tem como|preciso|e possivel|sabe)\b/.test(t) ||
    /\b(nao (consigo|aparece|sobe|entra|carrega|funciona|vende|chegou)|deu erro|esta dando|ta dando|travou|bloque|suspens|pausad|nao sei|duvida|ajuda)\b/.test(t);
}

/** Canal citado no texto (ou null = vale para todos). */
export function canalDoTexto(texto: string): string | null {
  const t = ` ${norm(texto)} `;
  if (/mercado ?livre|\bmeli\b|\bml\b|mercado ?pago|\bfull\b|flex\b/.test(t)) return "ML";
  if (/shopee/.test(t)) return "SHO";
  if (/amazon|\bfba\b|\bdba\b/.test(t)) return "AMZ";
  if (/tik ?tok/.test(t)) return "TTK";
  return null;
}

/** Temas recorrentes no atendimento de marketplace. A ordem decide o empate (o mais específico primeiro). */
// ponytail: lista fixa de palavras-chave; a IA (com chave) acha temas novos sozinha
const TEMAS: [string, RegExp][] = [
  ["Anúncio pausado ou inativo", /(anuncio|produto|item).{0,30}(pausad|inativ|bloquead|suspens|moderad|excluid)|(pausad|inativ|moderad).{0,20}anuncio/],
  ["Conta bloqueada ou suspensa", /conta.{0,20}(bloquead|suspens|restrit|desativad)/],
  ["Reputação e termômetro", /reputac|termometro|medalha|mercadolider|lider de vendas|avaliac|nota da loja/],
  ["Publicidade (Ads, ACOS, ROAS)", /\bads\b|acos|roas|campanha|publicidade|patrocinad|anuncio pago|cpc/],
  ["Frete e envio", /frete|envio|etiqueta|coleta|transportad|postar|correios|rastrei|entrega/],
  ["Full e estoque", /\bfull\b|estoque|inbound|armazem|fulfillment/],
  ["Devolução, reclamação e mediação", /devoluc|reclamac|mediac|reembolso|cancelament|troca/],
  ["Preço e promoção", /preco|promoc|desconto|cupom|oferta|liquidac|black friday/],
  ["Pagamento e repasse", /repasse|pagament|saque|dinheiro liberado|liberac|saldo|tarifa|comiss/],
  ["Nota fiscal e fiscal", /nota fiscal|\bnfe?\b|\bnf-e\b|imposto|tribut|\bncm\b|\bcfop\b|\bdifal\b/],
  ["Cadastro e ficha técnica", /cadastr|ficha tecnica|atribut|\bean\b|gtin|categoria|variac|titulo|descricao|foto|imagem/],
  ["Vendas e visitas caíram", /(venda|visita|acesso|trafego).{0,20}(caiu|cairam|caindo|baix|parou|zer)|nao (estou|to|esta) vendendo|nao vende/],
  ["Perguntas e mensagens de compradores", /pergunta|comprador|responder|pos ?venda|chat/],
  ["Acesso, senha e integração", /senha|login|acesso|integrac|\berp\b|bling|tiny|olist|hub|api/],
];
export function temaDoTexto(texto: string): string {
  const t = norm(texto);
  return TEMAS.find(([, re]) => re.test(t))?.[0] ?? "Outras dúvidas";
}

export interface MensagemDuvida { id: string; texto: string; grupo?: string | null; recebida_em: string }
export interface DuvidaAgrupada { tema: string; canal: string | null; vezes: number; grupos: number; exemplos: string[]; ultima: string; ids: string[] }

/** Junta por tema + canal e ordena pelo que mais aparece. `temaDe` permite trocar a heurística pelo resultado da IA. */
export function agruparDuvidas(msgs: MensagemDuvida[], temaDe: (m: MensagemDuvida) => { tema: string; canal: string | null } | null = (m) => (pareceDuvida(m.texto) ? { tema: temaDoTexto(m.texto), canal: canalDoTexto(m.texto) } : null)): DuvidaAgrupada[] {
  const mapa = new Map<string, DuvidaAgrupada & { _grupos: Set<string> }>();
  for (const m of msgs) {
    const r = temaDe(m);
    if (!r) continue;
    const k = `${r.tema}|${r.canal ?? ""}`;
    const g = mapa.get(k) ?? { tema: r.tema, canal: r.canal, vezes: 0, grupos: 0, exemplos: [], ultima: m.recebida_em, ids: [], _grupos: new Set<string>() };
    g.vezes++; g.ids.push(m.id); g._grupos.add(m.grupo ?? "");
    if (g.exemplos.length < 3 && !g.exemplos.includes(m.texto)) g.exemplos.push(m.texto.length > 220 ? `${m.texto.slice(0, 217)}…` : m.texto);
    if (m.recebida_em > g.ultima) g.ultima = m.recebida_em;
    mapa.set(k, g);
  }
  return [...mapa.values()].map(({ _grupos, ...g }) => ({ ...g, grupos: _grupos.size })).sort((a, b) => b.vezes - a.vezes || b.ultima.localeCompare(a.ultima));
}

/** Treinos que já resolvem o tema: mesma etiqueta de erro, ou o tema no título. */
export function treinosDoTema<T extends { titulo: string; erros?: string[] | null }>(tema: string, treinos: T[]): T[] {
  const n = normErro(tema);
  return treinos.filter((t) => (t.erros ?? []).some((e) => normErro(e) === n) || normErro(t.titulo).includes(n));
}
