import { useQuery } from "@tanstack/react-query";
import { api } from "./api";

export type Papel = "admin" | "head" | "especialista" | "marketing" | "cliente" | "closer";
/** diretor e head: veem e editam a agenda de todo mundo */
export const agendaDeTodos = (me?: { papel: Papel } | null) => me?.papel === "admin" || me?.papel === "head";
export const PAPEL_TXT: Record<Papel, string> = { admin: "Diretor executivo", head: "Head operacional", especialista: "Consultor / analista", marketing: "Analista de marketing", cliente: "Cliente", closer: "Closer (cobranças)" };
export interface Me { id: string; email: string; nome: string; papel: Papel; especialistaId: string | null; clienteId: string | null; isAdmin: boolean; setores?: string[]; coordena?: string[]; /** função contratada (Diretor, Gerente…) */ cargo?: string | null; /** liderança: convoca reuniões com link e cria rituais */ lider?: boolean; /** white label: módulos que o plano da consultoria libera ("*" = tudo) */ modulos?: string[]; /** white label: para quem a consultoria usa a plataforma (clientes, equipe); sem = os dois */ usos?: string[]; /** Prestadores PJ: opera o módulo (gestão/financeiro) e/ou é prestador cadastrado */ pj?: { gerir: boolean; prestador: boolean } }

export function useMe() {
  return useQuery({ queryKey: ["me"], queryFn: () => api.get<Me>("/api/me"), staleTime: 5 * 60_000, retry: false });
}

export async function logout() {
  await api.post("/api/auth/logout").catch(() => {});
  location.href = "/entrar";
}
