/** Pedidos de acesso da equipe: os mesmos dados e as mesmas ações no sino e em Permissões e usuários. */
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { api } from "./api";

export interface Pedido { id: string; usuario_id: string | null; nome: string; email: string; telefone: string; criado_em: string; email_atual: string | null; ja_tem_senha: boolean | null; cargo: string | null; repetido: boolean; whatsapp: "confere" | "diferente" | "sem_cadastro" }
const CHAVE = ["cadastro-equipe-admin"];

export function usePedidosAcesso(ligado = true) {
  const q = useQuery({ queryKey: CHAVE, enabled: ligado, refetchInterval: 15_000, queryFn: () => api.get<{ link: string | null; pedidos: Pedido[] }>("/api/permissoes/cadastro") });
  const pedidos = q.data?.pedidos ?? [];
  return { q, pedidos, conferidos: pedidos.filter((p) => p.usuario_id && p.whatsapp === "confere" && !p.repetido).length };
}

export function useAcoesAcesso() {
  const qc = useQueryClient();
  const atualizar = () => { for (const k of [CHAVE, ["permissoes"], ["avisos-internos"]]) void qc.invalidateQueries({ queryKey: k }); };
  const ok = (msg: string) => { toast.success(msg); atualizar(); };
  const onError = (e: Error) => { toast.error(e.message); atualizar(); };
  const link = useMutation({ onError, mutationFn: (ligado: boolean) => api.post("/api/permissoes/cadastro/link", { ligado }), onSuccess: (_r, l) => ok(l ? "Link novo criado." : "Link desligado.") });
  const decidir = useMutation({ onError, mutationFn: (b: { p: Pedido; permitir: boolean; tipo?: string }) => api.post(`/api/permissoes/cadastro/pedidos/${b.p.id}/${b.permitir ? "aprovar" : "recusar"}`, b.permitir && !b.p.usuario_id ? { tipo_uso: b.tipo } : {}), onSuccess: (_r, b) => ok(b.permitir ? `${b.p.nome} já pode entrar.` : "Pedido recusado.") });
  const todos = useMutation({ onError, mutationFn: () => api.post<{ aprovados: number; falhas: string[] }>("/api/permissoes/cadastro/aprovar-conferidos", {}), onSuccess: (r) => { ok(`${r.aprovados} acesso(s) liberado(s).`); r.falhas.forEach((f) => toast.error(f)); } });
  return { link, decidir, todos };
}
