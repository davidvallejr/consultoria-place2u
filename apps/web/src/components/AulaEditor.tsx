/** Editor da aula: o mesmo no curso, na biblioteca e na tela de quem assiste. Salva sozinho, com histórico. */
import { useState } from "react";
import { Link } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Trash2 } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { Dialog, Field, Input, Spinner, Textarea } from "@/components/ui";
import { BlocosEditor, type Bloco } from "@/components/TarefaPagina";
import { BotaoHistorico } from "@/components/Historico";
import type { Treino } from "@/pages/TreinosPage";

/** Conteúdo da aula (o treino): título, objetivo, blocos (vídeo com capa e transcrição → passo a passo) e checklist. */
export default function AulaEditor({ treinoId, onClose, podeEditar }: { treinoId: string | null; onClose: () => void; podeEditar: boolean }) {
  const qc = useQueryClient();
  const [versao, setVersao] = useState(0); // voltou a uma versão anterior: os campos recomeçam
  const treinos = useQuery({ queryKey: ["treinos"], enabled: !!treinoId, queryFn: () => api.get<{ items: Treino[] }>("/api/treinos") });
  const t = treinos.data?.items.find((x) => x.id === treinoId);
  const salvar = useMutation({ mutationFn: (b: Partial<Treino>) => api.patch(`/api/treinos/${treinoId}`, b), onSuccess: () => { for (const k of ["treinos", "historico"]) void qc.invalidateQueries({ queryKey: [k] }); }, onError: (e) => toast.error((e as Error).message) });
  const subir = (f: File) => { const fd = new FormData(); fd.append("arquivo", f); return api.post<{ tipo: "imagem" | "video"; url: string }>(`/api/treinos/${treinoId}/arquivo`, fd); };
  return (
    <Dialog open={!!treinoId} onOpenChange={(v) => !v && onClose()} side size="lg" title={t?.titulo ?? "Aula"} description="Vídeo (envie o arquivo ou cole o link do player), capa, transcrição → passo a passo e checklist. A mesma aula fica na biblioteca de treinos.">
      {!t ? <Spinner /> : (
        <div className="space-y-4 text-sm">
          {podeEditar && <div className="flex flex-wrap items-center gap-2">
            {t.pode_gerir ? <label className="mr-auto flex min-h-10 items-center gap-2 font-semibold"><input type="checkbox" className="h-5 w-5 accent-brand-600" checked={!!t.chave} disabled={salvar.isPending} onChange={(e) => salvar.mutate({ chave: e.target.checked })} />Aula-chave <span className="font-normal text-ink-muted">aparece em destaque para quem vê o curso</span></label> : <span className="mr-auto">{t.chave && <b>Aula-chave</b>}</span>}
            <BotaoHistorico url={`/api/treinos/${t.id}/historico`} onMudou={() => void qc.invalidateQueries({ queryKey: ["treinos"] }).then(() => setVersao((x) => x + 1))} />
          </div>}
          <Field label="Título"><Input key={`t${versao}${t.titulo}`} defaultValue={t.titulo} disabled={!podeEditar} onBlur={(e) => { const v = e.target.value.trim(); if (v.length > 2 && v !== t.titulo) salvar.mutate({ titulo: v }); }} /></Field>
          <Field label="Objetivo da aula"><Textarea key={`d${versao}${t.descricao}`} defaultValue={t.descricao ?? ""} disabled={!podeEditar} onBlur={(e) => { if (e.target.value !== (t.descricao ?? "")) salvar.mutate({ descricao: e.target.value || null }); }} className="min-h-[56px]" /></Field>
          <section><p className="mb-2 text-xs font-semibold uppercase tracking-wide text-ink-soft">Conteúdo</p>
            <BlocosEditor chave={`${t.id}:${versao}:${versao ? treinos.dataUpdatedAt : 0}`} titulo={t.titulo} blocos={(t.blocos ?? []) as Bloco[]} subir={subir} onSalvar={(b) => salvar.mutate({ blocos: b })} onChecklist={(itens) => salvar.mutate({ passos: [...t.passos, ...itens].slice(0, 20) })} /></section>
          <section><p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-ink-soft">Checklist · {t.passos.length}</p>
            <ol className="space-y-1">{t.passos.map((p, i) => <li key={i} className="flex items-center gap-2"><span className="w-5 text-ink-soft">{i + 1}.</span><span className="flex-1">{p}</span>{podeEditar && <button type="button" aria-label="Remover" onClick={() => salvar.mutate({ passos: t.passos.filter((_, j) => j !== i) })} className="text-ink-soft hover:text-coral-600"><Trash2 className="h-3.5 w-3.5" /></button>}</li>)}</ol>
            {podeEditar && <Input placeholder="Novo item (Enter adiciona)" className="mt-2 h-9" onKeyDown={(e) => { const v = (e.target as HTMLInputElement).value.trim(); if (e.key === "Enter" && v) { salvar.mutate({ passos: [...t.passos, v].slice(0, 20) }); (e.target as HTMLInputElement).value = ""; } }} />}
          </section>
          <p className="text-xs text-ink-muted">Para classificar (público, canais, tipo, erros), edite na <Link to="/treinos" className="underline">Biblioteca de treinos</Link>.</p>
        </div>
      )}
    </Dialog>
  );
}

