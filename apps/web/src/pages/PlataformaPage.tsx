/**
 * /plataforma — administração da Place2u Consultoria (white label), só para os admins da Place2u:
 * vendas abertas, teste grátis, planos (módulos, limites, oferta e checkout da VallePay), consultorias e os eventos de pagamento.
 */
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { Badge, Button, Card, Dialog, Field, Input, LoadError, PageHeader, Select, Spinner, Switch } from "@/components/ui";
import { cn } from "@/lib/cn";

interface PlanoRow { id: string; nome: string; preco_centavos: number; modulos: string[]; limite_equipe: number | null; limite_clientes: number | null; oferta_vallepay: string | null; link_checkout: string | null; ordem: number; ativo: boolean }
interface ConsultoriaRow { id: string; slug: string; nome: string; status: string; plano: string | null; plano_nome: string | null; segmento: string | null; dono_nome: string | null; dono_email: string | null; criado_em: string; ativada_em: string | null; equipe: number | null; clientes: number | null; ultimo_acesso: string | null }
interface Dados { vendas_abertas: boolean; trial_dias: number; webhook_configurado: boolean; dominio: string; planos: PlanoRow[]; consultorias: ConsultoriaRow[]; eventos: { entrega: string; evento: string; recebido_em: string; processado_em: string | null; erro: string | null }[]; modulos: Record<string, string> }
const TOM: Record<string, string> = { ativa: "bg-emerald-950/50 text-emerald-300 ring-emerald-900", aguardando: "bg-amber-950/50 text-amber-300 ring-amber-900", suspensa: "bg-coral-950 text-coral-700 ring-coral-900", cancelada: "bg-canvas text-ink-soft ring-line" };
const quando = (iso: string | null) => (iso ? new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "—");

