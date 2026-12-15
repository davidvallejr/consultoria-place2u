/**
 * Marketing (/gravar): pedir gravação. Ordem: canal → quantos conteúdos → data → quem está livre. O canal decide o formato
 * (curto: Instagram, TikTok, Shorts · longo: YouTube) e o ritmo de cada pessoa decide quanto tempo a gravação ocupa na agenda
 * dela. O pedido só entra de vez na agenda quando a pessoa aceita (aceite registrado). Abas: marcar · pedidos · ritmo.
 */
import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ChevronDown, ChevronLeft, ChevronRight, Minus, Plus } from "lucide-react";
import { marketing as M } from "@place2u/domain";
import { api } from "@/lib/api";
import { diaDe, hora } from "@/lib/agenda";
import { cap, dayMonth, fullDate } from "@/lib/format";
import { Avatar, Button, Dialog, Empty, Field, Input, LoadError, PageHeader, Spinner, Switch, Tabs, Textarea } from "@/components/ui";
import { cn } from "@/lib/cn";

interface Horario { inicio: string; fim: string }
interface Pessoa { id: string; nome: string; cargo: string | null; foto_url: string | null; livres: Horario[]; duracao: number | null; ritmo_min: number | null; ritmo_definido: boolean; motivo: null | "ocupado" | "sem_horarios" | "nao_grava" | "feriado" | "nao_faz_formato" }
const caminhoAtual = () => window.location.pathname;
const somar = (d: string, n: number) => new Date(Date.parse(`${d}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const hojeSP = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
const semAcento = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
/** junta os horários livres em faixas: "08:00 às 12:00, 14:00 às 21:00" */
function faixas(l: Horario[]) {
  const out: { ini: string; fim: string }[] = [];
  for (const h of l) { const u = out.at(-1); if (u && Date.parse(h.inicio) <= Date.parse(u.fim)) { if (h.fim > u.fim) u.fim = h.fim; } else out.push({ ini: h.inicio, fim: h.fim }); }
  return out.map((f) => `${hora(f.ini)} às ${hora(f.fim)}`).join(", ");
}

export default function GravarPage() {
  // o aviso de "aceitou / recusou" abre direto nos pedidos
  const [aba, setAba] = useState<"marcar" | "pedidos" | "ritmo">(() => (caminhoAtual().startsWith("/marketing/gravacoes") ? "pedidos" : "marcar"));
  return (
    <div className="page py-6">
      <PageHeader title="Gravações" subtitle="Escolha o canal, quantos conteúdos e o dia. A pessoa confirma antes de entrar na agenda dela." />
      <Tabs className="mb-5" value={aba} onChange={setAba} items={[{ value: "marcar", label: "Pedir gravação" }, { value: "pedidos", label: "Pedidos" }, { value: "ritmo", label: "Ritmo de cada pessoa" }]} />
      {aba === "marcar" ? <Marcar onPedido={() => setAba("pedidos")} /> : aba === "pedidos" ? <Pedidos /> : <Ritmos />}
    </div>
  );
}

function Marcar({ onPedido }: { onPedido: () => void }) {
  const qc = useQueryClient();
  const hoje = hojeSP();
  const [canal, setCanal] = useState<M.CanalGravacao | null>(null);
  const [qtd, setQtd] = useState(3);
  const [dia, setDia] = useState(hoje);
  const [busca, setBusca] = useState("");
  const [aberta, setAberta] = useState<string | null>(null);
  const [escolhido, setEscolhido] = useState<string | null>(null);
  const [titulo, setTitulo] = useState(""), [pauta, setPauta] = useState("");
  const q = useQuery({ queryKey: ["gravar", dia, canal, qtd], enabled: !!canal, queryFn: () => api.get<{ pessoas: Pessoa[] }>(`/api/slots/gravacao?dia=${dia}&canal=${canal}&qtd=${qtd}`) });
  const limpar = () => { setAberta(null); setEscolhido(null); };
  const mudarDia = (d: string) => { if (d && d >= hoje) { setDia(d); limpar(); } };
  const pessoa = q.data?.pessoas.find((p) => p.id === aberta);
  const marcar = useMutation({
    mutationFn: () => api.post<{ aviso: string | null }>("/api/eventos", { especialista_id: aberta, tipo: "gravacao", inicio: escolhido, duracao_min: pessoa?.duracao ?? 60, titulo: `Gravação · ${M.canalTxt(canal!)} · ${titulo.trim()}`, gravacao: { canal, quantidade: qtd, ...(pauta.trim() ? { pauta: pauta.trim() } : {}) } }),
    onSuccess: (r) => { toast.success(r.aviso ?? "Pedido enviado."); limpar(); setTitulo(""); setPauta(""); for (const k of ["agenda", "gravar", "mkt"]) void qc.invalidateQueries({ queryKey: [k] }); onPedido(); },
    onError: (e) => { toast.error((e as Error).message); void qc.invalidateQueries({ queryKey: ["gravar"] }); },
  });
  const pessoas = useMemo(() => (q.data?.pessoas ?? []).filter((p) => semAcento(`${p.nome} ${p.cargo ?? ""}`).includes(semAcento(busca.trim()))), [q.data, busca]);
  const livres = pessoas.filter((p) => p.livres.length);
  const grupos = [
    { k: "ocupado", t: "Ocupados o dia todo", l: pessoas.filter((p) => p.motivo === "ocupado") },
    { k: "formato", t: `Não gravam ${canal && M.formatoDo(canal) === "longo" ? "vídeo longo" : "vídeo curto"}`, l: pessoas.filter((p) => p.motivo === "nao_faz_formato") },
    { k: "feriado", t: "Feriado: ninguém grava neste dia", l: pessoas.filter((p) => p.motivo === "feriado") },
    { k: "nao", t: "Não atendem gravação neste dia", l: pessoas.filter((p) => p.motivo === "nao_grava") },
    { k: "sem", t: "Ainda não definiram horários", l: pessoas.filter((p) => p.motivo === "sem_horarios"), nota: "Não dá para saber se estão livres. Peça para definirem em Primeiros passos › Diga em que horários você atende." },
  ].filter((g) => g.l.length);
  const formato = canal ? M.formatoDo(canal) : null;
  return (
    <>
      <section className="card mb-5 p-5">
        <h2 className="mb-2 font-semibold">Para onde é o conteúdo</h2>
        <div className="grid gap-2 sm:grid-cols-4">{M.CANAIS_GRAVACAO.map((c) => (
          <button key={c.id} type="button" aria-pressed={canal === c.id} onClick={() => { setCanal(c.id); if (c.formato === "longo" && qtd > 3) setQtd(1); limpar(); }}
            className={cn("rounded-2xl border p-3 text-left transition", canal === c.id ? "border-ink bg-ink text-canvas" : "border-line hover:border-ink-soft")}>
            <span className="block font-semibold">{c.label}</span><span className={cn("text-xs", canal === c.id ? "text-canvas/75" : "text-ink-muted")}>{c.dica}</span>
          </button>
        ))}</div>
        {canal && (
          <div className="mt-5 grid gap-4 sm:grid-cols-[auto_auto_1fr] sm:items-end">
            <Field label={formato === "longo" ? "Quantos vídeos" : "Quantos conteúdos"}>
              <div className="flex items-center gap-2">
                <Button size="icon" variant="outline" aria-label="Menos" disabled={qtd <= 1} onClick={() => { setQtd(qtd - 1); limpar(); }}><Minus className="h-4 w-4" /></Button>
                <span className="w-10 text-center text-xl font-semibold tabular-nums">{qtd}</span>
                <Button size="icon" variant="outline" aria-label="Mais" disabled={qtd >= 60} onClick={() => { setQtd(qtd + 1); limpar(); }}><Plus className="h-4 w-4" /></Button>
              </div>
            </Field>
            <Field label="Dia"><div className="flex items-center gap-1.5">
              <Button size="icon" variant="outline" aria-label="Dia anterior" disabled={dia <= hoje} onClick={() => mudarDia(somar(dia, -1))}><ChevronLeft className="h-4 w-4" /></Button>
              <Input type="date" min={hoje} value={dia} onChange={(e) => mudarDia(e.target.value)} className="w-44" aria-label="Dia da gravação" />
              <Button size="icon" variant="outline" aria-label="Próximo dia" onClick={() => mudarDia(somar(dia, 1))}><ChevronRight className="h-4 w-4" /></Button>
            </div></Field>
            <Field label="Buscar pessoa"><Input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Nome ou cargo" /></Field>
          </div>
        )}
      </section>
      {!canal ? <p className="text-sm text-ink-muted">Escolha o canal primeiro: ele define quanto tempo cada pessoa precisa.</p>
        : q.error ? <LoadError error={q.error} retry={() => q.refetch()} /> : !q.data ? <div className="flex h-40 items-center justify-center"><Spinner className="h-7 w-7" /></div> : (
        <>
          <h2 className="mb-2 text-lg font-semibold">{livres.length ? `Livres neste dia: ${livres.length}` : "Ninguém livre neste dia"}<span className="ml-2 text-sm font-normal text-ink-muted">{cap(fullDate(dia))}</span></h2>
          {!livres.length && <p className="text-sm text-ink-muted">{busca ? "Nenhuma pessoa livre com esse nome." : "Tente outro dia ou menos conteúdos."}</p>}
          <ul className="space-y-2">
            {livres.map((p) => { const esta = aberta === p.id; return (
              <li key={p.id} className="rounded-2xl border border-line bg-surface shadow-card">
                <button type="button" aria-expanded={esta} onClick={() => { setEscolhido(null); setAberta(esta ? null : p.id); }} className="flex w-full items-center gap-3 px-4 py-3 text-left">
                  <Avatar name={p.nome} src={p.foto_url} className="h-9 w-9 text-xs" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold">{p.nome}{p.cargo && <span className="font-normal text-ink-muted"> · {p.cargo}</span>}</span>
                    <span className="block text-sm text-ink-muted">Precisa de <b className="text-ink">{M.minutosTxt(p.duracao ?? 0)}</b> ({qtd} × {p.ritmo_min} min{p.ritmo_definido ? "" : ", ritmo padrão"}) · livre das {faixas(p.livres)}</span>
                  </span>
                  <ChevronDown className={cn("h-4 w-4 shrink-0 text-ink-muted transition", esta && "rotate-180")} />
                </button>
                {esta && (
                  <div className="border-t border-line px-4 py-4">
                    <p className="mb-2 text-sm font-semibold">Começar às</p>
                    <div className="flex flex-wrap gap-1.5">{p.livres.map((h) => <button key={h.inicio} type="button" aria-pressed={escolhido === h.inicio} onClick={() => setEscolhido(h.inicio)} className={cn("chip h-9 px-3 text-sm", escolhido === h.inicio && "chip-on")}>{hora(h.inicio)}</button>)}</div>
                    {escolhido && (
                      <form className="mt-4 grid gap-3" onSubmit={(e) => { e.preventDefault(); if (titulo.trim()) marcar.mutate(); }}>
                        <Field label="Assunto" hint={`${cap(fullDate(diaDe(escolhido)))}, das ${hora(escolhido)} às ${hora(new Date(Date.parse(escolhido) + (p.duracao ?? 0) * 60_000).toISOString())}`}><Input autoFocus value={titulo} maxLength={140} onChange={(e) => setTitulo(e.target.value)} placeholder="3 erros no Mercado Livre" /></Field>
                        <Field label="Pauta (opcional)"><Textarea rows={3} value={pauta} maxLength={2000} onChange={(e) => setPauta(e.target.value)} placeholder="Um tema por linha: o que cada vídeo fala" /></Field>
                        <div className="flex flex-wrap items-center gap-3"><Button type="submit" loading={marcar.isPending} disabled={!titulo.trim()}>Pedir gravação a {p.nome.split(" ")[0]}</Button><span className="text-sm text-ink-muted">Fica reservado; entra na agenda quando ela aceitar.</span></div>
                      </form>
                    )}
                  </div>
                )}
              </li>
            ); })}
          </ul>
          {grupos.map((g) => (
            <details key={g.k} className="mt-4 rounded-2xl border border-line px-4 py-3">
              <summary className="cursor-pointer text-sm font-semibold">{g.t}: {g.l.length}</summary>
              {g.nota && <p className="mt-2 text-sm text-ink-muted">{g.nota}</p>}
              <p className="mt-2 text-sm text-ink-muted">{g.l.map((p) => p.nome).join(", ")}</p>
            </details>
          ))}
        </>
      )}
    </>
  );
}

interface Pedido { id: string; titulo: string; inicio: string; fim: string; status: string; pessoa: string; foto_url: string | null; canal: string | null; quantidade: number | null; pauta: string | null; decisao: string | null; motivo: string | null; decidido_em: string | null; pedido_por: string | null }
const DECISAO: Record<string, { t: string; cor: string }> = { pendente: { t: "Esperando aceitar", cor: "bg-amber-500" }, aceito: { t: "Aceita", cor: "bg-emerald-500" }, recusado: { t: "Recusada", cor: "bg-coral-500" }, cancelado: { t: "Cancelada", cor: "bg-ink-soft" } };
function Pedidos() {
  const qc = useQueryClient();
  const [quando, setQuando] = useState<"proximas" | "passadas">("proximas");
  const q = useQuery({ queryKey: ["mkt", "gravacoes", quando], queryFn: () => api.get<{ items: Pedido[] }>(`/api/marketing/gravacoes?quando=${quando}`) });
  const cancelar = useMutation({ mutationFn: (id: string) => api.patch(`/api/eventos/${id}`, { status: "cancelado" }), onSuccess: () => { toast.success("Gravação cancelada. A pessoa foi avisada."); void qc.invalidateQueries({ queryKey: ["mkt"] }); void qc.invalidateQueries({ queryKey: ["agenda"] }); }, onError: (e) => toast.error((e as Error).message) });
  return (
    <>
      <Tabs className="mb-4" value={quando} onChange={setQuando} items={[{ value: "proximas", label: "Próximas" }, { value: "passadas", label: "Passadas e canceladas" }]} />
      {q.error ? <LoadError error={q.error} retry={() => q.refetch()} /> : !q.data ? <Spinner className="h-7 w-7" /> : !q.data.items.length ? <Empty title="Nenhuma gravação aqui">Peça uma gravação na primeira aba.</Empty> : (
        <ul className="space-y-2">{q.data.items.map((g) => { const d = DECISAO[g.decisao ?? (g.status === "cancelado" ? "cancelado" : "aceito")]!; return (
          <li key={g.id} className="card flex flex-wrap items-start gap-3 p-4">
            <Avatar name={g.pessoa} src={g.foto_url} className="h-9 w-9 text-xs" />
            <div className="min-w-0 flex-1">
              <p className="font-semibold">{g.pessoa} · {cap(dayMonth(g.inicio.slice(0, 10)))} às {hora(g.inicio)}<span className="font-normal text-ink-muted"> até {hora(g.fim)}</span></p>
              <p className="text-sm text-ink-muted">{g.titulo}{g.canal ? ` · ${g.quantidade} para ${M.canalTxt(g.canal)}` : ""}{g.pedido_por ? ` · pedido por ${g.pedido_por.split(" ")[0]}` : ""}</p>
              <p className="mt-1 flex items-center gap-1.5 text-sm"><span className={cn("h-2 w-2 rounded-full", d.cor)} />{d.t}{g.motivo ? `: ${g.motivo}` : ""}</p>
            </div>
            {quando === "proximas" && g.status === "marcado" && <Button size="sm" variant="outline" loading={cancelar.isPending && cancelar.variables === g.id} onClick={() => confirm(`Cancelar a gravação com ${g.pessoa}?`) && cancelar.mutate(g.id)}>Desmarcar</Button>}
          </li>
        ); })}</ul>
      )}
    </>
  );
}

interface RitmoLinha { id: string; nome: string; cargo: string | null; foto_url: string | null; definido: boolean; obs: string | null; atualizado_em: string | null; atualizado_por: string | null; ritmo: M.Ritmo }
function Ritmos() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["mkt", "ritmo"], queryFn: () => api.get<{ padrao: M.Ritmo; items: RitmoLinha[] }>("/api/marketing/ritmo") });
  const [ed, setEd] = useState<null | { p: RitmoLinha; r: M.Ritmo; obs: string }>(null);
  const [busca, setBusca] = useState("");
  const salvar = useMutation({ mutationFn: () => api.put(`/api/marketing/ritmo/${ed!.p.id}`, { ...ed!.r, obs: ed!.obs || null }), onSuccess: () => { toast.success("Ritmo salvo."); setEd(null); void qc.invalidateQueries({ queryKey: ["mkt", "ritmo"] }); void qc.invalidateQueries({ queryKey: ["gravar"] }); }, onError: (e) => toast.error((e as Error).message) });
  const lista = (q.data?.items ?? []).filter((p) => semAcento(`${p.nome} ${p.cargo ?? ""}`).includes(semAcento(busca.trim())));
  const num = (k: keyof M.Ritmo, v: string) => ed && setEd({ ...ed, r: { ...ed.r, [k]: Math.max(0, Math.round(Number(v) || 0)) } });
  return (
    <>
      <p className="mb-4 max-w-2xl text-sm text-ink-muted">Quanto tempo cada pessoa leva por conteúdo. Quem grava rápido ocupa menos agenda: a gravação é marcada com preparo + quantidade × minutos por vídeo. Sem ritmo definido vale o padrão ({q.data?.padrao.curto_min ?? 10} min por vídeo curto, {q.data?.padrao.longo_min ?? 45} min por vídeo longo, {q.data?.padrao.preparo_min ?? 10} min de preparo).</p>
      <Input className="mb-4 max-w-xs" value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar pessoa" aria-label="Buscar pessoa" />
      {q.error ? <LoadError error={q.error} retry={() => q.refetch()} /> : !q.data ? <Spinner className="h-7 w-7" /> : (
        <ul className="card divide-y divide-line/70">{lista.map((p) => (
          <li key={p.id}><button type="button" onClick={() => setEd({ p, r: { ...p.ritmo }, obs: p.obs ?? "" })} className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-canvas">
            <Avatar name={p.nome} src={p.foto_url} className="h-9 w-9 text-xs" />
            <span className="min-w-0 flex-1"><span className="block truncate font-medium">{p.nome}{p.cargo && <span className="font-normal text-ink-muted"> · {p.cargo}</span>}</span>
              <span className="text-sm text-ink-muted">{p.definido ? [p.ritmo.grava_curto ? `curto ${p.ritmo.curto_min} min` : "não grava curto", p.ritmo.grava_longo ? `longo ${p.ritmo.longo_min} min` : "não grava longo", `preparo ${p.ritmo.preparo_min} min`].join(" · ") : "Ritmo padrão"}{p.obs ? ` · ${p.obs}` : ""}</span></span>
            <span className="text-sm font-semibold text-brand-600">Ajustar</span>
          </button></li>
        ))}</ul>
      )}
      <Dialog open={!!ed} onOpenChange={(o) => !o && setEd(null)} title={ed ? `Ritmo de ${ed.p.nome.split(" ")[0]}` : ""} description="Vale para os próximos pedidos de gravação."
        footer={<><Button variant="outline" onClick={() => setEd(null)}>Cancelar</Button><Button loading={salvar.isPending} onClick={() => salvar.mutate()}>Salvar ritmo</Button></>}>
        {ed && <div className="grid gap-4">
          <Switch checked={ed.r.grava_curto} onChange={(v) => setEd({ ...ed, r: { ...ed.r, grava_curto: v } })} label="Grava vídeo curto" description="Instagram, TikTok e Shorts" />
          {ed.r.grava_curto && <Field label="Minutos por vídeo curto"><Input type="number" min={1} max={240} value={ed.r.curto_min} onChange={(e) => num("curto_min", e.target.value)} /></Field>}
          <Switch checked={ed.r.grava_longo} onChange={(v) => setEd({ ...ed, r: { ...ed.r, grava_longo: v } })} label="Grava vídeo longo" description="YouTube" />
          {ed.r.grava_longo && <Field label="Minutos por vídeo longo"><Input type="number" min={5} max={480} value={ed.r.longo_min} onChange={(e) => num("longo_min", e.target.value)} /></Field>}
          <Field label="Preparo (uma vez por gravação)" hint="Montar luz, microfone, maquiagem"><Input type="number" min={0} max={120} value={ed.r.preparo_min} onChange={(e) => num("preparo_min", e.target.value)} /></Field>
          <Field label="Observação"><Input value={ed.obs} maxLength={500} onChange={(e) => setEd({ ...ed, obs: e.target.value })} placeholder="Grava rápido, prefere manhã" /></Field>
          {ed.r.grava_curto && <p className="hint">Exemplo: 8 vídeos curtos = {M.minutosTxt(M.duracaoGravacao(ed.r, "instagram", 8)?.minutos ?? 0)} na agenda.</p>}
        </div>}
      </Dialog>
    </>
  );
}
