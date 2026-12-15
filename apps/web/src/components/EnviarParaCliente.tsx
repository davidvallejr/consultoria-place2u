/**
 * "Enviar para o cliente": o mesmo botão em todas as telas. Mostra se o cliente já soube e abre a janela com a mensagem
 * pronta, o destino (só grupos ligados ao cliente ou o WhatsApp do cadastro dele), enviar agora ou agendar, e o histórico.
 */
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Send } from "lucide-react";
import { comunicacao as C, relatorio as RS } from "@place2u/domain";
import { api } from "@/lib/api";
import { dateTime } from "@/lib/format";
import { cn } from "@/lib/cn";
import { Badge, Button, Dialog, Field, Input, LoadError, Select, Spinner, Textarea } from "@/components/ui";

type Situacao = { status: C.Status; rotulo: string; mudou?: boolean };
export interface Envio { id: string; tipo?: C.Tipo; status: Exclude<C.Status, "nao_comunicado">; destino_nome: string | null; texto: string; agendado_para: string; enviado_em: string | null; entregue_em: string | null; lido_em: string | null; erro: string | null; criado_por_nome: string | null; criado_em: string }
interface Previa {
  titulo: string; cliente: { id: string; nome: string }; falta: string | null; automatico: string | null; destinos: { id: string; nome: string; grupo: boolean }[];
  textos: { grupo: string; direto: string }; situacao: Situacao; envios: Envio[]; pode_vincular: boolean;
}
const TOM: Record<C.Status, string | undefined> = {
  nao_comunicado: undefined, cancelado: undefined, dispensado: undefined, na_fila: "bg-amber-950/50 text-amber-300 ring-amber-900", enviando: "bg-amber-950/50 text-amber-300 ring-amber-900",
  enviado: "bg-emerald-950/50 text-emerald-300 ring-emerald-900", falhou: "bg-coral-950 text-coral-700 ring-coral-900",
};
export const SituacaoEnvio = ({ s }: { s: Situacao }) => <Badge tone={TOM[s.status]}>{s.rotulo}</Badge>;
/** uma linha por envio: o que houve, para onde e quem pediu */
export function LinhaEnvio({ e }: { e: Envio }) {
  const s = C.situacao([{ ...e, versao: "" }], ""), em = e.status === "na_fila" ? `sai em ${dateTime(e.agendado_para)}` : dateTime(e.enviado_em ?? e.criado_em);
  return <><SituacaoEnvio s={e.status === "cancelado" ? { status: "cancelado", rotulo: "Cancelado" } : s} /> <span>{em}{e.destino_nome ? `, ${e.destino_nome}` : ""}{e.criado_por_nome ? `, por ${e.criado_por_nome.split(" ")[0]}` : ""}</span>{e.erro && <span className="block text-ink-muted">{e.erro}</span>}</>;
}

const atualizar = (qc: ReturnType<typeof useQueryClient>) => { for (const k of ["comunicacao", "relatorios", "central"]) void qc.invalidateQueries({ queryKey: [k] }); };

/** Status de uma lista de itens do mesmo tipo, numa consulta só. */
export function useSituacoes(tipo: C.Tipo, refs: string[]) {
  const ids = [...new Set(refs)].slice(0, 100);
  return useQuery({ queryKey: ["comunicacao", "situacoes", tipo, ids.join()], enabled: ids.length > 0, queryFn: () => api.get<Record<string, Situacao>>(`/api/comunicacoes/situacoes?tipo=${tipo}&refs=${ids.join()}`) }).data;
}

export function EnviarParaCliente({ tipo, refId, situacao, antes, pequeno, desligado }: {
  tipo: C.Tipo; refId: string; situacao?: Situacao;
  /** salva o que está sendo editado na tela antes de montar a mensagem */ antes?: () => Promise<unknown>; pequeno?: boolean; desligado?: boolean;
}) {
  const [aberto, setAberto] = useState(false), [abrindo, setAbrindo] = useState(false);
  const abrir = async () => { setAbrindo(true); try { await antes?.(); setAberto(true); } catch (e) { toast.error((e as Error).message); } finally { setAbrindo(false); } };
  return <>
    <span className="inline-flex flex-wrap items-center gap-2">
      <Button size="sm" variant={situacao?.status === "enviado" || pequeno ? "outline" : "primary"} className={cn(pequeno && "h-8 px-3 text-xs")} loading={abrindo} disabled={desligado} aria-label="Enviar para o cliente" onClick={() => void abrir()}><Send className="h-3.5 w-3.5" />{pequeno ? <span>Enviar<span className="hidden sm:inline"> para o cliente</span></span> : "Enviar para o cliente"}</Button>
      {situacao && <SituacaoEnvio s={situacao} />}
    </span>
    {aberto && <Janela tipo={tipo} refId={refId} fechar={() => setAberto(false)} />}
  </>;
}

