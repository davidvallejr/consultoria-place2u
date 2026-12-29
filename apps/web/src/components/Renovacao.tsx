/** Renovação: a lista de contratos perto do fim (Início e Saúde dos clientes) e, na ficha, os registros e o kit da conversa. O cliente nunca vê. */
import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import { renovacao as R } from "@place2u/domain";
import { api } from "@/lib/api";
import { COR_MARCO, type ContratoPerto, type FichaRenovacao, type Kit, type PainelRenovacoes, type Registro } from "@/lib/renovacao";
import { dataCurta } from "@/lib/saude";
import { Button, Dialog, Field, LoadError, Select, Spinner, Switch, Textarea } from "@/components/ui";

const maiuscula = (t: string) => t[0]!.toUpperCase() + t.slice(1);
function EtiquetaMarco({ marco }: { marco: R.Marco }) {
  const c = COR_MARCO[marco];
  return <span className="inline-flex items-center whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold" style={{ background: c.fundo, color: c.texto }}>{R.MARCOS[marco].nome}</span>;
}

/** `resumo` = no Início: só os mais urgentes, e some quando não há nenhum */
export function Renovacoes({ resumo, filtro }: { resumo?: boolean; filtro?: (c: ContratoPerto) => boolean }) {
  const q = useQuery({ queryKey: ["renovacoes"], retry: false, queryFn: () => api.get<PainelRenovacoes>("/api/saude/renovacoes") });
  const [todos, setTodos] = useState(false), ref = useRef<HTMLElement>(null), pronto = !!q.data;
  useEffect(() => { if (pronto && !resumo && window.location.hash === "#renovacoes") ref.current?.scrollIntoView({ block: "start" }); }, [pronto, resumo]);
  if (q.error) return resumo ? null : <div className="mb-5"><LoadError error={q.error} retry={() => q.refetch()} /></div>;
  if (!q.data) return null;
  const lista = q.data.contratos.filter((c) => !filtro || filtro(c)), vezes = resumo ? 4 : 8, vistos = todos ? lista : lista.slice(0, vezes);
  if (resumo && !lista.length) return null;
  return (
    <section ref={ref} id="renovacoes" className="card mb-5 scroll-mt-24 p-5">
      <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1"><h2 className="font-semibold">Contratos perto do fim <span className="tabular-nums text-ink-muted">({lista.length})</span></h2>
        {R.ORDEM_MARCO.map((m) => { const n = lista.filter((c) => c.marco === m).length; return n ? <span key={m} className="text-xs text-ink-muted">{R.MARCOS[m].nome}: <b className="tabular-nums">{n}</b></span> : null; })}</div>
      {!lista.length && <p className="mt-2 text-sm text-ink-muted">Nenhum contrato termina nos próximos {R.DIAS_AVISO} dias.</p>}
      <ul className="mt-1 divide-y divide-line">
        {vistos.map((c) => (
          <li key={c.contrato_id} className="flex flex-wrap items-start gap-x-3 gap-y-1 py-3 text-sm">
            <EtiquetaMarco marco={c.marco} />
            <div className="min-w-0 flex-1 basis-56">
              <Link to={`/clientes/${c.cliente_id}#renovacao`} className="font-semibold hover:underline">{c.cliente}</Link>
              <p>{maiuscula(R.prazoTxt(c.dias))} ({dataCurta(c.fim)}). {R.MARCOS[c.marco].acao}</p>
              <p className="text-xs text-ink-muted">{c.consultor} · {c.problemas + c.beneficios ? `${c.problemas} ${c.problemas === 1 ? "problema" : "problemas"} e ${c.beneficios} ${c.beneficios === 1 ? "benefício" : "benefícios"} na ficha` : <b className="text-coral-700">nada registrado na ficha</b>}</p>
            </div>
          </li>
        ))}
      </ul>
      {lista.length > vistos.length && (resumo ? <Link to="/acompanhamento#renovacoes" className="text-sm font-semibold text-brand-600 hover:underline">Ver todos ({lista.length})</Link>
        : <Button size="sm" variant="secondary" className="mt-2" onClick={() => setTodos(true)}>Ver todos ({lista.length})</Button>)}
    </section>
  );
}

