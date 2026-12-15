/** Os cursos que o cliente vê (GET …/cursos): a mesma consulta serve o painel e a página de aulas. */
import { api } from "@/lib/api";
import type { AulaFixa, CursoEstante } from "@/components/Estante";
import type { Continuar } from "@/components/FiltroCursos";

export interface CursoDoCliente extends CursoEstante { descricao: string | null; comecou: boolean }
interface Resposta { /** aulas soltas que o consultor passou */ trilha?: AulaFixa[]; chaves: AulaFixa[]; items: CursoDoCliente[]; continuar: Continuar | null }
export const cursosDoCliente = (base: string) => ({ queryKey: ["cliente-cursos", base], queryFn: () => api.get<Resposta>(`${base}/cursos`) });
