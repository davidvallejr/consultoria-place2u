/**
 * Primeiro acesso de uma consultoria nova (white label): o espaço nasce em branco; este cartão guia o admin dela —
 * marca, segmento (+ modelo inicial), equipe, primeiro cliente — até "concluir". Some depois.
 */
import { useState } from "react";
import { Link } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { CheckCircle2, Circle } from "lucide-react";
import { plataforma as P } from "@place2u/domain";
import { api } from "@/lib/api";
import { Button, Card, Select } from "@/components/ui";
import { cn } from "@/lib/cn";

interface Painel { casa: boolean; nome: string; segmento: string | null; usos: string[]; primeiro_acesso_feito: boolean; contagem: { equipe: number; clientes: number; treinos: number } }
export function PrimeiroAcesso() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["consultoria-painel"], queryFn: () => api.get<Painel>("/api/consultoria/painel") });
  const [seg, setSeg] = useState("");
  const salvar = useMutation({ mutationFn: (b: Record<string, unknown>) => api.put<{ criados: number }>("/api/consultoria/primeiro-acesso", b),
    onSuccess: (r, b) => { void qc.invalidateQueries({ queryKey: ["consultoria-painel"] }); void qc.invalidateQueries({ queryKey: ["consultoria"] }); if (b.usos) void qc.invalidateQueries({ queryKey: ["me"] }); if (b.modelo) toast.success(`${r.criados} treino(s) de exemplo na biblioteca.`); if (b.concluir) toast.success("Tudo pronto. Bom trabalho!"); },
    onError: (e) => toast.error((e as Error).message) });
  const d = q.data;
  if (!d || d.casa || d.primeiro_acesso_feito) return null;
  const segmento = seg || d.segmento || "";
  const clientes = d.usos.includes("clientes");
  const passos = [
    { feito: false, titulo: "Para que você vai usar", acao: <EscolherUsos usos={d.usos} salvando={salvar.isPending} salvar={(usos) => salvar.mutate({ usos })} /> },
    { feito: false, titulo: "Sua marca: nome, logo, cor e certificado", acao: <Link to="/cursos" className="text-sm font-semibold text-brand-700 underline">Abrir Escola e certificado</Link> },
    { feito: !!d.segmento, titulo: "Seu tipo de consultoria", acao: (
      <div className="flex flex-wrap items-center gap-2"><Select value={segmento} onChange={(e) => setSeg(e.target.value)} className="h-9 w-auto text-sm"><option value="">Escolha…</option>{P.SEGMENTOS.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}</Select>
        <Button size="sm" disabled={!segmento} loading={salvar.isPending} onClick={() => salvar.mutate({ segmento, modelo: d.contagem.treinos === 0 })}>{d.contagem.treinos === 0 ? "Salvar e criar exemplos" : "Salvar"}</Button></div>) },
    { feito: d.contagem.equipe > 1, titulo: "Sua equipe (consultores, CS, financeiro…)", acao: <Link to="/especialistas" className="text-sm font-semibold text-brand-700 underline">Cadastrar a equipe</Link> },
    ...(clientes ? [{ feito: d.contagem.clientes > 0, titulo: "Seu primeiro cliente", acao: <Link to="/clientes" className="text-sm font-semibold text-brand-700 underline">Cadastrar cliente</Link> }] : []),
    { feito: d.contagem.treinos > 0, titulo: "Sua biblioteca: processos, treinos e aulas", acao: <Link to="/treinos" className="text-sm font-semibold text-brand-700 underline">Abrir a biblioteca</Link> },
  ];
  return (
    <Card className="mb-5 border-brand-300 p-5">
      <h2 className="text-lg font-semibold tracking-tight">Bem-vindo, {d.nome}! Vamos deixar a sua consultoria pronta.</h2>
      <p className="mb-3 text-sm text-ink-muted">O espaço é só seu e nasceu em branco. Em poucos passos você organiza processo, equipe e clientes.</p>
      <ol className="space-y-2">{passos.map((p, i) => (
        <li key={i} className="flex flex-wrap items-center gap-3 rounded-xl bg-canvas px-3 py-2">
          {p.feito ? <CheckCircle2 className="h-5 w-5 text-emerald-400" /> : <Circle className="h-5 w-5 text-ink-soft" />}
          <span className={cn("min-w-0 flex-1 text-sm font-medium", p.feito && "text-ink-muted line-through")}>{p.titulo}</span>{p.acao}
        </li>))}
      </ol>
      <div className="mt-3 flex justify-end"><Button size="sm" variant="outline" loading={salvar.isPending} onClick={() => salvar.mutate({ concluir: true })}>Concluir o primeiro acesso</Button></div>
    </Card>
  );
}

/** clientes, equipe ou os dois: some do menu o que não serve (Contratos, Clientes, Mensagens…) — usado aqui e em Seu plano */
export function EscolherUsos({ usos, salvar, salvando }: { usos: string[]; salvar: (u: string[]) => void; salvando?: boolean }) {
  const [sel, setSel] = useState<string[]>(usos);
  const mudou = sel.length > 0 && sel.slice().sort().join() !== usos.slice().sort().join();
  return (
    <div className="flex flex-wrap items-center gap-3">
      {P.USOS.map((u) => (
        <label key={u.id} className="flex items-center gap-1.5 text-sm">
          <input type="checkbox" checked={sel.includes(u.id)} onChange={(e) => setSel(e.target.checked ? [...sel, u.id] : sel.filter((x) => x !== u.id))} />{u.label}
        </label>))}
      <Button size="sm" disabled={!mudou} loading={salvando} onClick={() => salvar(sel)}>Salvar</Button>
    </div>
  );
}
