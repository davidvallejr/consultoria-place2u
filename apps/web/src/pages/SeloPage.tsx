/**
 * Casos S.E.L.O. (Segurar → Encontrar a causa → Lacrar → Observar). O atendimento abre e segura, o consultor encontra a causa e
 * lacra com o analista, o Sucesso do cliente confere com o cliente no Observar, e o head vê todos os casos e confere os selos.
 * A liderança não preenche a ficha: deixa a orientação de como resolver e quem conduz resolve.
 */
import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Plus } from "lucide-react";
import { selo as S } from "@place2u/domain";
import { api } from "@/lib/api";
import { useMe } from "@/lib/session";
import { cn } from "@/lib/cn";
import { Badge, Button, Dialog, Empty, Field, Input, LoadError, PageHeader, Select, Spinner, Tabs, Textarea } from "@/components/ui";

type Hist = { d: string; t: string; por?: string; orientacao?: boolean };
interface Caso {
  id: string; cliente_id: string | null; cliente_nome: string | null; conta: string; tipo: number; ficha: S.Ficha; ocorrencias: Hist[]; historico: Hist[]; quebras: number; inicio: string; nivel: 1 | 2 | 3;
  consultor_id: string | null; consultor_nome: string | null; analista_id: string | null; analista_nome: string | null; revisado_em: string | null; revisado_por_nome: string | null; arquivado: boolean; aberto_por_nome: string | null;
  estado: S.Estado; etapa: S.Etapa | null; indice: number; falta: string[]; prazo: string | null; atrasado: boolean; repetiu: boolean; liderar: boolean; conduz: string; pergunta: string; texto_cliente: string;
}
interface Linha { consultor: string; consultor_id: string | null; abertos: number; atrasados: number; voltaram: number; quebras: number; selados: number; conferir: number; proximo: string | null }
interface Dados { hoje: string; gestao: boolean; items: Caso[]; consultores: Linha[] }
type Aba = "abertos" | "atrasados" | "voltaram" | "conferir" | "selados" | "metodo";

const dataBR = (iso?: string | null) => (iso ? iso.slice(0, 10).split("-").reverse().join("/") : "");
const TOM = ["bg-coral-950/40 text-coral-300 ring-coral-900", "bg-amber-950/40 text-amber-300 ring-amber-900", "bg-amber-950/40 text-amber-200 ring-amber-900", "bg-brand-950/40 text-brand-300 ring-brand-900", "bg-emerald-950/40 text-emerald-300 ring-emerald-900"];

