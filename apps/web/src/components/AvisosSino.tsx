/** Sininho de avisos internos (ex.: "Cliente X marcou reunião"). Abre a lista e marca como lido. */
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { BellRing } from "lucide-react";
import { Link } from "react-router-dom";
import { api } from "@/lib/api";
import { Menu, MenuContent, MenuTrigger } from "@/components/ui";

interface Aviso { id: string; titulo: string; texto: string; link: string | null; lida_em: string | null; criado_em: string }
const quando = (s: string) => new Date(s).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

export function AvisosSino() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["avisos-internos"], refetchInterval: 60_000, queryFn: () => api.get<{ items: Aviso[]; naoLidas: number }>("/api/avisos-internos") });
  const n = q.data?.naoLidas ?? 0;
  if (!q.data || (q.data.items.length === 0)) return null;
  return (
    <Menu onOpenChange={(abriu) => { if (abriu && n > 0) void api.post("/api/avisos-internos/lidas", {}).then(() => qc.invalidateQueries({ queryKey: ["avisos-internos"] })); }}>
      <MenuTrigger data-avisos className="relative grid h-10 w-10 place-items-center rounded-full text-ink-muted transition hover:bg-surface hover:text-ink" aria-label={n ? `${n} avisos novos` : "Avisos"}>
        <BellRing className="h-5 w-5" />
        {n > 0 && <span className="absolute -right-0.5 -top-0.5 inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-coral-600 px-1 text-[11px] font-bold text-white">{n > 9 ? "9+" : n}</span>}
      </MenuTrigger>
      <MenuContent className="w-80">
        <p className="px-3 py-2 text-xs font-semibold uppercase tracking-wide text-ink-muted">Avisos</p>
        <div className="max-h-96 overflow-y-auto">
          {q.data.items.map((a) => {
            const corpo = <div className={`rounded-2xl px-3 py-2 text-sm hover:bg-canvas ${a.lida_em ? "text-ink-muted" : "text-ink"}`}><p className="font-semibold">{a.titulo}</p><p className="text-xs">{a.texto}</p><p className="mt-0.5 text-[11px] text-ink-muted">{quando(a.criado_em)}</p></div>;
            return a.link ? <Link key={a.id} to={a.link}>{corpo}</Link> : <div key={a.id}>{corpo}</div>;
          })}
        </div>
      </MenuContent>
    </Menu>
  );
}
