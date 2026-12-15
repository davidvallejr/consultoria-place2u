/**
 * As poses de David do Valle, o guia do cliente, em pontos: o rosto, o quanto a cabeça inclina e, de cada braço, o cotovelo, o
 * punho e a mão. Só dados, sem tela: quem desenha é o Empresario.tsx.
 */
export const POSES = {
  bracos: "de braços cruzados, confiante", pensa: "pensando, com o punho no queixo", explica: "explicando, com o dedo para cima", joia: "fazendo sinal de positivo",
  dois: "com os dois polegares para cima", nao: "fazendo sinal de negativo", vitoria: "comemorando com o punho erguido", desespero: "com as mãos na cabeça", cabisbaixo: "de cabeça baixa",
} as const;
export type Pose = keyof typeof POSES;
export type P = readonly [number, number];

export interface Cara {
  sobr: "normal" | "erguida" | "alta" | "franzida" | "triste" | "grito"; olhos: "normal" | "riso" | "bravo" | "baixos" | "arregalados";
  boca: "sorriso" | "dentes" | "aberta" | "fala" | "reta" | "brava" | "grito"; /** para onde olha, em unidades do desenho */ olhar?: P; /** falando: quanto a boca abre, de 0 a 1 */ abre?: number;
}
export interface Mao { tipo: "punho" | "aponta" | "cabeca" | "dedos" | "solta"; em: P; gira?: number; espelha?: boolean; polegar?: "cima" | "baixo"; anel?: boolean }
/** um braço: cotovelo, punho e mão. `frente` passa na frente da cabeça, `tribal` é o tamanho da ponta da tatuagem sob a manga e `cruz`, o giro da cruz do punho. */
export interface Membro { c: P; p: P; manga?: number; tribal?: number; mao?: Mao; frente?: boolean; cruz?: number }
export interface Ossos { gira?: number; desce?: number; cara: Cara; d: Membro; e: Membro }

/** ombro direito (à esquerda de quem olha) e ombro esquerdo, no desenho de 240 de largura */
export const OD: P = [60, 157], OE: P = [180, 157];

const SOLTO_E: Membro = { c: [197, 214], p: [192, 268], mao: { tipo: "solta", em: [191, 286] } };
const CRUZADOS: Pick<Ossos, "d" | "e"> = { d: { c: [47, 214], p: [166, 202], tribal: 1 }, e: { c: [193, 214], p: [88, 230], mao: { tipo: "dedos", em: [60, 217] } } };
const POSITIVO: Membro = { c: [38, 208], p: [60, 188], tribal: 1, frente: true, mao: { tipo: "punho", em: [66, 176], polegar: "cima" } };

/** cada pose: o rosto, o quanto a cabeça inclina e os dois braços */
export const OSSOS: Record<Pose, Ossos> = {
  bracos: { cara: { sobr: "erguida", olhos: "normal", boca: "sorriso" }, ...CRUZADOS },
  cabisbaixo: { gira: 9, desce: 4, cara: { sobr: "triste", olhos: "baixos", boca: "reta" }, ...CRUZADOS },
  pensa: { gira: 4, cara: { sobr: "normal", olhos: "normal", boca: "sorriso", olhar: [1.8, -0.6] },
    d: { c: [47, 212], p: [152, 229], tribal: 1, frente: true, mao: { tipo: "dedos", em: [150, 222], gira: 8 } }, e: { c: [172, 228], p: [143, 148], frente: true, mao: { tipo: "punho", em: [138, 130], gira: -14, anel: true } } },
  explica: { cara: { sobr: "alta", olhos: "normal", boca: "fala" }, d: { c: [36, 210], p: [45, 144], tribal: 1, frente: true, mao: { tipo: "aponta", em: [46, 128] } }, e: SOLTO_E },
  joia: { cara: { sobr: "alta", olhos: "riso", boca: "dentes" }, d: POSITIVO, e: SOLTO_E },
  dois: { cara: { sobr: "alta", olhos: "riso", boca: "aberta" }, d: POSITIVO, e: { c: [202, 208], p: [180, 188], frente: true, mao: { tipo: "punho", em: [174, 176], polegar: "cima", espelha: true, anel: true } } },
  nao: { gira: -3, cara: { sobr: "franzida", olhos: "bravo", boca: "brava" }, d: { c: [34, 202], p: [58, 186], tribal: 1, frente: true, mao: { tipo: "punho", em: [66, 180], polegar: "baixo" } }, e: SOLTO_E },
  vitoria: { gira: -10, cara: { sobr: "alta", olhos: "riso", boca: "aberta", olhar: [-1.5, -1] },
    d: { c: [38, 98], p: [46, 48], manga: 0.5, tribal: 1.25, frente: true, mao: { tipo: "punho", em: [47, 32] } }, e: { c: [201, 208], p: [180, 187], mao: { tipo: "punho", em: [174, 177], espelha: true, anel: true } } },
  desespero: { cara: { sobr: "grito", olhos: "arregalados", boca: "grito" },
    d: { c: [20, 106], p: [76, 60], manga: 0.5, tribal: 1.1, frente: true, mao: { tipo: "cabeca", em: [90, 50], gira: 52 } }, e: { c: [220, 106], p: [164, 60], manga: 0.5, frente: true, cruz: -39, mao: { tipo: "cabeca", em: [150, 50], gira: -52, anel: true } } },
};
