/** Configurações › Permissões: o que cada tipo de usuário vê, tela por tela. Salva por tipo; vale na hora para todos dele. */
import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Lock } from "lucide-react";
import { tiposUsuario as TU } from "@place2u/domain";
import { api } from "@/lib/api";
import { Button, Card, SectionTitle } from "@/components/ui";
import { telaNoAlcance } from "@/components/panel/menu";
import { cn } from "@/lib/cn";

export type TelasDosTipos = Record<string, { atual: TU.MapaTelas; padrao: TU.MapaTelas }>;
const EDITAVEIS = TU.TIPOS_USUARIO.filter((t) => t.id !== "diretoria");
const GRUPOS = [...new Set(TU.TELAS.map((t) => t.grupo))];

export function TelasPorTipo({ telas, pessoas }: { telas: TelasDosTipos; pessoas: Partial<Record<TU.TipoUsuario, number>> }) {
  const qc = useQueryClient();
  const [tipoId, setTipoId] = useState<TU.TipoUsuario>("consultor");
  const [rascunhos, setRascunhos] = useState<Partial<Record<TU.TipoUsuario, TU.MapaTelas>>>({});
  const tipo = EDITAVEIS.find((t) => t.id === tipoId)!;
  const { atual, padrao } = telas[tipoId]!;
  const mapa = { ...atual, ...rascunhos[tipoId] };
  const mudou = TU.TELAS.some((t) => mapa[t.id] !== atual[t.id]);
  const noPadrao = TU.TELAS.every((t) => mapa[t.id] === padrao[t.id]);
  const salvar = useMutation({
    mutationFn: (b: { id: TU.TipoUsuario; telas: TU.MapaTelas }) => api.put(`/api/permissoes/telas/${b.id}`, { telas: b.telas }),
    onSuccess: async (_r, b) => {
      await qc.invalidateQueries({ queryKey: ["permissoes"] });
      setRascunhos((r) => ({ ...r, [b.id]: undefined }));
      toast.success(`Salvo. Vale para ${TU.tipoTxt(b.id)} assim que a pessoa recarregar a tela.`);
    },
    onError: (e) => toast.error((e as Error).message),
  });
  const por = (id: string, n: TU.NivelTela) => setRascunhos((r) => ({ ...r, [tipoId]: { ...r[tipoId], [id]: n } }));
  return (
    <Card className="mb-6 p-5">
      <SectionTitle title="O que cada tipo de usuário vê" subtitle="Escolha o tipo e defina tela por tela. Início e Sua agenda aparecem sempre; a diretoria vê tudo." />
      <div className="mb-4 flex flex-wrap gap-2" role="group" aria-label="Tipo de usuário">
        {EDITAVEIS.map((t) => (
          <button key={t.id} type="button" aria-pressed={t.id === tipoId} onClick={() => setTipoId(t.id)} className={cn("rounded-full border border-line px-3.5 py-1.5 text-sm font-semibold text-ink-muted hover:text-ink", t.id === tipoId && "border-ink bg-ink text-canvas hover:text-canvas")}>{t.label} <span className="font-normal opacity-70">{pessoas[t.id] ?? 0}</span></button>
        ))}
      </div>
      <p className="mb-3 text-sm text-ink-muted">{tipo.foco}</p>
      <div className="grid gap-x-10 gap-y-5 lg:grid-cols-2">
        {GRUPOS.map((g) => (
          <section key={g}>
            <h3 className="mb-1 text-sm font-semibold">{g}</h3>
            <ul className="divide-y divide-line">
              {TU.TELAS.filter((t) => t.grupo === g).map((t) => {
                const exclusiva = !!t.so && !t.so.includes(tipo.id) && padrao[t.id] === "nao";
                const alcanca = !exclusiva && telaNoAlcance(tipo, t.id);
                const n = mapa[t.id]!;
                const opcoes: [TU.NivelTela, string][] = t.soVer ? [["nao", "Não vê"], ["editar", "Vê"]] : [["nao", "Não vê"], ["ver", "Só vê"], ["editar", "Altera"]];
                return (
                  <li key={t.id} className="flex min-h-12 flex-wrap items-center justify-between gap-2 py-1.5">
                    <span className={cn("text-sm", !alcanca && "text-ink-soft")}>{t.label}</span>
                    {!alcanca ? <span className="flex items-center gap-1 text-xs text-ink-soft"><Lock className="h-3 w-3" />{exclusiva ? `só ${t.so!.map(TU.tipoTxt).join(", ")}` : "fora do perfil de acesso"}</span> : (
                      <span className="flex rounded-full bg-canvas p-0.5" role="group" aria-label={t.label}>
                        {opcoes.map(([v, txt]) => <button key={v} type="button" aria-pressed={n === v} onClick={() => por(t.id, v)} className={cn("rounded-full px-3 py-1 text-xs font-semibold text-ink-muted", n === v && (v === "nao" ? "bg-surface text-ink shadow-card" : "bg-brand-600 text-white"))}>{txt}</button>)}
                      </span>
                    )}
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
      </div>
      <div className="mt-5 flex flex-wrap items-center justify-end gap-2 border-t border-line pt-4">
        {!noPadrao && <Button variant="ghost" onClick={() => setRascunhos((r) => ({ ...r, [tipoId]: { ...padrao } }))}>Voltar ao padrão</Button>}
        <Button disabled={!mudou} loading={salvar.isPending} onClick={() => salvar.mutate({ id: tipoId, telas: mapa })}>Salvar {tipo.label}</Button>
      </div>
    </Card>
  );
}
