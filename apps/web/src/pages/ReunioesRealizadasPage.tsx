/**
 * Reuniões realizadas (/reunioes-realizadas): as calls de venda que já aconteceram (fechamento, comercial, growth),
 * uma linha cada: data, cliente ou lead (tipo e nicho), tipo da reunião, closer, resultado, nota do copiloto,
 * quanto da ficha do CRM está respondido, plano, proposta e o que foi vendido. Clique = card da reunião: resultado, plano do
 * copiloto, a proposta deste cliente (montada com a ficha + plano, editável) e a ficha completa.
 */
import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Copy, Download, ExternalLink, FileText, PenLine, Search } from "lucide-react";
import { proposta as PR } from "@place2u/domain";
import { api } from "@/lib/api";
import { cn } from "@/lib/cn";
import { Badge, Button, Dialog, Input, PageHeader, Select, Spinner } from "@/components/ui";
import { FichaReuniao, ResumoReuniao, type DetalheReuniao } from "@/components/reunioes/FichaReuniao";
import { LinkProposta, PropostaNaSala, baixarProposta, copiarResumo } from "@/components/proposta/PropostaNaSala";
import { abrirHTML } from "@/lib/proposta";

interface Linha { id: string; tipo: string; inicio: string; nome: string; tipo_cliente: string; nicho: string | null; faturamento: string | null; produto_ideal: string | null; closer: string; resultado: string | null; resultado_obs: string | null;
  nota: number | null; ficha_preenchida: number; ficha_total: number; plano_itens: number; vendido: number; crm_link: string | null; tem_anotacoes: boolean; tem_proposta: boolean }
const TIPO: Record<string, string> = { fechamento: "Fechamento", comercial: "Comercial", growth: "Growth" };
const RES_TOM: Record<string, string> = { fechou: "bg-emerald-50 text-emerald-800 ring-emerald-200", proposta: "bg-sky-50 text-sky-800 ring-sky-200", follow_up: "bg-sky-50 text-sky-800 ring-sky-200", remarcar: "bg-amber-50 text-amber-800 ring-amber-200", nao_fechou: "bg-coral-50 text-coral-700 ring-coral-200", no_show: "bg-canvas text-ink-muted ring-line" };
const brl = (c: number) => (c / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });
const quando = (iso: string) => new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" });