export default function PlataformaPage() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["plataforma-admin"], queryFn: () => api.get<Dados>("/api/plataforma-admin") });
  const inval = () => qc.invalidateQueries({ queryKey: ["plataforma-admin"] });
  const config = useMutation({ mutationFn: (b: Record<string, unknown>) => api.put("/api/plataforma-admin/config", b), onSuccess: inval, onError: (e) => toast.error((e as Error).message) });
  const mudar = useMutation({ mutationFn: (x: { id: string; b: Record<string, unknown> }) => api.patch(`/api/plataforma-admin/consultorias/${x.id}`, x.b), onSuccess: () => { toast.success("Atualizado."); void inval(); }, onError: (e) => toast.error((e as Error).message) });
  const [plano, setPlano] = useState<PlanoRow | null>(null);
  const [nova, setNova] = useState(false);
  const d = q.data;
  if (q.error) return <div className="page py-6"><LoadError error={q.error} retry={() => q.refetch()} /></div>;
  if (!d) return <Spinner />;
  return (
    <div className="page space-y-5 py-6">
      <PageHeader title="Plataforma" subtitle={`Place2u Consultoria (white label): consultorias compradoras, planos e vendas. Endereços: <slug>.${d.dominio}`} actions={<Button onClick={() => setNova(true)}>Criar consultoria</Button>} />
      <Card className="space-y-4 p-5">
        <Switch checked={d.vendas_abertas} onChange={(v) => config.mutate({ vendas_abertas: v })} label="Vendas abertas" description="Liga a vitrine /planos e o cadastro de consultorias novas." />
        <div className="flex flex-wrap items-end gap-3">
          <Field label="Teste grátis (dias)" hint="0 = só entra depois do pagamento."><Input type="number" min={0} max={60} defaultValue={d.trial_dias} onBlur={(e) => { const n = Number(e.target.value); if (n !== d.trial_dias) config.mutate({ trial_dias: n }); }} className="h-10 w-28" /></Field>
          <p className={cn("text-sm", d.webhook_configurado ? "text-emerald-400" : "text-amber-300")}>{d.webhook_configurado ? "Webhook da VallePay configurado (VALLEPAY_WEBHOOK_SECRET)." : "Falta VALLEPAY_WEBHOOK_SECRET no servidor: pagamentos não ativam sozinhos."}</p>
          <a href="/planos" target="_blank" rel="noreferrer" className="ml-auto text-sm font-semibold text-brand-700 underline">Ver a vitrine</a>
        </div>
      </Card>

      <Card className="p-5">
        <div className="mb-3 flex items-center gap-2"><h2 className="font-semibold">Planos</h2><Button size="sm" variant="outline" className="ml-auto" onClick={() => setPlano({ id: "", nome: "", preco_centavos: 0, modulos: ["base"], limite_equipe: null, limite_clientes: null, oferta_vallepay: null, link_checkout: null, ordem: d.planos.length + 1, ativo: true })}>Novo plano</Button></div>
        <div className="grid gap-3 md:grid-cols-3">{d.planos.map((p) => (
          <button key={p.id} type="button" onClick={() => setPlano(p)} className={cn("rounded-2xl p-4 text-left ring-1 ring-line hover:ring-brand-500", !p.ativo && "opacity-60")}>
            <p className="font-semibold">{p.nome} <span className="text-xs font-normal text-ink-muted">· {p.id}{p.ativo ? "" : " · inativo"}</span></p>
            <p className="text-lg font-bold">{(p.preco_centavos / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}<span className="text-xs font-normal text-ink-muted">/mês</span></p>
            <p className="mt-1 text-xs text-ink-muted">{p.limite_equipe ?? "∞"} pessoas · {p.limite_clientes ?? "∞"} clientes · {p.modulos.length} módulos</p>
            <p className="mt-1 text-[11px] text-ink-soft">{p.link_checkout ? "checkout ligado" : "sem link de checkout"}{p.oferta_vallepay ? ` · oferta ${p.oferta_vallepay}` : ""}</p>
          </button>))}
        </div>
      </Card>

      <Card className="p-5">
        <h2 className="mb-3 font-semibold">Consultorias ({d.consultorias.length})</h2>
        {!d.consultorias.length ? <p className="text-sm text-ink-muted">Nenhuma ainda.</p> : (
          <div className="overflow-x-auto"><table className="w-full min-w-[760px] text-sm">
            <thead><tr className="text-left text-xs text-ink-muted"><th className="py-1 pr-2 font-medium">Consultoria</th><th className="pr-2 font-medium">Status</th><th className="pr-2 font-medium">Plano</th><th className="pr-2 font-medium">Uso</th><th className="pr-2 font-medium">Último acesso</th><th className="font-medium">Ações</th></tr></thead>
            <tbody>{d.consultorias.map((k) => (
              <tr key={k.id} className="border-t border-line align-top">
                <td className="py-2 pr-2"><a href={`${location.protocol}//${k.slug}.${d.dominio}${location.port ? `:${location.port}` : ""}`} target="_blank" rel="noreferrer" className="font-semibold underline">{k.nome}</a><span className="block text-[11px] text-ink-muted">{k.slug} · {k.dono_nome} · {k.dono_email}</span></td>
                <td className="pr-2"><Badge tone={TOM[k.status]}>{k.status}</Badge></td>
                <td className="pr-2"><Select value={k.plano ?? ""} onChange={(e) => mudar.mutate({ id: k.id, b: { plano: e.target.value } })} className="h-8 w-auto text-xs">{d.planos.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}</Select></td>
                <td className="pr-2 text-xs">{k.equipe ?? "—"} pessoas · {k.clientes ?? "—"} clientes</td>
                <td className="pr-2 text-xs">{quando(k.ultimo_acesso)}</td>
                <td className="text-xs">{k.status === "ativa" ? <button type="button" className="text-coral-600 underline" onClick={() => { if (confirm(`Suspender ${k.nome}? Os dados ficam guardados.`)) mudar.mutate({ id: k.id, b: { status: "suspensa" } }); }}>suspender</button>
                  : <button type="button" className="text-emerald-400 underline" onClick={() => mudar.mutate({ id: k.id, b: { status: "ativa" } })}>ativar</button>}</td>
              </tr>))}
            </tbody>
          </table></div>
        )}
      </Card>

      <Card className="p-5">
        <h2 className="mb-2 font-semibold">Eventos de pagamento (VallePay)</h2>
        {!d.eventos.length ? <p className="text-sm text-ink-muted">Nenhum recebido ainda.</p> : <ul className="space-y-1 text-xs">{d.eventos.map((e) => <li key={e.entrega} className="flex flex-wrap gap-2"><span className="font-mono">{quando(e.recebido_em)}</span><b>{e.evento}</b><span className="text-ink-muted">{e.entrega}</span>{e.erro ? <span className="text-coral-700">{e.erro}</span> : e.processado_em ? <span className="text-emerald-400">processado</span> : null}</li>)}</ul>}
      </Card>

      {plano && <PlanoDialog plano={plano} modulos={d.modulos} onClose={() => setPlano(null)} onSalvo={() => { setPlano(null); void inval(); }} />}
      <NovaConsultoria aberto={nova} planos={d.planos} onClose={() => setNova(false)} onCriada={() => void inval()} />
    </div>
  );
}

