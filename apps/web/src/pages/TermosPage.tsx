/**
 * Configurações › Termos de uso (diretoria). Publica versões novas para clientes ou para a equipe (prestadores PJ), com o resumo
 * das alterações e a data a partir da qual o aceite é obrigatório. Mostra quantos aceitaram e quem falta.
 */
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { Tabela } from "@/components/Tabela";
import { Button, Dialog, Field, Input, PageHeader, Select, Spinner, Textarea } from "@/components/ui";

interface Termo { id: string; publico: "clientes" | "equipe"; versao: number; titulo: string; resumo: string; obrigatorio_desde: string; publicado_em: string | null; aceites: number; universo: number }
const PUB = { clientes: "Clientes", equipe: "Equipe e prestadores PJ" };
const em7 = () => new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);

export default function TermosPage() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["termos"], queryFn: () => api.get<{ items: Termo[] }>("/api/termos") });
  const [novo, setNovo] = useState(false), [ver, setVer] = useState<Termo | null>(null);
  const [f, setF] = useState({ publico: "clientes", titulo: "Termos de Uso da Place2u", resumo: "", texto: "", obrigatorio_desde: em7(), publicar: true });
  const criar = useMutation({ mutationFn: () => api.post("/api/termos", f), onSuccess: () => { toast.success(f.publicar ? "Publicado: o aviso já aparece para quem ainda não aceitou." : "Rascunho salvo."); setNovo(false); qc.invalidateQueries({ queryKey: ["termos"] }); }, onError: (e) => toast.error((e as Error).message) });
  const publicar = useMutation({ mutationFn: (id: string) => api.post(`/api/termos/${id}/publicar`, {}), onSuccess: () => qc.invalidateQueries({ queryKey: ["termos"] }), onError: (e) => toast.error((e as Error).message) });
  const aceites = useQuery({ queryKey: ["termos-aceites", ver?.id], enabled: !!ver, queryFn: () => api.get<{ aceitos: { nome: string; aceito_em: string; ip: string | null; cliente: string | null }[]; faltam: string[] }>(`/api/termos/${ver!.id}/aceites`) });
  return (
    <div className="page space-y-5 py-6">
      <PageHeader title="Termos de uso" subtitle="Publicou uma versão nova: quem ainda não aceitou vê o aviso. A partir da data obrigatória, o painel fica bloqueado até aceitar." actions={<Button onClick={() => setNovo(true)}>Nova versão</Button>} />
      <Tabela nome="Termos" itens={q.data?.items} chave={(t) => t.id} texto={(t) => `${t.titulo} ${t.versao} ${PUB[t.publico]}`} placeholder="Buscar termo" erro={q.error} tentar={() => q.refetch()} vazio="Nenhum termo publicado ainda."
        colunas={[
          { t: "Termo", v: (t) => `${t.titulo} · v${t.versao}`, ord: (t) => t.titulo },
          { t: "Para quem", v: (t) => PUB[t.publico], ord: (t) => t.publico, a: "md" },
          { t: "Obrigatório desde", v: (t) => t.obrigatorio_desde.slice(0, 10).split("-").reverse().join("/"), ord: (t) => t.obrigatorio_desde, a: "sm" },
          { t: "Aceites", v: (t) => (t.publicado_em ? `${t.aceites} de ${t.universo}` : "rascunho"), ord: (t) => t.aceites, direita: true },
        ]}
        acoes={(t) => t.publicado_em ? <><Button size="sm" variant="ghost" onClick={() => setVer(t)}>Quem aceitou</Button><a className="hidden px-2 text-sm font-semibold underline sm:inline" href={`/termos/${t.id}`} target="_blank" rel="noreferrer">Ver texto</a></> : <Button size="sm" loading={publicar.isPending} onClick={() => publicar.mutate(t.id)}>Publicar</Button>} />
      <Dialog open={novo} onOpenChange={setNovo} size="lg" title="Nova versão dos termos" description="O texto fica congelado com um código de integridade (SHA-256): o aceite prova qual texto foi aceito."
        footer={<><Button variant="ghost" onClick={() => setNovo(false)}>Cancelar</Button><Button loading={criar.isPending} disabled={f.texto.trim().length < 50} onClick={() => criar.mutate()}>{f.publicar ? "Publicar" : "Salvar rascunho"}</Button></>}>
        <div className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Para quem"><Select value={f.publico} onChange={(e) => setF({ ...f, publico: e.target.value })}><option value="clientes">Clientes</option><option value="equipe">Equipe e prestadores PJ</option></Select></Field>
            <Field label="Obrigatório a partir de" hint="Antes dessa data dá para deixar para depois."><Input type="date" value={f.obrigatorio_desde} onChange={(e) => setF({ ...f, obrigatorio_desde: e.target.value })} /></Field>
          </div>
          <Field label="Título"><Input value={f.titulo} onChange={(e) => setF({ ...f, titulo: e.target.value })} /></Field>
          <Field label="Resumo das alterações" hint="Uma linha por item. Ex.: Cláusula 6.3 — consequências da inadimplência."><Textarea rows={5} value={f.resumo} onChange={(e) => setF({ ...f, resumo: e.target.value })} /></Field>
          <Field label="Texto completo"><Textarea rows={10} value={f.texto} onChange={(e) => setF({ ...f, texto: e.target.value })} /></Field>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.publicar} onChange={(e) => setF({ ...f, publicar: e.target.checked })} />Publicar agora</label>
        </div>
      </Dialog>
      <Dialog open={!!ver} onOpenChange={(v) => !v && setVer(null)} size="lg" title={ver ? `${ver.titulo} · v${ver.versao}` : ""}>
        {!aceites.data ? <Spinner /> : (
          <div className="grid gap-4 sm:grid-cols-2 text-sm">
            <div><p className="mb-2 font-semibold">Aceitaram ({aceites.data.aceitos.length})</p><ul className="max-h-80 space-y-1 overflow-y-auto">{aceites.data.aceitos.map((a, i) => <li key={i}>{a.cliente ?? a.nome} <span className="text-ink-soft">· {new Date(a.aceito_em).toLocaleString("pt-BR")}{a.ip ? ` · ${a.ip}` : ""}</span></li>)}</ul></div>
            <div><p className="mb-2 font-semibold">Faltam ({aceites.data.faltam.length})</p><ul className="max-h-80 space-y-1 overflow-y-auto text-ink-muted">{aceites.data.faltam.map((n, i) => <li key={i}>{n}</li>)}</ul></div>
          </div>
        )}
      </Dialog>
    </div>
  );
}
