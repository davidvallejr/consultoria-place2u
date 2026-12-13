/** Central de entrega › Avaliações: as notas que os clientes deram às reuniões e aulas (e a equipe, às aulas). Só a gestão vê. */
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { diaDe } from "@/lib/agenda";
import { dayMonth } from "@/lib/format";
import { Tabela } from "@/components/Tabela";
import { Estrelas } from "@/components/Avaliar";
import { cn } from "@/lib/cn";

interface Item { id: string; fonte: "reuniao" | "aula"; nota: number; comentario: string | null; atualizado_em: string; cliente_id: string | null; cliente: string | null; pessoa: string | null; reuniao_em: string | null; consultor: string | null; aula: string | null; curso: string | null }
interface Resp { items: Item[]; reuniao: { media: number | null; total: number }; aula: { media: number | null; total: number } }
const n1 = (x: number | null) => (x == null ? "—" : x.toFixed(1).replace(".", ","));

export function Avaliacoes({ dias }: { dias: number }) {
  const [so, setSo] = useState<"" | "reuniao" | "aula" | "baixas">("");
  const q = useQuery({ queryKey: ["avaliacoes", dias], queryFn: () => api.get<Resp>(`/api/entrega/avaliacoes?dias=${dias}`) });
  const d = q.data, itens = d?.items.filter((x) => !so || (so === "baixas" ? x.nota <= 3 : x.fonte === so));
  const F = [["", "Todas"], ["reuniao", `Reuniões ${n1(d?.reuniao.media ?? null)}`], ["aula", `Aulas ${n1(d?.aula.media ?? null)}`], ["baixas", "Até 3 estrelas"]] as const;
  return (
    <Tabela nome="Avaliações" itens={itens} chave={(x) => x.id} texto={(x) => `${x.cliente ?? ""} ${x.pessoa ?? ""} ${x.consultor ?? ""} ${x.aula ?? ""} ${x.comentario ?? ""}`} placeholder="Buscar cliente, consultor ou comentário" erro={q.error} tentar={() => q.refetch()}
      vazio="Nenhuma avaliação neste período. O cliente recebe o pedido na área dele depois de cada reunião e aula."
      filtros={<div role="group" aria-label="Filtrar avaliações" className="flex flex-wrap gap-2">{F.map(([v, t]) => <button key={v} type="button" aria-pressed={so === v} onClick={() => setSo(v)} className={cn("chip min-h-10", so === v && "chip-on")}>{t}</button>)}</div>}
      colunas={[
        { t: "Nota", v: (x) => <Estrelas nota={x.nota} />, ord: (x) => x.nota },
        { t: "Quem avaliou", v: (x) => x.cliente ?? `${x.pessoa ?? "—"} (equipe)`, ord: (x) => x.cliente ?? x.pessoa },
        { t: "Sobre", v: (x) => (x.fonte === "reuniao" ? `Reunião com ${x.consultor?.split(" ")[0] ?? "—"}${x.reuniao_em ? `, ${dayMonth(diaDe(x.reuniao_em))}` : ""}` : `Aula: ${x.aula ?? "—"}`), ord: (x) => x.consultor ?? x.aula, a: "sm" },
        { t: "Comentário", v: (x) => <span className="block max-w-md whitespace-normal">{x.comentario ?? "—"}</span> },
        { t: "Dia", v: (x) => dayMonth(diaDe(x.atualizado_em)), ord: (x) => x.atualizado_em, a: "md", direita: true },
      ]} />
  );
}
