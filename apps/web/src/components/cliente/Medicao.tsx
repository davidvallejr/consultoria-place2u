/** Medição do painel do cliente e a pergunta "Foi fácil?". A equipe abrindo o painel de um cliente não é medida. */
import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { experiencia as X } from "@place2u/domain";
import { api } from "@/lib/api";
import { iniciarMedicao, ligarClarity } from "@/lib/uso";
import { cn } from "@/lib/cn";
import { Field, Textarea } from "@/components/ui";

interface Uso { medir: boolean; clarity: string | null; perguntar: X.Momento[] }
const usoQuery = (base: string) => ({ queryKey: ["cliente-uso", base], queryFn: () => api.get<Uso>(`${base}/uso`), staleTime: 300_000, retry: false });

export function MedicaoCliente({ base }: { base: string }) {
  const q = useQuery(usoQuery(base)).data;
  useEffect(() => {
    if (!q?.medir) return;
    if (q.clarity) ligarClarity(q.clarity);
    return iniciarMedicao(base);
  }, [base, q?.medir, q?.clarity]);
  return null;
}

/** uma pergunta, uma vez a cada 30 dias por momento: nota de 1 a 5 e, se quiser, o que atrapalhou */
export function PerguntaEsforco({ base, momento, className }: { base: string; momento: X.Momento; className?: string }) {
  const qc = useQueryClient(), q = useQuery(usoQuery(base)).data;
  const [nota, setNota] = useState<number | null>(null), [texto, setTexto] = useState(""), [fim, setFim] = useState(false), [enviando, setEnviando] = useState(false);
  if (fim) return <p className={cn("text-sm text-ink-muted", className)} role="status">Obrigado. Isso ajuda a deixar o painel mais simples.</p>;
  if (!q?.medir || !q.perguntar.includes(momento)) return null;
  const mandar = async (n: number, t?: string) => {
    setEnviando(true);
    await api.post(`${base}/uso/esforco`, { momento, nota: n, texto: t?.trim() || null }).catch(() => undefined);
    setEnviando(false); setFim(true); void qc.invalidateQueries({ queryKey: ["cliente-uso", base] });
  };
  return (
    <div className={cn("rounded-2xl border border-line bg-surface p-4 text-sm", className)} data-uso-ignorar>
      <p className="font-semibold">{X.MOMENTOS[momento].pergunta}</p>
      <div className="mt-3 flex flex-wrap gap-2" role="radiogroup" aria-label="De 1 (muito difícil) a 5 (muito fácil)">
        {([1, 2, 3, 4, 5] as const).map((n) => (
          <button key={n} type="button" role="radio" aria-checked={nota === n} title={X.NOTAS[n]} disabled={enviando}
            onClick={() => (n >= 4 ? void mandar(n) : setNota(n))}
            className={cn("min-h-11 min-w-11 rounded-xl border px-3 font-semibold", nota === n ? "border-ink bg-ink text-canvas" : "border-line hover:border-ink")}>{n}</button>
        ))}
      </div>
      <p className="mt-1 text-xs text-ink-muted">1 é muito difícil, 5 é muito fácil.</p>
      {nota !== null && nota < 4 && (
        <form className="mt-3 space-y-2" onSubmit={(e) => { e.preventDefault(); void mandar(nota, texto); }}>
          <Field label="O que atrapalhou? (se quiser contar)"><Textarea rows={3} maxLength={600} value={texto} onChange={(e) => setTexto(e.target.value)} /></Field>
          <button type="submit" disabled={enviando} className="min-h-11 rounded-xl bg-ink px-4 font-semibold text-canvas">Enviar</button>
        </form>
      )}
    </div>
  );
}