export default function ReunioesRealizadasPage() {
  const [dias, setDias] = useState("60"); const [res, setRes] = useState(""); const [q, setQ] = useState(""); const [busca, setBusca] = useState("");
  const [aberta, setAberta] = useState<string | null>(null);
  useEffect(() => { const t = setTimeout(() => setBusca(q), 300); return () => clearTimeout(t); }, [q]);
  const params = new URLSearchParams(Object.entries({ dias, resultado: res, q: busca }).filter(([, v]) => v) as [string, string][]).toString();
  const lista = useQuery({ queryKey: ["reunioes-realizadas", params], queryFn: () => api.get<{ itens: Linha[]; resultados: { k: string; rotulo: string }[] }>(`/api/reunioes/realizadas?${params}`) });
  const rot = Object.fromEntries((lista.data?.resultados ?? []).map((r) => [r.k, r.rotulo]));
  const it = lista.data?.itens ?? [];
  const fechou = it.filter((x) => x.resultado === "fechou").length, semResultado = it.filter((x) => !x.resultado).length;
  const vendido = it.reduce((t, x) => t + x.vendido, 0);

  return (
    <div className="page py-6">
      <PageHeader title="Reuniões realizadas" subtitle="As calls de venda que já aconteceram: ficha do negócio (perguntas do CRM), anotações, resultado, plano e o que foi vendido." />
      <div className="mb-4 grid gap-3 sm:grid-cols-4">
        <Kpi rotulo="Reuniões" valor={String(it.length)} />
        <Kpi rotulo="Fecharam" valor={`${fechou}${it.length ? ` · ${Math.round((fechou * 100) / it.length)}%` : ""}`} tom="text-emerald-700" />
        <Kpi rotulo="Vendido no PlacePay" valor={brl(vendido)} />
        <Kpi rotulo="Sem resultado marcado" valor={String(semResultado)} tom={semResultado ? "text-amber-700" : undefined} onClick={() => setRes("")} />
      </div>
      <div className="card mb-3 flex flex-wrap items-end gap-2 p-3">
        <div className="relative min-w-[220px] flex-1"><Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" /><Input className="pl-9" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cliente, lead, empresa ou closer" /></div>
        <Select value={res} onChange={(e) => setRes(e.target.value)} className="w-48"><option value="">Todos os resultados</option>{(lista.data?.resultados ?? []).map((r) => <option key={r.k} value={r.k}>{r.rotulo}</option>)}</Select>
        <Select value={dias} onChange={(e) => setDias(e.target.value)} className="w-40"><option value="7">últimos 7 dias</option><option value="30">últimos 30 dias</option><option value="60">últimos 60 dias</option><option value="180">últimos 6 meses</option><option value="365">último ano</option></Select>
      </div>
      {!lista.data ? <Spinner /> : !it.length ? <p className="card p-6 text-sm text-ink-muted">Nenhuma reunião de venda realizada neste período.</p> : (
        <div className="card overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-ink-muted"><tr className="border-b border-line">
              <th className="px-4 py-2 font-medium">Data</th><th className="px-2 py-2 font-medium">Cliente / lead</th><th className="hidden px-2 py-2 font-medium md:table-cell">Reunião</th>
              <th className="hidden px-2 py-2 font-medium lg:table-cell">Closer</th><th className="px-2 py-2 font-medium">Resultado</th><th className="hidden px-2 py-2 font-medium sm:table-cell">Ficha CRM</th>
              <th className="hidden px-2 py-2 text-right font-medium lg:table-cell">Vendido</th>
            </tr></thead>
            <tbody className="divide-y divide-line">{it.map((r) => (
              <tr key={r.id} onClick={() => setAberta(r.id)} className="cursor-pointer hover:bg-canvas">
                <td className="whitespace-nowrap px-4 py-2.5">{quando(r.inicio)}</td>
                <td className="max-w-[260px] px-2 py-2.5"><b className="block truncate">{r.nome}</b><span className="block truncate text-xs text-ink-muted">{r.tipo_cliente}{r.nicho ? ` · ${r.nicho}` : ""}{r.faturamento ? ` · ${r.faturamento}` : ""}</span></td>
                <td className="hidden px-2 py-2.5 md:table-cell">{TIPO[r.tipo] ?? r.tipo}{r.nota != null && <span className="block text-xs text-ink-muted">copiloto {r.nota}/100</span>}</td>
                <td className="hidden px-2 py-2.5 lg:table-cell">{r.closer}</td>
                <td className="px-2 py-2.5">{r.resultado ? <Badge tone={RES_TOM[r.resultado]}>{rot[r.resultado] ?? r.resultado}</Badge> : <span className="text-xs text-amber-600">marcar</span>}{r.resultado_obs && <span className="block max-w-[200px] truncate text-[11px] text-ink-muted">{r.resultado_obs}</span>}</td>
                <td className="hidden px-2 py-2.5 sm:table-cell"><div className="h-1.5 w-20 overflow-hidden rounded-full bg-canvas"><div className={cn("h-full rounded-full", r.ficha_preenchida >= 8 ? "bg-emerald-500" : "bg-amber-500")} style={{ width: `${(r.ficha_preenchida * 100) / r.ficha_total}%` }} /></div><span className="text-[11px] text-ink-muted">{r.ficha_preenchida}/{r.ficha_total}{r.plano_itens ? ` · plano ${r.plano_itens}` : ""}{r.tem_anotacoes ? " · notas" : ""}{r.tem_proposta ? " · proposta" : ""}</span></td>
                <td className="hidden whitespace-nowrap px-2 py-2.5 text-right font-semibold lg:table-cell">{r.vendido ? brl(r.vendido) : "—"}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      )}
      <Detalhe id={aberta} onFechar={() => setAberta(null)} />
    </div>
  );
}

function Kpi({ rotulo, valor, tom, onClick }: { rotulo: string; valor: string; tom?: string; onClick?: () => void }) {
  return <button type="button" onClick={onClick} disabled={!onClick} className="card p-4 text-left"><p className="text-xs text-ink-muted">{rotulo}</p><p className={cn("text-2xl font-bold", tom)}>{valor}</p></button>;
}

function Detalhe({ id, onFechar }: { id: string | null; onFechar: () => void }) {
  const q = useQuery({ queryKey: ["reuniao", id], enabled: !!id, queryFn: () => api.get<DetalheReuniao>(`/api/reunioes/${id}`) });
  const d = q.data;
  return (
    <Dialog open={!!id} onOpenChange={(v) => !v && onFechar()} side size="lg" title={d ? d.nome : "Reunião"} description={d ? `${TIPO[d.tipo] ?? d.tipo} · ${quando(d.inicio)} · ${d.closer} · ${d.tipo_cliente}` : undefined}>
      {!d || !id ? <Spinner /> : <div className="space-y-5"><ResumoReuniao d={d} /><PropostaReuniao d={d} /><div className="border-t border-line pt-4"><FichaReuniao eventoId={id} comFicha /></div></div>}
    </Dialog>
  );
}

/** a proposta deste cliente: resumo + abrir/copiar/baixar; "Editar" abre o mesmo editor da sala (salva sozinho na reunião) */
function PropostaReuniao({ d }: { d: DetalheReuniao }) {
  const qc = useQueryClient();
  const [editar, setEditar] = useState(false);
  const [montando, setMontando] = useState(false);
  const p = d.proposta?.dados;
  const atualizar = () => { void qc.invalidateQueries({ queryKey: ["reuniao", d.id] }); void qc.invalidateQueries({ queryKey: ["reunioes-realizadas"] }); };
  const montar = async () => {
    setMontando(true);
    try { const r = await api.get<{ dados: PR.DadosProposta }>(`/api/reunioes/${d.id}/proposta?montar=1`); await api.put(`/api/reunioes/${d.id}/proposta`, { dados: r.dados }); atualizar(); setEditar(true); toast.success("Proposta montada com a ficha e o plano deste cliente."); }
    catch (e) { toast.error((e as Error).message); } finally { setMontando(false); }
  };
  const conta = p ? PR.calcular(p.valores) : null;
  return (
    <div className="border-t border-line pt-4">
      <div className="mb-2 flex items-center justify-between gap-2">
        <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">Proposta</p>
        {p && <Button variant="ghost" size="sm" onClick={() => setEditar((x) => !x)}><PenLine className="h-4 w-4" />{editar ? "Fechar edição" : "Editar"}</Button>}
      </div>
      {!p ? (
        <div className="rounded-xl bg-canvas p-3 text-sm">
          <p className="text-ink-muted">Ainda não há proposta para este cliente. Ela sai montada com a ficha (dor, objetivos, nicho, faturamento, produto, prazo, valor) e o plano do copiloto; depois é só ajustar.</p>
          <Button size="sm" className="mt-2" loading={montando} onClick={montar}><FileText className="h-4 w-4" />Montar proposta deste cliente</Button>
        </div>
      ) : (
        <div className="space-y-2">
          <div className="rounded-xl bg-canvas p-3 text-sm">
            <p className="font-semibold">{PR.nomeProduto(p)} · {p.produto.meses} {p.produto.meses === 1 ? "mês" : "meses"} · {p.cliente.nome}</p>
            {conta && <p className="mt-0.5">{p.valores.entrada_centavos ? `${PR.moeda(p.valores.entrada_centavos)} no aceite + ` : ""}{conta.cronograma.length}x de {PR.moeda(conta.parcela_centavos)} · total <b>{PR.moeda(p.valores.final_centavos)}</b></p>}
            <p className="text-xs text-ink-muted">Vale até {PR.dataBR(p.validade)}{d.proposta?.em ? ` · salva ${new Date(d.proposta.em).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Sao_Paulo" })}` : ""}</p>
          </div>
          {!editar && <LinkProposta eventoId={d.id} d={p} inicial={d.proposta?.link ?? null} telefone={d.contato?.telefone} />}
          {!editar && <div className="flex flex-wrap gap-1">
            <Button variant="ghost" size="sm" onClick={() => abrirHTML(PR.renderPropostaHTML(p))}><ExternalLink className="h-4 w-4" />Abrir</Button>
            <Button variant="ghost" size="sm" onClick={() => void copiarResumo(p)}><Copy className="h-4 w-4" />Resumo WhatsApp</Button>
            <Button variant="ghost" size="sm" onClick={() => baixarProposta(p)}><Download className="h-4 w-4" />Baixar</Button>
          </div>}
        </div>
      )}
      {editar && p && <div className="mt-3"><PropostaNaSala eventoId={d.id} p2p={false} naSala={false} onSalvou={atualizar} telefone={d.contato?.telefone} /></div>}
    </div>
  );
}
