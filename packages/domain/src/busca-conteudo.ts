/**
 * Busca de conteúdo para montar o plano do cliente: o consultor escreve o problema ("vendas caíram", "acos alto") e acha a
 * aula certa, mesmo com outra palavra, sem acento ou no plural. Sem IA: palavras, sinônimos do ramo e peso por campo.
 */
export interface ItemBusca { titulo: string; descricao?: string | null; curso?: string | null; modulo?: string | null; texto?: string | null; frente?: string | null; erros?: string[] | null; passos?: string[] | null; canais?: string[] | null }

const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const VAZIAS = new Set("a o as os um uma de da do das dos e em no na nos nas para pra por com sem que se ao aos meu minha meus minhas seu sua ele ela esta estao ta como eu cliente quero preciso sobre mais muito nao aula aulas video videos curso conteudo treinamento alto alta baixo baixa melhorar aumentar conseguir fazer ter tenho esta".split(" "));

/** Palavras que, na prática do marketplace, pedem o mesmo conteúdo. */
// ponytail: lista fixa; se a equipe buscar termos que não acham nada, acrescente o grupo aqui
const GRUPOS = [
  ["ads", "publicidade", "patrocinado", "campanha", "acos", "roas", "tacos", "trafego pago", "anuncio pago"],
  ["frete", "envio", "logistica", "entrega", "expedicao", "coleta", "etiqueta"],
  ["full", "fulfillment", "fba"],
  ["estoque", "inventario", "furo de estoque", "armazem"],
  ["reputacao", "termometro", "medalha", "reclamacao", "mediacao", "mercadolider"],
  ["devolucao", "cancelamento", "reembolso", "troca"],
  ["queda", "caiu", "cairam", "caindo", "recuperacao", "recuperar", "parou", "produtos parados"],
  ["preco", "precificacao", "precificar", "margem", "lucro", "markup"],
  ["financeiro", "financas", "caixa", "dre", "conciliacao", "repasse", "custos"],
  ["nota fiscal", "nf", "nfe", "fiscal", "tributacao", "imposto", "simples nacional"],
  ["foto", "imagem", "capa"],
  ["titulo", "palavra chave", "palavras chave", "seo", "ranqueamento", "ranquear", "primeira pagina"],
  ["descricao", "ficha tecnica", "copy", "aida"],
  ["promocao", "cupom", "desconto", "oferta"],
  ["kit", "combo", "composicao"],
  ["atendimento", "sac", "pos venda", "pergunta", "mensagem"],
  ["bloqueio", "bloqueada", "suspensao", "suspensa", "penalidade", "defesa"],
  ["iniciante", "comecando", "comecar", "primeiros passos", "primeiras vendas"],
  ["olist", "tiny"],
  ["mercado livre", "ml", "meli"],
  ["tiktok", "tik tok"],
  ["black friday", "natal", "data comercial", "datas comerciais", "sazonalidade"],
  ["ia", "inteligencia artificial", "chatgpt", "gpt"],
  ["concorrente", "concorrencia", "pesquisa de mercado"],
  ["buy box", "catalogo"],
];
const EXPRESSOES = GRUPOS.flat().filter((x) => x.includes(" ")).sort((a, b) => b.length - a.length);

/** radical simples: tira o plural e o fim da palavra, para "reclamações" achar "reclamação"; nunca menos de 5 letras ("preço" não pode achar "precisa") */
const radical = (p: string) => { const r = p.replace(/(coes|cao)$/, "c").replace(/(oes|ao)$/, "").replace(/s$/, "").replace(/[aeo]$/, ""); return r.length >= 5 ? r : p.replace(/s$/, ""); };
/** palavra curta precisa ser igual, no singular ou no plural ("ia" não pode achar "iate"); a longa casa pelo começo */
const tem = (texto: string, termo: string) => {
  const t = ` ${texto} `;
  if (termo.includes(" ")) return t.includes(` ${termo} `);
  const r = radical(termo);
  return r.length >= 5 ? t.includes(` ${r}`) : t.includes(` ${r} `) || t.includes(` ${r}s `) || t.includes(` ${termo} `);
};
/** palavras que estão em quase tudo: ajudam a ordenar, mas não decidem quando há outra mais específica */
const COMUNS = new Set(["venda", "vender", "vendem", "vendo", "conta", "loja", "anuncio", "produto", "cliente", "marketplace"].map(radical));

