/** Início de quem grava: os pedidos de gravação do Marketing esperando resposta. Aceitar coloca na agenda (e no Google) e registra o aceite; recusar pede o motivo. */
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Clapperboard } from "lucide-react";
import { marketing as M } from "@place2u/domain";
import { api } from "@/lib/api";
import { hora } from "@/lib/agenda";
import { cap, dayMonth, weekday } from "@/lib/format";
import { Button, Dialog, Field, Textarea } from "@/components/ui";

interface Pedido { id: string; titulo: string; inicio: string; fim: string; canal: string | null; quantidade: number | null; pauta: string | null; pedido_por: string | null }

export function PedidosGravacao() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["pedidos-gravacao"], queryFn: () => api.get<{ items: Pedido[] }>("/api/eventos/pedidos/gravacao"), refetchInterval: 120_000 });
  const [aceitar, setAceitar] = useState<Pedido | null>(null), [recusar, setRecusar] = useState<Pedido | null>(null), [motivo, setMotivo] = useState("");
  const responder = useMutation({
    mutationFn: ({ p, sim }: { p: Pedido; sim: boolean }) => api.post<{ aviso: string | null }>(`/api/eventos/${p.id}/gravacao-resposta`, { aceitar: sim, ...(sim ? {} : { motivo }) }),
    onSuccess: (r, v) => { toast.success(r.aviso ?? (v.sim ? "Aceita. Já está na sua agenda." : "Recusada. O Marketing foi avisado.")); setAceitar(null); setRecusar(null); setMotivo(""); for (const k of ["pedidos-gravacao", "agenda", "hoje"]) void qc.invalidateQueries({ queryKey: [k] }); },
    onError: (e) => toast.error((e as Error).message),
  });
  const itens = q.data?.items ?? [];
  if (!itens.length) return null;
  const quando = (p: Pedido) => `${cap(weekday(p.inicio.slice(0, 10)))}, ${dayMonth(p.inicio.slice(0, 10))}, das ${hora(p.inicio)} às ${hora(p.fim)}`;
  const dur = (p: Pedido) => Math.round((Date.parse(p.fim) - Date.parse(p.inicio)) / 60_000);
  return (
    <section className="mt-6 rounded-3xl border border-amber-500/40 bg-amber-500/10 p-4 sm:p-5">
      <h2 className="flex items-center gap-2 font-semibold"><Clapperboard className="h-4 w-4" />{itens.length === 1 ? "Pedido de gravação" : `${itens.length} pedidos de gravação`}</h2>
      <p className="mb-3 text-sm text-ink-muted">Só entram na sua agenda quando você aceitar.</p>
      <ul className="space-y-3">{itens.map((p) => (
        <li key={p.id} className="rounded-2xl bg-surface p-3 shadow-card">
          <p className="font-semibold">{quando(p)}</p>
          <p className="text-sm text-ink-muted">{p.titulo}{p.canal ? ` · ${p.quantidade} para ${M.canalTxt(p.canal)}` : ""}{p.pedido_por ? ` · pedido por ${p.pedido_por.split(" ")[0]}` : ""}</p>
          {p.pauta && <p className="mt-1 whitespace-pre-line text-sm">{p.pauta}</p>}
          <div className="mt-3 flex flex-wrap gap-2"><Button size="sm" onClick={() => setAceitar(p)}>Aceitar</Button><Button size="sm" variant="outline" onClick={() => setRecusar(p)}>Recusar</Button></div>
        </li>
      ))}</ul>
      <Dialog open={!!aceitar} onOpenChange={(o) => !o && setAceitar(null)} title="Aceitar a gravação"
        footer={<><Button variant="outline" onClick={() => setAceitar(null)}>Voltar</Button><Button loading={responder.isPending} onClick={() => aceitar && responder.mutate({ p: aceitar, sim: true })}>Aceito</Button></>}>
        {aceitar && <div className="space-y-3 text-sm">
          <p className="font-semibold">{quando(aceitar)}</p>
          <p className="rounded-2xl border border-line bg-canvas p-3 leading-relaxed">{aceitar.canal
            ? M.termoGravacao({ nome: "você", quando: quando(aceitar), canal: aceitar.canal as M.CanalGravacao, quantidade: aceitar.quantidade ?? 1, duracao: dur(aceitar) }).replace("Eu, você, aceito", "Eu aceito")
            : `Eu aceito por livre escolha participar da gravação "${aceitar.titulo}" da Place2u em ${quando(aceitar)}, e autorizo o uso da minha imagem e da minha voz nesses conteúdos nos canais da Place2u.`}</p>
          <p className="text-ink-muted">Ao aceitar, este texto fica registrado com o seu nome, data, hora e o aparelho de onde você aceitou, e o compromisso entra na sua agenda.</p>
        </div>}
      </Dialog>
      <Dialog open={!!recusar} onOpenChange={(o) => !o && setRecusar(null)} title="Recusar a gravação" description={recusar ? quando(recusar) : ""}
        footer={<><Button variant="outline" onClick={() => setRecusar(null)}>Voltar</Button><Button variant="danger" loading={responder.isPending} disabled={!motivo.trim()} onClick={() => recusar && responder.mutate({ p: recusar, sim: false })}>Recusar</Button></>}>
        <Field label="Motivo" hint="O Marketing vê o motivo para remarcar."><Textarea autoFocus rows={3} value={motivo} maxLength={500} onChange={(e) => setMotivo(e.target.value)} placeholder="Tenho reunião com cliente nesse horário; posso na quinta de manhã" /></Field>
      </Dialog>
    </section>
  );
}
