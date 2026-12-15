/**
 * "Depois da reunião" dentro do painel lateral do evento: gravação (Meet ou upload/transcrição colada), transcrição,
 * plano de ação gerado pela IA (editável até aprovar), botão Aprovar → tarefas; lista das tarefas do contrato.
 */
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { CheckCircle2, Plus, Sparkles, Upload } from "lucide-react";
import { EnviarParaCliente, useSituacoes } from "@/components/EnviarParaCliente";
import { api } from "@/lib/api";
import { addDays, dayMonth, todayISO } from "@/lib/format";
import { Badge, Button, Field, Input, Spinner, Textarea } from "@/components/ui";
import { LinhaPlano } from "@/components/PlanoRapido";
import { BotaoHistorico } from "@/components/Historico";
import { achar, semAcento } from "@/components/Tabela";
import { cn } from "@/lib/cn";
import { temas as T } from "@place2u/domain";
import { DesenvolverNaReuniao } from "@/components/jogo/Desenvolver";
import { RegistrarDiagnostico } from "@/components/Diagnostico";

type Resp = "especialista" | "cliente" | "equipe" | "sistema";
const RESP_TXT: Record<Resp, string> = { especialista: "consultor", cliente: "cliente", equipe: "equipe Place2u", sistema: "sistema" };
interface Passo { titulo: string; responsavel: Resp; prazo_dias?: number; frente?: string | null; passos?: string[] }
interface Pos {
  contrato_id: string | null;
  gravacao: { id: string; fonte: "meet" | "upload"; arquivo_url: string | null; drive_file_id: string | null; drive_link: string | null; transcricao_em?: string | null; status: "aguardando" | "transcrevendo" | "pronta" | "falhou"; erro: string | null; transcricao: string | null; transcricao_len: number | null } | null;
  plano: { id: string; resumo: string; decisoes: string[]; proximos_passos: Passo[]; licao_de_casa: (string | { titulo: string; frente?: string | null; passos?: string[] })[]; onde_paramos: string | null; pontos_positivos: string[]; pontos_atencao: string[]; temas_abordados: string[]; temas_proxima: { id: string; motivo: string }[]; versao: number; aprovado_em: string | null; termometro: { nota: number; leitura: "vendendo" | "neutro" | "perdendo"; sinais: string[]; riscos: string[]; objecoes: string[] } | null } | null;
  tarefas: { id: string; titulo: string; responsavel: Resp; prazo: string | null; status: "aberta" | "feita" | "cancelada"; evento_id?: string | null }[];
}
const GRAV_TXT = { aguardando: "Aguardando gravação", transcrevendo: "Transcrevendo…", pronta: "Transcrição pronta", falhou: "Falhou" };

interface Rascunho { resumo: string; decisoes: string; onde: string; linhas: (Passo & { k: number })[] }
const rascunhoDe = (p: NonNullable<Pos["plano"]>): Rascunho => ({ resumo: p.resumo, decisoes: p.decisoes.join("\n"), onde: p.onde_paramos ?? "",
  linhas: [...(p.licao_de_casa ?? []).map((x) => (typeof x === "string" ? { titulo: x } : x)).map((x) => ({ ...x, responsavel: "cliente" as Resp, prazo_dias: 7 })), ...p.proximos_passos].map((x, k) => ({ ...x, k })) });
/** a transcrição acabou de chegar: o plano sai sozinho em instantes */
const montando = (d?: Pos) => !!d?.contrato_id && !d.plano && d.gravacao?.status === "pronta" && !!d.gravacao.transcricao_em && Date.now() - new Date(d.gravacao.transcricao_em).getTime() < 120_000;
const diasAte = (iso: string | null) => (iso ? Math.max(1, Math.min(90, Math.round((Date.parse(iso) - Date.parse(todayISO())) / 86_400_000))) : 7);