export default function SeloPage() {
  const me = useMe();
  const [params, setParams] = useSearchParams();
  const [aba, setAba] = useState<Aba>("abertos");
  const [filtro, setFiltro] = useState("");
  const [novo, setNovo] = useState(false);
  const q = useQuery({ queryKey: ["selo"], queryFn: () => api.get<Dados>("/api/selo") });
  const aberto = params.get("caso");
  const doFila = params.get("atendimento");
  useEffect(() => { if (doFila) setNovo(true); }, [doFila]);

  const lista = useMemo(() => {
    const it = (q.data?.items ?? []).filter((x) => !filtro || x.consultor_id === filtro);
    return { abertos: it.filter((x) => x.indice < 4), atrasados: it.filter((x) => x.indice < 4 && x.atrasado), voltaram: it.filter((x) => x.indice < 4 && x.repetiu),
      conferir: it.filter((x) => x.indice === 4 && !x.revisado_em), selados: it.filter((x) => x.indice === 4), metodo: [] as Caso[] };
  }, [q.data, filtro]);

  if (q.error) return <LoadError error={q.error} retry={() => void q.refetch()} />;
  const d = q.data;
  return (
    <div className="space-y-5">
      <PageHeader title="Casos S.E.L.O." subtitle="Segurar, encontrar a causa, lacrar e observar: o problema só fecha com prova de que não voltou."
        actions={<Button onClick={() => setNovo(true)}><Plus className="h-4 w-4" />Abrir caso</Button>} />
      {!d ? <Spinner className="h-6 w-6" /> : (<>
        {d.gestao && d.consultores.length > 0 && (
          <div className="card overflow-x-auto p-0" data-head>
            <table className="w-full text-sm">
              <thead className="text-left text-xs text-ink-muted"><tr>{["Consultor", "Abertos", "Atrasados", "Já voltaram", "Lacres quebrados", "Selados", "A conferir", "Próximo prazo"].map((t) => <th key={t} className="px-3 py-2 font-medium">{t}</th>)}</tr></thead>
              <tbody>{d.consultores.map((l) => (
                <tr key={l.consultor} className={cn("border-t border-line", filtro && filtro === l.consultor_id && "bg-canvas")}>
                  <td className="px-3 py-2"><button type="button" className="font-medium hover:underline" onClick={() => setFiltro(filtro === l.consultor_id ? "" : l.consultor_id ?? "")}>{l.consultor}</button></td>
                  <td className="px-3 py-2">{l.abertos}</td><td className={cn("px-3 py-2", l.atrasados && "font-semibold text-coral-500")}>{l.atrasados}</td>
                  <td className="px-3 py-2">{l.voltaram}</td><td className={cn("px-3 py-2", l.quebras && "font-semibold text-amber-500")}>{l.quebras}</td>
                  <td className="px-3 py-2">{l.selados}</td><td className="px-3 py-2">{l.conferir}</td><td className="px-3 py-2">{dataBR(l.proximo) || "—"}</td>
                </tr>))}</tbody>
            </table>
            <p className="hint px-3 pb-3">“Lacres quebrados” conta as vezes em que o problema voltou depois da trava: é o número que mostra se a solução funcionou. Toque no nome para filtrar.</p>
          </div>
        )}
        <Tabs value={aba} onChange={setAba} items={[
          { value: "abertos", label: "Abertos", count: lista.abertos.length }, { value: "atrasados", label: "Atrasados", count: lista.atrasados.length },
          { value: "voltaram", label: "Já voltaram", count: lista.voltaram.length }, ...(d.gestao ? [{ value: "conferir" as Aba, label: "A conferir", count: lista.conferir.length }] : []),
          { value: "selados", label: "Selados", count: lista.selados.length }, { value: "metodo", label: "O método" }]} />
        {aba === "metodo" ? <Metodo /> : !lista[aba].length ? <Empty title={aba === "abertos" ? "Nenhum caso aberto" : "Nada aqui"}>Conta dentro das linhas de proteção não pede ação. Conta que cruzou uma linha abre um caso.</Empty> : (
          <ul className="space-y-2">{lista[aba].map((x) => (
            <li key={x.id}><button type="button" onClick={() => setParams({ caso: x.id })} className="card flex w-full flex-wrap items-center gap-x-3 gap-y-1 p-3 text-left hover:bg-canvas">
              <span className="min-w-0 flex-1"><b>{x.conta}</b>: {x.ficha.titulo || S.TIPOS[x.tipo]?.[0]}
                <span className="block text-xs text-ink-muted">{x.consultor_nome ?? "Sem consultor definido"}{x.ocorrencias.length > 1 ? `, ${x.ocorrencias.length} vezes` : ""}{x.indice < 4 && x.falta.length ? `. Falta: ${x.falta.slice(0, 2).join(", ")}${x.falta.length > 2 ? "…" : ""}` : ""}</span>
                {x.liderar && <span className="block text-xs font-semibold text-coral-500">Levar à liderança com recomendação</span>}</span>
              <Badge tone={TOM[x.indice]!}>{x.estado}</Badge>
              {x.prazo && <span className={cn("text-xs", x.atrasado ? "font-semibold text-coral-500" : "text-ink-muted")}>{x.atrasado ? "Atrasado desde " : "Até "}{dataBR(x.prazo)}</span>}
            </button></li>))}</ul>
        )}
      </>)}
      {novo && <NovoCaso atendimento={doFila} onClose={(id) => { setNovo(false); if (doFila) params.delete("atendimento"); if (id) setParams({ caso: id }); else setParams(params); }} />}
      {aberto && <CasoDialog id={aberto} me={me.data} onClose={() => { params.delete("caso"); setParams(params); }} />}
    </div>
  );
}

