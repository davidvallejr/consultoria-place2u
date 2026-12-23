/** Situação do cliente (Crítico, Acompanhar, Em dia): a etiqueta, a janela para mudar e o cartão da ficha. O cliente nunca vê. */
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import { saude as S, selo } from "@place2u/domain";
import { api } from "@/lib/api";
import { COR_CLIENTE, dataCurta, ORDEM_COR, type ClienteDetalhe } from "@/lib/saude";
import { Button, Dialog, Field, Input, LoadError, Select, Spinner, Textarea } from "@/components/ui";
import { cn } from "@/lib/cn";

export function EtiquetaSituacao({ cor }: { cor: S.Cor }) {
  const c = COR_CLIENTE[cor];
  return <span className="inline-flex items-center whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold" style={{ background: c.fundo, color: c.texto }}>{S.SITUACAO[cor]}</span>;
}
const useDetalhe = (id: string) => useQuery({ queryKey: ["saude", id], retry: false, queryFn: () => api.get<ClienteDetalhe>(`/api/saude/${id}`) });
function useAtualizar(id: string) {
  const qc = useQueryClient();
  return (r: ClienteDetalhe) => { qc.setQueryData(["saude", id], r); for (const k of [["saude"], ["merovingio"], ["desenvolvimento"], ["dev-pessoa"], ["selo"]]) void qc.invalidateQueries({ queryKey: k }); };
}

export function MudarSituacao({ id, onClose }: { id: string; onClose: () => void }) {
  const q = useDetalhe(id), atualizar = useAtualizar(id);
  return (
    <Dialog open onOpenChange={(v) => !v && onClose()} title="Mudar situação" description={q.data ? `${q.data.cliente}. Vale ${S.DIAS_SITUACAO} dias e fica no histórico.` : undefined}>
      {q.error ? <LoadError error={q.error} retry={() => q.refetch()} /> : !q.data ? <Spinner className="mx-auto h-6 w-6" /> : <Formulario d={q.data} pronto={(r) => { atualizar(r); onClose(); }} />}
    </Dialog>
  );
}
function Formulario({ d, pronto }: { d: ClienteDetalhe; pronto: (r: ClienteDetalhe) => void }) {
  const [cor, setCor] = useState<S.Cor>(d.saude.cor), [motivo, setMotivo] = useState(""), [acao, setAcao] = useState(d.saude.situacao?.proxima_acao ?? ""), [problema, setProblema] = useState("");
  const pedeProblema = cor === "vermelho" && !d.caso_aberto;
  const salvar = useMutation({
    mutationFn: () => api.post<ClienteDetalhe>(`/api/saude/${d.cliente_id}/situacao`, { cor, motivo, proxima_acao: acao || null, ...(pedeProblema ? { problema: Number(problema) } : {}) }),
    onSuccess: (r) => { toast.success(pedeProblema ? "Situação salva e caso S.E.L.O. aberto." : "Situação salva."); pronto(r); }, onError: (e) => toast.error((e as Error).message),
  });
  const falta = motivo.trim().length < 5 || (cor !== "verde" && !acao.trim()) || (pedeProblema && !problema);
  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); salvar.mutate(); }}>
      <div role="group" aria-label="Situação" className="grid grid-cols-3 gap-2">
        {ORDEM_COR.map((k) => { const c = COR_CLIENTE[k], on = cor === k, trava = k === "verde" && !d.pode_em_dia; return (
          <button key={k} type="button" aria-pressed={on} disabled={trava} onClick={() => setCor(k)} className={cn("min-h-11 rounded-xl border-2 px-2 text-sm font-semibold disabled:opacity-40", !on && "border-line")} style={on ? { background: c.fundo, color: c.texto, borderColor: c.forte } : undefined}>{S.SITUACAO[k]}</button>); })}
      </div>
      {!d.pode_em_dia && <p className="text-sm text-ink-muted">O cliente mostrou insatisfação há pouco tempo: por enquanto, no máximo Acompanhar.</p>}
      <Field label="Motivo"><Textarea rows={3} required maxLength={600} value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="O que aconteceu ou o que o cliente disse" /></Field>
      <Field label={cor === "verde" ? "Próxima ação (opcional)" : "Próxima ação"}><Input required={cor !== "verde"} maxLength={300} value={acao} onChange={(e) => setAcao(e.target.value)} placeholder="O que será feito e até quando" /></Field>
      {pedeProblema && <Field label="Tipo de problema" hint="Crítico abre um caso S.E.L.O. e avisa o head."><Select required value={problema} onChange={(e) => setProblema(e.target.value)}><option value="">Escolha</option>{selo.TIPOS.map(([nome], i) => <option key={nome} value={i}>{nome}</option>)}</Select></Field>}
      <div className="flex justify-end"><Button type="submit" loading={salvar.isPending} disabled={falta}>Salvar situação</Button></div>
    </form>
  );
}

