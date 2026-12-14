/** O onboarding depois da entrada: um cartão por vez no painel e o que ainda espera o primeiro encontro. */
import { useState } from "react";
import { BookOpen, GraduationCap, ListChecks, Lock } from "lucide-react";
import type { onboarding as O } from "@place2u/domain";
import { Button } from "@/components/ui";
import { Explicacao } from "./Entrada";
import { Icone } from "./Icone";

export function Dicas({ itens, onEntendi }: { itens: O.Passo[]; onEntendi: (id: string) => Promise<unknown> }) {
  const [indo, setIndo] = useState(false), p = itens[0];
  if (!p) return null;
  return (
    <section className="rounded-[22px] bg-surface p-5 ring-1 ring-line sm:p-8" data-dica={p.id}>
      <div className="flex items-start gap-3"><Icone nome={p.icone} className="mt-0.5 h-6 w-6 shrink-0 text-[var(--escola)]" /><h2 className="text-xl font-semibold leading-tight">{p.titulo}</h2></div>
      {p.texto && <p className="mb-5 mt-2 max-w-2xl whitespace-pre-line text-ink-muted">{p.texto}</p>}
      <Explicacao p={p} />
      <Button className="mt-6 h-11 rounded-full px-6" loading={indo} onClick={async () => { setIndo(true); await onEntendi(p.id).catch(() => undefined); setIndo(false); }}>Entendi</Button>
    </section>
  );
}

export function EsperaEncontro({ marcado }: { marcado: string | null }) {
  return (
    <section className="secao" data-espera-encontro>
      <h2 className="titulo">Abre depois do primeiro encontro</h2>
      <p className="mt-2 max-w-2xl text-ink-muted">{marcado ? `Seu primeiro encontro é ${marcado}. Assim que ele acontecer, isto aparece aqui sozinho.` : "Marque o seu primeiro encontro. Assim que ele acontecer, isto aparece aqui sozinho."}</p>
      <ul className="mt-5 grid gap-x-8 gap-y-4 sm:grid-cols-3">{([[ListChecks, "Plano de ação", "As tarefas que saem do encontro, com prazo."], [GraduationCap, "Aulas obrigatórias", "As que o seu plano pede."], [BookOpen, "Cursos e biblioteca", "Tudo por plataforma, no seu ritmo."]] as const).map(([I, t, x]) => (
        <li key={t} className="flex gap-3 text-ink-muted"><I className="mt-0.5 h-5 w-5 shrink-0" aria-hidden /><span><span className="flex items-center gap-1.5 font-semibold text-ink">{t}<Lock className="h-3.5 w-3.5 text-ink-soft" aria-label="fechado" /></span>{x}</span></li>))}</ul>
    </section>
  );
}
