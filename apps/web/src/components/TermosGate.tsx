/**
 * Aviso de termos atualizados (como o "Nossos Termos de Uso foram atualizados" da Conta Azul). Até a data obrigatória dá para
 * deixar para depois; a partir dela o painel fica bloqueado até aceitar. O aceite registra quem, quando, IP e o hash do texto.
 * `base` = de onde vem a pendência: "/api/public/c/<token>" ou "/api/cliente" (cliente) ou "/api/termos" (equipe).
 */
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { FileText } from "lucide-react";
import { api } from "@/lib/api";
import { Button } from "@/components/ui";

interface Termo { id: string; versao: number; titulo: string; resumo: string[]; obrigatorio_desde: string; bloqueia: boolean; link: string }
const dataBR = (d: string) => d.split("-").reverse().join("/");

export function TermosGate({ base, equipe }: { base: string; equipe?: boolean }) {
  const qc = useQueryClient();
  const url = equipe ? "/api/termos/pendente" : `${base}/termo`;
  const q = useQuery({ queryKey: ["termo-pendente", url], queryFn: () => api.get<{ termo: Termo | null }>(url), staleTime: 60_000, retry: false });
  const t = q.data?.termo;
  const chaveAdiar = t ? `termo-adiado-${t.id}` : "";
  const [adiado, setAdiado] = useState(() => !!chaveAdiar && sessionStorage.getItem(chaveAdiar) === "1");
  const [li, setLi] = useState(false);
  const aceitar = useMutation({
    mutationFn: () => api.post(equipe ? `/api/termos/${t!.id}/aceitar` : `${base}/termo/${t!.id}/aceitar`, {}),
    onSuccess: () => { toast.success("Termos aceitos. Obrigado!"); qc.invalidateQueries({ queryKey: ["termo-pendente"] }); },
    onError: (e) => toast.error((e as Error).message),
  });
  if (!t || (adiado && !t.bloqueia) || (chaveAdiar && sessionStorage.getItem(chaveAdiar) === "1" && !t.bloqueia)) return null;
  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm" role="dialog" aria-modal="true" aria-labelledby="termo-titulo" data-termos>
      <div className="flex max-h-[90dvh] w-full max-w-2xl flex-col overflow-hidden rounded-3xl bg-surface text-ink shadow-2xl">
        <div className="space-y-1 border-b border-line bg-brand-700 px-6 py-5 text-white">
          <p className="text-xs font-semibold uppercase tracking-wider opacity-80">Nossos termos foram atualizados</p>
          <p className="text-sm opacity-90">{t.bloqueia ? "O aceite é obrigatório para continuar usando a plataforma." : `A partir de ${dataBR(t.obrigatorio_desde)} o aceite será obrigatório.`}</p>
        </div>
        <div className="flex-1 space-y-4 overflow-y-auto px-6 py-5">
          <h2 id="termo-titulo" className="text-xl font-semibold">{t.titulo}</h2>
          <p className="text-sm text-ink-muted">Os termos foram atualizados. Para continuar utilizando a plataforma, leia e aceite os novos termos.</p>
          {t.resumo.length > 0 && (<div><p className="mb-2 text-sm font-semibold">Resumo das alterações:</p><ul className="list-disc space-y-1.5 pl-5 text-sm leading-relaxed">{t.resumo.map((r, i) => <li key={i}>{r}</li>)}</ul></div>)}
          <a href={t.link} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 text-sm font-semibold text-brand-700 underline"><FileText className="h-4 w-4" />Acesse os termos completos aqui</a>
        </div>
        <div className="space-y-3 border-t border-line px-6 py-4">
          <label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1" checked={li} onChange={(e) => setLi(e.target.checked)} /><span>Declaro que li, compreendi e concordo com os novos termos (versão {t.versao}).</span></label>
          <div className="flex flex-wrap justify-end gap-2">
            {!t.bloqueia && <Button variant="ghost" onClick={() => { sessionStorage.setItem(chaveAdiar, "1"); setAdiado(true); }}>Lembrar depois</Button>}
            <Button disabled={!li} loading={aceitar.isPending} onClick={() => aceitar.mutate()}>Aceitar e continuar</Button>
          </div>
        </div>
      </div>
    </div>
  );
}