function NovoCaso({ atendimento, onClose }: { atendimento: string | null; onClose: (id?: string) => void }) {
  const qc = useQueryClient();
  const clientes = useQuery({ queryKey: ["clientes"], queryFn: () => api.get<{ items: { id: string; nome: string; empresa: string | null }[] }>("/api/clientes") });
  const [f, setF] = useState({ cliente_id: "", tipo: 0, titulo: "", fato: "", nivel: 1 });
  const abrir = useMutation({
    mutationFn: () => api.post<{ id: string; somado?: boolean }>("/api/selo", { ...f, cliente_id: f.cliente_id || null, atendimento_id: atendimento }),
    onSuccess: (r) => { toast.success(r.somado ? "Este problema já tinha caso aberto: a ocorrência foi somada a ele." : "Caso aberto. A liderança foi avisada."); qc.invalidateQueries({ queryKey: ["selo"] }); onClose(r.id); },
    onError: (e) => toast.error((e as Error).message),
  });
  const t = S.TIPOS[f.tipo]!;
  return (
    <Dialog open onOpenChange={(v) => !v && onClose()} size="md" title="Abrir caso" description={atendimento ? "Da fila de atendimento: o cliente e o que aconteceu vêm do item." : "O mesmo problema no mesmo cliente não abre caso novo: soma no que já existe."}
      footer={<><Button variant="ghost" onClick={() => onClose()}>Cancelar</Button><Button loading={abrir.isPending} disabled={!atendimento && !f.cliente_id} onClick={() => abrir.mutate()}>Abrir caso</Button></>}>
      <div className="space-y-3">
        {!atendimento && <Field label="Cliente"><Select value={f.cliente_id} onChange={(e) => setF({ ...f, cliente_id: e.target.value })}><option value="">Escolha o cliente…</option>{(clientes.data?.items ?? []).map((c) => <option key={c.id} value={c.id}>{c.empresa ? `${c.empresa} (${c.nome})` : c.nome}</option>)}</Select></Field>}
        <Field label="Tipo de problema" hint={`Olhe primeiro: ${t[1]}`}><Select value={f.tipo} onChange={(e) => setF({ ...f, tipo: Number(e.target.value) })}>{S.TIPOS.map((x, i) => <option key={x[0]} value={i}>{x[0]}</option>)}</Select></Field>
        <Field label="Problema em poucas palavras"><Input value={f.titulo} maxLength={300} onChange={(e) => setF({ ...f, titulo: e.target.value })} /></Field>
        {!atendimento && <Field label="O que aconteceu, com número" hint="Onde, quando e quanto. Sem opinião e sem culpado."><Textarea rows={3} value={f.fato} maxLength={2000} onChange={(e) => setF({ ...f, fato: e.target.value })} /></Field>}
        <Field label="Quem decide"><Select value={f.nivel} onChange={(e) => setF({ ...f, nivel: Number(e.target.value) })}>{S.NIVEIS.map((n) => <option key={n.n} value={n.n}>Nível {n.n}: {n.titulo}</option>)}</Select></Field>
      </div>
    </Dialog>
  );
}

const CAMPO = (rot: string, k: keyof S.Ficha, dica?: string, longo = true) => ({ rot, k, dica, longo });
const SECOES: { letra: string; nome: S.Etapa; campos: ReturnType<typeof CAMPO>[] }[] = [
  { letra: "S", nome: "Segurar", campos: [CAMPO("Problema em poucas palavras", "titulo", undefined, false), CAMPO("O que aconteceu, com número", "fato", "Onde, quando e quanto. Sem opinião e sem culpado."), CAMPO("O que foi feito para parar o prejuízo", "cont")] },
  { letra: "E", nome: "Encontrar a causa", campos: [CAMPO("Por que a correção anterior não segurou", "volta", "Só quando o problema já voltou."), CAMPO("Os porquês", "pqs", "Um por linha, no mínimo três. Pare quando chegar a algo que dá para mudar."), CAMPO("Causa raiz em uma frase", "causa", undefined, false), CAMPO("O que ainda não sabemos", "falta"), CAMPO("Prova da causa", "prova", "Link, print ou histórico que outra pessoa consiga abrir.")] },
  { letra: "L", nome: "Lacrar", campos: [CAMPO("O que foi corrigido na causa", "corr"), CAMPO("Onde mais procurei o mesmo erro, e quantos achei", "iguais"), CAMPO("Trava instalada", "trava"), CAMPO("Como testei a trava", "teste")] },
  { letra: "O", nome: "Observar", campos: [CAMPO("Número que prova que não voltou", "num", undefined, false)] },
];