export function SaudeDoCliente({ id }: { id: string }) {
  const q = useDetalhe(id), atualizar = useAtualizar(id), [mudar, setMudar] = useState(false);
  const tirar = useMutation({ mutationFn: () => api.del<ClienteDetalhe>(`/api/saude/${id}/situacao`), onSuccess: (r) => { toast.success("Voltou para a leitura do sistema."); atualizar(r); }, onError: (e) => toast.error((e as Error).message) });
  const d = q.data;
  if (!d) return null; // sem contrato ativo ou fora da carteira: não há o que mostrar
  const s = d.saude, sit = s.situacao;
  return (
    <section className="card p-5">
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="font-semibold">Saúde do cliente</h2><EtiquetaSituacao cor={s.cor} />
        {s.resultado && <span className="text-sm font-semibold">🚩 Com resultado</span>}
        {d.muda && <Button size="sm" variant="secondary" className="ml-auto" onClick={() => setMudar(true)}>Mudar situação</Button>}
      </div>
      {sit ? <p className="mt-2 text-sm">{sit.motivo} <span className="text-ink-muted">Marcado por {sit.por_nome} em {dataCurta(sit.em)}, vale até {dataCurta(sit.vale_ate)}. O sistema lê: {S.SITUACAO[s.calculada]}.</span> {d.muda && <button type="button" className="font-semibold text-brand-600 hover:underline" disabled={tirar.isPending} onClick={() => tirar.mutate()}>Usar a leitura do sistema</button>}</p> : null}
      {s.motivos.length > 0 && <ul className="mt-2 space-y-1 text-sm">{s.motivos.map((m) => <li key={m.texto} className="flex gap-2"><span aria-hidden className="mt-1.5 h-2 w-2 shrink-0 rounded-full" style={{ background: COR_CLIENTE[m.cor].forte }} />{m.texto}</li>)}</ul>}
      {!sit && !s.motivos.length && <p className="mt-2 text-sm text-ink-muted">Nenhum sinal de alerta.</p>}
      {d.proxima_acao && <p className="mt-2 text-sm"><span className="font-semibold">Próxima ação:</span> {d.proxima_acao}</p>}
      {s.falta_medir.length > 0 && <p className="mt-2 text-sm text-ink-muted">Falta medir: {s.falta_medir.join(", ").toLowerCase()}.</p>}
      {d.caso_aberto && <Link to={`/selo?caso=${d.caso_aberto}`} className="mt-2 inline-block text-sm font-semibold text-brand-600 hover:underline">Ver caso S.E.L.O. aberto</Link>}
      {d.historico.length > 0 && <details className="mt-3 text-sm"><summary className="cursor-pointer font-semibold text-ink-muted">Histórico ({d.historico.length})</summary>
        <ul className="mt-2 divide-y divide-line">{d.historico.map((h) => <li key={h.id} className="py-2"><div className="flex flex-wrap items-center gap-2"><EtiquetaSituacao cor={h.cor} /><span className="text-xs text-ink-muted">{dataCurta(h.em)} · {h.por_nome}</span></div><p className="mt-1">{h.motivo}</p>{h.proxima_acao && <p className="text-ink-muted">{h.proxima_acao}</p>}</li>)}</ul></details>}
      {mudar && <MudarSituacao id={id} onClose={() => setMudar(false)} />}
    </section>
  );
}
