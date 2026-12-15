/** Os cursos que o cliente vê (GET …/cursos): a mesma consulta serve o painel e a página de aulas. */
import { api } from "@/lib/api";
import type { AulaFixa, CursoEstante } from "@/components/Estante";
import type { Continuar } from "@/components/FiltroCursos";

export interface CursoDoCliente extends CursoEstante { descricao: string | null; comecou: boolean }
export interface ProximaEtapa { id: string; label: string; faltam: number; cursos: number }
interface Resposta { chaves: AulaFixa[]; proximos?: ProximaEtapa | null; items: CursoDoCliente[]; continuar: Continuar | null }
export const cursosDoCliente = (base: string) => ({ queryKey: ["cliente-cursos", base], queryFn: () => api.get<Resposta>(`${base}/cursos`) });