export function RenovacaoDoCliente({ id }: { id: string }) {
  const qc = useQueryClient(), chave = ["renovacoes", id];
  const q = useQuery({ queryKey: chave, retry: false, queryFn: () => api.get<FichaRenovacao>(`/api/saude/renovacoes/${id}`) });
  const [novo, setNovo] = useState<R.TipoRegistro | null>(null), ref = useRef<HTMLElement>(null), pronto = !!q.data;
  useEffect(() => { if (pronto && window.location.hash === "#renovacao") ref.current?.scrollIntoView({ block: "start" }); }, [pronto]);
  const atualizar = (r: FichaRenovacao) => { qc.setQueryData(chave, r); void qc.invalidateQueries({ queryKey: ["renovacoes"], exact: true }); void qc.invalidateQueries({ queryKey: ["decisoes"] }); };
  const encerrar = useMutation({ mutationFn: (reg: string) => api.post<FichaRenovacao>(`/api/saude/renovacoes/${id}/registros/${reg}/encerrar`, {}), onSuccess: (r) => { toast.success("Registro encerrado. Ele fica no histórico."); atualizar(r); }, onError: (e) => toast.error((e as Error).message) });
  const d = q.data;
  if (!d) return null; // sem contrato ativo ou fora da carteira
  const abertos = d.registros.filter((r) => !r.encerrado_em), antigos = d.registros.filter((r) => r.encerrado_em);
  return (
    <section ref={ref} id="renovacao" className="card scroll-mt-24 p-5">
      <h2 className="font-semibold">Operação e renovação</h2>
      <p className="text-sm text-ink-muted">Registre durante todo o contrato. É o que o Sucesso do cliente leva para a conversa de renovação. O cliente não vê.</p>
      {d.contratos.filter((k) => k.marco).map((k) => (
        <div key={k.id} className="mt-3 flex flex-wrap items-center gap-2 text-sm"><EtiquetaMarco marco={k.marco!} /><span>{d.contratos.length > 1 ? `Contrato com ${k.consultor} ` : "O contrato "}{R.prazoTxt(k.dias)} ({dataCurta(k.fim)}). {R.MARCOS[k.marco!].acao}</span></div>
      ))}
      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        {R.TIPOS_REGISTRO.map((t) => { const rs = abertos.filter((r) => r.tipo === t); return (
          <div key={t} className="min-w-0">
            <h3 className="text-sm font-semibold">{R.REGISTROS[t].nome}</h3>
            {rs.length ? <ul className="mt-1 divide-y divide-line">{rs.map((r) => <Linha key={r.id} r={r} encerrar={d.muda ? () => encerrar.mutate(r.id) : null} ocupado={encerrar.isPending} />)}</ul> : <p className="mt-1 text-sm text-ink-muted">{R.REGISTROS[t].dica}</p>}
            {d.muda && <button type="button" className="mt-1 min-h-8 text-sm font-semibold text-brand-600 hover:underline" aria-label={`Registrar em ${R.REGISTROS[t].nome}`} onClick={() => setNovo(t)}>Registrar</button>}
          </div>); })}
      </div>
      {d.contratos.map((k) => <KitDoContrato key={k.id} cliente={id} contrato={k.id} titulo={d.contratos.length > 1 ? `Kit de renovação: ${k.consultor}` : "Kit de renovação"} aberto={!!k.marco} />)}
      {antigos.length > 0 && <details className="mt-3 text-sm"><summary className="cursor-pointer font-semibold text-ink-muted">Encerrados ({antigos.length})</summary>
        <ul className="mt-2 divide-y divide-line">{antigos.map((r) => <li key={r.id} className="py-2"><p>{r.texto}</p><p className="text-xs text-ink-muted">{R.REGISTROS[r.tipo].nome} · {r.por_nome} em {dataCurta(r.em)} · encerrado por {r.encerrado_por} em {dataCurta(r.encerrado_em!)}</p></li>)}</ul></details>}
      {novo && <NovoRegistro id={id} tipo={novo} onClose={() => setNovo(null)} pronto={(r) => { atualizar(r); setNovo(null); }} />}
    </section>
  );
}

function Linha({ r, encerrar, ocupado }: { r: Registro; encerrar: (() => void) | null; ocupado: boolean }) {
  return (
    <li className="py-2 text-sm">
      <p className="[overflow-wrap:anywhere]">{r.texto}</p>
      {r.ajuste && <p><span className="font-semibold">Aprovado assim:</span> {r.ajuste}</p>}
      {r.oferta && <p className={r.oferta === "livre" || r.oferta === "aprovado" ? "text-xs font-semibold text-emerald-700" : "text-xs font-semibold text-coral-700"}>{R.OFERTA_TXT[r.oferta]}{r.decisao_id && <> · <Link to={`/decisoes?ver=${r.decisao_id}`} className="underline">ver pedido</Link></>}</p>}
      <p className="text-xs text-ink-muted">{r.por_nome} em {dataCurta(r.em)}{encerrar && <> · <button type="button" disabled={ocupado} onClick={encerrar} className="min-h-8 font-semibold text-brand-600 hover:underline">{r.tipo === "problema" ? "Resolvido" : "Encerrar"}</button></>}</p>
    </li>
  );
}

