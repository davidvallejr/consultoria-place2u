/**
 * PlacePay — o módulo de pagamento da Place2u (portado do VallePay do Litoral Reservas, regras puras).
 *
 * Formas do pedido:
 *  - avista       → uma cobrança; o cliente paga no Pix ou no cartão.
 *  - hibrido      → o vendedor divide: parte no Pix + parte no cartão.
 *  - playparcela  → (ex-Carnê Maré) entrada hoje + parcelas no Pix espaçadas até a data-limite. Elástico pelo prazo.
 *  - recorrente   → N parcelas mensais, mesmo dia do mês (o próprio PlacePay gera e cobra cada uma).
 *  - racha        → INATIVO por enquanto (Rache o Pix fica só no Litoral).
 * Meios: Pix na chave CNPJ (BR Code estático, baixa pelo botão "Recebi") ou Pix do Mercado Pago (confirma sozinho);
 * cartão no Mercado Pago com a Place2u assumindo os juros até N× (configurável) e, acima disso, juros do cliente (Price).
 *
 * Régua de cobrança no estilo Asaas: aviso na criação, lembrete antes, no dia, e depois do vencimento até 30 dias.
 * Dinheiro sempre em centavos inteiros aqui dentro; o navegador nunca calcula valor — só mostra o que o servidor devolve.
 */
import { GERAL, NICHOS, nichoDoTexto } from "./nichos.ts";
import { addDaysIso } from "./dates.ts";

/** Forma do pedido. Em cada cobrança o cliente escolhe Pix ou cartão (se o vendedor liberou o cartão); no híbrido o vendedor fixa a divisão. */
export type Forma = "avista" | "hibrido" | "playparcela" | "recorrente" | "semanal" | "personalizado";
export const FORMAS: Forma[] = ["avista", "hibrido", "playparcela", "semanal", "personalizado", "recorrente"];
export const FORMA_ROTULO: Record<Forma, string> = {
  avista: "À vista (Pix ou cartão)", hibrido: "Pix + cartão", playparcela: "PlayParcela (no Pix até a data)", recorrente: "Mensal no Pix",
  semanal: "Entrada + parcelas semanais", personalizado: "Condição personalizada",
};

export interface Parcela { n: number; vencimento: string; centavos: number; tipo: "entrada" | "parcela" | "unica"; forma: "pix" | "cartao" }

/* ═══════════════ utilidades ═══════════════ */

export function diasEntre(a: string, b: string): number { return Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 86400000); }

/** Mesmo dia do mês, k meses depois (31/01 + 1 mês = 28 ou 29/02). */
export function addMonthsIso(date: string, k: number): string {
  const [y, m, d] = date.split("-").map(Number);
  const alvo = new Date(Date.UTC(y, m - 1 + k, 1));
  const ultimo = new Date(Date.UTC(alvo.getUTCFullYear(), alvo.getUTCMonth() + 1, 0)).getUTCDate();
  alvo.setUTCDate(Math.min(d, ultimo));
  return alvo.toISOString().slice(0, 10);
}

/** Divide centavos em n partes; valores redondos (reais inteiros) quando dá, o resto vai para a última. */
export function dividir(cent: number, n: number): number[] {
  if (n <= 0) return [];
  const base = n > 1 && cent / n >= 100 ? Math.floor(cent / n / 100) * 100 : Math.floor(cent / n);
  return Array.from({ length: n }, (_, i) => (i === n - 1 ? cent - base * (n - 1) : base));
}