function CasoDialog({ id, me, onClose }: { id: string; me?: { isAdmin: boolean; lider?: boolean; especialistaId: string | null; cargo?: string | null; papel: string }; onClose: () => void }) {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["selo", id], queryFn: () => api.get<Caso>(`/api/selo/${id}`) });
  const [f, setF] = useState<S.Ficha>({});
  const [volta, setVolta] = useState({ dia: "", texto: "" }), [orient, setOrient] = useState("");
  useEffect(() => { if (q.data) setF(q.data.ficha); }, [q.data]);
  const pronto = (r: Caso) => { qc.setQueryData(["selo", id], r); qc.invalidateQueries({ queryKey: ["selo"], exact: true }); };
  const err = (e: unknown) => toast.error((e as Error).message);
  const salvar = useMutation({ mutationFn: (b: object) => api.patch<Caso>(`/api/selo/${id}`, b), onSuccess: (r) => { pronto(r); toast.success(r.estado === "Selado" ? "Selado. A liderança vai conferir a prova." : `Salvo. ${r.estado}.`); }, onError: err });
  const voltou = useMutation({ mutationFn: () => api.post<Caso>(`/api/selo/${id}/voltou`, volta), onSuccess: (r) => { pronto(r); setVolta({ dia: "", texto: "" }); toast.success(r.quebras > (q.data?.quebras ?? 0) ? "Lacre quebrado. O caso voltou para a causa." : "Ocorrência somada ao caso."); }, onError: err });
  const orientar = useMutation({ mutationFn: () => api.post<Caso>(`/api/selo/${id}/orientar`, { texto: orient }), onSuccess: (r) => { pronto(r); setOrient(""); toast.success("Orientação enviada a quem conduz."); }, onError: err });
  const conferir = useMutation({ mutationFn: (valido: boolean) => api.post<Caso>(`/api/selo/${id}/conferir`, { valido }), onSuccess: (r) => { pronto(r); toast.success(r.revisado_em ? "Selo válido." : "Reaberto na causa."); }, onError: err });
  const c = q.data;
  const soOrienta = !!me && !me.isAdmin && !!me.lider && me.especialistaId !== c?.consultor_id && me.especialistaId !== c?.analista_id && me.cargo !== "Sucesso do cliente";
  const gestao = !!me && (me.isAdmin || me.papel === "head");
  const set = (k: keyof S.Ficha, v: unknown) => setF((o) => ({ ...o, [k]: v }));
  const copiar = async (t: string) => { try { await navigator.clipboard.writeText(t); toast.success("Copiado."); } catch { toast.error("O navegador bloqueou a cópia."); } };
  const tipo = c ? S.TIPOS[c.tipo] : null;
  return (
    <Dialog open onOpenChange={(v) => !v && onClose()} size="lg" title={c ? `${c.conta}: ${c.ficha.titulo || tipo?.[0]}` : "Caso"} description={c ? `${c.estado}${c.prazo ? `, prazo ${dataBR(c.prazo)}` : ""}. ${c.conduz}.` : undefined}
      footer={c && <>
        <Button variant="ghost" className="mr-auto" onClick={() => copiar(c.texto_cliente)}>Copiar texto para o cliente</Button>
        {!soOrienta && <Button variant="outline" onClick={() => salvar.mutate({ arquivado: !c.arquivado })}>{c.arquivado ? "Desarquivar" : "Arquivar"}</Button>}
        {!soOrienta && <Button loading={salvar.isPending} onClick={() => salvar.mutate({ ficha: f })}>Salvar</Button>}
      </>}>
      {!c ? <Spinner /> : (
        <div className="space-y-4">
          <div className="rounded-xl border border-line p-3 text-sm">
            <p><b>O método pergunta:</b> {c.pergunta}</p>
            {c.falta.length > 0 && <p className="mt-1 text-ink-muted">Falta para concluir {c.etapa}: {c.falta.join(", ")}.</p>}
            {tipo && <p className="mt-1 text-ink-muted"><b>Olhe primeiro:</b> {tipo[1]} <b>Causas a testar:</b> {tipo[2]}</p>}
            {c.liderar && <p className="mt-1 font-semibold text-coral-500">Dois lacres quebrados: leve à liderança com o fato, a causa, duas saídas e a sua recomendação.</p>}
          </div>
          {soOrienta && <p className="hint">Você vê o caso para orientar. Quem preenche a ficha é quem conduz: deixe abaixo como resolver.</p>}
          <fieldset disabled={soOrienta} className="space-y-4">
            {SECOES.map((s) => (
              <section key={s.letra} className={cn("rounded-xl border p-3", c.etapa === s.nome ? "border-brand-600" : "border-line")}>
                <h3 className="mb-2 font-semibold">{s.letra}. {s.nome}</h3>
                <div className="space-y-2">
                  {s.letra === "S" && <Field label="Tipo de problema"><Select value={f.tipo ?? c.tipo} onChange={(e) => set("tipo", Number(e.target.value))}>{S.TIPOS.map((x, i) => <option key={x[0]} value={i}>{x[0]}</option>)}</Select></Field>}
                  {s.campos.filter((x) => x.k !== "volta" || c.repetiu).map((x) => (
                    <Field key={x.k} label={x.rot} hint={x.k === "trava" && tipo ? `Sugerida: ${tipo[3]}` : x.k === "num" && tipo ? `Prova no dia 30: ${tipo[4]}` : x.dica}>
                      {x.longo ? <Textarea rows={x.k === "pqs" ? 4 : 2} value={String(f[x.k] ?? "")} onChange={(e) => set(x.k, e.target.value)} /> : <Input value={String(f[x.k] ?? "")} onChange={(e) => set(x.k, e.target.value)} />}
                    </Field>))}
                  {s.letra === "S" && <Marca rot="O cliente já foi avisado por nós" v={!!f.avisou} on={(v) => set("avisou", v)} />}
                  {s.letra === "E" && (<>
                    {f.causa && S.CULPA.test(f.causa) && <p className="text-xs text-amber-500">Isso descreve quem errou, não o que permitiu o erro. Faça mais um porquê.</p>}
                    <Field label="Esta causa é"><Select value={f.marca ?? ""} onChange={(e) => set("marca", e.target.value)}><option value="">Escolha</option>{["Fato", "Dito pelo cliente", "Hipótese"].map((m) => <option key={m}>{m}</option>)}</Select></Field>
                    <Marca rot="Explica por que foi aqui e nesta data" v={!!f.t1} on={(v) => set("t1", v)} />
                    <Marca rot="Sem a causa, o erro some: eu testei" v={!!f.t2} on={(v) => set("t2", v)} />
                    <Marca rot="Existe uma ação que remove a causa" v={!!f.t3} on={(v) => set("t3", v)} />
                  </>)}
                  {s.letra === "L" && <Field label="Força da trava" hint={f.forca === "x" ? "Trava que depende de memória não conta. Elimine, bloqueie ou crie um alerta." : c.quebras && f.forca === "Avisa antes" ? "O lacre já quebrou: “Avisa antes” deixou de valer." : undefined}>
                    <Select value={f.forca ?? ""} onChange={(e) => set("forca", e.target.value)}><option value="">Escolha</option><option>Elimina</option><option>Bloqueia</option><option>Avisa antes</option><option value="x">Depende de alguém lembrar</option></Select></Field>}
                  {s.letra === "O" && (<>
                    <Field label="Data em que a trava entrou"><Input type="date" value={f.data ?? ""} onChange={(e) => set("data", e.target.value)} /></Field>
                    {([7, 15, 30] as const).map((n) => <Marca key={n} rot={`Dia ${n}${f.data ? ` (${dataBR(addDias(f.data, n))})` : ""}: conferi o número e não voltou`} v={!!f[`d${n}`]} on={(v) => set(`d${n}`, v)} />)}
                  </>)}
                </div>
              </section>))}
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Quem decide"><Select value={c.nivel} onChange={(e) => salvar.mutate({ nivel: Number(e.target.value) })}>{S.NIVEIS.map((n) => <option key={n.n} value={n.n}>Nível {n.n}: {n.titulo}</option>)}</Select></Field>
            </div>
          </fieldset>

          <details className="rounded-xl border border-line p-3"><summary className="cursor-pointer font-medium">O problema voltou</summary>
            <div className="mt-2 grid gap-2 sm:grid-cols-[10rem_1fr_auto]">
              <Input type="date" aria-label="Quando" value={volta.dia} onChange={(e) => setVolta({ ...volta, dia: e.target.value })} />
              <Input placeholder="O que aconteceu ou número do ticket" value={volta.texto} onChange={(e) => setVolta({ ...volta, texto: e.target.value })} />
              <Button variant="outline" loading={voltou.isPending} disabled={!volta.dia || !volta.texto.trim()} onClick={() => voltou.mutate()}>Registrar que voltou</Button>
            </div>
          </details>

          {gestao && c.indice === 4 && !c.revisado_em && (
            <div className="flex flex-wrap items-center gap-2 rounded-xl border border-emerald-700/50 p-3 text-sm"><span className="mr-auto">Conferência da liderança: a prova está aí?</span>
              <Button variant="outline" onClick={() => conferir.mutate(false)}>Sem prova: reabrir na causa</Button><Button onClick={() => conferir.mutate(true)}>Conferi a prova: selo válido</Button></div>)}
          {c.revisado_em && <p className="text-sm text-emerald-400">Selo conferido em {dataBR(c.revisado_em)}{c.revisado_por_nome ? ` por ${c.revisado_por_nome}` : ""}.</p>}

          {(me?.lider || me?.isAdmin) && (
            <div className="space-y-2 rounded-xl border border-line p-3">
              <p className="text-sm font-medium">Orientar quem conduz</p>
              <Textarea rows={2} placeholder="Como resolver: onde olhar, o que testar, que trava usar…" value={orient} maxLength={2000} onChange={(e) => setOrient(e.target.value)} />
              <Button variant="outline" disabled={orient.trim().length < 3} loading={orientar.isPending} onClick={() => orientar.mutate()}>Enviar orientação</Button>
            </div>)}

          <div><p className="label mb-1">Histórico</p>
            <ul className="space-y-1 text-sm">{[...c.historico].reverse().map((h, i) => <li key={i} className={cn(h.orientacao && "rounded-lg bg-brand-950/30 px-2 py-1")}><span className="text-ink-muted">{dataBR(h.d)}{h.por ? `, ${h.por.split(" ")[0]}` : ""}:</span> {h.orientacao && <b>Orientação: </b>}{h.t}</li>)}</ul>
            <p className="mt-2 text-xs text-ink-muted">Ocorrências: {c.ocorrencias.map((o) => `${dataBR(o.d)} ${o.t}`).join("; ")}</p>
          </div>
        </div>)}
    </Dialog>
  );
}