function PlanoDialog({ plano, modulos, onClose, onSalvo }: { plano: PlanoRow; modulos: Record<string, string>; onClose: () => void; onSalvo: () => void }) {
  const [p, setP] = useState({ ...plano, preco: String(plano.preco_centavos / 100) });
  const salvar = useMutation({ mutationFn: () => api.put(`/api/plataforma-admin/planos/${p.id}`, { nome: p.nome, preco_centavos: Math.round(Number(p.preco.replace(",", ".")) * 100) || 0, modulos: p.modulos, limite_equipe: p.limite_equipe, limite_clientes: p.limite_clientes, oferta_vallepay: p.oferta_vallepay || null, link_checkout: p.link_checkout || null, ordem: p.ordem, ativo: p.ativo }),
    onSuccess: () => { toast.success("Plano salvo."); onSalvo(); }, onError: (e) => toast.error((e as Error).message) });
  const num = (v: string) => (v.trim() === "" ? null : Number(v));
  return (
    <Dialog open onOpenChange={(v) => !v && onClose()} size="md" title={plano.id ? `Plano ${plano.nome}` : "Novo plano"} footer={<><Button variant="ghost" onClick={onClose}>Cancelar</Button><Button loading={salvar.isPending} disabled={!p.id || p.nome.trim().length < 2} onClick={() => salvar.mutate()}>Salvar</Button></>}>
      <div className="space-y-3">
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Id"><Input value={p.id} disabled={!!plano.id} onChange={(e) => setP({ ...p, id: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "") })} /></Field>
          <Field label="Nome"><Input value={p.nome} onChange={(e) => setP({ ...p, nome: e.target.value })} /></Field>
          <Field label="Preço/mês (R$)"><Input inputMode="decimal" value={p.preco} onChange={(e) => setP({ ...p, preco: e.target.value })} /></Field>
          <Field label="Pessoas na equipe" hint="vazio = ilimitado"><Input type="number" value={p.limite_equipe ?? ""} onChange={(e) => setP({ ...p, limite_equipe: num(e.target.value) })} /></Field>
          <Field label="Clientes" hint="vazio = ilimitado"><Input type="number" value={p.limite_clientes ?? ""} onChange={(e) => setP({ ...p, limite_clientes: num(e.target.value) })} /></Field>
          <Field label="Ordem"><Input type="number" value={p.ordem} onChange={(e) => setP({ ...p, ordem: Number(e.target.value) })} /></Field>
        </div>
        <Field label="Módulos liberados"><div className="space-y-1">{Object.entries(modulos).map(([id, txt]) => { const on = p.modulos.includes(id); return (
          <label key={id} className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1 h-4 w-4 accent-brand-600" checked={on || id === "base"} disabled={id === "base"} onChange={() => setP({ ...p, modulos: on ? p.modulos.filter((x) => x !== id) : [...p.modulos, id] })} /><span><b>{id}</b> · {txt}</span></label>); })}</div></Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Oferta na VallePay" hint="O id que vem no pedido pago: define o plano no upgrade."><Input value={p.oferta_vallepay ?? ""} onChange={(e) => setP({ ...p, oferta_vallepay: e.target.value })} /></Field>
          <Field label="Link do checkout" hint="A vitrine manda o cadastro para cá com ?ref=<consultoria>."><Input value={p.link_checkout ?? ""} onChange={(e) => setP({ ...p, link_checkout: e.target.value })} placeholder="https://…/pay/…" /></Field>
        </div>
        <Switch checked={p.ativo} onChange={(v) => setP({ ...p, ativo: v })} label="Plano à venda" />
      </div>
    </Dialog>
  );
}

function NovaConsultoria({ aberto, planos, onClose, onCriada }: { aberto: boolean; planos: PlanoRow[]; onClose: () => void; onCriada: () => void }) {
  const [f, setF] = useState({ empresa: "", slug: "", plano: "", nome: "", email: "" });
  const [criada, setCriada] = useState<{ url: string; email: string; senha: string } | null>(null);
  const criar = useMutation({ mutationFn: () => api.post<{ url: string; email: string; senha: string }>("/api/plataforma-admin/consultorias", { ...f, plano: f.plano || planos[0]?.id, slug: f.slug || undefined }),
    onSuccess: (r) => { setCriada(r); onCriada(); }, onError: (e) => toast.error((e as Error).message) });
  const fechar = () => { setCriada(null); setF({ empresa: "", slug: "", plano: "", nome: "", email: "" }); onClose(); };
  return (
    <Dialog open={aberto} onOpenChange={(v) => !v && fechar()} size="sm" title={criada ? "Consultoria criada" : "Criar consultoria"} description={criada ? "A senha aparece só agora." : "Venda fora do checkout, parceiro ou cortesia: já nasce ativa."}
      footer={criada ? <Button onClick={fechar}>Fechar</Button> : <><Button variant="ghost" onClick={fechar}>Cancelar</Button><Button loading={criar.isPending} onClick={() => criar.mutate()}>Criar</Button></>}>
      {criada ? <dl className="space-y-1 text-sm"><div><dt className="text-xs text-ink-muted">Endereço</dt><dd className="font-mono">{criada.url}</dd></div><div><dt className="text-xs text-ink-muted">Login</dt><dd className="font-mono">{criada.email}</dd></div><div><dt className="text-xs text-ink-muted">Senha temporária</dt><dd className="font-mono text-lg font-bold">{criada.senha}</dd></div></dl> : (
        <div className="space-y-3">
          <Field label="Nome da consultoria"><Input value={f.empresa} onChange={(e) => setF({ ...f, empresa: e.target.value })} /></Field>
          <Field label="Endereço" hint="Vazio: sai do nome."><Input value={f.slug} onChange={(e) => setF({ ...f, slug: e.target.value })} /></Field>
          <Field label="Plano"><Select value={f.plano || planos[0]?.id} onChange={(e) => setF({ ...f, plano: e.target.value })}>{planos.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}</Select></Field>
          <Field label="Nome do dono"><Input value={f.nome} onChange={(e) => setF({ ...f, nome: e.target.value })} /></Field>
          <Field label="E-mail do dono (login)"><Input type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></Field>
        </div>
      )}
    </Dialog>
  );
}
