/**
 * Ícone de cada data pelo NOME (vale também para o que alguém cadastra à mão ou vem de um calendário importado).
 * A primeira regra que bate vence: as marcas e eventos do mercado vêm antes das comemorativas.
 */
const REGRAS: [RegExp, string][] = [
  // eventos do mercado
  [/\bmeli ?xp\b|mercado livre experience|meli experience|\bmle\b/, "Handshake"],
  [/amazon.*\bspn\b|\bspn\b|service provider/, "Network"],
  [/prime day|amazon day/, "Package"],
  [/amazon conecta|amazon connect|\bamazon\b/, "Package"],
  [/shopee.*(trends|summit|evento|experience|day)|shopee trends/, "ShoppingBag"],
  [/tiktok/, "SquarePlay"], [/magalu|magazine luiza/, "Store"], [/\bshein\b|\btemu\b|aliexpress/, "ShoppingBag"],
  [/forum.*e-?commerce|e-?commerce brasil|ecbr/, "Mic"],
  [/vtex/, "ShoppingCart"], [/e-?commerce connect/, "Globe"], [/web summit/, "Globe"], [/\bnrf\b/, "Building2"], [/\brd summit\b/, "Rocket"],
  // campanhas
  [/black ?friday|esquenta black/, "BadgePercent"], [/cyber ?monday/, "Laptop"], [/consumidor/, "ShoppingCart"], [/live commerce|\blive\b/, "Video"],
  [/\b(\d{1,2})\.\1\b/, "Zap"], [/frete gratis/, "Truck"], [/liquida|saldao|queima/, "Tag"],
  // comemorativas e feriados
  [/reveillon|ano novo|confraternizacao universal/, "Sunrise"], [/carnaval/, "Drama"], [/pascoa|sexta.*santa/, "Egg"], [/tiradentes/, "ScrollText"],
  [/dia do trabalh/, "Briefcase"], [/\bmaes\b/, "Flower2"], [/corpus christi/, "Church"], [/namorados/, "Heart"], [/sao joao|festa junina/, "Flame"],
  [/constitucionalista|9 de julho/, "Shield"], [/\bpais\b/, "Watch"], [/independencia|7 de setembro/, "Flag"], [/criancas|aparecida/, "ToyBrick"],
  [/cliente/, "HeartHandshake"], [/finados/, "Flower"], [/proclamacao|republica/, "Landmark"], [/consciencia negra/, "HandFist"], [/natal/, "TreePine"], [/mulher/, "Flower"], [/volta as aulas/, "Backpack"],
  [/aniversario/, "Cake"], [/confraternizacao|festa/, "Martini"],
];
const POR_TIPO: Record<string, string> = { feira: "MapPin", campanha: "Megaphone", lancamento: "Rocket", tendencia: "TrendingUp", festa: "Martini", feriado: "Sun", aniversario: "Cake", metas: "Target", entrega: "PackageCheck", apresentacao: "Presentation", prazo: "AlarmClock", treinamento: "GraduationCap", viagem: "Plane", evento: "Gift" };

/** nome do ícone de traço (lucide) da data; a tela tem o desenho */
export function iconeDaData(titulo: string, tipo: string): string {
  const t = titulo.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  return REGRAS.find(([re]) => re.test(t))?.[1] ?? POR_TIPO[tipo] ?? "CalendarDays";
}
