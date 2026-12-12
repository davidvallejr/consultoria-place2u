/**
 * Ícone de cada data pelo NOME (vale também para o que alguém cadastra à mão ou vem de um calendário importado).
 * A primeira regra que bate vence: as marcas e eventos do mercado vêm antes das comemorativas.
 */
const REGRAS: [RegExp, string][] = [
  // eventos do mercado
  [/\bmeli ?xp\b|mercado livre experience|meli experience|\bmle\b/, "🤝"],
  [/amazon.*\bspn\b|\bspn\b|service provider/, "🧩"],
  [/prime day|amazon day/, "📦"],
  [/amazon conecta|amazon connect|\bamazon\b/, "🔗"],
  [/shopee.*(trends|summit|evento|experience|day)|shopee trends/, "🧡"],
  [/tiktok/, "🎵"], [/magalu|magazine luiza/, "💙"], [/\bshein\b|\btemu\b|aliexpress/, "🛍️"],
  [/forum.*e-?commerce|e-?commerce brasil|ecbr/, "🎤"],
  [/vtex/, "🛒"], [/e-?commerce connect/, "🌐"], [/web summit/, "🕸️"], [/\bnrf\b/, "🗽"], [/\brd summit\b/, "🚀"],
  // campanhas
  [/black ?friday|esquenta black/, "🖤"], [/cyber ?monday/, "💻"], [/consumidor/, "🛒"], [/live commerce|\blive\b/, "🎥"],
  [/\b(\d{1,2})\.\1\b/, "⚡️"], [/frete gratis/, "🚚"], [/liquida|saldao|queima/, "🏷️"],
  // comemorativas e feriados
  [/reveillon|ano novo|confraternizacao universal/, "🎆"], [/carnaval/, "🎭"], [/pascoa|sexta.*santa/, "🐣"], [/tiradentes/, "📜"],
  [/dia do trabalh/, "👷"], [/\bmaes\b/, "💐"], [/corpus christi/, "⛪"], [/namorados/, "💕"], [/sao joao|festa junina/, "🔥"],
  [/constitucionalista|9 de julho/, "🏅"], [/\bpais\b/, "👔"], [/independencia|7 de setembro/, "bandeira-br"], [/criancas|aparecida/, "🎈"],
  [/cliente/, "😊"], [/finados/, "🕯️"], [/proclamacao|republica/, "🏛️"], [/consciencia negra/, "✊🏿"], [/natal/, "🎄"], [/mulher/, "🌷"], [/volta as aulas/, "🎒"],
  [/aniversario/, "🎂"], [/confraternizacao|festa/, "🎉"],
];
const POR_TIPO: Record<string, string> = { feira: "🎪", campanha: "📣", lancamento: "🚀", tendencia: "📈", festa: "🎉", feriado: "☀️", aniversario: "🎂", metas: "🎯", entrega: "📦", apresentacao: "📊", prazo: "⏰", treinamento: "🎓", viagem: "✈️", evento: "🎁" };

/** emoji da data, ou "bandeira-br" (o Windows não desenha bandeira em emoji: a tela usa um desenho) */
export function iconeDaData(titulo: string, tipo: string): string {
  const t = titulo.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  return REGRAS.find(([re]) => re.test(t))?.[1] ?? POR_TIPO[tipo] ?? "📌";
}
