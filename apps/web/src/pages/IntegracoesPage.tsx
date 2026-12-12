/**
 * Configurações › Integrações: um cartão por integração, agrupado por assunto (agenda, mensagens, CRM, pagamentos, IA, avisos).
 * Cada cartão diz o que faz, o que recebe e envia, se está ligado, os campos (segredos mascarados), os endereços para colar
 * no serviço externo, o botão de teste e o que chegou por último. Credenciais salvas aqui são cifradas no servidor.
 */
import { useState } from "react";
import { Link } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ArrowDownLeft, ArrowUpRight, Check, ChevronDown, Copy, ExternalLink, FlaskConical, KeyRound, RefreshCw } from "lucide-react";
import { api } from "@/lib/api";
import { cn } from "@/lib/cn";
import { Button, Field, Input, LoadError, PageHeader, Spinner, Textarea } from "@/components/ui";

type Status = "conectado" | "configurado" | "parcial" | "desligado" | "em_breve";
interface CampoI { chave: string; rotulo: string; ajuda: string | null; tipo: "texto" | "json" | "url" | "email"; segredo: boolean; gerado: boolean; preenchido: boolean; origem: "painel" | "servidor" | null; valor: string }
interface Item {
  id: string; nome: string; categoria: string; descricao: string; recebe: string[]; envia: string[]; pagina: { rotulo: string; to: string } | null; em_breve: string | null;
  status: Status; detalhe: string; teste: { ok: boolean; msg: string; em: string } | null; testavel: boolean; atualizado_em: string | null; por: string | null;
  webhooks: { rotulo: string; url: string; ajuda?: string }[]; campos: CampoI[];
}
interface Painel { editavel: boolean; categorias: { id: string; nome: string; descricao: string }[]; itens: Item[] }

const TOM: Record<Status, [string, string]> = {
  conectado: ["Conectado", "bg-emerald-950/50 text-emerald-300 ring-emerald-900"],
  configurado: ["Configurado", "bg-sky-950/50 text-sky-300 ring-sky-900"],
  parcial: ["Atenção", "bg-amber-950/50 text-amber-300 ring-amber-900"],
  desligado: ["Desligado", "bg-canvas text-ink-muted ring-line"],
  em_breve: ["Em breve", "bg-canvas text-ink-soft ring-line"],
};
const quando = (iso: string) => new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

export default function IntegracoesPage() {
  const q = useQuery({ queryKey: ["integracoes"], queryFn: () => api.get<Painel>("/api/integracoes") });
  const [filtro, setFiltro] = useState<"todas" | "pendentes">("todas");
  if (q.error) return <div className="page py-10"><LoadError error={q.error} retry={() => q.refetch()} /></div>;
  if (!q.data) return <div className="page py-10"><Spinner /></div>;
  const { itens, categorias, editavel } = q.data;
  const ligadas = itens.filter((i) => i.status === "conectado" || i.status === "configurado").length;
  const pendentes = itens.filter((i) => i.status === "parcial" || i.status === "desligado");
  return (
    <div className="page space-y-8 py-6">
      <PageHeader title="Integrações" subtitle="Tudo o que o sistema recebe e envia para fora — agenda, WhatsApp, Meta, Instagram, CRM, pagamentos, IA — num lugar só. Configure, teste e veja o que chegou." />
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" variant={filtro === "todas" ? "primary" : "outline"} onClick={() => setFiltro("todas")}>Todas ({itens.length})</Button>
        <Button size="sm" variant={filtro === "pendentes" ? "primary" : "outline"} onClick={() => setFiltro("pendentes")}>Pendentes ({pendentes.length})</Button>
        <span className="ml-auto text-sm text-ink-muted"><b className="text-ink">{ligadas}</b> ligadas · <b className="text-ink">{pendentes.length}</b> pendentes</span>
        <Button size="sm" variant="ghost" onClick={() => q.refetch()} loading={q.isFetching}><RefreshCw className="h-3.5 w-3.5" />Atualizar</Button>
      </div>
      {!editavel && <p className="card p-4 text-sm text-ink-muted">As integrações são mantidas pela plataforma. Você vê o estado; para mudar, fale com o suporte.</p>}
      {categorias.map((cat) => {
        const lista = itens.filter((i) => i.categoria === cat.id && (filtro === "todas" || pendentes.includes(i)));
        if (!lista.length) return null;
        return (
          <section key={cat.id} className="space-y-3">
            <div><h2 className="text-lg font-semibold">{cat.nome}</h2><p className="text-sm text-ink-muted">{cat.descricao}</p></div>
            <div className="grid grid-cols-[minmax(0,1fr)] gap-3 xl:grid-cols-2">{lista.map((i) => <Cartao key={i.id} i={i} editavel={editavel} />)}</div>
          </section>
        );
      })}
      <p className="text-xs text-ink-muted">Segurança: chaves e senhas salvas aqui ficam cifradas no servidor e nunca voltam inteiras para a tela. O que já estava configurado no servidor continua valendo até você trocar aqui.</p>
    </div>
  );
}

