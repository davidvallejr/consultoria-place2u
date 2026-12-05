/** Conexão do número do WhatsApp (gestor): QR Code como no WhatsApp Web, status, desconectar, mensagem de teste. */
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { Badge, Button, Field, Input, PageHeader, Spinner } from "@/components/ui";

interface Status { status: "conectando" | "qr" | "conectado" | "desconectado"; qr: string | null; numero: string | null; erro: string | null }
const TXT = { conectando: "Conectando…", qr: "Aguardando leitura do QR", conectado: "Conectado", desconectado: "Desconectado" };

export default function WhatsAppPage() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["whatsapp"], queryFn: () => api.get<Status>("/api/whatsapp"), refetchInterval: (x) => (x.state.data?.status === "conectado" ? 30_000 : 2_000) });
  const inval = () => qc.invalidateQueries({ queryKey: ["whatsapp"] });
  const conectar = useMutation({ mutationFn: () => api.post("/api/whatsapp/conectar"), onSuccess: inval, onError: (e) => toast.error((e as Error).message) });
  const desconectar = useMutation({ mutationFn: () => api.post("/api/whatsapp/desconectar"), onSuccess: () => { toast.success("Número desconectado."); inval(); }, onError: (e) => toast.error((e as Error).message) });
  const [fone, setFone] = useState("");
  const teste = useMutation({ mutationFn: () => api.post("/api/whatsapp/teste", { telefone: fone }), onSuccess: () => toast.success("Mensagem de teste enviada."), onError: (e) => toast.error((e as Error).message) });
  const s = q.data;
  return (
    <div className="page py-6">
      <PageHeader title="WhatsApp" subtitle="O número da Place2u que manda os lembretes. Pareado como o WhatsApp Web: Aparelhos conectados → Conectar aparelho → ler o código." />
      {!s ? <Spinner /> : (
        <div className="card space-y-5 p-6">
          <div className="flex flex-wrap items-center gap-3">
            <Badge tone={s.status === "conectado" ? "bg-emerald-950/50 text-emerald-300 ring-emerald-900" : s.status === "qr" ? "bg-amber-950/50 text-amber-300 ring-amber-900" : undefined}>{TXT[s.status]}</Badge>
            {s.numero && <span className="text-sm">+{s.numero}</span>}
            {s.erro && <span className="text-sm text-coral-700">{s.erro}</span>}
            {(s.status === "conectando" || s.status === "qr") && <Spinner className="h-4 w-4" />}
            <div className="ml-auto flex gap-2">
              {s.status === "desconectado" && <Button loading={conectar.isPending} onClick={() => conectar.mutate()}>Conectar número</Button>}
              {s.status !== "desconectado" && <Button variant="outline" loading={desconectar.isPending} onClick={() => { if (confirm("Desconectar o número? Os lembretes por WhatsApp param até parear de novo.")) desconectar.mutate(); }}>Desconectar</Button>}
            </div>
          </div>
          {s.qr && <div className="flex flex-col items-center gap-2 rounded-2xl bg-canvas p-4"><img src={s.qr} alt="QR Code do WhatsApp" className="h-72 w-72 rounded-xl bg-surface p-2" /><p className="text-xs text-ink-muted">No celular: WhatsApp → Aparelhos conectados → Conectar aparelho → aponte para o código.</p></div>}
          {s.status === "conectado" && (
            <div className="flex flex-wrap items-end gap-2">
              <Field label="Mandar mensagem de teste para"><Input value={fone} onChange={(e) => setFone(e.target.value)} placeholder="13 99999-9999" className="w-56" /></Field>
              <Button variant="outline" loading={teste.isPending} disabled={!fone.trim()} onClick={() => teste.mutate()}>Enviar teste</Button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