export const reais = (c: number) => (c / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

/* ═══════════════ Semanal: entrada em reais + parcelas toda semana até a data-limite ═══════════════ */

/**
 * O formato da call de fechamento: "R$ 300 de entrada e o resto toda semana até antes do último encontro".
 * Entrada hoje (valor fixo em reais); o saldo em k parcelas iguais, a cada 7 dias a partir de hoje, a última no máximo na data-limite.
 * k = quantas semanas cabem até a data-limite, limitado para cada parcela não ficar abaixo do mínimo e a no máximo `maxParcelas`.
 */
export function planoSemanal(o: { totalCent: number; entradaCent: number; hoje: string; dataLimite: string; parcelaMinimaCent?: number; maxParcelas?: number }): Parcela[] | { erro: string } {
  const total = Math.round(o.totalCent), entrada = Math.round(o.entradaCent);
  if (entrada <= 0) return { erro: "Informe o valor da entrada." };
  if (entrada >= total) return { erro: "A entrada precisa ser menor que o total (para pagar tudo hoje, use À vista)." };
  const semanas = Math.floor(diasEntre(o.hoje, o.dataLimite) / 7);
  if (semanas < 1) return { erro: "A data-limite precisa ser pelo menos 7 dias depois de hoje." };
  const saldo = total - entrada;
  const minimo = Math.max(1, Math.round(o.parcelaMinimaCent ?? 10000));
  const k = Math.max(1, Math.min(semanas, Math.max(1, Math.floor(o.maxParcelas ?? 24)), Math.floor(saldo / minimo) || 1));
  const valores = dividir(saldo, k);
  return [
    { n: 1, vencimento: o.hoje, centavos: entrada, tipo: "entrada", forma: "pix" },
    ...valores.map((v, i): Parcela => ({ n: i + 2, vencimento: addDaysIso(o.hoje, 7 * (i + 1)), centavos: v, tipo: "parcela", forma: "pix" })),
  ];
}

/* ═══════════════ PlayParcela (ex-Carnê Maré): elástico até a data-limite ═══════════════ */

export interface RegrasPlayParcela { maxPagamentos: number; parcelaMinimaCent: number; intervaloMinDias: number; entrada: { ateDias: number; pct: number }[] }
/** Quanto mais curto o prazo até a data-limite, maior a entrada mínima. */
export const PLAYPARCELA_PADRAO: RegrasPlayParcela = {
  maxPagamentos: 10, parcelaMinimaCent: 10000, intervaloMinDias: 7,
  entrada: [{ ateDias: 7, pct: 100 }, { ateDias: 30, pct: 50 }, { ateDias: 60, pct: 30 }, { ateDias: 120, pct: 25 }, { ateDias: 100000, pct: 20 }],
};

export function entradaMinimaPct(diasAteLimite: number, r: RegrasPlayParcela = PLAYPARCELA_PADRAO): number {
  const t = [...r.entrada].sort((a, b) => a.ateDias - b.ateDias);
  return (t.find((f) => diasAteLimite <= f.ateDias) ?? t[t.length - 1] ?? { pct: 100 }).pct;
}

/**
 * Entrada hoje + pagamentos espaçados por igual entre hoje e a data-limite (a última cai na data-limite),
 * com no mínimo `intervaloMinDias` entre eles e nenhuma parcela abaixo da mínima. Sem prazo → à vista.
 */
export function planoPlayParcela(o: { totalCent: number; hoje: string; dataLimite: string; entradaPct?: number; maxPagamentos?: number; regras?: RegrasPlayParcela }): Parcela[] {
  const r = o.regras ?? PLAYPARCELA_PADRAO;
  const total = Math.round(o.totalCent);
  if (total <= 0) return [];
  const janela = diasEntre(o.hoje, o.dataLimite);
  const minPct = entradaMinimaPct(janela, r);
  const entradaPct = Math.min(100, Math.max(minPct, o.entradaPct ?? minPct));
  const maxPag = Math.max(1, Math.min(24, Math.floor(o.maxPagamentos ?? r.maxPagamentos)));
  const unica: Parcela[] = [{ n: 1, vencimento: o.hoje, centavos: total, tipo: "unica", forma: "pix" }];
  if (entradaPct >= 100 || maxPag === 1 || janela < r.intervaloMinDias) return unica;

  const entrada = Math.round((total * entradaPct) / 100);
  const saldo = total - entrada;
  const porMinimo = r.parcelaMinimaCent > 0 ? Math.max(1, Math.floor(saldo / r.parcelaMinimaCent)) : Infinity;
  const k = Math.max(1, Math.min(maxPag - 1, Math.floor(janela / r.intervaloMinDias), porMinimo));
  const datas = Array.from({ length: k }, (_, i) => (i === k - 1 ? o.dataLimite : addDaysIso(o.hoje, Math.round(((i + 1) * janela) / k))));
  const valores = dividir(saldo, k);
  return [
    { n: 1, vencimento: o.hoje, centavos: entrada, tipo: "entrada", forma: "pix" },
    ...datas.map((d, i): Parcela => ({ n: i + 2, vencimento: d, centavos: valores[i], tipo: "parcela", forma: "pix" })),
  ];
}

/** As opções que o vendedor mostra na call: à vista, o máximo de pagamentos que cabe (recomendado) e a metade disso. */
export function opcoesPlayParcela(o: { totalCent: number; hoje: string; dataLimite: string; regras?: RegrasPlayParcela }) {
  const out: { id: string; rotulo: string; parcelas: Parcela[]; recomendada?: boolean }[] = [];
  const vista = planoPlayParcela({ ...o, entradaPct: 100 });
  out.push({ id: "avista", rotulo: "À vista no Pix", parcelas: vista });
  const max = planoPlayParcela(o);
  if (max.length > 1) {
    out.push({ id: `pp-${max.length}`, rotulo: `Entrada + ${max.length - 1}× no Pix até ${br(o.dataLimite)}`, parcelas: max, recomendada: true });
    const metade = Math.max(2, Math.ceil(max.length / 2));
    if (metade < max.length) {
      const p = planoPlayParcela({ ...o, maxPagamentos: metade });
      out.push({ id: `pp-${p.length}`, rotulo: `Entrada + ${p.length - 1}× no Pix`, parcelas: p });
    }
  }
  return out;
}
const br = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

/* ═══════════════ Recorrente: mensal no Pix ═══════════════ */

/** N parcelas mensais, a 1ª em `primeiro` (hoje, por padrão), sempre no mesmo dia do mês. */
export function planoRecorrente(o: { totalCent?: number; mensalCent?: number; meses: number; primeiro: string }): Parcela[] {
  const n = Math.max(1, Math.min(36, Math.floor(o.meses)));
  const valores = o.mensalCent != null ? Array(n).fill(Math.round(o.mensalCent)) : dividir(Math.round(o.totalCent ?? 0), n);
  if (valores.some((v) => v <= 0)) return [];
  return valores.map((c, i) => ({ n: i + 1, vencimento: addMonthsIso(o.primeiro, i), centavos: c, tipo: n === 1 ? "unica" : i === 0 ? "entrada" : "parcela", forma: "pix" }));
}

/* ═══════════════ Cartão (Mercado Pago): juros do parcelamento por conta do cliente ═══════════════ */

export interface RegrasCartao { maxParcelas: number; semJurosAte: number; jurosMesPct: number; /** tarifa do cartão repassada ao cliente (%): à vista e parcelado */ tarifa?: { vista: number; parcelado: number } }
/** 1× sem juros; de 2× a 12× tabela Price a 2,99% a.m. (ajustável na config). */
export const CARTAO_PADRAO: RegrasCartao = { maxParcelas: 12, semJurosAte: 1, jurosMesPct: 2.99 };

/** Quanto o cliente paga no cartão em n× (centavos). O total cobrado no Mercado Pago é este. */
export function cartaoEmN(valorCent: number, n: number, r: RegrasCartao = CARTAO_PADRAO): { n: number; parcelaCent: number; totalCent: number; jurosCent: number; semJuros: boolean } {
  const parcelas = Math.max(1, Math.min(r.maxParcelas, Math.floor(n)));
  const i = r.jurosMesPct / 100;
  // com repasse, "sem juros" só vale para o que foi combinado (2× ou mais); o resto paga a tarifa por dentro: sobra o valor cheio para a casa
  const combinado = parcelas <= r.semJurosAte && (!r.tarifa || r.semJurosAte > 1);
  if (r.tarifa && !combinado) {
    const t = Math.min(50, parcelas > 1 ? r.tarifa.parcelado : r.tarifa.vista) / 100, base = Math.ceil(valorCent / (1 - t));
    const parcela = parcelas === 1 || i <= 0 ? Math.ceil(base / parcelas) : Math.ceil((base * i) / (1 - Math.pow(1 + i, -parcelas)));
    const total = parcela * parcelas;
    return { n: parcelas, parcelaCent: parcela, totalCent: total, jurosCent: total - valorCent, semJuros: total === valorCent };
  }
  if (combinado || i <= 0) {
    const parcela = Math.ceil(valorCent / parcelas);
    return { n: parcelas, parcelaCent: parcela, totalCent: valorCent, jurosCent: 0, semJuros: true };
  }
  const parcela = Math.ceil((valorCent * i) / (1 - Math.pow(1 + i, -parcelas)));
  const total = parcela * parcelas;
  return { n: parcelas, parcelaCent: parcela, totalCent: total, jurosCent: total - valorCent, semJuros: false };
}
export function tabelaCartao(valorCent: number, r: RegrasCartao = CARTAO_PADRAO) {
  return Array.from({ length: r.maxParcelas }, (_, k) => cartaoEmN(valorCent, k + 1, r));
}

/* ═══════════════ Híbrido: o vendedor divide entre Pix e cartão ═══════════════ */

export function planoHibrido(o: { totalCent: number; pixCent: number; hoje: string }): Parcela[] | null {
  const pix = Math.round(o.pixCent), total = Math.round(o.totalCent);
  if (pix <= 0 || pix >= total) return null;
  return [
    { n: 1, vencimento: o.hoje, centavos: pix, tipo: "entrada", forma: "pix" },
    { n: 2, vencimento: o.hoje, centavos: total - pix, tipo: "parcela", forma: "cartao" },
  ];
}

/* ═══════════════ Régua de cobrança (estilo Asaas) ═══════════════ */

export type Toque = "criada" | "lembrete" | "vence_hoje" | "vencida" | "quitada";
export interface PassoRegua { chave: string; toque: Toque; dia: string; dias: number }
/** Dias relativos ao vencimento: 10 e 3 antes (PR-08: o cliente recebe a cobrança com 10 dias), no dia, e 1, 3, 7, 15 e 30 depois. */
export const REGUA_PADRAO = { antes: [10, 3], depois: [1, 3, 7, 15, 30] };

/** PR-08: resposta para "quando vence / qual valor / manda a NF", só com o que está no sistema. */
export function textoSituacao(nome: string, abertas: { produto: string; centavos: number; vencimento: string; link: string; nf_url: string | null }[]): string {
  if (!abertas.length) return `Oi, ${nome}! Conferi aqui: não há nenhuma cobrança em aberto no seu nome. Está tudo em dia ✓`;
  const dm = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`;
  const linhas = abertas.slice(0, 3).map((c) => `• ${c.produto}: ${reais(c.centavos)}, vence em ${dm(c.vencimento)}\n  Pagar: ${c.link}${c.nf_url ? `\n  Nota fiscal: ${c.nf_url}` : ""}`);
  return `Oi, ${nome}! Conferi aqui o que está em aberto:\n${linhas.join("\n")}${abertas.length > 3 ? `\n(e mais ${abertas.length - 3})` : ""}`;
}

/**
 * Os toques agendados de uma cobrança (o aviso "criada" sai na hora e não entra aqui; os demais às 9h do dia).
 * Só entra o que ainda vai acontecer depois de hoje: quem cria uma cobrança que vence hoje já recebe o link na criação.
 */
export function reguaDaCobranca(o: { vencimento: string; hoje: string; regua?: typeof REGUA_PADRAO }): PassoRegua[] {
  const r = o.regua ?? REGUA_PADRAO;
  const passos: [Toque, number][] = [...r.antes.map((d): [Toque, number] => ["lembrete", -d]), ["vence_hoje", 0], ...r.depois.map((d): [Toque, number] => ["vencida", d])];
  return passos
    .map(([toque, dias]) => ({ chave: `${toque}:${dias}`, toque, dia: addDaysIso(o.vencimento, dias), dias }))
    .filter((p) => p.dia > o.hoje);
}

/* ═══════════════ Cores do canal do cliente ═══════════════ */

export type Canal = "ML" | "AMZ" | "SHO" | "TTK";
export interface Tema { primaria: string; tinta: string; secundaria: string; fundo: string; gradiente: string; canais: Canal[]; nome: string }
const CORES: Record<Canal, { primaria: string; tinta: string; secundaria: string; nome: string }> = {
  ML:  { primaria: "#FFE600", tinta: "#2D3277", secundaria: "#3483FA", nome: "Mercado Livre" },
  AMZ: { primaria: "#FF9900", tinta: "#131921", secundaria: "#232F3E", nome: "Amazon" },
  SHO: { primaria: "#EE4D2D", tinta: "#FFFFFF", secundaria: "#F53D2D", nome: "Shopee" },
  TTK: { primaria: "#25F4EE", tinta: "#000000", secundaria: "#FE2C55", nome: "TikTok Shop" },
};
const PLACE2U = { primaria: "#6D5DFC", tinta: "#FFFFFF", secundaria: "#22D3EE", nome: "Place2u" };

/** O tema do checkout: a cor do canal; com dois, mescla as duas (gradiente diagonal). Sem canal conhecido, a cor da Place2u. */
export function temaDosCanais(canais: string[] | null | undefined): Tema {
  const lista = [...new Set((canais ?? []).map((c) => c.toUpperCase()).filter((c): c is Canal => c in CORES))].slice(0, 2);
  if (!lista.length) return { ...PLACE2U, fundo: "#0B0B14", gradiente: `linear-gradient(135deg, ${PLACE2U.primaria}, ${PLACE2U.secundaria})`, canais: [] };
  const a = CORES[lista[0]];
  if (lista.length === 1) return { ...a, fundo: a.secundaria, gradiente: `linear-gradient(135deg, ${a.primaria}, ${a.secundaria})`, canais: lista };
  const b = CORES[lista[1]];
  return { primaria: a.primaria, tinta: a.tinta, secundaria: b.primaria, fundo: a.secundaria, gradiente: `linear-gradient(135deg, ${a.primaria} 0%, ${a.primaria} 35%, ${b.primaria} 65%, ${b.primaria} 100%)`, canais: lista, nome: `${a.nome} + ${b.nome}` };
}

/* ═══════════════ Categoria do cliente → banco de imagens ═══════════════ */

/** As categorias do banco de imagens são os nichos do formulário de entrada (nichos.ts); "geral" vale para multinicho e para o que não foi reconhecido. */
export const CATEGORIAS: { k: string; rotulo: string }[] = NICHOS.map(({ k, rotulo }) => ({ k, rotulo }));
/** o texto livre que os sinônimos não pegam ainda cai no grupo mais próximo */
const RESERVA: [RegExp, string][] = [[/auto|carro|ve[ií]cul|caminh|moto|pe[çc]as/i, "automotivo"], [/cal[çc]ad|sapat/i, "calcados"], [/[ií]ntima|lingerie/i, "moda_intima"], [/moda|roupa|vestu/i, "moda"], [/m[óo]ve/i, "moveis"], [/dom[ée]stic|cozinha|utilidade|limpeza/i, "utilidades"], [/casa|decora/i, "casa"],
  [/perfum/i, "perfumaria"], [/beleza|cosm[ée]t|cabelo|maquia|skin/i, "beleza"], [/eletr[ôo]n|celular|inform[áa]tic|gamer|fone|smart/i, "eletronicos"], [/suplement/i, "suplementos"], [/esport|fitness|academia|bike|camping/i, "esporte"], [/\bpet|cachorr|gato|ra[çc][ãa]o/i, "pet"], [/brinquedo/i, "brinquedos"], [/beb[êe]|infantil|crian/i, "infantil"], [/ferrament|constru|hidr[áa]ul/i, "ferramentas"], [/el[ée]tric/i, "iluminacao"]];
export function categoriaDoNicho(nicho: string | null | undefined): string {
  const n = (nicho ?? "").trim();
  return nichoDoTexto(n) ?? RESERVA.find(([re]) => re.test(n))?.[1] ?? GERAL.k;
}

/* ═══════════════ Pix copia-e-cola (BR Code estático, padrão EMV do Banco Central) ═══════════════ */

const campo = (id: string, valor: string) => `${id}${String(valor.length).padStart(2, "0")}${valor}`;

export function crc16(payload: string): string {
  let crc = 0xffff;
  for (const byte of new TextEncoder().encode(payload)) {
    crc ^= byte << 8;
    for (let i = 0; i < 8; i++) crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
  }
  return crc.toString(16).toUpperCase().padStart(4, "0");
}
function ascii(s: string, max: number): string {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^\x20-\x7E]/g, "").trim().slice(0, max);
}
export function normalizarChavePix(chave: string, tipo?: string | null): string {
  const c = chave.trim(), d = c.replace(/\D/g, "");
  if (tipo === "telefone") return c.startsWith("+") ? "+" + d : "+55" + d.replace(/^55(?=\d{10,11}$)/, "");
  if (tipo === "cpf" || tipo === "cnpj") return d;
  if (tipo === "email" || tipo === "aleatoria") return c.toLowerCase();
  if (/@/.test(c)) return c.toLowerCase();
  if (/^\d{2}\.?\d{3}\.?\d{3}\/?\d{4}-?\d{2}$/.test(c)) return d;
  return c;
}
/** txid: até 25 caracteres alfanuméricos — usamos o código da cobrança, para conciliar o extrato. */
export function pixCopiaECola(o: { chave: string; tipo?: string | null; nome: string; cidade: string; centavos?: number; txid?: string; descricao?: string }): string {
  const conta = campo("00", "br.gov.bcb.pix") + campo("01", normalizarChavePix(o.chave, o.tipo)) + (o.descricao ? campo("02", ascii(o.descricao, 40)) : "");
  const txid = (o.txid ?? "***").replace(/[^A-Za-z0-9]/g, "").slice(0, 25) || "***";
  const payload = campo("00", "01") + campo("26", conta) + campo("52", "0000") + campo("53", "986")
    + (o.centavos && o.centavos > 0 ? campo("54", (o.centavos / 100).toFixed(2)) : "")
    + campo("58", "BR") + campo("59", ascii(o.nome, 25).toUpperCase() || "PLACE2U") + campo("60", ascii(o.cidade, 15).toUpperCase() || "SAO PAULO")
    + campo("62", campo("05", txid)) + "6304";
  return payload + crc16(payload);
}

/** Código curto e legível da cobrança (também vira o txid do Pix): PP + 8 caracteres sem ambíguos. */
export function codigoCobranca(rand: () => number = Math.random): string {
  const a = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  return "PP" + Array.from({ length: 8 }, () => a[Math.floor(rand() * a.length)]).join("");
}

/* ═══════════════ Configuração do cartão (Configurações › PlacePay) ═══════════════ */

/**
 * O gestor define: até quantas parcelas o cartão vai, a taxa de juros que o cliente paga acima do "sem juros",
 * e as OPÇÕES de "a Place2u assume os juros até N×" que o vendedor pode oferecer na reunião (ex.: 1×, 4×, 7×, 10×).
 */
export interface ConfigCartao { max_parcelas: number; juros_mes_pct: number; opcoes_sem_juros: number[]; padrao_sem_juros: number }
export const CONFIG_CARTAO_PADRAO: ConfigCartao = { max_parcelas: 12, juros_mes_pct: 2.99, opcoes_sem_juros: [1, 4, 7, 10], padrao_sem_juros: 1 };

export function normalizarConfigCartao(c: Partial<ConfigCartao> | null | undefined): ConfigCartao {
  const max = Math.max(1, Math.min(12, Math.floor(Number(c?.max_parcelas ?? CONFIG_CARTAO_PADRAO.max_parcelas)) || 12));
  const juros = Math.max(0, Math.min(15, Number(c?.juros_mes_pct ?? CONFIG_CARTAO_PADRAO.juros_mes_pct) || 0));
  const opcoes = [...new Set([1, ...(c?.opcoes_sem_juros ?? CONFIG_CARTAO_PADRAO.opcoes_sem_juros)].map((n) => Math.floor(Number(n))).filter((n) => n >= 1 && n <= max))].sort((a, b) => a - b);
  const padrao = opcoes.includes(Number(c?.padrao_sem_juros)) ? Number(c?.padrao_sem_juros) : opcoes[0];
  return { max_parcelas: max, juros_mes_pct: juros, opcoes_sem_juros: opcoes, padrao_sem_juros: padrao };
}

/** Regras do cartão de um pedido: o "sem juros até" que o vendedor escolheu precisa estar entre as opções liberadas. */
/** `repasse`: as tarifas da casa quando o cliente paga a tarifa do cartão; `soPix`: parte combinada no Pix, no cartão nunca sai sem juros */
export function regrasCartaoDoPedido(cfg: ConfigCartao, semJurosAte: number | null | undefined, o: { repasse?: { repassar_cartao: boolean; taxa_cartao_pct: number; taxa_cartao_parcelado_pct: number } | null; soPix?: boolean } = {}): RegrasCartao {
  const sj = semJurosAte != null && cfg.opcoes_sem_juros.includes(semJurosAte) ? semJurosAte : cfg.padrao_sem_juros;
  const r = o.repasse?.repassar_cartao ? { tarifa: { vista: o.repasse.taxa_cartao_pct, parcelado: o.repasse.taxa_cartao_parcelado_pct } } : {};
  return { maxParcelas: cfg.max_parcelas, semJurosAte: o.soPix ? 0 : sj, jurosMesPct: cfg.juros_mes_pct, ...r };
}
