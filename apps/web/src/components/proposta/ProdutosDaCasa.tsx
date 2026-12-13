/** Os quatro produtos da casa: Mentoria, Place Start, Place Prime e Assessoria. A gestão define preço, duração e o que inclui. */
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Pencil } from "lucide-react";
import { toast } from "sonner";
import { proposta as P } from "@place2u/domain";
import { api } from "@/lib/api";
import { Button, Dialog, Field, Input, Textarea } from "@/components/ui";
import { BotaoHistorico } from "@/components/Historico";
import { Dinheiro } from "@/components/proposta/Dinheiro";
import { cn } from "@/lib/cn";

export const useProdutosDaCasa = () => useQuery({ queryKey: ["produtos-venda"], queryFn: () => api.get<{ itens: P.ProdutoVenda[]; edita: boolean }>("/api/propostas/produtos"), staleTime: 60_000 });
const E = (xs: string[]) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} e ${xs.at(-1)}`);
function precoDe(p: P.ProdutoVenda): string {
  const c = P.calcular({ ...p, entrada_meio: "", primeira_parcela: "2026-01-01" });
  return `${p.meses} ${p.meses === 1 ? "mês" : "meses"}, ${P.moeda(p.final_centavos)}${p.parcelas > 1 ? ` em ${p.entrada_centavos ? `${P.moeda(p.entrada_centavos)} + ` : ""}${p.parcelas}x de ${P.moeda(c.parcela_centavos)}` : ""}`;
}

export function ProdutosDaCasa({ d, escolher, compacto }: { d: P.DadosProposta; escolher: (p: P.ProdutoVenda) => void; compacto?: boolean }) {
  const q = useProdutosDaCasa(), [edita, setEdita] = useState<P.ProdutoVenda | null>(null);
  const itens = q.data?.itens ?? P.PRODUTOS_VENDA;
  return (
    <>
      <div className={cn("grid gap-2", !compacto && "sm:grid-cols-2")} role="radiogroup" aria-label="Produto">
        {itens.map((p) => {
          const on = d.produto.linha === p.id, falta = P.faltaNoProduto(p);
          return (
            <div key={p.id} className={cn("relative rounded-2xl border bg-surface transition", on ? "border-ink ring-1 ring-ink" : "border-line hover:border-ink-soft")}>
              <button type="button" role="radio" aria-checked={on} onClick={() => escolher(p)} className={cn("flex h-full w-full flex-col items-start justify-start text-left", compacto ? "px-3 py-2" : "p-4", q.data?.edita && !compacto && "pr-12")}>
                <span className="block font-semibold">{p.nome}</span>
                {!compacto && p.resumo && <span className="mt-0.5 block text-sm text-ink-muted">{p.resumo}</span>}
                <span className={cn("mt-1 block text-sm", falta.length ? "text-coral-700" : "text-ink-muted")}>{falta.length ? `Falta ${E(falta)}` : precoDe(p)}</span>
              </button>
              {q.data?.edita && !compacto && <Button size="sm" variant="ghost" className="absolute right-2 top-2" aria-label={`Editar ${p.nome}`} title="Editar produto" onClick={() => setEdita(p)}><Pencil className="h-4 w-4" /></Button>}
            </div>
          );
        })}
      </div>
      {edita && <EditarProduto p={edita} fechar={() => setEdita(null)} salvou={(p) => { if (d.produto.linha === p.id) escolher(p); }} />}
    </>
  );
}

function EditarProduto({ p, fechar, salvou }: { p: P.ProdutoVenda; fechar: () => void; salvou: (p: P.ProdutoVenda) => void }) {
  const [f, setF] = useState(p), [inclui, setInclui] = useState(p.inclui.map((i) => (i.texto ? `${i.titulo}: ${i.texto}` : i.titulo)).join("\n")), qc = useQueryClient();
  const salvar = useMutation({
    mutationFn: async () => {
      const novo: P.ProdutoVenda = { ...f, inclui: inclui.split("\n").map((l) => l.trim()).filter(Boolean).map((l) => { const i = l.indexOf(":"); return i > 0 ? { titulo: l.slice(0, i).trim(), texto: l.slice(i + 1).trim() } : { titulo: l, texto: "" }; }) };
      const { id, ...corpo } = novo; await api.put(`/api/propostas/produtos/${id}`, corpo); return novo;
    },
    onSuccess: (n) => { toast.success("Produto salvo. Já vale para todo o time."); void qc.invalidateQueries({ queryKey: ["produtos-venda"] }); salvou(n); fechar(); }, onError: (e) => toast.error((e as Error).message),
  });
  return (
    <Dialog open onOpenChange={(v) => !v && fechar()} title={`Editar ${p.nome}`} footer={<><BotaoHistorico className="mr-auto" url={`/api/propostas/produtos/${p.id}/historico`} /><Button loading={salvar.isPending} disabled={f.nome.trim().length < 2} onClick={() => salvar.mutate()}>Salvar para todos</Button></>}>
      <div className="space-y-4">
        <Field label="Nome do produto"><Input value={f.nome} maxLength={60} onChange={(e) => setF({ ...f, nome: e.target.value })} /></Field>
        <Field label="Em uma frase"><Input value={f.resumo} maxLength={200} placeholder="O que é e para quem serve" onChange={(e) => setF({ ...f, resumo: e.target.value })} /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Duração em meses"><Input type="number" min={0} max={24} value={f.meses || ""} onChange={(e) => setF({ ...f, meses: Math.min(24, Number(e.target.value) || 0) })} /></Field>
          <Field label="Parcelas do restante"><Input type="number" min={1} max={24} value={f.parcelas} onChange={(e) => setF({ ...f, parcelas: Math.min(24, Number(e.target.value) || 1) })} /></Field>
          <Field label="Valor de tabela (R$)"><Dinheiro valor={f.tabela_centavos} onChange={(c) => setF({ ...f, tabela_centavos: c })} /></Field>
          <Field label="Condição especial (R$)"><Dinheiro valor={f.final_centavos} onChange={(c) => setF({ ...f, final_centavos: c })} /></Field>
          <Field label="Entrada (R$)"><Dinheiro valor={f.entrada_centavos} onChange={(c) => setF({ ...f, entrada_centavos: c })} /></Field>
        </div>
        <Field label="O que inclui" hint="Um por linha. Depois dos dois pontos vai a explicação. Exemplo: Reunião semanal: 1 hora com o consultor."><Textarea rows={7} value={inclui} onChange={(e) => setInclui(e.target.value)} /></Field>
      </div>
    </Dialog>
  );
}
