/** O dia lá fora, para o fundo do Início: cidade da casa e leitura da previsão (MET Norway, locationforecast/compact). */
export type Ceu = "limpo" | "nuvens" | "nublado" | "chuva" | "tempestade" | "neblina";
export interface Tempo { ceu: Ceu; texto: string; agora: number; min: number; max: number; /** volta a chover ou começa a chover ainda hoje */ chuva_as: string | null }
/** coordenada da cidade, uma casa decimal: nada de endereço */
export const CIDADES: { id: string; nome: string; lat: number; lon: number }[] = ([
  ["praia-grande", "Praia Grande, SP", -24, -46.4], ["santos", "Santos, SP", -24, -46.3], ["sao-paulo", "São Paulo, SP", -23.5, -46.6], ["campinas", "Campinas, SP", -22.9, -47.1], ["rio-de-janeiro", "Rio de Janeiro, RJ", -22.9, -43.2],
  ["belo-horizonte", "Belo Horizonte, MG", -19.9, -43.9], ["vitoria", "Vitória, ES", -20.3, -40.3], ["curitiba", "Curitiba, PR", -25.4, -49.3], ["florianopolis", "Florianópolis, SC", -27.6, -48.5], ["porto-alegre", "Porto Alegre, RS", -30, -51.2],
  ["brasilia", "Brasília, DF", -15.8, -47.9], ["goiania", "Goiânia, GO", -16.7, -49.3], ["cuiaba", "Cuiabá, MT", -15.6, -56.1], ["campo-grande", "Campo Grande, MS", -20.5, -54.6], ["salvador", "Salvador, BA", -13, -38.5],
  ["aracaju", "Aracaju, SE", -10.9, -37.1], ["maceio", "Maceió, AL", -9.7, -35.7], ["recife", "Recife, PE", -8.1, -34.9], ["joao-pessoa", "João Pessoa, PB", -7.1, -34.9], ["natal", "Natal, RN", -5.8, -35.2], ["fortaleza", "Fortaleza, CE", -3.7, -38.5],
  ["teresina", "Teresina, PI", -5.1, -42.8], ["sao-luis", "São Luís, MA", -2.5, -44.3], ["belem", "Belém, PA", -1.5, -48.5], ["macapa", "Macapá, AP", 0, -51.1], ["manaus", "Manaus, AM", -3.1, -60], ["boa-vista", "Boa Vista, RR", 2.8, -60.7],
  ["porto-velho", "Porto Velho, RO", -8.8, -63.9], ["rio-branco", "Rio Branco, AC", -10, -67.8], ["palmas", "Palmas, TO", -10.2, -48.3],
] as [string, string, number, number][]).map(([id, nome, lat, lon]) => ({ id, nome, lat, lon }));

export function ceuDe(simbolo: string): Ceu {
  const s = simbolo.replace(/_(day|night|polartwilight)$/, "");
  if (/thunder/.test(s)) return "tempestade";
  if (/rain|sleet|snow/.test(s)) return "chuva";
  if (s === "fog") return "neblina";
  if (s === "cloudy") return "nublado";
  return s === "clearsky" ? "limpo" : "nuvens";
}
const TEXTO: Record<Ceu, string> = { limpo: "céu limpo", nuvens: "sol entre nuvens", nublado: "nublado", chuva: "chuva", tempestade: "chuva com raios", neblina: "neblina" };
const SP = (iso: string | Date) => new Date(new Date(iso).getTime() - 3 * 3600_000).toISOString();
type Serie = { time: string; data?: { instant?: { details?: { air_temperature?: number } }; next_1_hours?: { summary?: { symbol_code?: string } }; next_6_hours?: { summary?: { symbol_code?: string } } } };
/** null quando a resposta não serve: a tela fica só com a luz do horário */
export function lerPrevisao(j: unknown, agora: Date): Tempo | null {
  const ts = (j as { properties?: { timeseries?: Serie[] } })?.properties?.timeseries;
  if (!Array.isArray(ts) || !ts.length) return null;
  const dia = SP(agora).slice(0, 10), simb = (s: Serie) => s.data?.next_1_hours?.summary?.symbol_code ?? s.data?.next_6_hours?.summary?.symbol_code;
  const atual = ts.filter((s) => Date.parse(s.time) <= agora.getTime()).at(-1) ?? ts[0]!, temp = atual.data?.instant?.details?.air_temperature, sy = simb(atual);
  if (typeof temp !== "number" || !sy || Math.abs(Date.parse(atual.time) - agora.getTime()) > 3 * 3600_000) return null;
  const hoje = ts.filter((s) => SP(s.time).slice(0, 10) === dia && Date.parse(s.time) >= Date.parse(atual.time)), temps = [temp, ...hoje.map((s) => s.data?.instant?.details?.air_temperature).filter((x): x is number => typeof x === "number")];
  const ceu = ceuDe(sy), molha = (c: Ceu) => c === "chuva" || c === "tempestade", prox = molha(ceu) ? undefined : hoje.find((s) => Date.parse(s.time) > agora.getTime() && simb(s) && molha(ceuDe(simb(s)!)));
  const noite = /_night$/.test(sy);
  return { ceu, texto: noite && ceu === "nuvens" ? "algumas nuvens" : TEXTO[ceu], agora: Math.round(temp), min: Math.round(Math.min(...temps)), max: Math.round(Math.max(...temps)), chuva_as: prox ? `${SP(prox.time).slice(11, 13)}h` : null };
}
