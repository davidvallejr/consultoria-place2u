/** Seu plano (admin de uma consultoria do white label): o que o plano libera, o que falta e o botão para mudar de plano. */
import { useQuery } from "@tanstack/react-query";
import { Check, Lock } from "lucide-react";
import { api } from "@/lib/api";
import { Card, LoadError, PageHeader, Spinner } from "@/components/ui";
import { cn } from "@/lib/cn";

interface Plano { id: string; nome: string; preco_centavos: number; modulos: string[]; limite_equipe: number | null; limite_clientes: number | null; ordem: number; checkout: string | null }
interface Upgrade { casa: boolean; atual: string | null; limites: { equipe?: number | null; clientes?: number | null }; modulos: string[]; planos: Plano[]; nomes: Record<string, string> }
const reais = (c: number) => (c / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

export default function SeuPlanoPage() {
  const q = useQuery({ queryKey: ["upgrade"], queryFn: () => api.get<Upgrade>("/api/plataforma/upgrade") });
  const d = q.data;
  if (q.error) return <div className="page py-6"><LoadError error={q.error} retry={() => q.refetch()} /></div>;
  if (!d) return <Spinner />;
  if (d.casa) return <div className="page py-6"><PageHeader title="Seu plano" subtitle="A Place2u tem todas as funções." /></div>;
  const atual = d.planos.find((p) => p.id === d.atual);
  const primeiroQueLibera = (m: string) => [...d.planos].sort((a, b) => a.ordem - b.ordem).find((p) => p.modulos.includes(m));
  return (
    <div className="page py-6">
      <PageHeader title="Seu plano" subtitle={atual ? `Plano ${atual.nome}: até ${atual.limite_equipe ?? "∞"} pessoas na equipe e ${atual.limite_clientes ?? "∞"} clientes.` : "Sem plano definido."} />
      <Card className="mb-6 p-5">
        <h2 className="mb-3 font-semibold">O que o seu plano libera</h2>
        <ul className="grid gap-2 sm:grid-cols-2">{Object.entries(d.nomes).map(([m, nome]) => { const tem = d.modulos.includes("*") || d.modulos.includes(m); const p = primeiroQueLibera(m);
          return <li key={m} className={cn("flex items-start gap-2 rounded-xl px-3 py-2 text-sm", tem ? "bg-canvas" : "border border-dashed border-line")}>
            {tem ? <Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" /> : <Lock className="mt-0.5 h-4 w-4 shrink-0 text-ink-soft" />}
            <span className={tem ? "" : "text-ink-muted"}>{nome}{!tem && p && <span className="block text-xs">Disponível no plano {p.nome}</span>}</span></li>; })}
        </ul>
      </Card>
      <div className="grid gap-4 md:grid-cols-3">{d.planos.map((p) => (
        <Card key={p.id} className={cn("flex flex-col p-5", p.id === d.atual && "ring-2 ring-brand-500")}>
          <p className="text-lg font-semibold">{p.nome}</p>
          <p className="mt-1 text-2xl font-bold">{reais(p.preco_centavos)}<span className="text-sm font-normal text-ink-muted">/mês</span></p>
          <p className="mt-1 text-sm text-ink-muted">{p.limite_equipe ?? "Equipe ilimitada"}{p.limite_equipe ? " pessoas" : ""}, {p.limite_clientes ?? "clientes ilimitados"}{p.limite_clientes ? " clientes" : ""}</p>
          <div className="mt-auto pt-4">{p.id === d.atual ? <span className="text-sm font-semibold text-brand-700">Seu plano atual</span>
            : p.checkout ? <a href={p.checkout} className="inline-flex h-10 items-center rounded-full bg-brand-600 px-4 text-sm font-semibold text-white">Mudar para {p.nome}</a>
            : <span className="text-sm text-ink-muted">Fale com o suporte para mudar.</span>}</div>
        </Card>))}
      </div>
    </div>
  );
}