/** Termos da busca: expressões conhecidas ficam inteiras ("mercado livre"), o resto vira palavra. */
export function termosDaBusca(q: string): string[] {
  let t = ` ${norm(q)} `; const r: string[] = [];
  for (const e of EXPRESSOES) if (t.includes(` ${e} `)) { r.push(e); t = t.replace(` ${e} `, " "); }
  for (const p of t.split(" ")) if (p && !VAZIAS.has(p) && !r.includes(p)) r.push(p);
  return r;
}
const sinonimos = (termo: string) => GRUPOS.filter((g) => g.some((x) => x === termo || (!x.includes(" ") && radical(x) === radical(termo)))).flat().filter((x) => x !== termo);

const PESOS: [keyof ItemBusca, number][] = [["titulo", 10], ["erros", 7], ["modulo", 5], ["curso", 4], ["frente", 3], ["descricao", 3], ["passos", 2], ["texto", 1]];

/** Nota do conteúdo para a busca: quantos termos achou e quanto vale. */
function pontuar(campos: [string, number][], termos: { termo: string; sin: string[]; comum: boolean }[]) {
  let pontos = 0, achados = 0;
  for (const { termo, sin, comum } of termos) {
    let melhor = 0;
    for (const [texto, peso] of campos) {
      if (tem(texto, termo)) melhor = Math.max(melhor, peso);
      else if (sin.some((s) => tem(texto, s))) melhor = Math.max(melhor, peso * 0.6);
    }
    if (melhor) { if (!comum) achados++; pontos += comum ? melhor * 0.2 : melhor; }
  }
  return { pontos, achados };
}

/** Ordena pelo que mais resolve a busca. Quem tem todos os termos vem antes; se ninguém tiver, vale o que chegou mais perto. */
export function buscarConteudo<T extends ItemBusca>(itens: T[], q: string): { item: T; parcial: boolean }[] {
  const lidos = termosDaBusca(q), especifico = lidos.some((t) => !COMUNS.has(radical(t)));
  const termos = lidos.map((termo) => ({ termo, sin: sinonimos(termo), comum: especifico && COMUNS.has(radical(termo)) }));
  const exigidos = termos.filter((t) => !t.comum).length;
  if (!termos.length) return itens.map((item) => ({ item, parcial: false }));
  const notas = itens.map((item, i) => ({ item, i, ...pontuar(PESOS.map(([k, p]) => { const v = item[k]; return [norm(Array.isArray(v) ? v.join(" . ") : v ?? ""), p] as [string, number]; }), termos) })).filter((x) => x.achados);
  const completos = notas.filter((x) => x.achados === exigidos);
  const max = Math.max(0, ...notas.map((x) => x.achados));
  return (completos.length ? completos : notas.filter((x) => x.achados === max))
    .sort((a, b) => b.pontos - a.pontos || a.i - b.i).map(({ item }) => ({ item, parcial: !completos.length }));
}

export const CANAIS_CONTEUDO = [{ id: "ML", label: "Mercado Livre" }, { id: "SHO", label: "Shopee" }, { id: "AMZ", label: "Amazon" }, { id: "TTK", label: "TikTok Shop" }, { id: "BLING", label: "Bling" }, { id: "OLIST", label: "Olist (Tiny)" }] as const;
const RE_CANAL: Record<string, RegExp> = { ML: /mercado ?livre|\bmeli\b|\bml\b/, SHO: /shopee/, AMZ: /amazon|\bfba\b/, TTK: /tik ?tok/, BLING: /\bbling\b/, OLIST: /\bolist\b|\btiny\b/ };
/** Canais do conteúdo: os marcados pela equipe ou, sem marca, os citados no título, no módulo ou no curso. Vazio = serve a todos. */
export function canaisDoConteudo(t: ItemBusca): string[] {
  if (t.canais?.length) return t.canais;
  for (const texto of [t.titulo, t.curso, t.modulo]) {
    const n = norm(texto ?? ""); const r = Object.keys(RE_CANAL).filter((k) => RE_CANAL[k]!.test(n));
    if (r.length) return r;
  }
  return [];
}

/** Prazos do plano: `porSemana` conteúdos a cada 7 dias, na ordem escolhida (0 = deixa o prazo padrão de cada um). */
export function prazosDoPlano(n: number, porSemana: number, hoje: string): (string | null)[] {
  return Array.from({ length: n }, (_, i) => {
    if (!porSemana) return null;
    const d = new Date(`${hoje}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + 7 * (Math.floor(i / porSemana) + 1));
    return d.toISOString().slice(0, 10);
  });
}

/** Atalhos da busca: os problemas que mais aparecem no atendimento. */
export const ATALHOS_BUSCA = ["Primeiras vendas", "Vendas caíram", "Reputação", "Ads", "Preço e margem", "Fotos que vendem", "Título e palavras-chave", "Full e estoque", "Nota fiscal", "Conta suspensa", "Kits", "Black Friday"];
