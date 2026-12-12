/**
 * /prestadores/notas — o mês das notas dos prestadores.
 *  1) gerar e liberar as sugestões (o que cada um fatura), 2) receber a nota (XML pelo portal, anexada aqui ou emitida pelo sistema),
 *  3) conferir (CNPJ, tomador, valor, competência), aprovar ou reprovar, 4) marcar pago, 5) conciliação para o contador.
 */
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ChevronLeft, ChevronRight, Download, FileUp, Send, Sparkles, Zap } from "lucide-react";
import { api } from "@/lib/api";
import { Tabela } from "@/components/Tabela";
import { Badge, Button, Dialog, Field, Input, LoadError, PageHeader, Spinner, Stat } from "@/components/ui";
import { APROVACAO, FISCAL, PJ, TOM, mesAtual, mesTitulo, mesVizinho, reais, type Nota, type Sugestao } from "@/lib/prestadores";

interface Mes {
  competencia: string;
  resumo: { ativos: number; comNota: number; semNota: number; paraAprovar: number; paraPagar: number; totalAprovadoCent: number; totalPagoCent: number };
  prestadores: { id: string; nome: string; grupo: string; vinculo: string; status: string; cnpj: string | null; valor_mensal_centavos: number | null; emissao_automatica: boolean; certificado_status: string }[];
  sugestoes: Sugestao[];
  notas: Nota[];
}

