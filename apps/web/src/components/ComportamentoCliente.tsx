/** Como conduzir este cliente: o que mudou no comportamento dele, o que investigar e o jeito que funciona. Só a equipe vê. */
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { comportamento as B } from "@place2u/domain";
import { api } from "@/lib/api";
import { dateTime } from "@/lib/format";
import { Button, Card, Dialog, Field, Input, LoadError, Select, Spinner, Textarea } from "@/components/ui";
import { cn } from "@/lib/cn";

interface Ficha { leitura: B.Leitura; tendencias: { tendencia: B.Tendencia; evidencia: string; por_nome: string; em: string }[]; registros: { id: string; hipotese: B.HipoteseK; acertou: boolean; feito: string; resposta: string | null; ajudou: boolean | null; por_nome: string; em: string }[] }
const AJUDOU = { sim: true, nao: false, "": null } as const;

export function ComportamentoCliente({ id }: { id: string }) {
  const qc = useQueryClient(), k = ["comportamento", id], q = useQuery({ queryKey: k, queryFn: () => api.get<Ficha>(`/api/comportamento/${id}`) });
  const [tela, setTela] = useState<"registrar" | "jeito" | null>(null);
  const salvar = useMutation({ mutationFn: (b: { put?: object; post?: object }) => (b.put ? api.put<Ficha>(`/api/comportamento/${id}/tendencia`, b.put) : api.post<Ficha>(`/api/comportamento/${id}/registro`, b.post)), onSuccess: (r) => { qc.setQueryData(k, r); setTela(null); toast.success("Registrado."); }, onError: (e) => toast.error((e as Error).message) });
  if (q.error) return <LoadError error={q.error} retry={() => q.refetch()} />;
  if (!q.data) return <Card className="flex h-32 items-center justify-center"><Spinner /></Card>;
  const { leitura: l, tendencias, registros } = q.data, h = l.principal && B.HIPOTESES[l.principal], avaliados = l.indicadores.filter((i) => i.agora != null);
  return (
    <Card className="p-5" data-comportamento>
      <div className="flex flex-wrap items-start justify-between gap-3"><h2 className="font-semibold">Como conduzir este cliente</h2>{h && <Button size="sm" onClick={() => setTela("registrar")}>Registrar o que fiz</Button>}</div>
      <div className="mt-3 grid gap-x-10 gap-y-6 text-sm leading-relaxed lg:grid-cols-2">
        <div>
          {!h ? <p>{l.confianca === "indeterminada" ? "Ainda não há histórico suficiente para comparar este cliente com ele mesmo." : "Sem mudança relevante em relação ao que ele costuma fazer."}</p> : <>
            <ul className="space-y-1">{l.observado.map((o) => <li key={o}>{o}</li>)}</ul>
            <p className="mt-3"><b>Investigar primeiro:</b> {h.nome.toLowerCase()}. <span className="text-ink-muted">{B.CONFIANCA[l.confianca]}. {l.hipoteses.find((x) => x.k === l.principal)?.base}</span></p>
            <p className="mt-3 text-base font-semibold">{h.acao}</p>
            <p className="text-ink-muted">{h.quem}. Deu certo quando: {h.sucesso}</p>
            <p className="mt-3 rounded-2xl bg-canvas p-4">“{h.fala}” <button type="button" className="ml-1 font-semibold underline underline-offset-4" onClick={() => void navigator.clipboard.writeText(h.fala).then(() => toast.success("Copiado."))}>Copiar</button></p>
            {l.hipoteses.length > 1 && <p className="mt-3 text-ink-muted">Também pode ser: {l.hipoteses.filter((x) => x.k !== l.principal).map((x) => `${B.HIPOTESES[x.k].nome.toLowerCase()} (${B.CONFIANCA[x.confianca].toLowerCase()})`).join(", ")}.</p>}
          </>}
          <div className="mt-5 flex flex-wrap items-center justify-between gap-2"><h3 className="font-semibold">O jeito dele</h3><Button size="sm" variant="ghost" onClick={() => setTela("jeito")}>Anotar</Button></div>
          {tendencias.length ? <ul className="space-y-2">{tendencias.map((t) => <li key={t.tendencia} className="flex items-start justify-between gap-3"><span><b>{B.TENDENCIAS[t.tendencia]?.nome}.</b> {B.TENDENCIAS[t.tendencia]?.conduzir}<span className="block text-xs text-ink-muted">{t.evidencia} {t.por_nome}, {dateTime(t.em)}</span></span><button type="button" className="min-h-9 shrink-0 text-xs font-semibold underline underline-offset-4" onClick={() => salvar.mutate({ put: { tendencia: t.tendencia, evidencia: null } })}>Não vale mais</button></li>)}</ul> : <p className="text-ink-muted">Ninguém anotou ainda.</p>}
        </div>
        <div>
          <table className="w-full"><caption className="sr-only">Indicadores de comportamento</caption><thead><tr className="text-left text-xs text-ink-muted"><th className="pb-2 font-normal">Comparado com ele mesmo</th><th className="pb-2 text-right font-normal">8 semanas antes</th><th className="pb-2 text-right font-normal">Últimas 8</th></tr></thead>
            <tbody className="divide-y divide-line">{avaliados.map((i) => <tr key={i.k}><th scope="row" className="py-2 pr-3 text-left font-normal">{B.INDICADORES[i.k].nome}<span className="block text-xs text-ink-muted">{B.INDICADORES[i.k].criterio}</span></th><td className="py-2 text-right tabular-nums text-ink-muted">{i.antes ?? "sem base"}</td><td className={cn("py-2 text-right tabular-nums", i.mudou && "font-semibold")}>{i.agora}{i.mudou && <span className="block text-xs">{i.mudou}</span>}</td></tr>)}</tbody></table>
          {l.falta_saber.length > 0 && <p className="mt-2 text-xs text-ink-muted">Não avaliado, por falta de dado: {l.falta_saber.join(", ").toLowerCase()}.</p>}
          {registros.length > 0 && <div className="mt-5"><h3 className="font-semibold">O que já foi feito</h3><ul className="mt-1.5 space-y-2">{registros.slice(0, 5).map((r) => <li key={r.id}>{r.feito}{r.resposta && ` ${r.resposta}`} <b>{r.ajudou == null ? "" : r.ajudou ? "Ajudou." : "Não ajudou."}</b><span className="block text-xs text-ink-muted">{r.por_nome}, {dateTime(r.em)}</span></li>)}</ul></div>}
        </div>
      </div>
      {tela === "registrar" && <Registrar inicial={l.principal!} salvando={salvar.isPending} onClose={() => setTela(null)} salvar={(post) => salvar.mutate({ post })} />}
      {tela === "jeito" && <Jeito salvando={salvar.isPending} onClose={() => setTela(null)} salvar={(put) => salvar.mutate({ put })} />}
    </Card>
  );
}