function NovoRegistro({ id, tipo: inicial, onClose, pronto }: { id: string; tipo: R.TipoRegistro; onClose: () => void; pronto: (r: FichaRenovacao) => void }) {
  const [tipo, setTipo] = useState(inicial), [texto, setTexto] = useState(""), [custo, setCusto] = useState(false), [porque, setPorque] = useState("");
  const comCusto = custo && tipo !== "problema";
  const salvar = useMutation({
    mutationFn: () => api.post<FichaRenovacao>(`/api/saude/renovacoes/${id}/registros`, { tipo, texto, tem_custo: comCusto, justificativa: comCusto ? porque : "" }),
    onSuccess: (r) => { toast.success(comCusto ? "Registrado. O pedido foi para a Central de Decisões." : "Registrado na ficha."); pronto(r); }, onError: (e) => toast.error((e as Error).message),
  });
  return (
    <Dialog open onOpenChange={(v) => !v && onClose()} title="Registrar na ficha">
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); salvar.mutate(); }}>
        <Field label="O que é"><Select value={tipo} onChange={(e) => setTipo(e.target.value as R.TipoRegistro)}>{R.TIPOS_REGISTRO.map((t) => <option key={t} value={t}>{R.REGISTROS[t].nome}</option>)}</Select></Field>
        <Field label="Registro"><Textarea rows={3} required maxLength={600} value={texto} onChange={(e) => setTexto(e.target.value)} placeholder={R.REGISTROS[tipo].dica} /></Field>
        {tipo !== "problema" && <Switch checked={custo} onChange={setCusto} label="Tem custo para nós" description="Desconto, horas extras ou brinde. Só pode ser oferecido depois de aprovado." />}
        {comCusto && <Field label="Quanto custa e por que vale a pena"><Textarea rows={3} required maxLength={1000} value={porque} onChange={(e) => setPorque(e.target.value)} /></Field>}
        <div className="flex justify-end"><Button type="submit" loading={salvar.isPending} disabled={texto.trim().length < 5 || (comCusto && porque.trim().length < 10)}>{comCusto ? "Registrar e pedir aprovação" : "Registrar"}</Button></div>
      </form>
    </Dialog>
  );
}

function KitDoContrato({ cliente, contrato, titulo, aberto }: { cliente: string; contrato: string; titulo: string; aberto: boolean }) {
  const [ver, setVer] = useState(aberto);
  const q = useQuery({ queryKey: ["renovacoes", cliente, "kit", contrato], enabled: ver, retry: false, queryFn: () => api.get<Kit>(`/api/saude/renovacoes/${cliente}/kit/${contrato}`) });
  const k = q.data;
  return (
    <details className="mt-4 rounded-xl border border-line p-3 text-sm" open={ver} onToggle={(e) => setVer(e.currentTarget.open)}>
      <summary className="cursor-pointer font-semibold">{titulo}</summary>
      {q.error ? <LoadError error={q.error} retry={() => q.refetch()} /> : !k ? <Spinner className="mt-3 h-5 w-5" /> : (
        <div className="mt-3 grid gap-4 lg:grid-cols-2">
          <div className="min-w-0"><h4 className="font-semibold">Resultados e entregas</h4>
            {k.agenda_desde && <p className="mt-1 text-coral-700">A agenda só tem reuniões desde {dataCurta(k.agenda_desde)}. Complete as anteriores antes de enviar ao cliente.</p>}
            <p className="mt-1 whitespace-pre-line [overflow-wrap:anywhere]">{k.ciclo?.replace(/\*/g, "")}</p>
            {k.ciclo && <Button size="sm" variant="secondary" className="mt-2" onClick={() => navigator.clipboard.writeText(k.ciclo!).then(() => toast.success("Copiado."), () => toast.error("Não deu para copiar."))}>Copiar relatório do ciclo</Button>}</div>
          <div className="min-w-0 space-y-4">
            {k.proxima_etapa && <div><h4 className="font-semibold">Próxima etapa da jornada</h4><p className="mt-1">{k.proxima_etapa.nome}</p><p className="text-ink-muted">{k.proxima_etapa.descricao}</p></div>}
            {k.pendentes.length > 0 && <div><h4 className="font-semibold">Ainda por concluir</h4><ul className="mt-1 list-disc pl-5">{k.pendentes.map((t, i) => <li key={i}>{t}</li>)}</ul></div>}
            <div><h4 className="font-semibold">Citado nas reuniões</h4>{k.citado.length ? <ul className="mt-1 list-disc space-y-1 pl-5">{k.citado.map((x, i) => <li key={i}>{x.texto} <span className="text-xs text-ink-muted">({dataCurta(x.em)})</span></li>)}</ul> : <p className="mt-1 text-ink-muted">Nenhum plano de reunião aprovado neste contrato.</p>}</div>
          </div>
        </div>
      )}
    </details>
  );
}
