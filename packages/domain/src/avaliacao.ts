/** Nota de 1 a 5 de uma reunião ou aula. Até 4 estrelas pede um comentário: é ele que diz o que consertar. */
export const COMENTARIO_MIN = 5;
/** até quantos dias depois a reunião ainda pede a nota na página inicial do cliente */
export const DIAS_PARA_PEDIR = 15;
export const pedeComentario = (nota: number) => nota >= 1 && nota <= 4;
export const podeEnviar = (nota: number, comentario: string | null | undefined) => Number.isInteger(nota) && nota >= 1 && nota <= 5 && (!pedeComentario(nota) || (comentario ?? "").trim().length >= COMENTARIO_MIN);
/** nota que pede atenção da gestão na hora */
export const ehAlerta = (nota: number) => nota <= 3;
export const media = (notas: number[]) => (notas.length ? Math.round((10 * notas.reduce((s, n) => s + n, 0)) / notas.length) / 10 : null);
