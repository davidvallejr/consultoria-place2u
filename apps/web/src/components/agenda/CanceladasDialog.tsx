/** Reuniões canceladas e excluídas (marcadas por engano): saem da agenda, mas ficam aqui com quem tirou, quando e por quê. */
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { TIPO, diaDe, hora } from "@/lib/agenda";
import { fullDate } from "@/lib/format";
import { Badge, Dialog, LoadError, Select, Spinner } from "@/components/ui";
import { BotaoHistorico } from "@/components/Historico";

interface Cancelada { id: string; titulo: string; tipo: string; inicio: string; fim: string; especialista_nome: string; cliente_empresa: string | null; cliente_nome: string | null; excluida: boolean; motivo: string | null; em: string | null; quem: string | null }
const quando = (iso: string) => new Date(iso).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

export function CanceladasDialog({ aberto, onClose }: { aberto: boolean; onClose: () => void }) {
  const [dias, setDias] = useState(60);
  const q = useQuery({ queryKey: ["agenda", "canceladas", dias], queryFn: () => api.get<{ items: Cancelada[] }>(`/api/eventos/cancelados?dias=${dias}`), enabled: aberto });
  return (
    <Dialog open={aberto} onOpenChange={(v) => !v && onClose()} size="md" title="Canceladas e excluídas" description="Saíram da agenda, mas continuam registradas.">
      <div className="space-y-3 text-sm">
        <Select value={String(dias)} onChange={(e) => setDias(Number(e.target.value))} className="h-9 w-48">
          <option value="7">Últimos 7 dias</option><option value="30">Últimos 30 dias</option><option value="60">Últimos 60 dias</option><option value="180">Últimos 6 meses</option><option value="365">Último ano</option>
        </Select>
        {q.error ? <LoadError error={q.error} retry={() => q.refetch()} /> : !q.data ? <Spinner /> : !q.data.items.length ? <p className="text-ink-muted">Nenhuma reunião cancelada ou excluída neste período.</p> : (
          <ol className="divide-y divide-line">{q.data.items.map((x) => (
            <li key={x.id} className="py-3">
              <div className="flex flex-wrap items-center gap-2">
                <Badge>{x.excluida ? "Excluída: marcada por engano" : "Cancelada"}</Badge>
                <span className="text-xs text-ink-muted">{TIPO[x.tipo as keyof typeof TIPO]?.label ?? x.tipo}</span>
              </div>
              <p className="mt-1 font-semibold">{x.titulo.replace(/^\[Place2u\]\s*/, "")}</p>
              <p className="text-ink-muted">Era {fullDate(diaDe(x.inicio))}, {hora(x.inicio)}, com {x.especialista_nome}{x.cliente_empresa || x.cliente_nome ? ` · ${x.cliente_empresa ?? x.cliente_nome}` : ""}</p>
              {x.motivo && <p>Motivo: {x.motivo}</p>}
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs text-ink-soft">{x.quem ?? "Sistema"}{x.em ? `, ${quando(x.em)}` : ""}</p>
                <BotaoHistorico url={`/api/eventos/${x.id}/historico`} />
              </div>
            </li>))}
          </ol>
        )}
      </div>
    </Dialog>
  );
}
