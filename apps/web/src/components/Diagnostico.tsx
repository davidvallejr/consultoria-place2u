/**
 * "Avaliação física" da conta (MFIT): a cada reunião o consultor registra vendas, reputação, anúncios e ACOS por canal.
 * `Evolucao` desenha a série em CSS puro (barras por registro) — sem biblioteca de gráfico.
 */
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { CANAIS, type Canal } from "@/lib/agenda";
import { dayMonth, money } from "@/lib/format";
import { Button, Field, Input, Select, Textarea } from "@/components/ui";
import { cn } from "@/lib/cn";

export interface Diag { id?: string; canal: Canal; vendas: number | string | null; reputacao: number | null; anuncios: number | null; acos: number | string | null; nota: number | null; observacao: string | null; registrado_em: string; evento_id?: string | null }
export const METRICAS = [
  { key: "vendas", label: "Vendas (R$)", fmt: (v: number) => money(v, false) },
  { key: "reputacao", label: "Reputação", fmt: (v: number) => `${v}/100` },
  { key: "anuncios", label: "Anúncios", fmt: (v: number) => String(v) },
  { key: "acos", label: "ACOS %", fmt: (v: number) => `${v}%` },
  { key: "nota", label: "Nota", fmt: (v: number) => `${v}/10` },
] as const;
type Metrica = (typeof METRICAS)[number]["key"];
const canalTxt = (c: string) => CANAIS.find((x) => x.value === c)?.label ?? c;