/** Reunião que veio do Google: falta dizer de qual cliente ela é. Os nomes que aparecem no título vêm primeiro. */
function EscolherCliente({ eventoId, titulo, onLigou }: { eventoId: string; titulo: string; onLigou: () => void }) {
  const qc = useQueryClient(), [busca, setBusca] = useState("");
  const q = useQuery({ queryKey: ["contratos"], queryFn: () => api.get<{ items: { id: string; status: string; cliente_empresa: string | null; cliente_nome: string; especialista_nome: string }[] }>("/api/contratos") });
  const ligar = useMutation({ mutationFn: (contrato_id: string) => api.post<{ plano: boolean }>(`/api/eventos/${eventoId}/cliente`, { contrato_id }), onSuccess: (r) => { toast.success(r.plano ? "Cliente escolhido e plano montado. Confira." : "Cliente escolhido."); void qc.invalidateQueries({ queryKey: ["agenda"] }); onLigou(); }, onError: (e) => toast.error((e as Error).message) });
  const alvo = semAcento(titulo), nome = (k: { cliente_empresa: string | null; cliente_nome: string }) => k.cliente_empresa || k.cliente_nome;
  const bate = (k: { cliente_empresa: string | null; cliente_nome: string }) => semAcento(`${k.cliente_empresa ?? ""} ${k.cliente_nome}`).split(/[^a-z0-9]+/).some((p) => p.length > 3 && !["ltda", "comercio", "loja", "silva", "santos"].includes(p) && alvo.includes(p));
  const ativos = (q.data?.items ?? []).filter((k) => k.status === "ativo"), lista = (busca.trim() ? ativos.filter((k) => achar(`${k.cliente_empresa ?? ""} ${k.cliente_nome}`, busca)) : [...ativos].sort((a, b) => Number(bate(b)) - Number(bate(a)) || nome(a).localeCompare(nome(b)))).slice(0, 6);
  return (
    <section className="space-y-2 border-t border-line pt-4" data-escolher-cliente>
      <h3 className="font-semibold">De qual cliente é esta reunião?</h3>
      <p className="text-sm text-ink-muted">Escolha para montar o plano dela.</p>
      {ativos.length > 6 && <Input aria-label="Buscar cliente" value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar cliente" className="h-10" />}
      {!q.data ? <Spinner /> : <ul className="divide-y divide-line rounded-2xl border border-line">{lista.map((k) => <li key={k.id}><button type="button" disabled={ligar.isPending} onClick={() => ligar.mutate(k.id)} className="flex min-h-11 w-full items-center gap-2 px-3 py-2 text-left text-sm hover:bg-canvas disabled:opacity-50"><b className="min-w-0 flex-1">{nome(k)}</b><span className="text-xs text-ink-muted">{k.especialista_nome.split(" ")[0]}</span></button></li>)}{!lista.length && <li className="px-3 py-3 text-sm text-ink-muted">Nenhum cliente com contrato ativo encontrado.</li>}</ul>}
    </section>
  );
}

export function PosReuniao({ eventoId, titulo = "", podeEditar }: { eventoId: string; titulo?: string; podeEditar: boolean }) {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["pos", eventoId], queryFn: () => api.get<Pos>(`/api/eventos/${eventoId}/pos`), refetchInterval: (x) => (x.state.data?.gravacao?.status === "transcrevendo" ? 10_000 : montando(x.state.data) ? 4000 : false) });
  const sitPlano = useSituacoes("plano", q.data?.plano?.aprovado_em ? [q.data.plano.id] : []), sitGravacao = useSituacoes("gravacao", q.data?.gravacao?.drive_link ? [eventoId] : []);
  const inval = () => { qc.invalidateQueries({ queryKey: ["pos", eventoId] }); for (const k of ["cliente-publico", "ficha-cliente", "historico", "hoje"]) qc.invalidateQueries({ queryKey: [k] }); };
  const [arquivo, setArquivo] = useState<File | null>(null);
  const [colada, setColada] = useState("");
  const [verTrans, setVerTrans] = useState(false);
  const [edit, setEdit] = useState<Rascunho | null>(null); // só existe quando alguém mexeu
  const subir = useMutation({
    mutationFn: () => { const fd = new FormData(); if (arquivo) fd.append("arquivo", arquivo); if (colada.trim()) fd.append("transcricao", colada.trim()); return api.post<{ status: string; erro?: string | null }>(`/api/eventos/${eventoId}/gravacao`, fd); },
    onSuccess: (r) => { toast[r.erro ? "warning" : "success"](r.erro ?? (r.status === "pronta" ? "Guardado. Montando o plano…" : "Gravação enviada. Transcrevendo…")); setArquivo(null); setColada(""); inval(); },
    onError: (e) => toast.error((e as Error).message),
  });
  const retranscrever = useMutation({ mutationFn: () => api.post(`/api/eventos/${eventoId}/gravacao/retranscrever`), onSuccess: () => { toast.success("Transcrevendo o áudio. Leva alguns minutos."); inval(); }, onError: (e) => toast.error((e as Error).message) });
  const gerar = useMutation({ mutationFn: () => api.post(`/api/eventos/${eventoId}/plano`), onSuccess: () => { toast.success("Plano montado."); setEdit(null); inval(); }, onError: (e) => toast.error((e as Error).message) });
  const gravar = (e: Rascunho) => {
    const linhas = e.linhas.filter((l) => l.titulo.trim()).map(({ k, ...l }) => ({ ...l, titulo: l.titulo.trim().slice(0, 120) })), p = q.data!.plano!;
    // o que é do cliente com o prazo padrão é a lição de casa; o resto, próximos passos
    const licao = (l: Passo) => l.responsavel === "cliente" && (l.prazo_dias ?? 7) === 7, texto = (t: string) => t.split("\n").map((x) => x.trim()).filter(Boolean);
    return api.patch(`/api/planos/${p.id}`, { resumo: e.resumo.trim() || p.resumo, decisoes: texto(e.decisoes), onde_paramos: e.onde.trim() || null,
      ...(p.aprovado_em ? {} : { proximos_passos: linhas.filter((l) => !licao(l)), licao_de_casa: linhas.filter(licao).map(({ titulo, frente, passos }) => ({ titulo, frente, passos })) }) });
  };
  const salvar = useMutation({ mutationFn: () => gravar(edit!), onSuccess: () => { toast.success("Salvo."); inval(); setEdit(null); }, onError: (e) => toast.error((e as Error).message) });
  const aprovar = useMutation({ mutationFn: async () => { if (edit) await gravar(edit); return api.post<{ tarefas: number }>(`/api/planos/${q.data!.plano!.id}/aprovar`); }, onSuccess: (r) => { toast.success(`${r.tarefas === 1 ? "1 tarefa entrou" : `${r.tarefas} tarefas entraram`} no plano do cliente.`); setEdit(null); inval(); }, onError: (e) => toast.error((e as Error).message) });
  const tarefa = useMutation({ mutationFn: (x: { id: string; status: "aberta" | "feita" }) => api.patch(`/api/tarefas/${x.id}`, { status: x.status }), onSuccess: inval, onError: (e) => toast.error((e as Error).message) });
  if (q.error) return null; // reunião de outra pessoa
  if (!q.data) return <Spinner />;
  if (!q.data.contrato_id) return podeEditar ? <EscolherCliente eventoId={eventoId} titulo={titulo} onLigou={inval} /> : null;
  const { gravacao: g, plano: p, tarefas } = q.data;
  return (
    <div className="space-y-4 border-t border-line pt-4 text-sm">
      <div className="flex items-center"><h3 className="mr-auto font-semibold">Depois da reunião</h3><BotaoHistorico url={`/api/contratos/${q.data.contrato_id}/plano/historico`} onMudou={inval} /></div>
      {/* gravação */}
      <div className="rounded-2xl bg-canvas p-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-medium">Gravação</span>
          <Badge tone={g?.status === "pronta" ? "bg-emerald-950/50 text-emerald-300 ring-emerald-900" : g?.status === "falhou" ? "bg-coral-950 text-coral-700 ring-coral-900" : undefined}>{g ? GRAV_TXT[g.status] : "Nenhuma ainda"}</Badge>
          {g?.fonte === "meet" && <Badge>Google Meet</Badge>}
          {g?.arquivo_url && <a className="text-xs underline" href={g.arquivo_url} target="_blank" rel="noreferrer">arquivo</a>}
          {(g?.drive_link || g?.drive_file_id) && <a className="text-xs underline" href={g.drive_link ?? `https://drive.google.com/file/d/${g.drive_file_id}/view`} target="_blank" rel="noreferrer">Abrir no Drive</a>}
          {podeEditar && g?.drive_link && <EnviarParaCliente pequeno tipo="gravacao" refId={eventoId} situacao={sitGravacao?.[eventoId]} />}
        </div>
        {g?.drive_file_id ? <iframe title="Gravação no Drive" src={`https://drive.google.com/file/d/${g.drive_file_id}/preview`} className="mt-2 h-28 w-full rounded-xl border border-line" allow="autoplay" />
          : g?.arquivo_url?.startsWith("/files/") ? <audio controls preload="none" src={g.arquivo_url} className="mt-2 w-full" /> : null}
        {g?.erro && <p className="mt-1 text-xs text-coral-700">{g.erro}</p>}
        {podeEditar && g?.arquivo_url?.startsWith("/files/") && g.status !== "transcrevendo" && <Button size="sm" variant="outline" className="mt-2" loading={retranscrever.isPending} onClick={() => retranscrever.mutate()}>Transcrever o áudio de novo</Button>}
        {g?.transcricao && (
          <div className="mt-2">
            <button type="button" className="text-xs underline" onClick={() => setVerTrans(!verTrans)}>{verTrans ? "esconder" : "ver"} transcrição ({g.transcricao_len} caracteres)</button>
            {verTrans && <p className="mt-1 max-h-40 overflow-y-auto whitespace-pre-wrap rounded-xl bg-surface p-2 text-xs text-ink-muted">{g.transcricao}{(g.transcricao_len ?? 0) > 4000 ? "…" : ""}</p>}
          </div>
        )}
        {podeEditar && (!g || g.status !== "pronta") && g?.status !== "transcrevendo" && (
          <div className="mt-3 space-y-2">
            <Textarea aria-label="O que ficou combinado" value={colada} onChange={(e) => setColada(e.target.value)} placeholder="Cole a transcrição ou escreva o que ficou combinado" className="min-h-[90px]" />
            <div className="flex flex-wrap items-center gap-2">
              <Button size="sm" loading={subir.isPending} disabled={!arquivo && !colada.trim()} onClick={() => subir.mutate()}>Montar o plano</Button>
              <label className="inline-flex min-h-9 cursor-pointer items-center gap-1.5 text-sm font-semibold text-ink-muted hover:text-ink"><Upload className="h-4 w-4" />{arquivo ? arquivo.name.slice(0, 30) : "Enviar a gravação"}<input type="file" accept="audio/*,video/*" className="hidden" onChange={(e) => setArquivo(e.target.files?.[0] ?? null)} /></label>
            </div>
          </div>
        )}
      </div>
      {/* plano */}
      <div className="rounded-2xl bg-canvas p-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-medium">Plano de ação</span>
          {p ? <Badge tone={p.aprovado_em ? "bg-emerald-950/50 text-emerald-300 ring-emerald-900" : undefined}>{p.aprovado_em ? "no plano do cliente" : "para conferir"}</Badge> : montando(q.data) && <span className="flex items-center gap-2 text-xs text-ink-muted"><Spinner />Montando, leva menos de um minuto</span>}
          {podeEditar && g?.status === "pronta" && !p?.aprovado_em && !montando(q.data) && <Button size="sm" variant="outline" className="ml-auto h-8" loading={gerar.isPending} onClick={() => gerar.mutate()}><Sparkles className="h-3.5 w-3.5 text-brand-600" />{p ? "Montar de novo" : "Montar o plano"}</Button>}
        </div>
        {p?.termometro && p.termometro.sinais.length + p.termometro.riscos.length + p.termometro.objecoes.length > 0 && (() => { const t = p.termometro; const cor = t.leitura === "vendendo" ? "#047857" : t.leitura === "perdendo" ? "#dd3c20" : "#b45309"; return (
          <div className="mt-2 rounded-xl border border-line bg-surface p-3">
            <div className="flex items-center gap-2"><span className="text-xs font-semibold uppercase text-ink-soft">Termômetro da call</span><span className="rounded-full px-2 py-0.5 text-xs font-semibold text-white" style={{ background: cor }}>{t.leitura} · {t.nota}/100</span></div>
            <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-canvas"><div className="h-full rounded-full" style={{ width: `${t.nota}%`, background: cor }} /></div>
            <div className="mt-2 grid gap-2 text-xs sm:grid-cols-3">
              <div><p className="font-semibold text-emerald-400">Sinais</p><ul className="list-disc pl-4">{t.sinais.map((x, i) => <li key={i}>{x}</li>)}</ul></div>
              <div><p className="font-semibold text-coral-700">Riscos</p><ul className="list-disc pl-4">{t.riscos.map((x, i) => <li key={i}>{x}</li>)}</ul></div>
              <div><p className="font-semibold text-amber-300">Objeções</p><ul className="list-disc pl-4">{t.objecoes.map((x, i) => <li key={i}>{x}</li>)}</ul></div>
            </div>
          </div>); })()}
        {p && (() => {
          const e = edit ?? rascunhoDe(p), por = (x: Partial<Rascunho>) => setEdit({ ...e, ...x }), linha = (k: number, x: Partial<Passo>) => por({ linhas: e.linhas.map((l) => (l.k === k ? { ...l, ...x } : l)) });
          const n = e.linhas.filter((l) => l.titulo.trim()).length, daPauta = tarefas.filter((t) => t.evento_id === eventoId);
          return (
          <div className="mt-3 space-y-3" data-plano-reuniao>
            {!p.aprovado_em && <div>
              {!e.linhas.length && !daPauta.length && <p className="text-sm text-ink-muted">Não achei nenhuma tarefa na conversa. Acrescente o que ficou combinado.</p>}
              <ul className="divide-y divide-line">{e.linhas.map((l) => <LinhaPlano key={l.k} estreita l={{ titulo: l.titulo, responsavel: l.responsavel, prazo: addDays(todayISO(), l.prazo_dias ?? 7) }} onMudar={(x) => linha(l.k, { ...(x.titulo ? { titulo: x.titulo } : {}), ...(x.responsavel ? { responsavel: x.responsavel } : {}), ...(x.prazo !== undefined ? { prazo_dias: diasAte(x.prazo) } : {}) })} onTirar={podeEditar ? () => por({ linhas: e.linhas.filter((x) => x.k !== l.k) }) : undefined} />)}</ul>
              {podeEditar && <button type="button" onClick={() => por({ linhas: [...e.linhas, { k: Math.max(-1, ...e.linhas.map((x) => x.k)) + 1, titulo: "", responsavel: "cliente", prazo_dias: 7 }] })} className="inline-flex h-10 items-center gap-1.5 text-sm font-semibold text-ink-muted hover:text-ink"><Plus className="h-4 w-4" />Outra tarefa</button>}
            </div>}
            {daPauta.length > 0 && <div className="text-xs"><p className="font-semibold">{p.aprovado_em ? "O que entrou no plano" : "Já entrou durante a reunião"}</p><ul className="mt-1 space-y-1">{daPauta.map((t) => <li key={t.id} className="flex items-center gap-2"><Badge>{RESP_TXT[t.responsavel] ?? t.responsavel}</Badge><span className="flex-1">{t.titulo}</span></li>)}</ul></div>}
            <details className="rounded-xl bg-surface px-3 py-2">
              <summary className="cursor-pointer text-sm font-semibold">Resumo e decisões</summary>
              <div className="mt-2 space-y-2">
                <Field label="Resumo"><Textarea value={e.resumo} disabled={!podeEditar} onChange={(x) => por({ resumo: x.target.value })} className="min-h-[90px]" /></Field>
                <Field label="Decisões, uma por linha"><Textarea value={e.decisoes} disabled={!podeEditar} onChange={(x) => por({ decisoes: x.target.value })} className="min-h-[60px]" /></Field>
                <Field label="Onde paramos"><Textarea value={e.onde} disabled={!podeEditar} onChange={(x) => por({ onde: x.target.value })} className="min-h-[44px]" /></Field>
                {(p.pontos_positivos ?? []).length > 0 && <p className="text-xs"><b>Pontos positivos:</b> {p.pontos_positivos.join("; ")}</p>}
                {(p.pontos_atencao ?? []).length > 0 && <p className="text-xs"><b>Pontos de atenção:</b> {p.pontos_atencao.join("; ")}</p>}
                {(p.temas_proxima ?? []).length > 0 && <p className="text-xs"><b>Para a próxima:</b> {p.temas_proxima.map((x) => `${T.temaPorId(x.id)?.titulo ?? x.id} (${x.motivo})`).join("; ")}</p>}
              </div>
            </details>
            {podeEditar && <div className="flex flex-wrap items-center gap-2">
              {!p.aprovado_em && <Button size="sm" loading={aprovar.isPending} disabled={salvar.isPending || (!n && !daPauta.length)} onClick={() => aprovar.mutate()}><CheckCircle2 className="h-4 w-4" />{!n && daPauta.length ? "Concluir o plano" : n === 1 ? "Pôr 1 tarefa no plano" : `Pôr ${n} tarefas no plano`}</Button>}
              {edit && <Button size="sm" variant={p.aprovado_em ? "primary" : "ghost"} loading={salvar.isPending} disabled={aprovar.isPending} onClick={() => salvar.mutate()}>{p.aprovado_em ? "Salvar" : "Só salvar"}</Button>}
              {p.aprovado_em && !edit && <EnviarParaCliente tipo="plano" refId={p.id} situacao={sitPlano?.[p.id]} />}
              {!p.aprovado_em && <span className="text-xs text-ink-muted">O cliente vê no painel e recebe a parte dele no WhatsApp.</span>}
            </div>}
          </div>); })()}
      </div>
      <DesenvolverNaReuniao contratoId={q.data.contrato_id} podeEditar={podeEditar} />
      {/* diagnóstico da conta por canal (MFIT): só reuniões de contrato */}
      {podeEditar && q.data.contrato_id && <RegistrarDiagnostico eventoId={eventoId} contratoId={q.data.contrato_id} />}
      {/* tarefas do contrato */}
      {tarefas.length > 0 && (
        <div>
          <p className="mb-1 font-medium">Tarefas do contrato</p>
          <ul className="divide-y divide-line rounded-2xl border border-line">
            {tarefas.map((t) => (
              <li key={t.id} className="flex items-center gap-2 px-3 py-2 text-xs">
                <button type="button" disabled={!podeEditar} onClick={() => tarefa.mutate({ id: t.id, status: t.status === "feita" ? "aberta" : "feita" })} aria-label={t.status === "feita" ? "Reabrir" : "Concluir"}>
                  <CheckCircle2 className={cn("h-4 w-4", t.status === "feita" ? "text-emerald-400" : "text-ink-soft")} />
                </button>
                <span className={cn("flex-1", t.status === "feita" && "line-through text-ink-muted")}>{t.titulo}</span>
                <Badge>{RESP_TXT[t.responsavel] ?? t.responsavel}</Badge>
                {t.prazo && <span className="text-ink-soft">{dayMonth(t.prazo)}</span>}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
