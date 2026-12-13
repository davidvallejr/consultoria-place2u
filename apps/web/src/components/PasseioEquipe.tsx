/** O passeio guiado da equipe, no Início: sozinho na primeira vez (a marca fica no login) ou por Primeiros passos (?passeio=1). */
import { useCallback, useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { usePrimeirosPassos } from "@/lib/primeiros-passos";
import { Passeio, PASSEIO_EQUIPE, useAbrirQuandoLivre } from "@/components/Passeio";

export function PasseioEquipe({ verComo }: { verComo: boolean }) {
  const [sp, setSp] = useSearchParams(), pedido = sp.get("passeio") === "1";
  const q = usePrimeirosPassos(!verComo), qc = useQueryClient();
  const [aberto, setAberto] = useState(false), [visto, setVisto] = useState(false);
  const marcar = useMutation({ mutationFn: () => api.put("/api/primeiros-passos", { id: "passeio", feito: true }), onSuccess: () => qc.invalidateQueries({ queryKey: ["primeiros-passos"] }) });
  useAbrirQuandoLivre(!verComo && !visto && !pedido && !!q.data && !q.data.feitos.includes("passeio"), () => setAberto(true));
  useEffect(() => { if (pedido) { const t = setTimeout(() => setAberto(true), 400); return () => clearTimeout(t); } }, [pedido]);
  const fim = useCallback(() => { setAberto(false); setVisto(true); marcar.mutate(); if (pedido) setSp((s) => { s.delete("passeio"); return s; }, { replace: true }); }, [pedido]); // eslint-disable-line react-hooks/exhaustive-deps
  return <Passeio paradas={PASSEIO_EQUIPE} aberto={aberto} onFim={fim} />;
}
