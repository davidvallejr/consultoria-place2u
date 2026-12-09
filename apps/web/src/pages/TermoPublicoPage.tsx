/** Texto completo de uma versão publicada dos termos (/termos/:id), com o código de integridade (SHA-256). */
import { useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { LoadError, Spinner } from "@/components/ui";
import { ClienteShell } from "@/components/ClienteShell";

export default function TermoPublicoPage() {
  const { id = "" } = useParams();
  const q = useQuery({ queryKey: ["termo", id], queryFn: () => api.get<{ titulo: string; versao: number; texto: string; hash: string; publicado_em: string; obrigatorio_desde: string }>(`/api/public/termos/${id}`) });
  const t = q.data;
  return (
    <ClienteShell estreito>
      {q.error ? <LoadError error={q.error} retry={() => q.refetch()} /> : !t ? <Spinner /> : (
        <article className="folha space-y-4 p-6 sm:p-10">
          <p className="text-sm text-ink-muted">Versão {t.versao} · publicada em {new Date(t.publicado_em).toLocaleDateString("pt-BR")} · obrigatória a partir de {t.obrigatorio_desde.slice(0, 10).split("-").reverse().join("/")}</p>
          <h1 className="text-3xl font-semibold">{t.titulo}</h1>
          <div className="whitespace-pre-wrap leading-relaxed">{t.texto}</div>
          <p className="break-all border-t border-line pt-3 text-xs text-ink-soft">Código de integridade (SHA-256): {t.hash}</p>
        </article>
      )}
    </ClienteShell>
  );
}