export default function PrestadoresNotasPage() {
  const qc = useQueryClient();
  const [comp, setComp] = useState(mesAtual());
  const q = useQuery({ queryKey: ["pj-mes", comp], queryFn: () => api.get<Mes>(`/api/prestadores-pj/mes?competencia=${comp}`) });
  const recarregar = () => { qc.invalidateQueries({ queryKey: ["pj-mes"] }); qc.invalidateQueries({ queryKey: ["pj"] }); };
  const erro = (e: unknown) => toast.error((e as Error).message);
  const gerar = useMutation({ mutationFn: () => api.post<{ criadas: number; prazo: string }>("/api/prestadores-pj/sugestoes/gerar", { competencia: comp }), onSuccess: (r) => { toast.success(r.criadas ? `${r.criadas} sugestões criadas (prazo ${r.prazo.split("-").reverse().join("/")}).` : "Nenhuma sugestão nova: todos com valor mensal já têm a do mês."); recarregar(); }, onError: erro });
  const enviar = useMutation({ mutationFn: () => api.post<{ enviadas: number }>("/api/prestadores-pj/sugestoes/enviar", { competencia: comp }), onSuccess: (r) => { toast.success(`${r.enviadas} sugestões liberadas no portal dos prestadores.`); recarregar(); }, onError: erro });
  const emitir = useMutation({ mutationFn: (id: string) => api.post<Nota>(`/api/prestadores-pj/sugestoes/${id}/emitir`), onSuccess: (n) => { toast.success(n.status_fiscal === "rejeitada" ? `Rejeitada: ${n.erro_fiscal}` : "Enviada para emissão. O sistema acompanha até autorizar."); recarregar(); }, onError: erro });
  const aprovar = useMutation({ mutationFn: (id: string) => api.post(`/api/prestadores-pj/notas/${id}/aprovar`), onSuccess: () => { toast.success("Nota aprovada."); recarregar(); }, onError: erro });
  const pagar = useMutation({ mutationFn: (id: string) => api.post(`/api/prestadores-pj/notas/${id}/pagar`, {}), onSuccess: () => { toast.success("Pagamento registrado."); recarregar(); }, onError: erro });
  const [reprovar, setReprovar] = useState<Nota | null>(null);
  const [anexar, setAnexar] = useState<{ prestadorId: string; nome: string; sugestaoId?: string } | null>(null);

  const [aberto, setAberto] = useState<string | null>(null);
  const d = q.data;
  return (
    <div className="page py-6">
      <PageHeader title="Notas dos prestadores" subtitle="O que cada um fatura no mês, a nota que chegou, a conferência e o pagamento."
        actions={<>
          <Button variant="ghost" loading={gerar.isPending} onClick={() => gerar.mutate()}><Sparkles className="h-4 w-4" />Gerar sugestões</Button>
          <Button variant="ghost" loading={enviar.isPending} onClick={() => enviar.mutate()}><Send className="h-4 w-4" />Liberar no portal</Button>
          <a href={`/api/prestadores-pj/conciliacao.csv?competencia=${comp}`}><Button variant="ghost"><Download className="h-4 w-4" />Conciliação</Button></a>
        </>} />
      <div className="mb-5 flex items-center gap-2">
        <Button size="sm" variant="ghost" onClick={() => setComp(mesVizinho(comp, -1))} aria-label="Mês anterior"><ChevronLeft className="h-4 w-4" /></Button>
        <span className="min-w-40 text-center font-semibold">{mesTitulo(comp)}</span>
        <Button size="sm" variant="ghost" onClick={() => setComp(mesVizinho(comp, 1))} aria-label="Próximo mês"><ChevronRight className="h-4 w-4" /></Button>
      </div>
      {q.error ? <LoadError error={q.error} retry={() => q.refetch()} /> : !d ? <Spinner /> : (
        <>
          <div className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-5">
            <Stat label="Com nota" value={`${d.resumo.comNota}/${d.resumo.ativos}`} />
            <Stat label="Sem nota" value={d.resumo.semNota} />
            <Stat label="Para aprovar" value={d.resumo.paraAprovar} />
            <Stat label="Para pagar" value={d.resumo.paraPagar} />
            <Stat label="Aprovado no mês" value={reais(d.resumo.totalAprovadoCent)} sub={`pago ${reais(d.resumo.totalPagoCent)}`} />
          </div>
          <Tabela nome="Notas do mês" itens={d.prestadores.filter((p) => p.status === "ativo").sort((a, b) => peso(d, a.id) - peso(d, b.id) || a.nome.localeCompare(b.nome))} chave={(p) => p.id} texto={(p) => `${p.nome} ${PJ.rotuloGrupo(p.grupo)} ${SITUACAO[peso(d, p.id)]}`} placeholder="Buscar prestador ou situação" aoAbrir={(p) => setAberto(p.id)} vazio="Nenhum prestador ativo."
            colunas={[
              { t: "Prestador", v: (p) => p.nome, ord: (p) => p.nome },
              { t: "Grupo", v: (p) => PJ.rotuloGrupo(p.grupo), ord: (p) => PJ.rotuloGrupo(p.grupo), a: "md" },
              { t: "Nota", v: (p) => d.notas.filter((n) => n.prestador_id === p.id).map((n) => n.numero ?? "sem número").join(", ") || "—", a: "sm" },
              { t: "Valor", v: (p) => { const v = valorDe(d, p.id); return v ? reais(v) : "—"; }, ord: (p) => valorDe(d, p.id), direita: true },
              { t: "Situação", v: (p) => <span className={peso(d, p.id) === 0 ? "font-semibold text-coral-700" : undefined}>{SITUACAO[peso(d, p.id)]}</span>, ord: (p) => peso(d, p.id) },
            ]} />
        </>
      )}
      {(() => {
        const p = d?.prestadores.find((x) => x.id === aberto); if (!d || !p) return null;
        const sugs = d.sugestoes.filter((s) => s.prestador_id === p.id);
        const notas = d.notas.filter((n) => n.prestador_id === p.id);
        return (
          <Dialog open onOpenChange={(v) => !v && setAberto(null)} size="md" title={p.nome} description={`${PJ.rotuloGrupo(p.grupo)} · ${mesTitulo(comp)}`}>
              <div className="flex flex-wrap items-center gap-2">
                
                {!notas.length && <Button size="sm" variant="ghost" onClick={() => setAnexar({ prestadorId: p.id, nome: p.nome, sugestaoId: sugs.find((s) => s.status !== "faturada")?.id })}><FileUp className="h-4 w-4" />Anexar XML</Button>}
              </div>
              {sugs.map((s) => (
                <div key={s.id} className="mt-1 flex flex-wrap items-center gap-2 text-sm text-ink-muted">
                  <span className="flex-1">Sugestão: {s.descricao} · <b className="text-ink">{reais(s.valor_centavos)}</b> · até {s.prazo.split("-").reverse().join("/")}</span>
                  <Badge tone={s.status === "faturada" ? TOM.ok : s.status === "enviada" ? TOM.alerta : TOM.neutro}>{s.status === "rascunho" ? "rascunho" : s.status === "enviada" ? "no portal" : "faturada"}</Badge>
                  {s.status !== "faturada" && p.emissao_automatica && <Button size="sm" loading={emitir.isPending && emitir.variables === s.id} onClick={() => emitir.mutate(s.id)}><Zap className="h-4 w-4" />Emitir pelo sistema</Button>}
                </div>
              ))}
              {notas.map((n) => (
                <div key={n.id} className="mt-2 rounded-2xl bg-canvas px-3 py-2 text-sm">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="flex-1">Nota {n.numero ?? "—"} · {reais(n.valor_bruto_centavos)}{n.valor_liquido_centavos !== n.valor_bruto_centavos ? ` · líquido ${reais(n.valor_liquido_centavos)}` : ""} · {n.origem === "emitida" ? "emitida pelo sistema" : "XML recebido"}</span>
                    <Badge tone={FISCAL[n.status_fiscal][1]}>{FISCAL[n.status_fiscal][0]}</Badge>
                    <Badge tone={APROVACAO[n.aprovacao][1]}>{APROVACAO[n.aprovacao][0]}</Badge>
                    {n.pagamento === "pago" && <Badge tone={TOM.ok}>paga</Badge>}
                    {n.xml_url && <a className="text-brand-700 underline" href={n.xml_url} target="_blank" rel="noreferrer">XML</a>}
                    {n.status_fiscal === "autorizada" && n.aprovacao !== "aprovada" && n.pagamento === "pendente" && <Button size="sm" loading={aprovar.isPending && aprovar.variables === n.id} onClick={() => aprovar.mutate(n.id)}>Aprovar</Button>}
                    {n.aprovacao === "pendente" && n.pagamento === "pendente" && <Button size="sm" variant="ghost" onClick={() => setReprovar(n)}>Reprovar</Button>}
                    {n.aprovacao === "aprovada" && n.pagamento === "pendente" && <Button size="sm" variant="ghost" loading={pagar.isPending && pagar.variables === n.id} onClick={() => pagar.mutate(n.id)}>Marcar paga</Button>}
                  </div>
                  {n.divergencias?.length > 0 && <p className="mt-1 text-amber-300">Divergência: {n.divergencias.map((x) => `${x.campo} (esperado ${x.esperado}, veio ${x.recebido})`).join(" · ")}</p>}
                  {n.erro_fiscal && <p className="mt-1 text-coral-700">{n.erro_fiscal}</p>}
                  {n.aprovacao_motivo && <p className="mt-1 text-ink-muted">{n.aprovacao === "reprovada" ? "Motivo da reprovação" : "Aprovação"}: {n.aprovacao_motivo}</p>}
                </div>
              ))}
              {!sugs.length && !notas.length && <p className="mt-1 text-xs text-ink-soft">{p.valor_mensal_centavos ? "Sem sugestão neste mês ainda." : "Sem valor mensal no cadastro: crie a sugestão na ficha ou anexe a nota."}</p>}
          </Dialog>
        );
      })()}
      <Reprovar nota={reprovar} onClose={() => setReprovar(null)} onFeito={recarregar} />
      <AnexarXml alvo={anexar} onClose={() => setAnexar(null)} onFeito={recarregar} />
    </div>
  );
}