function addDias(dia: string, n: number) { const [a, m, d] = dia.split("-").map(Number); return new Date(Date.UTC(a!, m! - 1, d! + n)).toISOString().slice(0, 10); }
function Marca({ rot, v, on }: { rot: string; v: boolean; on: (v: boolean) => void }) {
  return <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={v} onChange={(e) => on(e.target.checked)} />{rot}</label>;
}

function Metodo() {
  return (
    <div className="space-y-5 text-sm">
      <section className="card p-4"><h3 className="mb-2 font-semibold">Quem faz o quê</h3>
        <ul className="space-y-1">{(Object.entries(S.QUEM_CONDUZ) as [string, string][]).map(([k, t]) => <li key={k}><b>{k}:</b> {t}.</li>)}</ul>
        <p className="mt-2 text-ink-muted">Os prazos contam do início do caso: Segurar no mesmo dia, causa em 2 dias úteis, lacre em 5 dias úteis, observação nos dias 7, 15 e 30 depois da trava.</p></section>
      <section className="card p-4"><h3 className="mb-2 font-semibold">As oito linhas de proteção</h3>
        <p className="mb-2 text-ink-muted">Conta dentro das linhas não pede ação. Conta que cruzou abre um caso.</p>
        <ul className="space-y-1">{S.LINHAS.map(([l, q, a]) => <li key={l}><b>{l}.</b> Cruzou quando: {q}. Primeira ação: {a}.</li>)}</ul></section>
      <section className="card p-4"><h3 className="mb-2 font-semibold">Quem decide</h3>
        <ul className="space-y-1">{S.NIVEIS.map((n) => <li key={n.n}><b>Nível {n.n}, {n.titulo.toLowerCase()}:</b> {n.exemplos}</li>)}</ul>
        <p className="mt-2 text-ink-muted">Quem sobe um caso leva a decisão pronta: o fato, a causa provada ou a mais provável, duas saídas e a recomendação. Sem isso, a liderança devolve.</p></section>
      <section className="card p-4"><h3 className="mb-2 font-semibold">Força da trava</h3>
        <p><b>Elimina:</b> o erro deixa de ser possível. <b>Bloqueia:</b> não avança sem cumprir. <b>Avisa antes:</b> alerta com limite, dono e ação. Trava que depende de alguém lembrar não vale.</p></section>
      <section className="card p-4"><h3 className="mb-2 font-semibold">Guia de causas</h3>
        <div className="space-y-1">{S.TIPOS.map(([n, o, c, t, p]) => <details key={n}><summary className="cursor-pointer">{n}</summary><p className="mt-1 text-ink-muted"><b>Olhe primeiro:</b> {o} <b>Causas a testar:</b> {c} <b>Trava sugerida:</b> {t} <b>Prova no dia 30:</b> {p}</p></details>)}</div></section>
      <section className="card p-4"><h3 className="mb-2 font-semibold">Rotina</h3>
        <p><b>Todo dia:</b> cada um filtra o próprio nome e resolve o que vence. <b>Toda semana:</b> 15 minutos com atrasados, repetidos e decisões. <b>Todo mês:</b> a liderança confere cinco selos por consultor; sem prova, reabre na causa.</p></section>
    </div>
  );
}
