/** Sininho: a diretoria permite ou recusa aqui mesmo quem pediu acesso; abaixo, os avisos internos (ex.: "Cliente X marcou reunião"), lidos ao abrir. */
import { useState } from "react";
import * as PopoverP from "@radix-ui/react-popover";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Bell } from "lucide-react";
import { Link } from "react-router-dom";
import { api } from "@/lib/api";
import { useMe } from "@/lib/session";
import { useAcoesAcesso, usePedidosAcesso } from "@/lib/pedidos-acesso";
import { PedidoAcesso } from "@/components/PedidoAcesso";
import { Button } from "@/components/ui";

interface Aviso { id: string; tipo: string; titulo: string; texto: string; link: string | null; lida_em: string | null; criado_em: string }
const quando = (s: string) => new Date(s).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

export function AvisosSino() {
  const qc = useQueryClient();
  const me = useMe().data;
  const decide = !!me?.isAdmin && !me.verComo;
  const [aberto, setAberto] = useState(false);
  const q = useQuery({ queryKey: ["avisos-internos"], refetchInterval: 60_000, queryFn: () => api.get<{ items: Aviso[]; naoLidas: number }>("/api/avisos-internos") });
  const { pedidos, conferidos } = usePedidosAcesso(decide);
  const { todos } = useAcoesAcesso();
  // os pedidos aparecem com botão, então o aviso "Fulano pediu acesso" não se repete na lista nem na conta
  const doPedido = (a: Aviso) => decide && a.tipo === "pedido_acesso";
  const avisos = (q.data?.items ?? []).filter((a) => !doPedido(a));
  const naoLidas = q.data?.naoLidas ?? 0;
  const n = Math.max(0, naoLidas - (q.data?.items ?? []).filter((a) => doPedido(a) && !a.lida_em).length) + pedidos.length;
  if (!avisos.length && !pedidos.length && !aberto) return null;
  const abrir = (abriu: boolean) => { setAberto(abriu); if (abriu && naoLidas > 0) void api.post("/api/avisos-internos/lidas", {}).then(() => qc.invalidateQueries({ queryKey: ["avisos-internos"] })); };
  return (
    <PopoverP.Root open={aberto} onOpenChange={abrir}>
      <PopoverP.Trigger data-avisos className="relative grid h-11 w-11 place-items-center rounded-lg text-ink-muted transition hover:bg-canvas hover:text-ink" aria-label={pedidos.length ? `${pedidos.length} pedido(s) de acesso esperando` : n ? `${n} avisos novos` : "Avisos"}>
        <Bell className="h-5 w-5" strokeWidth={1.75} />
        {n > 0 && <span className="absolute -right-0.5 -top-0.5 inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-coral-600 px-1 text-[11px] font-bold text-white">{n > 9 ? "9+" : n}</span>}
      </PopoverP.Trigger>
      <PopoverP.Portal>
        <PopoverP.Content align="end" sideOffset={8} collisionPadding={12} aria-label="Avisos" className="z-50 max-h-[min(80dvh,640px)] w-[min(24rem,calc(100vw-24px))] overflow-y-auto rounded-3xl border border-line bg-surface p-2 shadow-pop data-[state=open]:animate-fade-in">
          {pedidos.length > 0 && (
            <section className="mb-2">
              <p className="px-3 py-2 text-sm font-semibold">{pedidos.length} esperando sua permissão para entrar</p>
              {conferidos > 1 && <div className="px-3 pb-2"><Button size="sm" variant="outline" loading={todos.isPending} onClick={() => todos.mutate()}>Permitir {conferidos} com WhatsApp igual</Button></div>}
              <ul className="space-y-2">{pedidos.map((p) => <li key={p.id} className="rounded-2xl bg-canvas p-3"><PedidoAcesso p={p} estreito /></li>)}</ul>
            </section>
          )}
          {avisos.length > 0 && <p className="px-3 py-2 text-sm font-semibold text-ink-muted">Avisos</p>}
          {avisos.map((a) => {
            const corpo = <div className={`rounded-2xl px-3 py-2 text-sm hover:bg-canvas ${a.lida_em ? "text-ink-muted" : "text-ink"}`}><p className="font-semibold">{a.titulo}</p><p className="text-xs">{a.texto}</p><p className="mt-0.5 text-[11px] text-ink-muted">{quando(a.criado_em)}</p></div>;
            return a.link ? <Link key={a.id} to={a.link} onClick={() => setAberto(false)}>{corpo}</Link> : <div key={a.id}>{corpo}</div>;
          })}
          {!avisos.length && !pedidos.length && <p className="px-3 py-4 text-sm text-ink-muted">Nada pendente.</p>}
        </PopoverP.Content>
      </PopoverP.Portal>
    </PopoverP.Root>
  );
}
