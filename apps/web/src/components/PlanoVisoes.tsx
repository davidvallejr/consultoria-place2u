/**
 * Visões do plano do cliente (como no Notion): Quadro por frente · Kanban (A fazer · Fazendo · Revisar · Feito) · Tabela ·
 * Relatório do que foi orientado e entregue. Usada na ficha do consultor e no painel do cliente.
 */
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Printer } from "lucide-react";
import { api } from "@/lib/api";
import { dayMonth } from "@/lib/format";
import { Badge, Button, Input, Spinner, Tabs } from "@/components/ui";
import { cn } from "@/lib/cn";
import { ListaTarefas } from "@/components/cliente/ListaTarefas";
import { useConsultoria } from "@/lib/consultoria";
import { PlanoAcao, RESP_TXT, TarefaCard, progresso, type Tarefa } from "@/components/PlanoAcao";
import { ANDAMENTO_TXT, RESULTADO_TXT, type Andamento } from "@/components/TarefaPagina";

type Coluna = Andamento | "feito";
const COLUNAS: { id: Coluna; t: string; cor: string }[] = [
  { id: "a_fazer", t: ANDAMENTO_TXT.a_fazer, cor: "bg-ink-soft" }, { id: "fazendo", t: ANDAMENTO_TXT.fazendo, cor: "bg-sky-500" },
  { id: "revisar", t: ANDAMENTO_TXT.revisar, cor: "bg-amber-500" }, { id: "feito", t: "Feito", cor: "bg-emerald-500" },
];
export const colunaDe = (t: Tarefa): Coluna => (t.status === "feita" ? "feito" : t.andamento ?? "a_fazer");
const hoje = () => new Date().toISOString().slice(0, 10);

export function Kanban({ tarefas, onAbrir, onMover }: { tarefas: Tarefa[]; onAbrir: (t: Tarefa) => void; onMover?: (t: Tarefa, c: Coluna) => void }) {
  const [sobre, setSobre] = useState<Coluna | null>(null);
  return (
    <div className="-mx-1 flex gap-3 overflow-x-auto px-1 pb-2">
      {COLUNAS.map((c) => {
        const ts = tarefas.filter((t) => colunaDe(t) === c.id);
        return (
          <div key={c.id} onDragOver={(e) => { if (onMover) { e.preventDefault(); setSobre(c.id); } }} onDragLeave={() => setSobre(null)}
            onDrop={(e) => { setSobre(null); const t = tarefas.find((x) => x.id === e.dataTransfer.getData("text/plain")); if (t && onMover && colunaDe(t) !== c.id) onMover(t, c.id); }}
            className={cn("flex w-64 shrink-0 flex-col gap-2 rounded-2xl bg-canvas p-2 transition sm:w-auto sm:flex-1", sobre === c.id && "ring-2 ring-brand-400")}>
            <p className="flex items-center gap-2 px-1 text-xs font-semibold uppercase tracking-wide text-ink-soft"><span className={cn("h-2 w-2 rounded-full", c.cor)} />{c.t}<span className="ml-auto rounded-full bg-surface px-1.5 normal-case">{ts.length}</span></p>
            {ts.map((t) => <div key={t.id} draggable={!!onMover} onDragStart={(e) => e.dataTransfer.setData("text/plain", t.id)} className={cn(onMover && "cursor-grab active:cursor-grabbing")}><TarefaCard t={t} compacto onClick={() => onAbrir(t)} /></div>)}
            {!ts.length && <p className="px-1 py-3 text-center text-[11px] text-ink-soft">—</p>}
          </div>
        );
      })}
    </div>
  );
}

