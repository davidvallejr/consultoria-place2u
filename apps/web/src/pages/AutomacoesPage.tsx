/** Automações (gestor), como no Litoral: fluxos agrupados por assunto, liga/desliga, texto com variáveis, quando e para quem; fila de envios. */
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Send } from "lucide-react";
import { api } from "@/lib/api";
import { dateTime } from "@/lib/format";
import { Badge, Button, Dialog, Field, Input, LoadError, PageHeader, Select, Spinner, Switch, Tabs, Textarea } from "@/components/ui";
import { cn } from "@/lib/cn";

interface Automacao { id: string; nome: string; ativo: boolean; evento: string; deslocamento_horas?: number | null; para: string; mensagem: string; respeita_janela?: boolean; contagem: Record<string, number> }
interface Resp { modo: "simulacao" | "real"; eventos: Record<string, { nome: string; grupo: string; relativo?: "inicio" | "fim"; variaveis: string[] }>; destinos: Record<string, string>; items: Automacao[] }
interface Fila { id: string; nome: string; automacao_id: string; canal: string; destino: string; destino_nome: string | null; agendado_para: string; status: string; tentativas: number; texto: string | null; erro: string | null; enviado_em: string | null }
const STATUS_TONE: Record<string, string> = { simulado: "bg-sky-950/50 text-sky-300 ring-sky-900", agendado: "bg-amber-950/50 text-amber-300 ring-amber-900", enviado: "bg-emerald-950/50 text-emerald-300 ring-emerald-900", erro: "bg-coral-950 text-coral-700 ring-coral-900", cancelado: "bg-surface text-ink-muted ring-line" };

