/** Trocar a própria senha (quem recebeu senha provisória troca no primeiro acesso). Desconecta as outras sessões. */
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { Button, Dialog, Field, Input } from "@/components/ui";

export function TrocarSenhaDialog({ aberto, onClose }: { aberto: boolean; onClose: () => void }) {
  const [atual, setAtual] = useState(""), [nova, setNova] = useState(""), [conf, setConf] = useState("");
  // quem entrou só pelo código no WhatsApp ainda não tem senha: cria a primeira
  const eu = useQuery({ queryKey: ["tem-senha"], enabled: aberto, queryFn: () => api.get<{ temSenha: boolean; papel: string }>("/api/auth/me") });
  const qc = useQueryClient(), primeira = eu.data?.temSenha === false;
  const ok = (primeira || atual) && nova.length >= 8 && nova === conf;
  // Minhas finanças: marcar para usar esta mesma senha no login das finanças
  const fin = useQuery({ queryKey: ["financas-status"], enabled: aberto && !!eu.data && eu.data.papel !== "cliente", queryFn: () => api.get<{ ligado: boolean; pode: boolean }>("/api/financas/status"), retry: false });
  const [mesmaFin, setMesmaFin] = useState(false);
  const m = useMutation({ mutationFn: async () => { await api.post("/api/auth/password", { atual, nova }); if (mesmaFin) await api.post("/api/financas/acesso", { modo: "mesma" }); }, onSuccess: () => { if (mesmaFin) toast.success("Minhas finanças: login com esta mesma senha."); setMesmaFin(false); toast.success(primeira ? "Senha criada." : "Senha trocada."); void qc.invalidateQueries({ queryKey: ["tem-senha"] }); setAtual(""); setNova(""); setConf(""); onClose(); }, onError: (e) => toast.error((e as Error).message) });
  return (
    <Dialog open={aberto} onOpenChange={(v) => !v && onClose()} size="sm" title={primeira ? "Criar senha" : "Trocar senha"} description={primeira ? "Com ela você entra sem esperar o código no WhatsApp." : "Recebeu uma senha provisória? Troque por uma só sua."}
      footer={<><Button variant="ghost" onClick={onClose}>Cancelar</Button><Button disabled={!ok} loading={m.isPending} onClick={() => m.mutate()}>{primeira ? "Criar" : "Trocar"}</Button></>}>
      <div className="space-y-3">
        {!primeira && <Field label="Senha atual"><Input type="password" autoComplete="current-password" value={atual} onChange={(e) => setAtual(e.target.value)} /></Field>}
        <Field label="Nova senha" hint="Pelo menos 8 caracteres."><Input type="password" autoComplete="new-password" value={nova} onChange={(e) => setNova(e.target.value)} /></Field>
        <Field label="Repita a nova senha" error={conf && conf !== nova ? "As senhas não conferem." : null}><Input type="password" autoComplete="new-password" value={conf} onChange={(e) => setConf(e.target.value)} /></Field>
        {fin.data?.ligado && fin.data.pode && <label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1" checked={mesmaFin} onChange={(e) => setMesmaFin(e.target.checked)} data-mesma-financas /><span>Usar esta mesma senha para entrar nas <b>Minhas finanças</b> (login em /financas). Para criar uma senha separada, vá em Minhas finanças.</span></label>}
      </div>
    </Dialog>
  );
}