const SITUACAO = ["nota para conferir", "para pagar", "falta a nota", "sem valor no mês", "resolvido"];
const valorDe = (d: Mes, id: string) => d.notas.filter((n) => n.prestador_id === id).reduce((t, n) => t + n.valor_bruto_centavos, 0) || d.sugestoes.filter((x) => x.prestador_id === id).reduce((t, x) => t + x.valor_centavos, 0);
/** ordem da lista: nota para aprovar → para pagar → sugestão sem nota → sem nada → resolvido */
function peso(d: Mes, id: string) {
  const ns = d.notas.filter((n) => n.prestador_id === id);
  if (ns.some((n) => n.aprovacao === "pendente" || n.status_fiscal === "rejeitada")) return 0;
  if (ns.some((n) => n.aprovacao === "aprovada" && n.pagamento === "pendente")) return 1;
  if (!ns.length && d.sugestoes.some((s) => s.prestador_id === id)) return 2;
  return ns.length ? 4 : 3;
}

function Reprovar({ nota, onClose, onFeito }: { nota: Nota | null; onClose: () => void; onFeito: () => void }) {
  const [motivo, setMotivo] = useState("");
  const m = useMutation({ mutationFn: () => api.post(`/api/prestadores-pj/notas/${nota!.id}/reprovar`, { motivo }), onSuccess: () => { toast.success("Nota reprovada. O prestador vê o motivo no portal."); setMotivo(""); onClose(); onFeito(); }, onError: (e) => toast.error((e as Error).message) });
  return (
    <Dialog open={!!nota} onOpenChange={(o) => !o && onClose()} size="sm" title="Reprovar nota" footer={<><Button variant="ghost" onClick={onClose}>Cancelar</Button><Button loading={m.isPending} disabled={motivo.trim().length < 3} onClick={() => m.mutate()}>Reprovar</Button></>}>
      <Field label="Motivo" hint="Aparece para o prestador, que precisa cancelar e emitir de novo."><Input autoFocus value={motivo} onChange={(e) => setMotivo(e.target.value)} /></Field>
    </Dialog>
  );
}

