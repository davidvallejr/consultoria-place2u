/** Configurações › DNA Estratégico: os critérios que todas as IAs consultam. A equipe propõe; só a diretoria faz valer. */
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { dna as D } from "@place2u/domain";
import { api } from "@/lib/api";
import { dateTime, plural } from "@/lib/format";
import { Button, Dialog, Empty, Field, Input, LoadError, PageHeader, Select, Spinner, Tabs, Textarea } from "@/components/ui";

interface Tudo { itens: D.Criterio[]; placar: { causa: D.Causa; certas: number; total: number }[] }
type Aba = "proposta" | "aprovado" | "antigos";
const CHAVE = ["dna"], usa = (c: Pick<D.Criterio, "onde" | "causa">) => [...c.onde.map((i) => D.IAS[i]?.nome ?? i), ...(c.causa ? [`Onboarding: ${D.CAUSAS[c.causa].toLowerCase()}`] : [])].join(", ");

export default function DnaPage() {
  const qc = useQueryClient(), q = useQuery({ queryKey: CHAVE, queryFn: () => api.get<Tudo>("/api/dna") }), [escolha, setAba] = useState<Aba | null>(null), [editar, setEditar] = useState<D.Criterio | "novo" | null>(null);
  const m = useMutation({ mutationFn: ({ rota, corpo }: { rota: string; corpo: object; ok: string }) => api.post<Tudo>(`/api/dna${rota}`, corpo), onSuccess: (r, { ok }) => { qc.setQueryData(CHAVE, r); void qc.invalidateQueries({ queryKey: ["decisoes"] }); setEditar(null); toast.success(ok); }, onError: (e) => toast.error((e as Error).message) });
  const itens = q.data?.itens ?? [], de: Record<Aba, D.Criterio[]> = { proposta: itens.filter((i) => i.status === "proposta"), aprovado: itens.filter((i) => i.status === "aprovado"), antigos: itens.filter((i) => i.status === "arquivado" || i.status === "recusado") };
  const aba = escolha ?? (de.proposta.length ? "proposta" : "aprovado");
  return (
    <div className="page py-6">
      <PageHeader title="DNA Estratégico" subtitle="Os critérios que as IAs consultam." actions={<Button onClick={() => setEditar("novo")}>Novo critério</Button>} />
      <Tabs<Aba> className="mb-5" value={aba} onChange={setAba} items={[{ value: "proposta", label: "Para aprovar", count: de.proposta.length }, { value: "aprovado", label: "Valendo" }, { value: "antigos", label: "Versões anteriores" }]} />
      {q.error ? <LoadError error={q.error} retry={() => q.refetch()} /> : !q.data ? <div className="flex h-40 items-center justify-center"><Spinner className="h-7 w-7" /></div> : !de[aba].length ? <Empty title={{ proposta: "Nada para aprovar", aprovado: "Nenhum critério valendo", antigos: "Sem versões anteriores" }[aba]}>{aba === "aprovado" ? "As IAs seguem com as instruções de sempre até você aprovar um critério." : undefined}</Empty> : (
        <ul className="divide-y divide-line border-y border-line">{de[aba].map((c) => (
          <li key={c.id} className="flex flex-wrap items-start justify-between gap-x-8 gap-y-3 py-5">
            <div className="min-w-0 max-w-2xl flex-1 basis-80 text-sm leading-relaxed">
              <h2 className="text-base font-semibold">{c.titulo}</h2><p className="mt-1 whitespace-pre-line">{c.texto}</p>{c.motivo && <p className="mt-2"><b>Por quê:</b> {c.motivo}</p>}
              <p className="mt-2 text-xs text-ink-muted">{D.SECOES[c.secao]}. Usado em: {usa(c)}.</p>
              <p className="text-xs text-ink-muted">{c.por_nome}, {dateTime(c.criado_em)}{c.decidido_nome ? `. ${c.status === "recusado" ? "Recusado" : "Aprovado"} por ${c.decidido_nome}` : ""}</p>
            </div>
            <div className="flex flex-wrap gap-2">
              {aba === "proposta" && <><Button size="sm" variant="ghost" disabled={m.isPending} onClick={() => m.mutate({ rota: `/${c.id}/decidir`, corpo: { aprovar: false }, ok: "Critério recusado." })}>Recusar</Button><Button size="sm" disabled={m.isPending} onClick={() => m.mutate({ rota: `/${c.id}/decidir`, corpo: { aprovar: true }, ok: "Critério valendo." })}>Aprovar</Button></>}
              {aba === "aprovado" && <><Button size="sm" variant="ghost" disabled={m.isPending} onClick={() => { if (confirm(`Tirar "${c.titulo}" de uso? As IAs param de consultar na hora.`)) m.mutate({ rota: `/${c.id}/arquivar`, corpo: {}, ok: "Fora de uso." }); }}>Tirar de uso</Button><Button size="sm" variant="outline" onClick={() => setEditar(c)}>Editar</Button></>}
              {aba === "antigos" && <Button size="sm" variant="outline" onClick={() => setEditar(c)}>Usar de novo</Button>}
            </div>
          </li>))}</ul>)}
      {!!q.data?.placar.length && <section className="mt-10 max-w-2xl"><h2 className="text-lg font-semibold">O que a equipe achou das sugestões</h2><ul className="mt-3 divide-y divide-line text-sm">{q.data.placar.map((p) => <li key={p.causa} className="flex justify-between gap-4 py-2"><span>{D.CAUSAS[p.causa]}</span><span className="tabular-nums">{p.certas} de {plural(p.total, "serviu", "serviram")}</span></li>)}</ul></section>}
      {editar && <Editar c={editar === "novo" ? null : editar} salvando={m.isPending} onClose={() => setEditar(null)} salvar={(corpo) => m.mutate({ rota: "", corpo, ok: "Critério valendo." })} />}
    </div>
  );
}

