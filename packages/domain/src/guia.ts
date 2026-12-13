/**
 * Guia de cada tela: quando aparece sozinho. Decisão da diretoria (dez/2026), por tela e por acesso:
 * 1º acesso obrigatório · 2º dá para pular · do 3º em diante também dá para parar de mostrar.
 * Quem parou ainda vê, uma vez, o guia de uma tela em que nunca entrou. O botão "?" abre a qualquer hora.
 */
export interface GuiaVisto { n: number; /** quando viu pela última vez (ISO) */ em: string }
export interface EstadoGuias { telas: Record<string, GuiaVisto>; parado: boolean }
export type ModoGuia = "obrigatorio" | "pular" | "parar";
export const GUIA_VAZIO: EstadoGuias = { telas: {}, parado: false };
/** voltar à mesma tela dentro deste tempo é o mesmo acesso */
export const MESMO_ACESSO_MIN = 30;

/** como o guia abre agora nesta tela; null = não abre sozinho */
export function modoDoGuia(e: EstadoGuias, tela: string, agora = new Date()): ModoGuia | null {
  const v = e.telas[tela];
  if (!v || v.n < 1) return "obrigatorio";
  if (e.parado || mesmoAcesso(v, agora)) return null;
  return v.n === 1 ? "pular" : "parar";
}
const mesmoAcesso = (v: GuiaVisto, agora: Date) => agora.getTime() - Date.parse(v.em) < MESMO_ACESSO_MIN * 60_000;

/** a pessoa terminou (ou pulou) o guia da tela: conta uma vez por acesso */
export function marcarGuia(e: EstadoGuias, tela: string, parar = false, agora = new Date()): EstadoGuias {
  const v = e.telas[tela], n = v && mesmoAcesso(v, agora) ? v.n : Math.min(99, (v?.n ?? 0) + 1);
  return { telas: { ...e.telas, [tela]: { n, em: agora.toISOString() } }, parado: e.parado || parar };
}
export function lerGuias(x: unknown): EstadoGuias {
  const o = (x && typeof x === "object" ? x : {}) as Partial<EstadoGuias>;
  return { telas: o.telas && typeof o.telas === "object" ? o.telas : {}, parado: o.parado === true };
}