function Registrar({ inicial, salvando, onClose, salvar }: { inicial: B.HipoteseK; salvando: boolean; onClose: () => void; salvar: (b: object) => void }) {
  const [f, setF] = useState({ hipotese: inicial, feito: "", resposta: "", ajudou: "" as keyof typeof AJUDOU, licao: "" }), p = (x: Partial<typeof f>) => setF({ ...f, ...x });
  return (
    <Dialog open onOpenChange={(v) => !v && onClose()} size="lg" title="Registrar o que fiz" footer={<><Button variant="ghost" onClick={onClose}>Voltar</Button><Button loading={salvando} disabled={f.feito.trim().length < 5 || (!!f.licao.trim() && f.licao.trim().length < 10)} onClick={() => salvar({ ...f, acertou: f.hipotese === inicial, ajudou: AJUDOU[f.ajudou] })}>Registrar</Button></>}>
      <div className="space-y-4">
        <Field label="O que era de verdade"><Select value={f.hipotese} onChange={(e) => p({ hipotese: e.target.value as B.HipoteseK })}>{Object.entries(B.HIPOTESES).map(([k, h]) => <option key={k} value={k}>{h.nome}</option>)}</Select></Field>
        <Field label="O que você fez"><Textarea rows={2} maxLength={600} value={f.feito} onChange={(e) => p({ feito: e.target.value })} /></Field>
        <Field label="Como ele respondeu (opcional)"><Textarea rows={2} maxLength={600} value={f.resposta} onChange={(e) => p({ resposta: e.target.value })} /></Field>
        <Field label="Ajudou?"><Select value={f.ajudou} onChange={(e) => p({ ajudou: e.target.value as keyof typeof AJUDOU })}><option value="">Ainda não sei</option><option value="sim">Sim</option><option value="nao">Não</option></Select></Field>
        <Field label="Lição para outros casos (opcional)" hint="Vai para a diretoria aprovar. Não cite o nome do cliente."><Textarea rows={2} maxLength={600} value={f.licao} onChange={(e) => p({ licao: e.target.value })} /></Field>
      </div>
    </Dialog>
  );
}
function Jeito({ salvando, onClose, salvar }: { salvando: boolean; onClose: () => void; salvar: (b: object) => void }) {
  const [t, setT] = useState<B.Tendencia | "">(""), [evidencia, setE] = useState("");
  return (
    <Dialog open onOpenChange={(v) => !v && onClose()} title="Anotar o jeito dele" description="O que você observou, não o que você acha da pessoa." footer={<><Button variant="ghost" onClick={onClose}>Voltar</Button><Button loading={salvando} disabled={!t || evidencia.trim().length < 5} onClick={() => salvar({ tendencia: t, evidencia })}>Anotar</Button></>}>
      <div className="space-y-4">
        <Field label="Jeito" hint={t ? B.TENDENCIAS[t].conduzir : undefined}><Select value={t} onChange={(e) => setT(e.target.value as B.Tendencia)}><option value="">Escolher</option>{Object.entries(B.TENDENCIAS).map(([k, x]) => <option key={k} value={k}>{x.nome}</option>)}</Select></Field>
        <Field label="O que mostrou isso"><Input maxLength={400} value={evidencia} onChange={(e) => setE(e.target.value)} placeholder="Ex.: pediu o relatório antes de cada reunião" /></Field>
      </div>
    </Dialog>
  );
}
