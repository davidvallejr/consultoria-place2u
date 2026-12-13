/** A missão escolhida no mapa: o que é, o que fortalece e o que fazer agora. */
import { Lock } from "lucide-react";
import { evolucao as Ev, jogo as J } from "@place2u/domain";
import { dayMonth } from "@/lib/format";
import { IconePeca } from "./Pecas";
import type { JogoC } from "./tipos";

export function MissaoAberta({ jogo, chave, acao }: { jogo: JogoC; chave: string | null; acao: (m: J.Missao) => React.ReactNode }) {
  const todas = jogo.etapas.flatMap((e) => e.missoes), m = todas.find((x) => x.chave === chave) ?? jogo.proxima;
  if (!m) return <p className="text-ink-muted">{todas.length ? "Todas as missões estão concluídas." : "Nenhuma missão por enquanto."}</p>;
  const saber = Ev.TECNICAS.find((t) => t.id === m.tecnica)!, i = jogo.etapas.findIndex((e) => e.id === m.fase), trava = jogo.etapas.slice(0, i).find((e) => e.faltam > 0);
  return (
    <div className="flex flex-wrap items-center gap-x-5 gap-y-4" data-missao={m.estado} aria-live="polite">
      <div className="min-w-0 flex-1 basis-72">
        <p className="text-sm text-ink-muted">{m.estado === "feita" ? `Concluída${m.feita_em ? ` em ${dayMonth(m.feita_em)}` : ""}` : m.estado === "trancada" ? "Trancada" : m.chave === jogo.proxima?.chave ? "Próxima missão" : "Missão"}{m.prazo && m.estado !== "feita" ? <span className={m.atrasada ? "font-semibold text-coral-700" : undefined}>{m.atrasada ? `, atrasada desde ${dayMonth(m.prazo)}` : `, até ${dayMonth(m.prazo)}`}</span> : null}</p>
        <h3 className="mt-0.5 text-xl font-semibold leading-snug">{m.titulo}</h3>
        <p className="mt-1.5 flex items-center gap-2 text-sm text-ink-muted">{m.estado === "trancada" ? <><Lock className="h-4 w-4 shrink-0" aria-hidden />{trava ? `Abre quando você completar ${trava.nome}: ${trava.faltam === 1 ? "falta 1 missão" : `faltam ${trava.faltam} missões`}.` : "Abre na próxima etapa."}</> : <><IconePeca id={m.peca} className="h-4 w-4 shrink-0" /><span><span className="font-medium text-ink">Desenvolve: {saber.nome.toLowerCase()}.</span> {saber.porque}</span></>}</p>
      </div>
      {acao(m)}
    </div>
  );
}