function Editar({ c, salvando, onClose, salvar }: { c: D.Criterio | null; salvando: boolean; onClose: () => void; salvar: (b: object) => void }) {
  const [f, setF] = useState({ secao: c?.secao ?? "decisao", titulo: c?.titulo ?? "", texto: c?.texto ?? "", motivo: c?.motivo ?? "", onde: c?.onde ?? ([] as D.IA[]), causa: c?.causa ?? "" }), p = (x: Partial<typeof f>) => setF({ ...f, ...x });
  const pronto = f.titulo.trim().length >= 3 && f.texto.trim().length >= 10 && (f.onde.length > 0 || f.causa);
  return (
    <Dialog open onOpenChange={(v) => !v && onClose()} size="lg" title={c ? "Nova versão" : "Novo critério"} description="Ao salvar, vale na hora. A versão anterior fica guardada."
      footer={<><Button variant="ghost" onClick={onClose}>Voltar</Button><Button disabled={!pronto} loading={salvando} onClick={() => salvar({ ...f, causa: f.causa || null, substitui: c?.status === "aprovado" ? c.id : null })}>Salvar e usar</Button></>}>
      <div className="space-y-4">
        <Field label="Título"><Input maxLength={120} value={f.titulo} onChange={(e) => p({ titulo: e.target.value })} /></Field>
        <Field label="Critério" hint="Escreva como você explicaria para alguém da equipe."><Textarea rows={4} maxLength={1500} value={f.texto} onChange={(e) => p({ texto: e.target.value })} /></Field>
        <Field label="Por quê (opcional)"><Textarea rows={2} maxLength={600} value={f.motivo} onChange={(e) => p({ motivo: e.target.value })} /></Field>
        <Field label="Assunto"><Select value={f.secao} onChange={(e) => p({ secao: e.target.value as D.Secao })}>{Object.entries(D.SECOES).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</Select></Field>
        <fieldset><legend className="label">Quais IAs consultam</legend><div className="grid gap-x-6 sm:grid-cols-2">{(Object.keys(D.IAS) as D.IA[]).map((i) => <label key={i} className="flex min-h-11 items-center gap-3 text-sm"><input type="checkbox" className="h-5 w-5 accent-brand-600" checked={f.onde.includes(i)} onChange={(e) => p({ onde: e.target.checked ? [...f.onde, i] : f.onde.filter((x) => x !== i) })} /><span>{D.IAS[i].nome}{D.IAS[i].publica && <span className="block text-xs text-ink-muted">O cliente lê o que ela escreve</span>}</span></label>)}</div></fieldset>
        <Field label="Troca a ação do onboarding quando" hint="O texto do critério vira a ação sugerida nessa situação."><Select value={f.causa} onChange={(e) => p({ causa: e.target.value as D.Causa })}><option value="">Não troca</option>{Object.entries(D.CAUSAS).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</Select></Field>
      </div>
    </Dialog>
  );
}
