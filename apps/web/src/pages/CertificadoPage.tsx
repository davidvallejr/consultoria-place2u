/** /certificado/:codigo (público): o certificado da consultoria para ver e imprimir (PDF pelo navegador) e a verificação de autenticidade. */
import { useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Printer, ShieldCheck, ShieldAlert } from "lucide-react";
import { api } from "@/lib/api";
import { Button, LoadError, Spinner } from "@/components/ui";
import { Logo } from "@/components/Logo";
import { Certificado, type DadosCertificado } from "@/components/Certificado";

export default function CertificadoPage() {
  const { codigo = "" } = useParams();
  const q = useQuery({ queryKey: ["certificado", codigo], queryFn: () => api.get<{ codigo: string; emitido_em: string; dados: DadosCertificado; hash: string; valido: boolean }>(`/api/public/certificado/${encodeURIComponent(codigo)}`), retry: false });
  const c = q.data;
  return (
    <div className="min-h-dvh bg-canvas">
      <style>{"@page{size:A4 landscape;margin:0}@media print{body *{visibility:hidden}.certificado,.certificado *{visibility:visible}.certificado{position:fixed;inset:0;max-width:none;box-shadow:none}}"}</style>
      <header className="border-b border-line"><div className="page flex h-14 items-center gap-2"><Logo />{c && <Button size="sm" className="ml-auto" onClick={() => window.print()}><Printer className="h-4 w-4" />Imprimir / salvar PDF</Button>}</div></header>
      <main className="page space-y-5 py-8">
        {q.error ? <LoadError error={q.error} retry={() => q.refetch()} /> : !c ? <Spinner /> : <>
          <Certificado d={c.dados} codigo={c.codigo} />
          <section className={`card flex flex-wrap items-start gap-3 p-5 text-sm ${c.valido ? "" : "border-coral-700"}`}>
            {c.valido ? <ShieldCheck className="h-6 w-6 text-emerald-400" /> : <ShieldAlert className="h-6 w-6 text-coral-700" />}
            <div className="min-w-0 flex-1">
              <p className="font-semibold">{c.valido ? "Certificado autêntico, emitido pela Place2u" : "Atenção: os dados deste certificado não conferem com o registro original"}</p>
              <p className="text-ink-muted">{c.dados.empresa} · {c.dados.consultoria} de {c.dados.inicio.split("-").reverse().join("/")} a {c.dados.fim.split("-").reverse().join("/")} · emitido em {new Date(c.emitido_em).toLocaleDateString("pt-BR")}</p>
              <p className="mt-1 break-all font-mono text-[11px] text-ink-soft">{c.codigo} · sha-256 {c.hash}</p>
            </div>
          </section>
        </>}
      </main>
    </div>
  );
}
