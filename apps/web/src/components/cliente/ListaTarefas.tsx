/** O plano de ação em lista simples: primeiro o que é do cliente, depois o que está com a equipe, e o que já foi feito recolhido. */
import { CheckCircle2, ChevronRight, Circle } from "lucide-react";
import { dayMonth } from "@/lib/format";
import { type Tarefa } from "@/components/PlanoAcao";
import { cn } from "@/lib/cn";

const dia = (t: Tarefa) => (t.prazo ? String(t.prazo).slice(0, 10) : "");
export function ListaTarefas({ tarefas, onAbrir, nomeConsultor }: { tarefas: Tarefa[]; onAbrir: (t: Tarefa) => void; nomeConsultor?: string }) {
  const hoje = new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
  const ord = (l: Tarefa[]) => [...l].sort((a, b) => (dia(a) || "9999").localeCompare(dia(b) || "9999"));
  const abertas = tarefas.filter((t) => t.status !== "feita");
  const minhas = ord(abertas.filter((t) => t.responsavel === "cliente")), equipe = ord(abertas.filter((t) => t.responsavel !== "cliente")), feitas = tarefas.filter((t) => t.status === "feita");
  const linha = (t: Tarefa) => {
    const feita = t.status === "feita", meu = t.responsavel === "cliente", atrasada = meu && !feita && !!dia(t) && dia(t) < hoje, passos = t.passos?.length ?? 0;
    const sub = [feita ? "Feito" : dia(t) ? `${meu ? "Até" : "Previsto para"} ${dayMonth(dia(t))}${atrasada ? ", atrasada" : ""}` : null, !feita && passos ? `${t.passos.filter((p) => p.feito).length} de ${passos} passos` : null].filter(Boolean).join(" · ");
    return (
      <li key={t.id}><button type="button" onClick={() => onAbrir(t)} className="flex min-h-16 w-full items-center gap-3 px-4 py-3 text-left hover:bg-ink/5">
        {feita ? <CheckCircle2 className="h-6 w-6 shrink-0 text-emerald-400" /> : <Circle className={cn("h-6 w-6 shrink-0", meu ? "text-[var(--escola)]" : "text-ink-soft")} />}
        <span className="min-w-0 flex-1"><span className={cn("block text-[15px] font-medium leading-snug", feita && "text-ink-muted")}>{t.titulo}</span>{sub && <span className={cn("mt-0.5 block text-sm", atrasada ? "font-medium text-coral-600" : "text-ink-muted")}>{sub}</span>}</span>
        <ChevronRight className="h-5 w-5 shrink-0 text-ink-soft" />
      </button></li>
    );
  };
  const caixa = "divide-y divide-line overflow-hidden rounded-[22px] bg-surface ring-1 ring-line";
  return (
    <div className="space-y-7">
      <section><h3 className="mb-2 text-[17px] font-semibold">Para você fazer{minhas.length > 0 && <span className="ml-1.5 font-normal text-ink-muted">{minhas.length}</span>}</h3>{minhas.length ? <ul className={caixa}>{minhas.map(linha)}</ul> : <p className="text-ink-muted">Tudo em dia. Nada pendente com você.</p>}</section>
      {equipe.length > 0 && <section><h3 className="mb-2 text-[17px] font-semibold">Com {nomeConsultor ? `${nomeConsultor} e a equipe` : "a equipe"}<span className="ml-1.5 font-normal text-ink-muted">{equipe.length}</span></h3><ul className={caixa}>{equipe.map(linha)}</ul></section>}
      {feitas.length > 0 && <details className="group"><summary className="flex min-h-11 cursor-pointer items-center text-[17px] font-semibold">Já feito<span className="ml-1.5 font-normal text-ink-muted">{feitas.length}</span><ChevronRight className="ml-auto h-5 w-5 text-ink-soft transition group-open:rotate-90" /></summary><ul className={cn("mt-2", caixa)}>{feitas.map(linha)}</ul></details>}
    </div>
  );
}
