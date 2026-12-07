/** Escola (gestão): como a área de membros aparece para o cliente — nome, capa do topo, logo, cor — e o modelo do certificado da consultoria, com prévia. */
import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { jornada as J } from "@place2u/domain";
import { api } from "@/lib/api";
import { Button, Card, Field, Input, Textarea } from "@/components/ui";
import { Certificado } from "@/components/Certificado";

interface Escola { nome: string; capa_url: string | null; logo_url: string | null; cor: string; certificado: J.ModeloCertificado }
const EXEMPLO = { cliente: "Geraldo Lima", empresa: "Bonde Company", consultoria: "Consultoria", inicio: "2026-06-01", fim: "2026-11-30", consultor: "Matheus Gomes", itens: 18, horas: "6 h 20 min" };

export function EscolaEditor() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["escola"], queryFn: () => api.get<Escola>("/api/escola") });
  const [e, setE] = useState<Escola | null>(null);
  useEffect(() => { if (q.data && !e) setE(q.data); }, [q.data, e]);
  const salvar = useMutation({ mutationFn: () => api.put<Escola>("/api/escola", e), onSuccess: (r) => { qc.setQueryData(["escola"], r); toast.success("Escola salva."); }, onError: (x) => toast.error((x as Error).message) });
  const subir = async (f: File) => { const fd = new FormData(); fd.append("arquivo", f); return (await api.post<{ url: string }>("/api/escola/arquivo", fd)).url; };
  if (!e) return null;
  const c = e.certificado, setC = (p: Partial<J.ModeloCertificado>) => setE({ ...e, certificado: { ...c, ...p } });
  const Imagem = ({ label, url, on }: { label: string; url: string | null; on: (u: string | null) => void }) => (
    <Field label={label}><div className="flex items-center gap-2">
      {url && <img src={url} alt="" className="h-10 w-16 rounded-lg object-cover" />}
      <label className="chip h-9 cursor-pointer px-3 text-xs">{url ? "Trocar" : "Enviar"}<input type="file" accept="image/*" className="hidden" onChange={async (x) => { const f = x.target.files?.[0]; x.target.value = ""; if (f) { try { on(await subir(f)); } catch (er) { toast.error((er as Error).message); } } }} /></label>
      {url && <button type="button" className="text-xs text-coral-600" onClick={() => on(null)}>tirar</button>}
    </div></Field>
  );
  return (
    <Card className="space-y-4 p-5">
      <div className="flex flex-wrap items-center gap-2"><h2 className="font-semibold">Escola e certificado</h2><span className="text-xs text-ink-muted">como o cliente vê a área de membros dele</span><Button size="sm" className="ml-auto" loading={salvar.isPending} onClick={() => salvar.mutate()}>Salvar</Button></div>
      <div className="grid gap-3 sm:grid-cols-4">
        <Field label="Nome da escola"><Input value={e.nome} onChange={(x) => setE({ ...e, nome: x.target.value })} /></Field>
        <Field label="Cor primária"><Input type="color" value={e.cor} onChange={(x) => setE({ ...e, cor: x.target.value })} className="h-10 p-1" /></Field>
        <Imagem label="Capa do topo (larga)" url={e.capa_url} on={(u) => setE({ ...e, capa_url: u })} />
        <Imagem label="Logo / foto" url={e.logo_url} on={(u) => setE({ ...e, logo_url: u })} />
      </div>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)]">
        <div className="space-y-3">
          <Field label="Título do certificado"><Input value={c.titulo} onChange={(x) => setC({ titulo: x.target.value })} /></Field>
          <Field label="Texto" hint={`Variáveis: ${J.VARIAVEIS_CERTIFICADO.map((v) => `{${v}}`).join(" ")}`}><Textarea value={c.texto} onChange={(x) => setC({ texto: x.target.value })} className="min-h-[110px]" /></Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Quem assina"><Input value={c.assinante} onChange={(x) => setC({ assinante: x.target.value })} /></Field>
            <Field label="Cargo"><Input value={c.cargo} onChange={(x) => setC({ cargo: x.target.value })} /></Field>
            <Imagem label="Assinatura (imagem)" url={c.assinatura_url} on={(u) => setC({ assinatura_url: u })} />
            <Imagem label="Fundo do certificado" url={c.fundo_url} on={(u) => setC({ fundo_url: u })} />
            <Field label="Cor do título e da moldura"><Input type="color" value={c.cor} onChange={(x) => setC({ cor: x.target.value })} className="h-10 p-1" /></Field>
          </div>
        </div>
        <div><p className="label">Prévia</p><Certificado d={{ ...EXEMPLO, modelo: c, escola: { nome: e.nome, logo_url: e.logo_url } }} codigo="P2U-EXEM-PLO0-0000" /><p className="mt-2 text-xs text-ink-muted">Certificados já emitidos não mudam: o modelo fica congelado no dia da emissão.</p></div>
      </div>
    </Card>
  );
}