/** Gráfico de evolução: uma barra por registro do canal escolhido; ACOS "melhor" é menor, o resto maior. */
export function Evolucao({ itens, compacto }: { itens: Diag[]; compacto?: boolean }) {
  const canais = [...new Set(itens.map((d) => d.canal))];
  const [canal, setCanal] = useState<string>(canais[0] ?? "");
  const [metrica, setMetrica] = useState<Metrica>("vendas");
  if (!itens.length) return <p className="rounded-2xl border border-dashed border-line px-3 py-4 text-center text-sm text-ink-muted">Nenhum diagnóstico ainda. O consultor registra os números do canal a cada reunião.</p>;
  const serie = itens.filter((d) => d.canal === (canal || canais[0])).map((d) => ({ d, v: d[metrica] == null ? null : Number(d[metrica]) }));
  const max = Math.max(1, ...serie.map((s) => s.v ?? 0));
  const m = METRICAS.find((x) => x.key === metrica)!;
  const primeiro = serie.find((s) => s.v != null)?.v, ultimo = [...serie].reverse().find((s) => s.v != null)?.v;
  const delta = primeiro != null && ultimo != null && primeiro !== 0 ? Math.round((100 * (ultimo - primeiro)) / Math.abs(primeiro)) : null;
  const bom = delta == null ? null : metrica === "acos" ? delta <= 0 : delta >= 0;
  return (
    <div>
      <div className="mb-2 flex flex-wrap items-center gap-1.5">
        {canais.map((c) => <button key={c} type="button" onClick={() => setCanal(c)} className={cn("chip h-7 px-2.5 text-xs max-sm:h-9 max-sm:px-3.5 max-sm:text-sm", (canal || canais[0]) === c && "chip-on")}>{canalTxt(c)}</button>)}
        <span className="mx-1 text-ink-soft max-sm:hidden">·</span>
        {METRICAS.map((x) => <button key={x.key} type="button" onClick={() => setMetrica(x.key)} className={cn("rounded-full px-2 py-0.5 text-xs font-semibold max-sm:px-3 max-sm:py-2 max-sm:text-sm", metrica === x.key ? "bg-ink text-canvas" : "text-ink-muted hover:bg-canvas")}>{x.label}</button>)}
        {delta != null && <span className={cn("ml-auto rounded-full px-2 py-0.5 text-xs font-bold", bom ? "bg-emerald-950/50 text-emerald-300" : "bg-coral-950 text-coral-700")}>{delta > 0 ? "+" : ""}{delta}% desde o 1º registro</span>}
      </div>
      <div className={cn("flex items-end gap-1 overflow-x-auto rounded-2xl bg-canvas px-3 pt-3", compacto ? "h-28" : "h-40")}>
        {serie.map(({ d, v }, i) => (
          <div key={d.id ?? i} className="flex min-w-[44px] flex-1 flex-col items-center justify-end gap-1 self-stretch" title={`${dayMonth(d.registrado_em)} · ${v == null ? "sem registro" : m.fmt(v)}${d.observacao ? `\n${d.observacao}` : ""}`}>
            <span className="text-[10px] font-semibold tabular-nums text-ink-muted">{v == null ? "—" : m.fmt(v)}</span>
            <div className="relative min-h-0 w-full flex-1"><div data-barra className="absolute inset-x-0 bottom-0 rounded-t-md" style={{ height: `${v == null ? 2 : Math.max(4, (100 * v) / max)}%`, background: v == null ? "#cbd5e1" : "#0d607d" }} /></div>
            <span className="pb-2 text-[10px] text-ink-soft">{dayMonth(d.registrado_em)}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

/** Formulário do pós-reunião: um registro por canal; salvar de novo corrige. */
export function RegistrarDiagnostico({ eventoId, contratoId }: { eventoId: string; contratoId: string }) {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["diagnosticos", contratoId], queryFn: () => api.get<{ canais: Canal[]; items: Diag[] }>(`/api/contratos/${contratoId}/diagnosticos`) });
  const jaDesta = (q.data?.items ?? []).filter((d) => d.evento_id === eventoId);
  const [f, setF] = useState<{ canal: Canal; vendas: string; reputacao: string; anuncios: string; acos: string; nota: string; observacao: string }>({ canal: "ML", vendas: "", reputacao: "", anuncios: "", acos: "", nota: "", observacao: "" });
  const num = (s: string) => (s.trim() === "" ? null : Number(s.replace(",", ".")));
  const salvar = useMutation({
    mutationFn: () => api.post(`/api/eventos/${eventoId}/diagnostico`, { canal: f.canal, vendas: num(f.vendas), reputacao: num(f.reputacao), anuncios: num(f.anuncios), acos: num(f.acos), nota: num(f.nota), observacao: f.observacao.trim() || null }),
    onSuccess: () => { toast.success(`Diagnóstico ${canalTxt(f.canal)} registrado.`); qc.invalidateQueries({ queryKey: ["diagnosticos", contratoId] }); qc.invalidateQueries({ queryKey: ["ficha-cliente"] }); },
    onError: (e) => toast.error((e as Error).message),
  });
  const canais = q.data?.canais?.length ? CANAIS.filter((c) => q.data!.canais.includes(c.value)) : CANAIS;
  return (
    <div className="rounded-2xl bg-canvas p-3">
      <div className="flex flex-wrap items-center gap-2"><span className="font-medium">Diagnóstico da conta</span><span className="text-xs text-ink-muted">números do canal nesta reunião · vira a evolução na ficha e no link do cliente</span></div>
      {jaDesta.length > 0 && <p className="mt-1 text-xs text-emerald-300">Registrado nesta reunião: {jaDesta.map((d) => `${canalTxt(d.canal)}${d.nota != null ? ` (nota ${d.nota})` : ""}`).join(", ")}.</p>}
      <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3">
        <Field label="Canal"><Select value={f.canal} onChange={(e) => setF({ ...f, canal: e.target.value as Canal })} className="h-9 text-xs">{canais.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}{!q.data?.canais?.length ? null : <option value="" disabled>──</option>}</Select></Field>
        <Field label="Vendas no mês (R$)"><Input inputMode="decimal" value={f.vendas} onChange={(e) => setF({ ...f, vendas: e.target.value })} className="h-9 text-xs" /></Field>
        <Field label="Reputação (0–100)"><Input type="number" min={0} max={100} value={f.reputacao} onChange={(e) => setF({ ...f, reputacao: e.target.value })} className="h-9 text-xs" /></Field>
        <Field label="Anúncios ativos"><Input type="number" min={0} value={f.anuncios} onChange={(e) => setF({ ...f, anuncios: e.target.value })} className="h-9 text-xs" /></Field>
        <Field label="ACOS (%)"><Input inputMode="decimal" value={f.acos} onChange={(e) => setF({ ...f, acos: e.target.value })} className="h-9 text-xs" /></Field>
        <Field label="Nota geral (0–10)"><Input type="number" min={0} max={10} value={f.nota} onChange={(e) => setF({ ...f, nota: e.target.value })} className="h-9 text-xs" /></Field>
      </div>
      <Field label="Observação" className="mt-2"><Textarea value={f.observacao} onChange={(e) => setF({ ...f, observacao: e.target.value })} className="min-h-[48px] text-xs" placeholder="Ex.: reputação caiu por atraso de envio; 12 anúncios sem foto 7." /></Field>
      <div className="mt-2 flex justify-end"><Button size="sm" className="h-8" loading={salvar.isPending} onClick={() => salvar.mutate()}>Registrar</Button></div>
    </div>
  );
}
