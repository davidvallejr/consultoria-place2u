/**
 * Lateral da conversa (formato do Litoral): os horários livres do consultor, dia a dia, enquanto se conversa com o cliente.
 * Tocar num horário põe a data na mensagem ("terça, 16/12, às 10:00"), para propor sem abrir a agenda.
 */
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { LoadError, Select, Spinner } from "@/components/ui";

interface Slot { inicio: string; fim: string }
interface Pessoa { id: string; nome: string; ativo: boolean }
const SP = { timeZone: "America/Sao_Paulo" } as const;
const hoje = () => new Date().toLocaleDateString("en-CA", SP);
const chaveDia = (iso: string) => new Date(iso).toLocaleDateString("en-CA", SP);
const nomeDia = (iso: string) => new Date(iso).toLocaleDateString("pt-BR", { ...SP, weekday: "long", day: "2-digit", month: "2-digit" });
const hora = (iso: string) => new Date(iso).toLocaleTimeString("pt-BR", { ...SP, hour: "2-digit", minute: "2-digit" });

export function HorariosLivres({ inicial, duracao = 60, onEscolher }: { inicial: { id: string; nome: string } | null; duracao?: number; onEscolher?: (texto: string) => void }) {
  const [pessoa, setPessoa] = useState(inicial?.id ?? "");
  const equipe = useQuery({ queryKey: ["especialistas-lista"], queryFn: () => api.get<{ items: Pessoa[] }>("/api/especialistas"), staleTime: 300_000 });
  const q = useQuery({ queryKey: ["slots-conversa", pessoa, duracao], enabled: !!pessoa, staleTime: 60_000,
    queryFn: () => api.get<{ slots: Slot[] }>(`/api/slots?especialista=${pessoa}&tipo=reuniao_cliente&duracao=${duracao}&de=${hoje()}`) });
  const dias = useMemo(() => { const m = new Map<string, Slot[]>(); for (const s of q.data?.slots ?? []) m.set(chaveDia(s.inicio), [...(m.get(chaveDia(s.inicio)) ?? []), s]); return [...m.values()]; }, [q.data]);
  return (
    <section aria-label="Horários livres">
      <h3 className="text-sm font-semibold">Horários livres</h3>
      <p className="mb-2 text-xs text-ink-muted">Reunião de {duracao} min, próximos 14 dias.{onEscolher ? " Toque para pôr na mensagem." : ""}</p>
      <Select aria-label="De quem" value={pessoa} onChange={(e) => setPessoa(e.target.value)} className="mb-3 w-full">
        <option value="">Escolha a pessoa…</option>
        {(equipe.data?.items ?? []).filter((p) => p.ativo).map((p) => <option key={p.id} value={p.id}>{p.nome}{p.id === inicial?.id ? " (consultor do cliente)" : ""}</option>)}
      </Select>
      {!pessoa ? null : q.error ? <LoadError error={q.error} retry={() => q.refetch()} /> : !q.data ? <Spinner /> : !dias.length ? <p className="text-sm text-ink-muted">Nenhum horário livre nos próximos 14 dias.</p> : (
        <div className="space-y-3">{dias.map((l) => (
          <div key={l[0]!.inicio}>
            <p className="text-xs font-semibold capitalize">{nomeDia(l[0]!.inicio)}</p>
            <div className="mt-1 flex flex-wrap gap-1">{l.map((s) => (
              <button key={s.inicio} type="button" disabled={!onEscolher} onClick={() => onEscolher?.(`${nomeDia(s.inicio)}, às ${hora(s.inicio)}`)}
                className="rounded-full bg-surface px-2.5 py-1 text-xs ring-1 ring-line transition hover:ring-ink-soft disabled:cursor-default">{hora(s.inicio)}</button>))}
            </div>
          </div>))}
        </div>)}
    </section>
  );
}
