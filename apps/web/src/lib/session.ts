import { useQuery } from "@tanstack/react-query";
import { api } from "./api";

export type Papel = "admin" | "especialista" | "marketing" | "cliente";
export interface Me { id: string; email: string; nome: string; papel: Papel; especialistaId: string | null; clienteId: string | null; isAdmin: boolean }

export function useMe() {
  return useQuery({ queryKey: ["me"], queryFn: () => api.get<Me>("/api/me"), staleTime: 5 * 60_000, retry: false });
}

export async function logout() {
  await api.post("/api/auth/logout").catch(() => {});
  location.href = "/entrar";
}
