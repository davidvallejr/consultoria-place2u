/** Configurações › WhatsApp e mensagens (diretoria): conectar o número por QR Code e ligar o módulo Mensagens para todos. */
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { Badge, Button, Card, Field, Input, LoadError, PageHeader, SectionTitle, Spinner, Switch } from "@/components/ui";

interface Status { status: "conectando" | "qr" | "conectado" | "desconectado"; qr: string | null; numero: string | null; erro: string | null; modulo: { ativo: boolean; envio_real: boolean; automacoes: number } }
const TXT = { conectando: "Conectando…", qr: "Esperando a leitura do código", conectado: "Conectado", desconectado: "Desconectado" };

export default function WhatsAppPage() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["whatsapp"], queryFn: () => api.get<Status>("/api/whatsapp"), refetchInterval: (x) => (x.state.data?.status === "conectado" ? 30_000 : 2_000) });
  const inval = () => qc.invalidateQueries({ queryKey: ["whatsapp"] }), erro = (e: unknown) => toast.error((e as Error).message);
  const conectar = useMutation({ mutationFn: () => api.post("/api/whatsapp/conectar"), onSettled: inval, onError: erro });
  const desconectar = useMutation({ mutationFn: () => api.post("/api/whatsapp/desconectar"), onSuccess: () => { toast.success("Número desconectado."); void inval(); }, onError: erro });
  const [fone, setFone] = useState("");
  const teste = useMutation({ mutationFn: () => api.post("/api/whatsapp/teste", { telefone: fone }), onSuccess: () => toast.success("Mensagem de teste enviada."), onError: erro });
  const modulo = useMutation({
    mutationFn: (ativo: boolean) => api.put("/api/whatsapp/modulo", { ativo }),
    onSuccess: (_r, ativo) => { toast.success(ativo ? "Mensagens ligado para a equipe." : "Mensagens desligado para todos."); void inval(); void qc.invalidateQueries({ queryKey: ["me"] }); }, onError: erro,
  });
  const s = q.data;
  const mudar = (ativo: boolean) => {
    if (ativo && s?.modulo.envio_real && !confirm(`Ligar o módulo Mensagens para todos?\n\nO envio real está ligado: ${s.modulo.automacoes} automações e os lembretes de cobrança passam a sair para clientes e equipe. O que ficou atrasado não será enviado.`)) return;
    modulo.mutate(ativo);
  };
  return (
    <div className="page max-w-3xl space-y-4 py-6">
      <PageHeader title="WhatsApp e mensagens" />
      {q.error && !s ? <LoadError error={q.error} retry={() => q.refetch()} /> : !s ? <Spinner /> : (
        <>
          <Card className="space-y-4 p-4 sm:p-6">
            <SectionTitle title="Número da empresa" action={<Badge tone={s.status === "conectado" ? "bg-emerald-950/50 text-emerald-300 ring-emerald-900" : s.status === "qr" ? "bg-amber-950/50 text-amber-300 ring-amber-900" : undefined}>{TXT[s.status]}</Badge>} />
            {s.erro && s.status !== "conectado" && <p role="alert" className="text-sm text-coral-700">{s.erro}</p>}
            {s.status === "desconectado" && <>
              <ol className="list-decimal space-y-1 pl-5 text-sm text-ink-muted"><li>Clique em Conectar número.</li><li>No celular da empresa, abra o WhatsApp e toque em Aparelhos conectados.</li><li>Toque em Conectar aparelho e leia o código.</li></ol>
              <Button loading={conectar.isPending} onClick={() => conectar.mutate()}>Conectar número</Button>
            </>}
            {s.status === "conectando" && <p className="flex items-center gap-2 text-sm text-ink-muted"><Spinner className="h-4 w-4" />Abrindo a conexão. Leva alguns segundos.</p>}
            {s.qr && <div className="flex flex-col items-center gap-2 rounded-2xl bg-canvas p-4"><img src={s.qr} alt="Código para ler no WhatsApp" className="h-72 w-72 rounded-xl bg-white p-2" /><p className="text-center text-sm text-ink-muted">Leia com o celular da empresa. O código troca sozinho; depois de ler, espere aparecer Conectado.</p></div>}
            {s.status === "conectado" && <>
              <p className="text-sm">Número +{s.numero}</p>
              <div className="flex flex-wrap items-end gap-2">
                <Field label="Mandar mensagem de teste para"><Input value={fone} onChange={(e) => setFone(e.target.value)} inputMode="tel" placeholder="13 99999-9999" className="w-56" /></Field>
                <Button variant="outline" loading={teste.isPending} disabled={!fone.trim()} onClick={() => teste.mutate()}>Enviar teste</Button>
              </div>
            </>}
            {s.status !== "desconectado" && <Button variant="ghost" loading={desconectar.isPending} onClick={() => { if (s.status !== "conectado" || confirm("Desconectar o número? Códigos de acesso e mensagens param até conectar de novo.")) desconectar.mutate(); }}>{s.status === "conectado" ? "Desconectar" : "Cancelar"}</Button>}
          </Card>
          <Card className="space-y-3 p-4 sm:p-6">
            <Switch checked={s.modulo.ativo} disabled={modulo.isPending} onChange={mudar} label="Módulo Mensagens" description="Fila de atendimento, conversas, conversa da equipe e automações. Vale para todos, inclusive a diretoria." />
            <p className="text-sm text-ink-muted">{s.modulo.ativo
              ? <>Ligado. {s.modulo.envio_real ? `${s.modulo.automacoes} automações enviam de verdade quando o número está conectado.` : "As automações estão em simulação: ninguém recebe nada."}</>
              : "Desligado. Ninguém vê essas telas e nada sai sozinho pelo WhatsApp, nem lembrete de cobrança. Com o número conectado, continuam saindo só o código de acesso e o que alguém envia na hora, como link de pagamento e contrato."}</p>
          </Card>
        </>
      )}
    </div>
  );
}
