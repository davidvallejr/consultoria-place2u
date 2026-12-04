/** Pedir ajuda ao especialista (/escalar): o consultor escolhe o especialista, o contrato com problema, descreve e pega um horário livre do especialista. */
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { useMe } from "@/lib/session";
import { diaDe, hora, type Especialista } from "@/lib/agenda";
import type { Contrato } from "@/pages/ContratosPage";
import { cap, fullDate } from "@/lib/format";
import { Button, Field, Input, PageHeader, Select, Spinner } from "@/components/ui";
import { EscolherHorario } from "@/components/EscolherHorario";

export default function EscalarPage() {
  const me = useMe();
  const qc = useQueryClient();
  const equipe = useQuery({ queryKey: ["especialistas"], queryFn: () => api.get<{ items: Especialista[] }>("/api/especialistas") });
  const contratos = useQuery({ queryKey: ["contratos"], queryFn: () => api.get<{ items: Contrato[] }>("/api/contratos") });
  const especialistas = (equipe.data?.items ?? []).filter((e) => e.ativo && e.funcao === "especialista");
  const consultores = (equipe.data?.items ?? []).filter((e) => e.ativo && e.funcao !== "especialista");
  const [eid, setEid] = useState("");
  const [consultor, setConsultor] = useState("");
  const [contrato, setContrato] = useState("");
  const [duracao, setDuracao] = useState(30);
  const [assunto, setAssunto] = useState("");
  const [escolhido, setEscolhido] = useState<string | null>(null);
  const esp = eid || especialistas[0]?.id || "";
  const quem = me.data?.especialistaId ?? consultor ?? "";
  const meusContratos = (contratos.data?.items ?? []).filter((k) => k.status === "ativo" && (!quem || k.especialista_id === quem));
  const marcar = useMutation({
    mutationFn: () => api.post<{ id: string; aviso: string | null }>("/api/eventos", { especialista_id: esp, tipo: "escalacao", inicio: escolhido, duracao_min: duracao, contrato_id: contrato || undefined, participantes: quem ? [quem] : [], titulo: assunto.trim() ? `[Place2u] Escalação — ${assunto.trim()}` : undefined }),
    onSuccess: (r) => { toast.success(r.aviso ?? "Escalação marcada: entrou na sua agenda e na do especialista."); setEscolhido(null); setAssunto(""); qc.invalidateQueries({ queryKey: ["agenda"] }); qc.invalidateQueries({ queryKey: ["escolher-horario"] }); },
    onError: (e) => toast.error((e as Error).message),
  });
  if (!equipe.data || !contratos.data) return <div className="page py-6"><Spinner /></div>;
  return (
    <div className="page py-6">
      <PageHeader title="Pedir ajuda ao especialista" subtitle="Escolha o especialista, o contrato com problema e um horário livre dele. A escalação entra nas duas agendas." />
      {!especialistas.length ? <p className="card p-6 text-sm text-ink-muted">Nenhuma pessoa com função “especialista” na equipe. O gestor define isso em Equipe.</p> : (
        <div className="card space-y-5 p-6">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Field label="Especialista"><Select value={esp} onChange={(e) => { setEid(e.target.value); setEscolhido(null); }}>{especialistas.map((e) => <option key={e.id} value={e.id}>{e.nome}</option>)}</Select></Field>
            {!me.data?.especialistaId && <Field label="Consultor que pede"><Select value={consultor} onChange={(e) => { setConsultor(e.target.value); setContrato(""); }}><option value="">Escolha…</option>{consultores.map((e) => <option key={e.id} value={e.id}>{e.nome}</option>)}</Select></Field>}
            <Field label="Contrato (cliente)"><Select value={contrato} onChange={(e) => setContrato(e.target.value)}><option value="">Sem contrato</option>{meusContratos.map((k) => <option key={k.id} value={k.id}>{k.cliente_empresa || k.cliente_nome} · {k.tipo}</option>)}</Select></Field>
            <Field label="Duração"><Select value={duracao} onChange={(e) => { setDuracao(Number(e.target.value)); setEscolhido(null); }}>{[15, 30, 45, 60].map((d) => <option key={d} value={d}>{d} min</option>)}</Select></Field>
          </div>
          <Field label="Qual é o problema?" hint="Vai no título do compromisso."><Input value={assunto} onChange={(e) => setAssunto(e.target.value)} placeholder="Ex.: conta do Mercado Livre com reputação caindo" /></Field>
          <EscolherHorario base={`/api/slots?especialista=${esp}&tipo=escalacao&duracao=${duracao}`} escolhido={escolhido} onEscolher={setEscolhido} />
          {escolhido && (
            <div className="flex flex-wrap items-center gap-3 rounded-2xl bg-brand-50 px-4 py-3">
              <span className="text-sm"><b>{cap(fullDate(diaDe(escolhido)))}</b> às <b>{hora(escolhido)}</b> com {especialistas.find((e) => e.id === esp)?.nome}</span>
              <Button className="ml-auto" loading={marcar.isPending} disabled={!quem} onClick={() => marcar.mutate()}>Marcar escalação</Button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