export default function AutomacoesPage() {
  const qc = useQueryClient();
  const [aba, setAba] = useState<"fluxos" | "fila">("fluxos");
  const q = useQuery({ queryKey: ["automacoes"], queryFn: () => api.get<Resp>("/api/automacoes") });
  const fila = useQuery({ queryKey: ["fila"], queryFn: () => api.get<{ items: Fila[] }>("/api/automacoes/fila"), enabled: aba === "fila", refetchInterval: 15_000 });
  const [edit, setEdit] = useState<Automacao | null>(null);
  const [fone, setFone] = useState("");
  const [previa, setPrevia] = useState<string | null>(null);
  const salvar = useMutation({
    mutationFn: (a: Partial<Automacao> & { id: string }) => api.patch(`/api/automacoes/${a.id}`, { ativo: a.ativo, mensagem: a.mensagem, deslocamento_horas: a.deslocamento_horas ?? null, para: a.para, respeita_janela: a.respeita_janela, nome: a.nome }),
    onSuccess: () => { toast.success("Automação salva."); setEdit(null); qc.invalidateQueries({ queryKey: ["automacoes"] }); }, onError: (e) => toast.error((e as Error).message),
  });
  const ligar = useMutation({ mutationFn: (x: { id: string; ativo: boolean }) => api.patch(`/api/automacoes/${x.id}`, { ativo: x.ativo }), onSuccess: () => qc.invalidateQueries({ queryKey: ["automacoes"] }), onError: (e) => toast.error((e as Error).message) });
  const testar = useMutation({
    mutationFn: (x: { id: string; telefone?: string }) => api.post<{ texto: string; enviado?: boolean }>(`/api/automacoes/${x.id}/testar`, x.telefone ? { telefone: x.telefone } : {}),
    onSuccess: (r, x) => { setPrevia(r.texto); if (x.telefone) toast.success("Mensagem de teste enviada."); }, onError: (e) => toast.error((e as Error).message),
  });
  const modo = useMutation({ mutationFn: (m: "simulacao" | "real") => api.post("/api/automacoes/modo", { modo: m }), onSuccess: (_r, m) => { toast.success(m === "real" ? "Envio real ligado: as mensagens passam a sair de verdade." : "Modo simulação: nada sai, tudo fica registrado."); qc.invalidateQueries({ queryKey: ["automacoes"] }); }, onError: (e) => toast.error((e as Error).message) });
  const processar = useMutation({ mutationFn: () => api.post<{ enviados: number; cancelados: number; erros: number }>("/api/automacoes/fila/processar"), onSuccess: (r) => { toast.success(`Fila: ${r.enviados} enviado(s), ${(r as { simulados?: number }).simulados ?? 0} simulado(s), ${r.cancelados} cancelado(s), ${r.erros} erro(s).`); qc.invalidateQueries({ queryKey: ["fila"] }); }, onError: (e) => toast.error((e as Error).message) });
  if (q.error) return <div className="page py-6"><LoadError error={q.error} retry={() => q.refetch()} /></div>;
  if (!q.data) return <div className="page py-6"><Spinner /></div>;
  const { eventos, destinos, items } = q.data;
  const grupos = [...new Set(Object.values(eventos).map((e) => e.grupo))];
  const quando = (a: Automacao) => { const ev = eventos[a.evento]; if (!ev?.relativo) return "na hora"; const h = Number(a.deslocamento_horas ?? 0); return `${Math.abs(h)} h ${h < 0 ? "antes" : "depois"} do ${ev.relativo === "fim" ? "fim" : "início"}`; };
  return (
    <div className="page py-6">
      <PageHeader title="Automações" subtitle="Gatilho → espera → mensagem. Mesmo motor do Litoral: você edita o texto, para quem vai e quando; a fila envia pelo WhatsApp da Place2u ou pelo Discord." />
      <div className={cn("mb-5 flex flex-wrap items-center gap-3 rounded-2xl border px-4 py-3", q.data.modo === "real" ? "border-emerald-900 bg-emerald-950/50" : "border-amber-900 bg-amber-950/50")}>
        <div className="min-w-0 flex-1 text-sm"><b>{q.data.modo === "real" ? "Envio real ligado" : "Modo simulação"}</b> — {q.data.modo === "real" ? "as mensagens saem pelo WhatsApp da Place2u e pelo Discord." : "tudo entra na fila e na caixa de mensagens como simulado; nada é enviado. Revise os textos e ligue quando estiver pronto."}</div>
        <Switch checked={q.data.modo === "real"} onChange={(v) => { if (!v || confirm("Ligar o envio real? Clientes e equipe passam a receber as mensagens de verdade.")) modo.mutate(v ? "real" : "simulacao"); }} label="Envio real" />
      </div>
      <Tabs value={aba} onChange={setAba} items={[{ value: "fluxos", label: "Fluxos", count: items.filter((a) => a.ativo).length }, { value: "fila", label: "Fila de envios" }]} className="mb-5" />
      {aba === "fluxos" ? grupos.map((g) => {
        const lista = items.filter((a) => eventos[a.evento]?.grupo === g);
        if (!lista.length) return null;
        return (
          <section key={g} className="mb-6">
            <h2 className="mb-2 text-lg font-semibold tracking-tight">{g}</h2>
            <ul className="card divide-y divide-line">
              {lista.map((a) => (
                <li key={a.id} className={cn("flex flex-wrap items-center gap-3 px-5 py-3", !a.ativo && "opacity-60")}>
                  <button type="button" className="min-w-0 flex-1 text-left" onClick={() => { setEdit({ ...a }); setPrevia(null); setFone(""); }}>
                    <span className="block truncate font-semibold hover:underline">{a.nome}</span>
                    <span className="block truncate text-xs text-ink-muted">{eventos[a.evento]?.nome} · {quando(a)} · {destinos[a.para]}{a.respeita_janela ? " · só 08–20h" : ""}</span>
                    <span className="mt-1 block truncate text-xs text-ink-soft">“{a.mensagem.split("\n")[0]}”</span>
                  </button>
                  {a.contagem.enviado ? <Badge tone={STATUS_TONE.enviado}>{a.contagem.enviado} enviadas · 30 d</Badge> : null}
                  {a.contagem.simulado ? <Badge tone={STATUS_TONE.simulado}>{a.contagem.simulado} simuladas</Badge> : null}
                  {a.contagem.agendado ? <Badge tone={STATUS_TONE.agendado}>{a.contagem.agendado} na fila</Badge> : null}
                  {a.contagem.erro ? <Badge tone={STATUS_TONE.erro}>{a.contagem.erro} erro(s)</Badge> : null}
                  <Switch checked={a.ativo} onChange={(v) => ligar.mutate({ id: a.id, ativo: v })} />
                </li>
              ))}
            </ul>
          </section>
        );
      }) : (
        <section>
          <div className="mb-3 flex items-center gap-2"><p className="text-sm text-ink-muted">Próximos envios primeiro; depois os últimos 200. A fila roda sozinha a cada 30 s.</p><Button size="sm" variant="outline" className="ml-auto h-9" loading={processar.isPending} onClick={() => processar.mutate()}><Send className="h-3.5 w-3.5" />Processar agora</Button></div>
          {!fila.data ? <Spinner /> : !fila.data.items.length ? <p className="card p-8 text-center text-sm text-ink-muted">Fila vazia.</p> : (
            <ul className="card divide-y divide-line">
              {fila.data.items.map((f) => (
                <li key={f.id} className="flex flex-wrap items-center gap-3 px-5 py-2.5 text-sm">
                  <Badge tone={STATUS_TONE[f.status]}>{f.status}</Badge>
                  <span className="w-32 shrink-0 text-xs tabular-nums text-ink-muted">{dateTime(f.agendado_para)}</span>
                  <span className="min-w-0 flex-1 truncate"><b>{f.nome}</b> → {f.destino_nome ?? f.destino} <span className="text-ink-soft">({f.canal})</span>{f.erro && <span className="ml-2 text-coral-700">{f.erro}</span>}</span>
                  {f.texto && <span className="hidden max-w-xs truncate text-xs text-ink-soft lg:inline" title={f.texto}>“{f.texto.split("\n")[0]}”</span>}
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      <Dialog open={!!edit} onOpenChange={(v) => !v && setEdit(null)} title={edit?.nome ?? ""} description={edit ? eventos[edit.evento]?.nome : undefined} size="lg"
        footer={<><Button variant="ghost" onClick={() => setEdit(null)}>Cancelar</Button><Button loading={salvar.isPending} onClick={() => edit && salvar.mutate(edit)}>Salvar</Button></>}>
        {edit && (
          <div className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-3">
              <Field label="Nome" className="sm:col-span-3"><Input value={edit.nome} onChange={(e) => setEdit({ ...edit, nome: e.target.value })} /></Field>
              <Field label="Para quem"><Select value={edit.para} onChange={(e) => setEdit({ ...edit, para: e.target.value })}>{Object.entries(destinos).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
              {eventos[edit.evento]?.relativo ? <Field label={`Horas em relação ao ${eventos[edit.evento].relativo === "fim" ? "fim" : "início"}`} hint="Negativo = antes (ex.: -24). Positivo = depois."><Input type="number" step={0.5} value={edit.deslocamento_horas ?? 0} onChange={(e) => setEdit({ ...edit, deslocamento_horas: Number(e.target.value) })} /></Field> : <div className="pt-7 text-sm text-ink-muted">Sai na hora do evento.</div>}
              <div className="pt-7"><Switch checked={!!edit.respeita_janela} onChange={(v) => setEdit({ ...edit, respeita_janela: v })} label="Só entre 08h e 20h" /></div>
            </div>
            <Field label="Mensagem" hint="Clique numa variável para inserir."><Textarea value={edit.mensagem} onChange={(e) => setEdit({ ...edit, mensagem: e.target.value })} className="min-h-[140px] font-mono text-sm" /></Field>
            <div className="flex flex-wrap gap-1">{(eventos[edit.evento]?.variaveis ?? []).map((v) => <button key={v} type="button" className="chip h-8 px-2.5 text-xs" onClick={() => setEdit({ ...edit, mensagem: `${edit.mensagem} {{${v}}}` })}>{`{{${v}}}`}</button>)}</div>
            <div className="rounded-2xl bg-canvas p-3">
              <div className="flex flex-wrap items-end gap-2">
                <Button size="sm" variant="outline" className="h-9" loading={testar.isPending && !fone} onClick={() => testar.mutate({ id: edit.id })}>Ver prévia com um compromisso real</Button>
                <Field label="Mandar teste para"><Input value={fone} onChange={(e) => setFone(e.target.value)} placeholder="13 99999-9999" className="h-9 w-44" /></Field>
                <Button size="sm" className="h-9" disabled={!fone.trim()} loading={testar.isPending && !!fone} onClick={() => testar.mutate({ id: edit.id, telefone: fone })}>Enviar teste</Button>
              </div>
              {previa && <pre className="mt-3 whitespace-pre-wrap rounded-xl bg-surface p-3 text-sm">{previa}</pre>}
              <p className="mt-2 text-xs text-ink-soft">A prévia usa a mensagem salva (salve antes de testar uma alteração).</p>
            </div>
          </div>
        )}
      </Dialog>
    </div>
  );
}
