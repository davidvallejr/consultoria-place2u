/** Marketing (/gravar): escolhe o especialista e um horário livre do tipo gravação (janelas de gravação, sem cota), dá o título do conteúdo e marca. */
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { diaDe, hora, type Especialista } from "@/lib/agenda";
import { cap, fullDate } from "@/lib/format";
import { Button, Field, Input, PageHeader, Select, Spinner } from "@/components/ui";
import { EscolherHorario } from "@/components/EscolherHorario";

export default function GravarPage() {
  const qc = useQueryClient();
  const esp = useQuery({ queryKey: ["especialistas"], queryFn: () => api.get<{ items: Especialista[] }>("/api/especialistas") });
  const ativos = (esp.data?.items ?? []).filter((e) => e.ativo);
  const [eid, setEid] = useState("");
  const [duracao, setDuracao] = useState(60);
  const [titulo, setTitulo] = useState("");
  const [escolhido, setEscolhido] = useState<string | null>(null);
  const id = eid || ativos[0]?.id || "";
  const marcar = useMutation({
    mutationFn: () => api.post<{ id: string; aviso: string | null }>("/api/eventos", { especialista_id: id, tipo: "gravacao", inicio: escolhido, duracao_min: duracao, titulo: `Gravação · ${titulo.trim()}` }),
    onSuccess: (r) => { toast.success(r.aviso ?? "Gravação marcada. O especialista recebe o convite."); setEscolhido(null); setTitulo(""); qc.invalidateQueries({ queryKey: ["agenda"] }); qc.invalidateQueries({ queryKey: ["escolher-horario"] }); },
    onError: (e) => toast.error((e as Error).message),
  });
  return (
    <div className="page py-6">
      <PageHeader title="Marcar gravação" subtitle="Só aparecem horários em janelas de gravação do especialista, sem cair em cima de reunião de cliente." />
      {!esp.data ? <Spinner /> : (
        <div className="card space-y-5 p-6">
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="Especialista"><Select value={id} onChange={(e) => { setEid(e.target.value); setEscolhido(null); }}>{ativos.map((e) => <option key={e.id} value={e.id}>{e.nome}</option>)}</Select></Field>
            <Field label="Duração"><Select value={duracao} onChange={(e) => { setDuracao(Number(e.target.value)); setEscolhido(null); }}>{[30, 60, 90, 120, 180, 240, 300, 360, 480].map((d) => <option key={d} value={d}>{d < 60 ? `${d} min` : d % 60 ? `${Math.floor(d / 60)}h${d % 60}` : d === 480 ? "8 h (dia todo)" : `${d / 60} h`}</option>)}</Select></Field>
            <Field label="Título do conteúdo"><Input value={titulo} onChange={(e) => setTitulo(e.target.value)} placeholder='Reels "3 erros no Mercado Livre"' /></Field>
          </div>
          {id && <EscolherHorario base={`/api/slots?especialista=${id}&tipo=gravacao&duracao=${duracao}`} escolhido={escolhido} onEscolher={setEscolhido} />}
          {escolhido && (
            <div className="flex flex-wrap items-center gap-3 rounded-2xl bg-brand-50 px-4 py-3">
              <span className="text-sm"><b>{cap(fullDate(diaDe(escolhido)))}</b> às <b>{hora(escolhido)}</b> · {ativos.find((e) => e.id === id)?.nome}</span>
              <Button className="ml-auto" loading={marcar.isPending} disabled={!titulo.trim()} onClick={() => marcar.mutate()}>Marcar gravação</Button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
