/** A consultoria deste endereço (white label): marca, se é a Place2u ("casa"), segmento e o que o plano libera. */
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";

export interface Consultoria { slug: string; nome: string; status: string; casa: boolean; segmento: string | null; plano: string | null; modulos: string[]; limites: { equipe?: number | null; clientes?: number | null }; liberada: boolean; marca: { nome: string; logo_url: string | null; cor: string | null } }
export function useConsultoria() {
  return useQuery({ queryKey: ["consultoria"], staleTime: 5 * 60_000, queryFn: async () => {
    const c = await api.get<Consultoria>("/api/consultoria");
    if (!c.casa && typeof document !== "undefined") document.title = c.marca.nome;
    return c;
  } });
}
/** o plano libera o módulo? ("*" = tudo, a Place2u) */
export const temModulo = (c: Consultoria | undefined, m: string) => !c || c.modulos.includes("*") || c.modulos.includes(m);