function Cartao({ i, editavel }: { i: Item; editavel: boolean }) {
  const qc = useQueryClient();
  const [aberto, setAberto] = useState(false);
  const [vals, setVals] = useState<Record<string, string>>({});
  const [verEventos, setVerEventos] = useState(false);
  const recarregar = () => qc.invalidateQueries({ queryKey: ["integracoes"] });
  const salvar = useMutation({
    mutationFn: (b: { campos: Record<string, string | null>; gerar?: string[] }) => api.put(`/api/integracoes/${i.id}`, b),
    onSuccess: () => { toast.success(`${i.nome}: salvo e aplicado.`); setVals({}); recarregar(); }, onError: (e) => toast.error((e as Error).message),
  });
  const testar = useMutation({
    mutationFn: () => api.post<{ ok: boolean; msg: string }>(`/api/integracoes/${i.id}/testar`, {}),
    onSuccess: (r) => { toast[r.ok ? "success" : "error"](r.msg, { duration: 8000 }); recarregar(); }, onError: (e) => toast.error((e as Error).message),
  });
  const ev = useQuery({ queryKey: ["integracao-eventos", i.id], queryFn: () => api.get<{ itens: { id: number; canal: string; tipo: string | null; recebido_em: string; resumo: string }[] }>(`/api/integracoes/${i.id}/eventos`), enabled: verEventos });
  const [rot, tom] = TOM[i.status];
  const mudou = Object.values(vals).some((v) => v.trim());
  const naoGerados = i.campos.filter((c) => c.gerado && !c.preenchido).map((c) => c.chave);
  return (
    <div className={cn("card flex flex-col gap-3 p-5", i.status === "em_breve" && "opacity-70")}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0"><p className="font-semibold">{i.nome}</p><p className="mt-0.5 text-sm text-ink-muted">{i.descricao}</p></div>
        <span className={cn("shrink-0 rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1", tom)}>{rot}</span>
      </div>
      <p className={cn("rounded-xl px-3 py-2 text-xs", i.status === "parcial" ? "bg-amber-950/50 text-amber-300" : "bg-canvas text-ink-muted")}>{i.em_breve ?? i.detalhe}</p>
      {(i.recebe.length > 0 || i.envia.length > 0) && (
        <div className="grid gap-2 text-xs sm:grid-cols-2">
          {i.recebe.length > 0 && <div><p className="mb-1 flex items-center gap-1 font-semibold text-ink"><ArrowDownLeft className="h-3.5 w-3.5" />Recebe</p><ul className="space-y-0.5 text-ink-muted">{i.recebe.map((x) => <li key={x}>• {x}</li>)}</ul></div>}
          {i.envia.length > 0 && <div><p className="mb-1 flex items-center gap-1 font-semibold text-ink"><ArrowUpRight className="h-3.5 w-3.5" />Envia</p><ul className="space-y-0.5 text-ink-muted">{i.envia.map((x) => <li key={x}>• {x}</li>)}</ul></div>}
        </div>
      )}
      {i.webhooks.map((w) => (
        <div key={w.url} className="rounded-xl border border-line p-2.5">
          <p className="text-[11px] font-semibold text-ink-muted">{w.rotulo}</p>
          <div className="mt-1 flex items-center gap-2"><code className="min-w-0 flex-1 truncate text-xs">{w.url}</code><button type="button" title="Copiar" onClick={() => void navigator.clipboard.writeText(w.url).then(() => toast.success("Endereço copiado."))} className="rounded-full p-1.5 hover:bg-canvas"><Copy className="h-3.5 w-3.5" /></button></div>
          {w.ajuda && <p className="mt-1 text-[11px] text-ink-muted">{w.ajuda}</p>}
        </div>
      ))}
      {i.teste && <p className={cn("flex items-center gap-1.5 text-xs", i.teste.ok ? "text-emerald-300" : "text-coral-700")}>{i.teste.ok ? <Check className="h-3.5 w-3.5" /> : "✗"} Teste {quando(i.teste.em)}: {i.teste.msg}</p>}
      <div className="mt-auto flex flex-wrap items-center gap-2 pt-1">
        {i.campos.length > 0 && editavel && <Button size="sm" variant="outline" onClick={() => setAberto((x) => !x)}><KeyRound className="h-3.5 w-3.5" />Configurar<ChevronDown className={cn("h-3.5 w-3.5 transition", aberto && "rotate-180")} /></Button>}
        {i.testavel && <Button size="sm" variant="outline" loading={testar.isPending} onClick={() => testar.mutate()}><FlaskConical className="h-3.5 w-3.5" />Testar</Button>}
        {i.pagina && <Link to={i.pagina.to} className="inline-flex h-8 items-center gap-1 rounded-full border border-line px-3 text-xs font-semibold hover:bg-canvas">{i.pagina.rotulo}<ExternalLink className="h-3 w-3" /></Link>}
        {["meta", "instagram", "agenda_externa"].includes(i.id) && <Button size="sm" variant="ghost" onClick={() => setVerEventos((x) => !x)}>{verEventos ? "Esconder" : "O que chegou"}</Button>}
      </div>
      {aberto && (
        <div className="space-y-3 border-t border-line pt-3">
          {i.campos.map((c) => (
            <Field key={c.chave} label={<span className="flex items-center gap-2">{c.rotulo}{c.origem && <span className="text-[10px] font-normal text-ink-soft">{c.origem === "painel" ? "salvo aqui" : "do servidor"}</span>}</span>} hint={c.ajuda ?? undefined}>
              {c.gerado
                ? <div className="flex items-center gap-2"><code className="flex-1 truncate rounded-lg bg-canvas px-3 py-2 text-xs">{c.preenchido ? (c.segredo ? c.valor : c.valor) : "ainda não gerado"}</code><Button size="sm" variant="outline" loading={salvar.isPending} onClick={() => { if (!c.preenchido || confirm("Gerar outro? O endereço/token antigo para de funcionar.")) salvar.mutate({ campos: {}, gerar: [c.chave] }); }}>{c.preenchido ? "Gerar outro" : "Gerar"}</Button></div>
                : c.tipo === "json"
                  ? <Textarea rows={4} value={vals[c.chave] ?? ""} onChange={(e) => setVals((v) => ({ ...v, [c.chave]: e.target.value }))} placeholder={c.preenchido ? `${c.valor} — cole outro para trocar` : "Cole aqui o conteúdo do arquivo .json"} className="font-mono text-xs" />
                  : <Input type={c.segredo ? "password" : "text"} autoComplete="off" value={vals[c.chave] ?? ""} onChange={(e) => setVals((v) => ({ ...v, [c.chave]: e.target.value }))} placeholder={c.preenchido ? (c.segredo ? `${c.valor} (deixe vazio para manter)` : c.valor) : ""} />}
              {c.origem === "painel" && !c.gerado && <button type="button" className="mt-1 text-[11px] text-ink-muted underline" onClick={() => { if (confirm(`Apagar "${c.rotulo}" do painel? Volta a valer o que está no servidor (se houver).`)) salvar.mutate({ campos: { [c.chave]: null } }); }}>apagar daqui</button>}
            </Field>
          ))}
          <div className="flex flex-wrap gap-2">
            <Button size="sm" disabled={!mudou} loading={salvar.isPending} onClick={() => salvar.mutate({ campos: vals, gerar: naoGerados })}>Salvar e aplicar</Button>
            <Button size="sm" variant="ghost" onClick={() => { setVals({}); setAberto(false); }}>Fechar</Button>
          </div>
          {i.atualizado_em && <p className="text-[11px] text-ink-soft">Alterado {quando(i.atualizado_em)}{i.por ? ` por ${i.por}` : ""}.</p>}
        </div>
      )}
      {verEventos && (
        <div className="border-t border-line pt-3 text-xs">
          {!ev.data ? <Spinner /> : !ev.data.itens.length ? <p className="text-ink-muted">Nada recebido ainda.</p> : (
            <ul className="space-y-1.5">{ev.data.itens.map((e) => <li key={e.id} className="rounded-lg bg-canvas px-2.5 py-1.5"><b>{e.canal}</b>{e.tipo ? ` · ${e.tipo}` : ""} · {quando(e.recebido_em)}<p className="mt-0.5 truncate font-mono text-[10px] text-ink-muted">{e.resumo}</p></li>)}</ul>
          )}
        </div>
      )}
    </div>
  );
}
