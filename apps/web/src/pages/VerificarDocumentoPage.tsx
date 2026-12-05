/** /verificar/:codigo — autenticidade de um contrato assinado: status, signatário (mascarado), hashes, trilha encadeada e eventos. */
import { useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { BadgeCheck, CheckCircle2, Fingerprint, ShieldCheck, XCircle } from "lucide-react";
import { api } from "@/lib/api";
import { Logo } from "@/components/Logo";
import { Button, Input, Spinner } from "@/components/ui";
import { cn } from "@/lib/cn";

interface Verificacao {
  codigo: string; contrato: string; versao: number; titulo: string; status: string; empresa: string; consultor: string; periodo: { inicio: string; fim: string };
  signatario: { nome: string; whatsapp: string | null; metodo: string; autenticacao: string; em: string };
  hash_documento: string; hash_evidencias: string | null; trilha_integra: boolean; eventos: { seq: number; tipo: string; rotulo: string; em: string }[]; versao_mais_nova: { codigo: string; status: string } | null;
}
const quando = (iso: string) => new Date(iso).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" });
const br = (d: string) => d.split("-").reverse().join("/");
const STATUS: Record<string, { t: string; c: string }> = {
  assinado: { t: "Assinado e válido", c: "border-emerald-900 bg-emerald-950/50 text-emerald-300" },
  desatualizado: { t: "Assinado e válido · há versão mais nova", c: "border-amber-900 bg-amber-950/50 text-amber-300" },
  revogado: { t: "Revogado", c: "border-coral-900 bg-coral-950 text-coral-700" },
};

export default function VerificarDocumentoPage() {
  const { codigo = "" } = useParams();
  const nav = useNavigate();
  const [busca, setBusca] = useState(codigo);
  const q = useQuery({ queryKey: ["verificar", codigo], queryFn: () => api.get<Verificacao>(`/api/public/verificar/${codigo}`), enabled: !!codigo, retry: false });
  const v = q.data;
  return (
    <div className="min-h-dvh bg-canvas">
      <header className="border-b border-line bg-surface"><div className="mx-auto flex h-16 max-w-3xl items-center px-4"><Logo /></div></header>
      <main className="mx-auto max-w-3xl space-y-4 px-4 pb-16 pt-5">
        <h1 className="flex items-center gap-2 text-2xl font-bold"><ShieldCheck className="h-7 w-7 text-brand-700" />Verificar documento</h1>
        <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (busca.trim()) nav(`/verificar/${busca.trim().toUpperCase()}`); }}>
          <Input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="P2U-XXXX-XXXX-XXXX" className="h-12 flex-1 font-mono uppercase" /><Button type="submit" className="h-12">Verificar</Button>
        </form>
        {!codigo && <p className="text-sm text-ink-muted">Digite o código de verificação que o cliente recebeu ao assinar.</p>}
        {q.isLoading && <div className="flex h-40 items-center justify-center"><Spinner className="h-7 w-7" /></div>}
        {q.error && <div className="rounded-3xl border border-coral-900 bg-coral-950 p-5 text-coral-700"><XCircle className="mb-1 h-6 w-6" /><b>{(q.error as Error).message}</b><p className="text-sm">Confira o código e tente de novo.</p></div>}
        {v && (
          <>
            <section className={cn("rounded-3xl border-2 p-5", STATUS[v.status]?.c ?? "border-line bg-surface")}>
              <div className="flex items-center gap-3"><BadgeCheck className="h-9 w-9 shrink-0" /><div><p className="text-lg font-bold">{STATUS[v.status]?.t ?? v.status}</p><p className="text-sm">{v.titulo} {v.contrato} · versão {v.versao} · {v.empresa} · {v.consultor} · {br(v.periodo.inicio)} a {br(v.periodo.fim)}</p></div></div>
              {v.versao_mais_nova && <p className="mt-2 text-sm">Existe a versão {v.versao_mais_nova.codigo} ({v.versao_mais_nova.status === "assinado" ? "assinada" : "aguardando assinatura"}). Esta continua válida para o que foi assinado nela.</p>}
            </section>
            <section className="card p-5">
              <h2 className="font-bold">Signatário</h2>
              <div className="mt-2 rounded-2xl border border-line p-3 text-sm"><p className="font-semibold">{v.signatario.nome}</p>{v.signatario.whatsapp && <p className="text-ink-muted">WhatsApp {v.signatario.whatsapp} · {v.signatario.autenticacao}</p>}<p className="text-ink-muted">{v.signatario.metodo} · {quando(v.signatario.em)}</p></div>
            </section>
            <section className="card space-y-2 p-5 text-sm">
              <h2 className="font-bold">Integridade</h2>
              <p className="flex items-center gap-2">{v.trilha_integra ? <CheckCircle2 className="h-4 w-4 text-emerald-400" /> : <XCircle className="h-4 w-4 text-coral-600" />}Trilha de auditoria {v.trilha_integra ? "íntegra (encadeada por hash)" : "com quebra"}</p>
              <p className="break-all"><Fingerprint className="mr-1 inline h-4 w-4" />Documento (SHA-256): <span className="font-mono text-xs">{v.hash_documento}</span></p>
              {v.hash_evidencias && <p className="break-all"><Fingerprint className="mr-1 inline h-4 w-4" />Evidências da assinatura (SHA-256): <span className="font-mono text-xs">{v.hash_evidencias}</span></p>}
            </section>
            <section className="card p-5"><h2 className="font-bold">Eventos</h2><ol className="mt-2 space-y-1 text-sm">{v.eventos.map((e) => <li key={e.seq} className="flex gap-3"><span className="w-40 shrink-0 text-ink-muted">{quando(e.em)}</span><span>{e.rotulo}</span></li>)}</ol></section>
          </>
        )}
      </main>
    </div>
  );
}
