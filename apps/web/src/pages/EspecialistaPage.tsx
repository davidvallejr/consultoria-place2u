/**
 * Ficha do especialista + editor de janelas de disponibilidade (seg–dom × faixas, cada faixa com os tipos que aceita).
 * O gestor edita tudo; o próprio especialista só as janelas.
 */
import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Plus, Trash2 } from "lucide-react";
import { api } from "@/lib/api";
import { useMe } from "@/lib/session";
import { CANAIS, CARGOS, DIAS, TIPOS, type Canal, type Especialista, type Faixa, type Funcao, type Janelas, type TipoEvento } from "@/lib/agenda";
import { Button, Field, Input, LoadError, PageHeader, Select, Spinner, Switch } from "@/components/ui";
import { cn } from "@/lib/cn";
import { Carteira } from "@/components/Carteira";

const NOVA: Faixa = { ini: "09:00", fim: "12:00", tipos: ["reuniao_cliente"] };
const TIPOS_JANELA = (funcao: Funcao) => TIPOS.filter((t) => t.value !== "pessoal" && (funcao === "especialista" ? ["escalacao", "treinamento", "gravacao", "interno"].includes(t.value) : !["escalacao", "treinamento"].includes(t.value)));

export default function EspecialistaPage() {
  const { id = "" } = useParams();
  const me = useMe();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["especialista", id], queryFn: () => api.get<Especialista>(`/api/especialistas/${id}`) });
  const admin = !!me.data?.isAdmin;
  const todos = useQuery({ queryKey: ["especialistas"], queryFn: () => api.get<{ items: Especialista[] }>("/api/especialistas") });
  const [f, setF] = useState<{ nome: string; email_google: string; telefone: string; funcao: Funcao; canais: Canal[]; cor: string; ordem: number; ativo: boolean; senha: string; janelas: Janelas; cargo: string; area: string; capacidade: string; responde_a: string } | null>(null);
  useEffect(() => { if (q.data && !f) setF({ nome: q.data.nome, email_google: q.data.email_google ?? "", telefone: q.data.telefone ?? "", funcao: q.data.funcao ?? "consultor", canais: q.data.canais ?? [], cor: q.data.cor, ordem: q.data.ordem, ativo: q.data.ativo, senha: "", janelas: q.data.janelas ?? {}, cargo: q.data.cargo ?? "", area: q.data.area ?? "", capacidade: q.data.capacidade == null ? "" : String(q.data.capacidade), responde_a: q.data.responde_a ?? "" }); }, [q.data, f]);
  const salvar = useMutation({
    mutationFn: () => api.patch(`/api/especialistas/${id}`, admin ? { ...f, email_google: f?.email_google || null, telefone: f?.telefone || null, senha: f?.senha || undefined, cargo: f?.cargo || null, area: f?.area || null, capacidade: f?.capacidade === "" ? null : Number(f?.capacidade), responde_a: f?.responde_a || null } : { janelas: f?.janelas }),
    onSuccess: () => { toast.success("Salvo."); qc.invalidateQueries({ queryKey: ["especialista", id] }); qc.invalidateQueries({ queryKey: ["especialistas"] }); qc.invalidateQueries({ queryKey: ["agenda"] }); },
    onError: (e) => toast.error((e as Error).message),
  });
  if (q.error) return <div className="page py-6"><LoadError error={q.error} retry={() => q.refetch()} /></div>;
  if (!q.data || !f) return <div className="flex h-[40vh] items-center justify-center"><Spinner className="h-7 w-7" /></div>;

  const setDia = (dia: (typeof DIAS)[number]["key"], faixas: Faixa[]) => setF({ ...f, janelas: { ...f.janelas, [dia]: faixas } });
  return (
    <div className="page py-6">
      <PageHeader title={q.data.nome} subtitle={q.data.email_google} actions={<Button loading={salvar.isPending} onClick={() => salvar.mutate()}>Salvar</Button>} />
      {q.data.funcao !== "especialista" && me.data?.papel !== "marketing" && <Carteira especialistaId={id} />}
      {admin && (
        <section className="card mb-6 grid gap-3 p-5 sm:grid-cols-2">
          <Field label="Nome"><Input value={f.nome} onChange={(e) => setF({ ...f, nome: e.target.value })} /></Field>
          <Field label="Função" hint={f.funcao === "especialista" ? "Recebe escalações e dá treinamento; não atende cliente direto." : "Atende os clientes: reuniões, cota do contrato, link do cliente."}><Select value={f.funcao} onChange={(e) => setF({ ...f, funcao: e.target.value as Funcao })}><option value="consultor">Consultor</option><option value="especialista">Especialista</option></Select></Field>
          <Field label="Squad (canais que atende)"><div className="flex flex-wrap gap-1.5 pt-1">{CANAIS.map((c) => { const on = f.canais.includes(c.value); return <button key={c.value} type="button" onClick={() => setF({ ...f, canais: on ? f.canais.filter((x) => x !== c.value) : [...f.canais, c.value] })} className={cn("chip h-9 px-3 text-sm", on && "chip-on")}>{c.label}</button>; })}</div></Field>
          <Field label="Cargo" hint="Como no CRM: define o que a pessoa é na empresa."><Select value={f.cargo} onChange={(e) => setF({ ...f, cargo: e.target.value })}><option value="">Sem cargo</option>{CARGOS.map((c) => <option key={c} value={c}>{c}</option>)}</Select></Field>
          <Field label="Área que cuida" hint="Ex.: Assessoria · ML, SHO · Cadastro e anúncios · Atendimento."><Input value={f.area} onChange={(e) => setF({ ...f, area: e.target.value })} placeholder="Assessoria · Mercado Livre e Shopee" /></Field>
          <Field label="Capacidade de carteira" hint={q.data.clientes_ativos != null ? `Hoje: ${q.data.clientes_ativos} contrato(s) ativo(s).` : undefined}><Input type="number" min={0} value={f.capacidade} onChange={(e) => setF({ ...f, capacidade: e.target.value })} placeholder="35" /></Field>
          <Field label="Responde a (consultor do time)" hint="Analista ligado ao consultor, como em Equipes no CRM."><Select value={f.responde_a} onChange={(e) => setF({ ...f, responde_a: e.target.value })}><option value="">Ninguém</option>{(todos.data?.items ?? []).filter((e) => e.id !== id && e.funcao === "consultor").map((e) => <option key={e.id} value={e.id}>{e.nome}</option>)}</Select></Field>
          <Field label="E-mail do Google"><Input type="email" value={f.email_google} onChange={(e) => setF({ ...f, email_google: e.target.value })} /></Field>
          <Field label="WhatsApp" hint="Recebe lembretes de reunião, gravação pendente e tarefas atrasadas."><Input value={f.telefone} onChange={(e) => setF({ ...f, telefone: e.target.value })} placeholder="13 99999-9999" /></Field>
          <Field label="Cor"><Input type="color" value={f.cor} onChange={(e) => setF({ ...f, cor: e.target.value })} className="h-12 p-1" /></Field>
          <Field label="Ordem no multicalendário"><Input type="number" min={0} value={f.ordem} onChange={(e) => setF({ ...f, ordem: Number(e.target.value) })} /></Field>
          <Field label="Nova senha do painel" hint={q.data.login_email ? `Acesso ativo: ${q.data.login_email}` : "Ainda sem acesso ao painel."}><Input type="password" autoComplete="new-password" value={f.senha} onChange={(e) => setF({ ...f, senha: e.target.value })} /></Field>
          <div className="flex items-end pb-2"><Switch checked={f.ativo} onChange={(v) => setF({ ...f, ativo: v })} label="Ativo" description="Inativo sai do multicalendário e não recebe marcações." /></div>
        </section>
      )}
      <section className="card p-5">
        <h2 className="text-lg font-semibold tracking-tight">Janelas de disponibilidade</h2>
        <p className="mt-0.5 text-sm text-ink-muted">Os horários livres são gerados dentro destas faixas. Cada faixa diz que tipo de compromisso aceita (consultor: reunião de cliente; especialista: escalação e treinamento; gravação só em faixa de gravação).</p>
        <div className="mt-4 divide-y divide-line">
          {DIAS.map((d) => {
            const faixas = f.janelas[d.key] ?? [];
            return (
              <div key={d.key} className="grid gap-2 py-3 sm:grid-cols-[120px_1fr]">
                <div className="flex items-center justify-between sm:block">
                  <span className={cn("font-semibold", !faixas.length && "text-ink-soft")}>{d.label}</span>
                  <button type="button" onClick={() => setDia(d.key, [...faixas, { ...NOVA, ini: faixas.length ? "14:00" : "09:00", fim: faixas.length ? "18:00" : "12:00" }])} className="mt-1 flex items-center gap-1 text-xs font-semibold text-brand-700 hover:underline"><Plus className="h-3 w-3" />faixa</button>
                </div>
                <div className="space-y-2">
                  {!faixas.length && <p className="text-sm text-ink-soft">Sem atendimento.</p>}
                  {faixas.map((fx, i) => (
                    <div key={i} className="flex flex-wrap items-center gap-2 rounded-2xl bg-canvas px-3 py-2">
                      <Input type="time" value={fx.ini} onChange={(e) => setDia(d.key, faixas.map((x, j) => (j === i ? { ...x, ini: e.target.value } : x)))} className="h-9 w-28 px-2 text-sm" aria-label="Início" />
                      <span className="text-ink-muted">–</span>
                      <Input type="time" value={fx.fim} onChange={(e) => setDia(d.key, faixas.map((x, j) => (j === i ? { ...x, fim: e.target.value } : x)))} className="h-9 w-28 px-2 text-sm" aria-label="Fim" />
                      <div className="flex flex-wrap gap-1">
                        {TIPOS_JANELA(f.funcao).map((t) => {
                          const on = fx.tipos.includes(t.value);
                          return (
                            <button key={t.value} type="button" onClick={() => setDia(d.key, faixas.map((x, j) => (j === i ? { ...x, tipos: on ? x.tipos.filter((y) => y !== t.value) : [...x.tipos, t.value as TipoEvento] } : x)))}
                              className={cn("rounded-full border px-2.5 py-1 text-xs font-semibold", on ? "text-white" : "border-line bg-surface text-ink-muted")} style={on ? { background: t.cor, borderColor: t.cor } : undefined}>
                              {t.label}
                            </button>
                          );
                        })}
                      </div>
                      <button type="button" onClick={() => setDia(d.key, faixas.filter((_, j) => j !== i))} className="ml-auto rounded-full p-1.5 text-ink-muted hover:bg-surface hover:text-coral-600" aria-label="Remover faixa"><Trash2 className="h-4 w-4" /></button>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
