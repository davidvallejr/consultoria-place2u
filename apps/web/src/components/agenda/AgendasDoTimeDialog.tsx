/** Agendas do time: quem está com a agenda de fora chegando certa e quem precisa arrumar. Tocar no nome abre a agenda da pessoa. */
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { Dialog, LoadError, Spinner } from "@/components/ui";

type Situacao = "certa" | "sem_nomes" | "com_erro" | "nenhuma";
interface Pessoa { id: string; nome: string; cargo: string | null; situacao: Situacao; publica: boolean }
const GRUPOS: { id: Situacao; titulo: string; texto: string }[] = [
  { id: "sem_nomes", titulo: "Só aparece “Ocupado”", texto: "O link colado não libera os nomes. A pessoa precisa colar o endereço secreto do Google." },
  { id: "com_erro", titulo: "A leitura falhou", texto: "Valem os horários da última leitura boa. Confira o link." },
  { id: "nenhuma", titulo: "Não conectou a agenda", texto: "O sistema só conhece o que foi marcado aqui: o que parece livre pode estar ocupado." },
  { id: "certa", titulo: "Chegando certo", texto: "Os compromissos entram sozinhos a cada 10 minutos." },
];

export function AgendasDoTimeDialog({ aberto, onClose }: { aberto: boolean; onClose: () => void }) {
  const q = useQuery({ queryKey: ["agendas-situacao"], queryFn: () => api.get<{ pessoas: Pessoa[] }>("/api/especialistas/agendas/situacao"), enabled: aberto });
  return (
    <Dialog open={aberto} onOpenChange={(v) => !v && onClose()} title="Agendas do time" description="Toque no nome para abrir a agenda da pessoa.">
      {q.error ? <LoadError error={q.error} retry={() => q.refetch()} /> : !q.data ? <div className="flex justify-center p-6"><Spinner /></div> : (
        <div className="space-y-5">
          {GRUPOS.map((g) => {
            const l = q.data.pessoas.filter((p) => p.situacao === g.id);
            return l.length > 0 && (
              <section key={g.id}>
                <h3 className="font-semibold">{g.titulo} ({l.length})</h3>
                <p className="text-sm text-ink-muted">{g.texto}</p>
                <ul className="mt-1 divide-y divide-line">
                  {l.map((p) => (
                    <li key={p.id}><Link to={`/especialistas/${p.id}`} onClick={onClose} className="flex flex-wrap items-baseline justify-between gap-x-3 py-2 text-sm hover:underline">
                      <span className="font-medium">{p.nome}</span>
                      <span className={p.publica ? "text-xs text-coral-600" : "text-xs text-ink-muted"}>{p.publica ? "aberta ao público no Google" : p.cargo}</span>
                    </Link></li>
                  ))}
                </ul>
              </section>
            );
          })}
        </div>
      )}
    </Dialog>
  );
}