function AnexarXml({ alvo, onClose, onFeito }: { alvo: { prestadorId: string; nome: string; sugestaoId?: string } | null; onClose: () => void; onFeito: () => void }) {
  const [xml, setXml] = useState<File | null>(null); const [pdf, setPdf] = useState<File | null>(null);
  const m = useMutation({
    mutationFn: () => { const f = new FormData(); f.set("xml", xml!); if (pdf) f.set("pdf", pdf); if (alvo?.sugestaoId) f.set("sugestao_id", alvo.sugestaoId); return api.post<Nota>(`/api/prestadores-pj/${alvo!.prestadorId}/notas`, f); },
    onSuccess: (n) => { toast.success(n.divergencias?.length ? "Nota registrada com divergência: confira antes de aprovar." : "Nota registrada e bate com o esperado."); setXml(null); setPdf(null); onClose(); onFeito(); },
    onError: (e) => toast.error((e as Error).message),
  });
  return (
    <Dialog open={!!alvo} onOpenChange={(o) => !o && onClose()} size="sm" title={`Anexar nota de ${alvo?.nome ?? ""}`} description="XML da NFS-e de padrão nacional (o arquivo que o Emissor Nacional baixa)."
      footer={<><Button variant="ghost" onClick={onClose}>Cancelar</Button><Button loading={m.isPending} disabled={!xml} onClick={() => m.mutate()}>Enviar</Button></>}>
      <div className="space-y-3">
        <Field label="XML"><Input type="file" accept=".xml,text/xml,application/xml" onChange={(e) => setXml(e.target.files?.[0] ?? null)} /></Field>
        <Field label="PDF (opcional)"><Input type="file" accept=".pdf,application/pdf" onChange={(e) => setPdf(e.target.files?.[0] ?? null)} /></Field>
      </div>
    </Dialog>
  );
}
