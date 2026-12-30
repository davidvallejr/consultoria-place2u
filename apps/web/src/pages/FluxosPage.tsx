/** Fluxos visuais: escolher o arquivo HTML, guardar e apresentar em tela cheia. O conteúdo mora no banco, nunca no repositório. */
import { useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Maximize2 } from "lucide-react";
import { api } from "@/lib/api";
import { dateTime } from "@/lib/format";
import { Button, Dialog, LoadError, PageHeader, Spinner } from "@/components/ui";
import { Tabela } from "@/components/Tabela";

interface Linha { id: string; titulo: string; por_nome: string; criado_em: string }
const CHAVE = ["fluxos"];
const erro = (e: Error) => toast.error(e.message);

export default function FluxosPage() {
  const [sp, setSp] = useSearchParams(), ver = sp.get("ver"), qc = useQueryClient(), arquivo = useRef<HTMLInputElement>(null);
  const [apagar, setApagar] = useState<Linha | null>(null);
  const q = useQuery({ queryKey: CHAVE, queryFn: () => api.get<{ itens: Linha[] }>("/api/fluxos") });
  const abrir = (id: string | null) => setSp(id ? { ver: id } : {});
  const guardar = useMutation({
    mutationFn: async (f: File) => { const html = await f.text(); return api.post<{ id: string }>("/api/fluxos", { titulo: new DOMParser().parseFromString(html, "text/html").title.trim() || f.name.replace(/\.html?$/i, ""), html }); },
    onSuccess: ({ id }) => { qc.invalidateQueries({ queryKey: CHAVE }); toast.success("Fluxo guardado."); abrir(id); }, onError: erro,
  });
  const tirar = useMutation({ mutationFn: (id: string) => api.del(`/api/fluxos/${id}`), onSuccess: () => { qc.invalidateQueries({ queryKey: CHAVE }); setApagar(null); toast.success("Fluxo apagado."); }, onError: erro });
  if (ver) return <Fluxo id={ver} voltar={() => abrir(null)} />;
  return (
    <div className="page py-6">
      <PageHeader title="Fluxos visuais" subtitle="Só a diretoria e os heads veem esta tela." actions={<Button loading={guardar.isPending} onClick={() => arquivo.current?.click()}>Adicionar fluxo</Button>} />
      <input ref={arquivo} type="file" accept=".html,text/html" className="hidden" aria-label="Arquivo HTML do fluxo" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) guardar.mutate(f); }} />
      <Tabela nome="Fluxos visuais" erro={q.error} tentar={() => q.refetch()} itens={q.data?.itens} chave={(l) => l.id} texto={(l) => l.titulo} placeholder="Buscar fluxo" aoAbrir={(l) => abrir(l.id)}
        vazio="Nenhum fluxo ainda. Adicione o arquivo HTML."
        colunas={[{ t: "Fluxo", v: (l) => l.titulo, ord: (l) => l.titulo }, { t: "Por", v: (l) => l.por_nome, a: "sm" }, { t: "Quando", v: (l) => dateTime(l.criado_em), ord: (l) => l.criado_em, a: "sm" }]}
        acoes={(l) => <Button size="sm" variant="ghost" onClick={() => setApagar(l)}>Apagar</Button>} />
      <Dialog open={!!apagar} onOpenChange={(o) => !o && setApagar(null)} title="Apagar este fluxo?" description={apagar?.titulo} footer={<Button loading={tirar.isPending} onClick={() => apagar && tirar.mutate(apagar.id)}>Apagar</Button>}>
        <p className="text-sm text-ink-muted">Ele sai do sistema e não dá para desfazer.</p>
      </Dialog>
    </div>
  );
}

function Fluxo({ id, voltar }: { id: string; voltar: () => void }) {
  const q = useQuery({ queryKey: [...CHAVE, id], queryFn: () => api.get<{ titulo: string; html: string }>(`/api/fluxos/${id}`) }), quadro = useRef<HTMLIFrameElement>(null);
  if (q.error) return <div className="page py-6"><LoadError error={q.error} retry={() => q.refetch()} /><Button variant="ghost" onClick={voltar}>Voltar</Button></div>;
  if (!q.data) return <Spinner />;
  return (
    <div className="flex h-[calc(100dvh-64px)] flex-col">
      <div className="flex items-center justify-between gap-3 px-4 py-2">
        <Button size="sm" variant="ghost" onClick={voltar}>Voltar</Button>
        <p className="truncate text-sm font-semibold">{q.data.titulo}</p>
        <Button size="sm" onClick={() => quadro.current?.requestFullscreen?.()}><Maximize2 className="h-4 w-4" /> Tela cheia</Button>
      </div>
      {/* sandbox vazio: o HTML guardado não roda script nem alcança a sessão de quem abre */}
      <iframe ref={quadro} title={q.data.titulo} srcDoc={q.data.html} sandbox="" allowFullScreen className="min-h-0 w-full flex-1 border-0 bg-white" />
    </div>
  );
}