function Janela({ tipo, refId, fechar }: { tipo: C.Tipo; refId: string; fechar: () => void }) {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["comunicacao", "previa", tipo, refId], queryFn: () => api.get<Previa>(`/api/comunicacoes/previa?tipo=${tipo}&ref=${refId}`), staleTime: 0, gcTime: 0, refetchOnWindowFocus: false });
  const d = q.data;
  const [destino, setDestino] = useState(""), [texto, setTexto] = useState<string | null>(null), [agendar, setAgendar] = useState(false), [em, setEm] = useState(""), [deNovo, setDeNovo] = useState(false);
  // um grupo só: já vem escolhido. Dois ou mais: a pessoa escolhe, para não ir ao grupo errado
  useEffect(() => { if (d && !destino) { const gs = d.destinos.filter((x) => x.grupo); if (gs.length === 1) setDestino(gs[0]!.id); else if (!gs.length && d.destinos[0]) setDestino(d.destinos[0].id); } }, [d, destino]);
  const padrao = d ? (destino === "direto" ? d.textos.direto : d.textos.grupo) : "", msg = texto ?? padrao;
  const erro = (e: unknown) => { toast.error((e as Error).message); atualizar(qc); };
  const enviar = useMutation({
    mutationFn: () => api.post<{ status: C.Status; erro: string | null; agendado_para: string | null }>("/api/comunicacoes", { tipo, ref: refId, destino, texto: msg, agendado_para: agendar ? new Date(`${em}:00-03:00`).toISOString() : null, reenviar: deNovo || undefined }),
    onSuccess: (r) => {
      atualizar(qc);
      if (r.status === "enviado") { toast.success("Enviado para o cliente."); fechar(); }
      else if (r.status === "na_fila") { toast.success(`Agendado para ${dateTime(r.agendado_para)}.`); fechar(); }
      else toast.error(r.erro ?? "Não foi enviado.");
    }, onError: erro,
  });
  const cancelar = useMutation({ mutationFn: (id: string) => api.post(`/api/comunicacoes/${id}/cancelar`), onSuccess: () => { toast.success("Envio cancelado."); atualizar(qc); }, onError: erro });
  const dispensar = useMutation({ mutationFn: () => api.post("/api/comunicacoes/dispensar", { tipo, ref: refId }), onSuccess: () => { toast.success("Saiu da lista do que falta comunicar."); atualizar(qc); fechar(); }, onError: erro });
  const naFila = d?.envios.find((e) => e.status === "na_fila"), st = d?.situacao.status, jaFoi = st === "enviado";
  const completar = tipo === "relatorio" && RS.pendenteDeRevisao(msg);
  const pode = !!d && !d.falta && !completar && !!destino && msg.trim().length >= 5 && !naFila && st !== "enviando" && (!agendar || !!em) && (!jaFoi || deNovo);
  return (
    <Dialog open onOpenChange={(v) => !v && fechar()} size="lg" title="Enviar para o cliente" description={d ? `${d.titulo}, ${d.cliente.nome}` : undefined}
      footer={d && <>
        {(st === "nao_comunicado" || st === "falhou") && <Button variant="ghost" className="mr-auto" loading={dispensar.isPending} onClick={() => dispensar.mutate()}>Não precisa enviar</Button>}
        {naFila ? <Button variant="outline" loading={cancelar.isPending} onClick={() => cancelar.mutate(naFila.id)}>Cancelar envio agendado</Button>
          : <Button disabled={!pode} loading={enviar.isPending} onClick={() => enviar.mutate()}>{agendar ? "Agendar envio" : "Enviar agora"}</Button>}
      </>}>
      {q.error ? <LoadError error={q.error} retry={() => q.refetch()} /> : !d ? <Spinner /> : (
        <div className="space-y-4" data-enviar-cliente>
          {d.falta && <p role="alert" className="rounded-2xl bg-amber-950/50 p-3 text-sm text-amber-300">{d.falta}</p>}
          {completar && <p role="alert" className="rounded-2xl bg-amber-950/50 p-3 text-sm text-amber-300">Complete na mensagem os trechos marcados “antes de enviar”.</p>}
          {d.automatico && <p className="rounded-2xl bg-canvas p-3 text-sm">{d.automatico}</p>}
          {d.situacao.mudou && <p className="rounded-2xl bg-amber-950/50 p-3 text-sm text-amber-300">O conteúdo mudou depois do último envio.</p>}
          {!d.destinos.length ? <p className="text-sm">Este cliente não tem grupo ligado nem WhatsApp no cadastro.</p>
            : <Field label="Para onde"><Select aria-label="Para onde" value={destino} onChange={(e) => setDestino(e.target.value)}><option value="">Escolha o destino…</option>{d.destinos.map((x) => <option key={x.id} value={x.id}>{x.grupo ? `Grupo ${x.nome}` : x.nome}</option>)}</Select></Field>}
          {!d.destinos.some((x) => x.grupo) && <p className="text-sm text-ink-muted">Nenhum grupo ligado a este cliente. {d.pode_vincular ? <Link className="font-semibold underline" to={`/clientes/${d.cliente.id}?aba=contratos`}>Ligar grupo na ficha</Link> : "Peça ao Sucesso do cliente para ligar."}</p>}
          <Field label="Mensagem"><Textarea aria-label="Mensagem" rows={12} maxLength={6000} value={msg} onChange={(e) => setTexto(e.target.value)} className="font-sans text-sm" /></Field>
          {texto !== null && texto !== padrao && <button type="button" className="text-sm font-semibold underline" onClick={() => setTexto(null)}>Voltar ao texto pronto</button>}
          {!naFila && <div className="flex flex-wrap items-center gap-3">
            <label className="flex min-h-10 items-center gap-2 text-sm"><input type="checkbox" checked={agendar} onChange={(e) => setAgendar(e.target.checked)} />Agendar</label>
            {agendar && <><Input type="datetime-local" aria-label="Dia e hora do envio" value={em} onChange={(e) => setEm(e.target.value)} className="h-10 w-auto" /><span className="text-xs text-ink-muted">Sai entre 8h e 20h, horário de Brasília.</span></>}
          </div>}
          {jaFoi && <label className="flex min-h-10 items-center gap-2 text-sm"><input type="checkbox" checked={deNovo} onChange={(e) => setDeNovo(e.target.checked)} />Enviar de novo: o cliente já recebeu este item</label>}
          {d.envios.length > 0 && <div><p className="label mb-1">Envios</p><ul className="space-y-1.5 text-sm">{d.envios.map((e) => <li key={e.id}><LinhaEnvio e={e} /></li>)}</ul></div>}
        </div>)}
    </Dialog>
  );
}
