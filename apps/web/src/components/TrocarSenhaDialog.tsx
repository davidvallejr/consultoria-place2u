/** Trocar a própria senha (quem recebeu senha provisória troca no primeiro acesso). Desconecta as outras sessões. */
import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { Button, Dialog, Field, Input } from "@/components/ui";

export function TrocarSenhaDialog({ aberto, onClose }: { aberto: boolean; onClose: () => void }) {
  const [atual, setAtual] = useState(""), [nova, setNova] = useState(""), [conf, setConf] = useState("");
  const ok = atual && nova.length >= 8 && nova === conf;
  const m = useMutation({ mutationFn: () => api.post("/api/auth/password", { atual, nova }), onSuccess: () => { toast.success("Senha trocada."); setAtual(""); setNova(""); setConf(""); onClose(); }, onError: (e) => toast.error((e as Error).message) });
  return (
    <Dialog open={aberto} onOpenChange={(v) => !v && onClose()} size="sm" title="Trocar senha" description="Recebeu uma senha provisória? Troque por uma só sua."
      footer={<><Button variant="ghost" onClick={onClose}>Cancelar</Button><Button disabled={!ok} loading={m.isPending} onClick={() => m.mutate()}>Trocar</Button></>}>
      <div className="space-y-3">
        <Field label="Senha atual"><Input type="password" autoComplete="current-password" value={atual} onChange={(e) => setAtual(e.target.value)} /></Field>
        <Field label="Nova senha" hint="Pelo menos 8 caracteres."><Input type="password" autoComplete="new-password" value={nova} onChange={(e) => setNova(e.target.value)} /></Field>
        <Field label="Repita a nova senha" error={conf && conf !== nova ? "As senhas não conferem." : null}><Input type="password" autoComplete="new-password" value={conf} onChange={(e) => setConf(e.target.value)} /></Field>
      </div>
    </Dialog>
  );
}
