import { useQuery } from "@tanstack/react-query";
import { api } from "./api";

import { tiposUsuario as TU, type permissoes } from "@place2u/domain";
/** o que cada perfil vê: packages/domain/src/permissoes.ts */
export type Papel = permissoes.Perfil;
/** diretor e head: veem e editam a agenda de todo mundo */
/** + Sucesso do Cliente, diretor e gerente (a API decide e manda em me.agendaDeTodos) */
export const agendaDeTodos = (me?: { papel: Papel; agendaDeTodos?: boolean } | null) => !!me?.agendaDeTodos || me?.papel === "admin" || me?.papel === "head";
/** quem vê o multicalendário (a equipe toda): diretoria, heads e líderes. Consultor, vendedor e CS veem a agenda simples (a própria). */
/** + Marketing: vê o multicalendário para achar quem pode gravar (reuniões com cliente aparecem só como "Ocupado") */
export const visaoEquipe = (me?: { papel: Papel; agendaDeTodos?: boolean; lider?: boolean; telas?: TU.MapaTelas } | null) => (agendaDeTodos(me) || !!me?.lider || me?.papel === "marketing") && podeTela(me, "/agenda");
/** a tela está liberada para o tipo de usuário? (Configurações › Permissões; tela fora da lista = liberada) */
export const podeTela = (me: { telas?: TU.MapaTelas } | null | undefined, rota: string) => me?.telas?.[rota] !== "nao";
/** consultor, vendedor, SDR, analista…: menu lateral com poucas entradas. Liderança e diretoria: menu completo no topo */
export const painelSimples = (me: { tipo?: TU.TipoUsuario }) => !!me.tipo && !TU.tipoLidera(me.tipo);
export const PAPEL_TXT: Record<Papel, string> = { admin: "Diretoria", head: "Head operacional", especialista: "Consultor / analista", financeiro: "Financeiro", administrativo: "Administrativo", marketing: "Analista de marketing", cliente: "Cliente", closer: "Closer (cobranças)", prestador: "Prestador PJ" };
export interface Me { id: string; email: string; nome: string; papel: Papel; especialistaId: string | null; clienteId: string | null; isAdmin: boolean; /** módulo Mensagens ligado pela diretoria */ mensagens?: boolean; /** tipo de usuário e o nível em cada tela */ tipo?: TU.TipoUsuario; telas?: TU.MapaTelas; agendaDeTodos?: boolean; setores?: string[]; coordena?: string[]; /** função contratada (Diretor, Gerente…) */ cargo?: string | null; /** liderança: convoca reuniões com link e cria rituais */ lider?: boolean; /** white label: módulos que o plano da consultoria libera ("*" = tudo) */ modulos?: string[]; /** white label: para quem a consultoria usa a plataforma (clientes, equipe); sem = os dois */ usos?: string[]; /** Prestadores PJ: opera o módulo (gestão/financeiro) e/ou é prestador cadastrado */ pj?: { gerir: boolean; ver?: boolean; prestador: boolean }; /** diretoria vendo o painel como esta pessoa (só leitura) */ verComo?: { nome: string } | null }

export function useMe() {
  return useQuery({ queryKey: ["me"], queryFn: () => api.get<Me>("/api/me"), staleTime: 5 * 60_000, retry: false });
}

export async function logout() {
  await api.post("/api/auth/logout").catch(() => {});
  location.href = "/entrar";
}