type Ordem = "titulo" | "frente" | "responsavel" | "prazo" | "andamento" | "progresso";
export function Tabela({ tarefas, onAbrir, nomeConsultor }: { tarefas: Tarefa[]; onAbrir: (t: Tarefa) => void; nomeConsultor?: string }) {
  const [ordem, setOrdem] = useState<{ c: Ordem; asc: boolean }>({ c: "prazo", asc: true });
  const col = COLUNAS.map((c) => c.id);
  const linhas = useMemo(() => {
    const v = (t: Tarefa): string | number => ordem.c === "progresso" ? progresso(t) : ordem.c === "andamento" ? col.indexOf(colunaDe(t)) : ordem.c === "prazo" ? String(t.prazo ?? "9999") : String(t[ordem.c] ?? "");
    return [...tarefas].sort((a, b) => (v(a) < v(b) ? -1 : v(a) > v(b) ? 1 : 0) * (ordem.asc ? 1 : -1));
  }, [tarefas, ordem]); // eslint-disable-line react-hooks/exhaustive-deps
  const Th = ({ c, t, className }: { c: Ordem; t: string; className?: string }) => <th className={cn("cursor-pointer select-none px-2 py-2 text-left font-semibold hover:text-ink", className)} onClick={() => setOrdem((o) => ({ c, asc: o.c === c ? !o.asc : true }))}>{t}{ordem.c === c ? (ordem.asc ? " ↑" : " ↓") : ""}</th>;
  return (
    <div className="overflow-x-auto rounded-2xl border border-line">
      <table className="w-full min-w-[640px] text-sm">
        <thead className="bg-canvas text-xs uppercase tracking-wide text-ink-soft"><tr><Th c="titulo" t="Tarefa" /><Th c="frente" t="Frente" /><Th c="responsavel" t="Quem" /><Th c="prazo" t="Prazo" /><Th c="andamento" t="Status" /><Th c="progresso" t="Checklist" /><th className="px-2 py-2 text-left font-semibold">Revisão</th></tr></thead>
        <tbody>
          {linhas.map((t) => {
            const c = colunaDe(t), atr = t.status === "aberta" && !!t.prazo && String(t.prazo).slice(0, 10) < hoje(), rev = t.ultima_revisao ? RESULTADO_TXT[t.ultima_revisao.resultado] : null;
            return (
              <tr key={t.id} className="border-t border-line hover:bg-canvas/60">
                <td className="px-2 py-2"><button type="button" onClick={() => onAbrir(t)} className="text-left font-semibold hover:text-brand-700 hover:underline">{t.titulo}</button></td>
                <td className="px-2 py-2 text-ink-muted">{t.frente ?? "Geral"}</td>
                <td className="px-2 py-2 text-ink-muted">{t.responsavel === "especialista" && nomeConsultor ? nomeConsultor : RESP_TXT[t.responsavel]}</td>
                <td className={cn("px-2 py-2", atr ? "font-semibold text-coral-700" : "text-ink-muted")}>{t.prazo ? dayMonth(String(t.prazo).slice(0, 10)) : "—"}{atr && " · atrasada"}</td>
                <td className="px-2 py-2"><Badge>{COLUNAS.find((x) => x.id === c)!.t}</Badge></td>
                <td className="px-2 py-2"><div className="flex items-center gap-2"><div className="h-1.5 w-16 overflow-hidden rounded-full bg-canvas"><div className="h-full bg-emerald-500" style={{ width: `${progresso(t)}%` }} /></div><span className="text-xs text-ink-muted">{t.passos?.length ? `${t.passos.filter((p) => p.feito).length}/${t.passos.length}` : "—"}</span></div></td>
                <td className="px-2 py-2">{rev ? <Badge tone={rev.tone}>{rev.ic} {rev.t}</Badge> : <span className="text-ink-soft">—</span>}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export interface RelatorioItem { id: string; titulo: string; responsavel: string; frente: string | null; prazo: string | null; status: string; andamento: string; criado_em: string; concluida_em: string | null; checklist: { feitos: number; total: number }; orientacoes: { em: string; simulado: boolean }[]; vista_em: string | null; ultima_revisao: { em: string; resultado: string; observacao: string | null; por: string | null } | null }
export interface Relatorio { resumo: { cliente: { total: number; feitas: number; atrasadas: number; nao_feitas_revisadas: number }; place2u: { total: number; feitas: number }; orientacoes_enviadas: number }; itens: RelatorioItem[] }
const dataCurta = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "2-digit" }) : "—");

/** Relatório do que foi orientado e entregue no período (imprime/vira PDF pelo navegador). */
export function RelatorioPlano({ url, chave }: { url: string; chave: string }) {
  const marca = useConsultoria().data?.marca.nome ?? "Place2u";
  const [de, setDe] = useState(""), [ate, setAte] = useState("");
  const q = useQuery({ queryKey: ["relatorio-plano", chave, de, ate], queryFn: () => api.get<Relatorio>(`${url}${url.includes("?") ? "&" : "?"}${new URLSearchParams({ ...(de && { de }), ...(ate && { ate }) })}`) });
  if (!q.data) return <Spinner />;
  const { resumo: r, itens } = q.data;
  const grupos: [string, RelatorioItem[]][] = [["Entregue pelo cliente", itens.filter((i) => i.responsavel === "cliente" && i.status === "feita")], ["Pendente do cliente", itens.filter((i) => i.responsavel === "cliente" && i.status !== "feita")], ["Entregue pela Place2u", itens.filter((i) => i.responsavel !== "cliente" && i.status === "feita")], ["Em andamento pela Place2u", itens.filter((i) => i.responsavel !== "cliente" && i.status !== "feita")]];
  return (
    <div className="space-y-4 print:text-black">
      <div className="flex flex-wrap items-end gap-2 print:hidden">
        <label className="text-xs text-ink-muted">De<Input type="date" value={de} onChange={(e) => setDe(e.target.value)} className="h-8 text-xs" /></label>
        <label className="text-xs text-ink-muted">Até<Input type="date" value={ate} onChange={(e) => setAte(e.target.value)} className="h-8 text-xs" /></label>
        <Button size="sm" variant="outline" className="ml-auto" onClick={() => window.print()}><Printer className="h-4 w-4" />Imprimir / PDF</Button>
      </div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {[["Deveres do cliente feitos", `${r.cliente.feitas}/${r.cliente.total}`], ["Atrasados", String(r.cliente.atrasadas)], [`Entregas da ${marca}`, `${r.place2u.feitas}/${r.place2u.total}`], ["Orientações enviadas", String(r.orientacoes_enviadas)]].map(([l, v]) => <div key={l} className="rounded-2xl bg-canvas p-3"><p className="text-[11px] uppercase text-ink-soft">{l}</p><p className="text-xl font-bold">{v}</p></div>)}
      </div>
      {grupos.filter(([, is]) => is.length).map(([g, is]) => (
        <section key={g} className="break-inside-avoid">
          <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-ink-soft">{g} · {is.length}</p>
          <ul className="divide-y divide-line rounded-2xl border border-line">
            {is.map((i) => { const rev = i.ultima_revisao ? RESULTADO_TXT[i.ultima_revisao.resultado] : null; return (
              <li key={i.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2 text-sm">
                <span className="min-w-0 flex-1 font-semibold">{i.titulo}</span>
                <span className="text-xs text-ink-muted">{i.status === "feita" ? `feito em ${dataCurta(i.concluida_em)}` : `prazo ${i.prazo ? `${String(i.prazo).slice(8, 10)}/${String(i.prazo).slice(5, 7)}/${String(i.prazo).slice(2, 4)}` : "—"}`}</span>
                {i.checklist.total > 0 && <span className="text-xs text-ink-muted">checklist {i.checklist.feitos}/{i.checklist.total}</span>}
                {i.orientacoes.length > 0 && <span className="text-xs text-ink-muted">📲 {i.orientacoes.length}× WhatsApp</span>}
                {i.vista_em && <span className="text-xs text-ink-muted">👁 {dataCurta(i.vista_em)}</span>}
                {rev && <Badge tone={rev.tone}>{rev.ic} {rev.t}</Badge>}
                {i.ultima_revisao?.observacao && <p className="w-full text-xs text-ink-muted">“{i.ultima_revisao.observacao}”</p>}
              </li>); })}
          </ul>
        </section>
      ))}
      {!itens.length && <p className="text-sm text-ink-muted">Nada no período.</p>}
    </div>
  );
}

type Visao = "lista" | "quadro" | "kanban" | "tabela" | "relatorio";
/** Abas do plano. `onMover` (só equipe) habilita arrastar no Kanban. */
export function PlanoVisoes({ tarefas, onAbrir, onMover, relatorioUrl, chave, nomeConsultor, titulo, cliente, lista }: { /** equipe: a lista que se edita no lugar */ lista?: React.ReactNode; /** painel do cliente: abre em lista simples */ cliente?: boolean; tarefas: Tarefa[]; onAbrir: (t: Tarefa) => void; onMover?: (t: Tarefa, c: Coluna) => void; relatorioUrl: string; chave: string; nomeConsultor?: string; titulo?: string }) {
  const guardado = cliente ? "plano-visao-cliente" : "plano-visao-equipe", padrao: Visao = "lista";
  const [v, setV] = useState<Visao>(() => { try { return (localStorage.getItem(guardado) as Visao) || padrao; } catch { return padrao; } });
  const mudar = (x: Visao) => { setV(x); try { localStorage.setItem(guardado, x); } catch { /* sem storage */ } };
  return (
    <div>
      <Tabs value={v} onChange={mudar} className="mb-3 print:hidden" items={cliente ? [{ value: "lista", label: "Lista" }, { value: "kanban", label: "Quadro" }, { value: "relatorio", label: "Relatório" }] : [{ value: "lista", label: "Lista" }, { value: "kanban", label: "Quadro" }, { value: "tabela", label: "Tabela" }, { value: "quadro", label: "Por frente" }, { value: "relatorio", label: "Relatório" }]} />
      {v === "lista" && (lista ?? <ListaTarefas tarefas={tarefas} onAbrir={onAbrir} nomeConsultor={nomeConsultor} />)}
      {v === "quadro" && <PlanoAcao tarefas={tarefas} onAbrir={onAbrir} titulo={titulo} />}
      {v === "kanban" && <Kanban tarefas={tarefas} onAbrir={onAbrir} onMover={onMover} />}
      {v === "tabela" && <Tabela tarefas={tarefas} onAbrir={onAbrir} nomeConsultor={nomeConsultor} />}
      {v === "relatorio" && <RelatorioPlano url={relatorioUrl} chave={chave} />}
    </div>
  );
}
