/**
 * "Depois da reunião" dentro do painel lateral do evento: gravação (Meet ou upload/transcrição colada), transcrição,
 * plano de ação gerado pela IA (editável até aprovar), botão Aprovar → tarefas; lista das tarefas do contrato.
 */
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { CheckCircle2, Sparkles, Upload } from "lucide-react";
import { api } from "@/lib/api";
import { dayMonth } from "@/lib/format";
import { Badge, Button, Field, Input, Spinner, Textarea } from "@/components/ui";
import { cn } from "@/lib/cn";
import { temas as T } from "@place2u/domain";
import { RegistrarDiagnostico } from "@/components/Diagnostico";

type Resp = "especialista" | "cliente" | "equipe" | "sistema";
const RESP_TXT: Record<Resp, string> = { especialista: "consultor", cliente: "cliente", equipe: "equipe Place2u", sistema: "sistema" };
interface Passo { titulo: string; responsavel: Resp; prazo_dias?: number; frente?: string | null; passos?: string[] }
interface Pos {
  contrato_id: string | null;
  gravacao: { id: string; fonte: "meet" | "upload"; arquivo_url: string | null; drive_file_id: string | null; drive_link: string | null; status: "aguardando" | "transcrevendo" | "pronta" | "falhou"; erro: string | null; transcricao: string | null; transcricao_len: number | null } | null;
  plano: { id: string; resumo: string; decisoes: string[]; proximos_passos: Passo[]; licao_de_casa: (string | { titulo: string; frente?: string | null; passos?: string[] })[]; onde_paramos: string | null; pontos_positivos: string[]; pontos_atencao: string[]; temas_abordados: string[]; temas_proxima: { id: string; motivo: string }[]; versao: number; aprovado_em: string | null; termometro: { nota: number; leitura: "vendendo" | "neutro" | "perdendo"; sinais: string[]; riscos: string[]; objecoes: string[] } | null } | null;
  tarefas: { id: string; titulo: string; responsavel: Resp; prazo: string | null; status: "aberta" | "feita" | "cancelada"; evento_id?: string | null }[];
}
const GRAV_TXT = { aguardando: "Aguardando gravação", transcrevendo: "Transcrevendo…", pronta: "Transcrição pronta", falhou: "Falhou" };

export function PosReuniao({ eventoId, podeEditar }: { eventoId: string; podeEditar: boolean }) {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["pos", eventoId], queryFn: () => api.get<Pos>(`/api/eventos/${eventoId}/pos`), refetchInterval: (x) => (x.state.data?.gravacao?.status === "transcrevendo" ? 10_000 : false) });
  const inval = () => { qc.invalidateQueries({ queryKey: ["pos", eventoId] }); qc.invalidateQueries({ queryKey: ["cliente-publico"] }); };
  const [arquivo, setArquivo] = useState<File | null>(null);
  const [colada, setColada] = useState("");
  const [verTrans, setVerTrans] = useState(false);
  const [edit, setEdit] = useState<{ resumo: string; decisoes: string; passos: Passo[]; licao: string; onde: string } | null>(null);
  const subir = useMutation({
    mutationFn: () => { const fd = new FormData(); if (arquivo) fd.append("arquivo", arquivo); if (colada.trim()) fd.append("transcricao", colada.trim()); return api.post<{ status: string; erro?: string | null }>(`/api/eventos/${eventoId}/gravacao`, fd); },
    onSuccess: (r) => { toast[r.erro ? "warning" : "success"](r.erro ?? (r.status === "pronta" ? "Transcrição salva. Gerando o plano…" : "Gravação enviada. Transcrevendo…")); setArquivo(null); setColada(""); setTimeout(inval, 1500); inval(); },
    onError: (e) => toast.error((e as Error).message),
  });
  const gerar = useMutation({ mutationFn: () => api.post(`/api/eventos/${eventoId}/plano`), onSuccess: () => { toast.success("Plano gerado."); setEdit(null); inval(); }, onError: (e) => toast.error((e as Error).message) });
  const salvar = useMutation({
    mutationFn: () => api.patch(`/api/planos/${q.data!.plano!.id}`, { resumo: edit!.resumo, decisoes: edit!.decisoes.split("\n").map((s) => s.trim()).filter(Boolean), proximos_passos: edit!.passos.filter((p) => p.titulo.trim()), licao_de_casa: edit!.licao.split("\n").map((s) => s.trim()).filter(Boolean), onde_paramos: edit!.onde.trim() || null }),
    onSuccess: () => { toast.success("Plano salvo."); setEdit(null); inval(); }, onError: (e) => toast.error((e as Error).message),
  });
  const aprovar = useMutation({ mutationFn: () => api.post<{ tarefas: number }>(`/api/planos/${q.data!.plano!.id}/aprovar`), onSuccess: (r) => { toast.success(`Plano aprovado: ${r.tarefas} tarefa(s) criada(s). O cliente já vê no painel e recebe os deveres de casa no WhatsApp.`); inval(); }, onError: (e) => toast.error((e as Error).message) });
  const tarefa = useMutation({ mutationFn: (x: { id: string; status: "aberta" | "feita" }) => api.patch(`/api/tarefas/${x.id}`, { status: x.status }), onSuccess: inval, onError: (e) => toast.error((e as Error).message) });
  if (!q.data) return <Spinner />;
  const { gravacao: g, plano: p, tarefas } = q.data;
  return (
    <div className="space-y-4 border-t border-line pt-4 text-sm">
      <h3 className="font-semibold">Depois da reunião</h3>
      {/* gravação */}
      <div className="rounded-2xl bg-canvas p-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-medium">Gravação</span>
          <Badge tone={g?.status === "pronta" ? "bg-emerald-950/50 text-emerald-300 ring-emerald-900" : g?.status === "falhou" ? "bg-coral-950 text-coral-700 ring-coral-900" : undefined}>{g ? GRAV_TXT[g.status] : "Nenhuma ainda"}</Badge>
          {g?.fonte === "meet" && <Badge>Google Meet</Badge>}
          {g?.arquivo_url && <a className="text-xs underline" href={g.arquivo_url} target="_blank" rel="noreferrer">arquivo</a>}
          {(g?.drive_link || g?.drive_file_id) && <a className="text-xs underline" href={g.drive_link ?? `https://drive.google.com/file/d/${g.drive_file_id}/view`} target="_blank" rel="noreferrer">Abrir no Drive</a>}
        </div>
        {g?.erro && <p className="mt-1 text-xs text-coral-700">{g.erro}</p>}
        {g?.transcricao && (
          <div className="mt-2">
            <button type="button" className="text-xs underline" onClick={() => setVerTrans(!verTrans)}>{verTrans ? "esconder" : "ver"} transcrição ({g.transcricao_len} caracteres)</button>
            {verTrans && <p className="mt-1 max-h-40 overflow-y-auto whitespace-pre-wrap rounded-xl bg-surface p-2 text-xs text-ink-muted">{g.transcricao}{(g.transcricao_len ?? 0) > 4000 ? "…" : ""}</p>}
          </div>
        )}
        {podeEditar && (!g || g.status !== "pronta") && g?.status !== "transcrevendo" && (
          <div className="mt-3 space-y-2">
            <p className="text-xs text-ink-muted">{g?.fonte === "meet" ? "A Meet API ainda não devolveu a transcrição." : "Sem gravação do Meet? Suba o arquivo (Whisper transcreve) ou cole a transcrição."}</p>
            <Field label="Arquivo de áudio/vídeo"><Input type="file" accept="audio/*,video/*" className="h-auto py-2" onChange={(e) => setArquivo(e.target.files?.[0] ?? null)} /></Field>
            <Field label="ou cole a transcrição"><Textarea value={colada} onChange={(e) => setColada(e.target.value)} className="min-h-[80px]" /></Field>
            <Button size="sm" loading={subir.isPending} disabled={!arquivo && !colada.trim()} onClick={() => subir.mutate()}><Upload className="h-4 w-4" />Enviar</Button>
          </div>
        )}
      </div>
      {/* plano */}
      <div className="rounded-2xl bg-canvas p-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-medium">Plano de ação</span>
          {p ? <Badge tone={p.aprovado_em ? "bg-emerald-950/50 text-emerald-300 ring-emerald-900" : undefined}>{p.aprovado_em ? "aprovado" : `rascunho v${p.versao}`}</Badge> : <Badge>ainda não gerado</Badge>}
          {podeEditar && g?.status === "pronta" && !p?.aprovado_em && <Button size="sm" variant="outline" className="ml-auto h-8" loading={gerar.isPending} onClick={() => gerar.mutate()}><Sparkles className="h-3.5 w-3.5 text-brand-600" />{p ? "Gerar de novo" : "Gerar com IA"}</Button>}
        </div>
        {p?.termometro && (() => { const t = p.termometro; const cor = t.leitura === "vendendo" ? "#047857" : t.leitura === "perdendo" ? "#dd3c20" : "#b45309"; return (
          <div className="mt-2 rounded-xl border border-line bg-surface p-3">
            <div className="flex items-center gap-2"><span className="text-xs font-semibold uppercase text-ink-soft">Termômetro da call</span><span className="rounded-full px-2 py-0.5 text-xs font-semibold text-white" style={{ background: cor }}>{t.leitura} · {t.nota}/100</span></div>
            <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-canvas"><div className="h-full rounded-full" style={{ width: `${t.nota}%`, background: cor }} /></div>
            <div className="mt-2 grid gap-2 text-xs sm:grid-cols-3">
              <div><p className="font-semibold text-emerald-400">Sinais</p><ul className="list-disc pl-4">{t.sinais.map((x, i) => <li key={i}>{x}</li>)}</ul></div>
              <div><p className="font-semibold text-coral-700">Riscos</p><ul className="list-disc pl-4">{t.riscos.map((x, i) => <li key={i}>{x}</li>)}</ul></div>
              <div><p className="font-semibold text-amber-300">Objeções</p><ul className="list-disc pl-4">{t.objecoes.map((x, i) => <li key={i}>{x}</li>)}</ul></div>
            </div>
          </div>); })()}
        {p && !edit && (
          <div className="mt-2 space-y-2">
            <p className="whitespace-pre-wrap">{p.resumo}</p>
            {p.onde_paramos && <p className="rounded-xl bg-amber-950/50 px-2 py-1 text-xs"><b>📍 Onde paramos:</b> {p.onde_paramos}</p>}
            {p.decisoes.length > 0 && <ul className="list-disc pl-5 text-xs">{p.decisoes.map((d, i) => <li key={i}>{d}</li>)}</ul>}
            {(p.licao_de_casa ?? []).length > 0 && <div><p className="text-xs font-semibold">✅ Lição de casa do cliente</p><ul className="list-disc pl-5 text-xs">{p.licao_de_casa.map((d, i) => { const x = typeof d === "string" ? { titulo: d } : d; return <li key={i}>{x.titulo}{x.frente ? <span className="text-ink-soft"> · {x.frente}</span> : ""}{x.passos?.length ? <span className="text-ink-soft"> · {x.passos.length} passos</span> : ""}</li>; })}</ul></div>}
            {p.proximos_passos.length > 0 && <p className="text-xs font-semibold">➡ Próximos passos</p>}
            <ul className="space-y-1">{p.proximos_passos.map((x, i) => <li key={i} className="flex items-center gap-2 text-xs"><Badge>{RESP_TXT[x.responsavel] ?? x.responsavel}</Badge><span className="flex-1">{x.titulo}{x.frente ? <span className="text-ink-soft"> · {x.frente}</span> : ""}{x.passos?.length ? <span className="text-ink-soft"> · {x.passos.length} passos</span> : ""}</span><span className="text-ink-soft">{x.prazo_dias ?? 7} d</span></li>)}</ul>
            {((p.pontos_positivos ?? []).length > 0 || (p.pontos_atencao ?? []).length > 0) && <div className="grid gap-2 text-xs sm:grid-cols-2"><div className="rounded-xl bg-emerald-950/50 p-2"><b className="text-emerald-300">👍 Pontos positivos</b><ul className="list-disc pl-4">{(p.pontos_positivos ?? []).map((x, i) => <li key={i}>{x}</li>)}</ul></div><div className="rounded-xl bg-coral-950 p-2"><b className="text-coral-700">⚠ Pontos de atenção</b><ul className="list-disc pl-4">{(p.pontos_atencao ?? []).map((x, i) => <li key={i}>{x}</li>)}</ul></div></div>}
            {(p.temas_abordados ?? []).length > 0 && <p className="text-xs"><b>🏷 Temas abordados:</b> {p.temas_abordados.map((id) => T.temaPorId(id)?.titulo ?? id).join(" · ")}</p>}
            {(p.temas_proxima ?? []).length > 0 && <p className="text-xs"><b>💡 Para a próxima:</b> {p.temas_proxima.map((x) => `${T.temaPorId(x.id)?.titulo ?? x.id} (${x.motivo})`).join(" · ")}</p>}
            {tarefas.some((t) => t.evento_id === eventoId) && <div className="text-xs"><p className="font-semibold">➕ Montado na pauta desta reunião</p><ul className="mt-1 space-y-1">{tarefas.filter((t) => t.evento_id === eventoId).map((t) => <li key={t.id} className="flex items-center gap-2"><Badge>{RESP_TXT[t.responsavel] ?? t.responsavel}</Badge><span className="flex-1">{t.titulo}</span></li>)}</ul></div>}
            {podeEditar && !p.aprovado_em && (
              <div className="flex gap-2 pt-1">
                <Button size="sm" variant="outline" className="h-8" onClick={() => setEdit({ resumo: p.resumo, decisoes: p.decisoes.join("\n"), passos: p.proximos_passos.map((x) => ({ ...x })), licao: (p.licao_de_casa ?? []).map((d) => (typeof d === "string" ? d : d.titulo)).join("\n"), onde: p.onde_paramos ?? "" })}>Editar</Button>
                <Button size="sm" className="h-8" loading={aprovar.isPending} onClick={() => aprovar.mutate()}><CheckCircle2 className="h-3.5 w-3.5" />Aprovar → vira tarefas</Button>
              </div>
            )}
          </div>
        )}
        {edit && (
          <div className="mt-2 space-y-2">
            <Field label="Resumo"><Textarea value={edit.resumo} onChange={(e) => setEdit({ ...edit, resumo: e.target.value })} className="min-h-[70px]" /></Field>
            <Field label="Decisões (uma por linha)"><Textarea value={edit.decisoes} onChange={(e) => setEdit({ ...edit, decisoes: e.target.value })} className="min-h-[60px]" /></Field>
            <Field label="Lição de casa do cliente (uma por linha)"><Textarea value={edit.licao} onChange={(e) => setEdit({ ...edit, licao: e.target.value })} className="min-h-[60px]" /></Field>
            <Field label="Onde paramos"><Textarea value={edit.onde} onChange={(e) => setEdit({ ...edit, onde: e.target.value })} className="min-h-[44px]" /></Field>
            <p className="label">Próximos passos</p>
            {edit.passos.map((x, i) => (
              <div key={i} className="flex gap-1">
                <Input value={x.titulo} onChange={(e) => setEdit({ ...edit, passos: edit.passos.map((y, j) => (j === i ? { ...y, titulo: e.target.value } : y)) })} className="h-9 flex-1 text-xs" />
                <select value={x.responsavel} onChange={(e) => setEdit({ ...edit, passos: edit.passos.map((y, j) => (j === i ? { ...y, responsavel: e.target.value as Passo["responsavel"] } : y)) })} className="rounded-xl border border-line px-1 text-xs"><option value="especialista">consultor</option><option value="cliente">cliente</option><option value="equipe">equipe Place2u</option><option value="sistema">sistema</option></select>
                <Input type="number" min={1} max={90} value={x.prazo_dias ?? 7} onChange={(e) => setEdit({ ...edit, passos: edit.passos.map((y, j) => (j === i ? { ...y, prazo_dias: Number(e.target.value) } : y)) })} className="h-9 w-16 px-2 text-xs" aria-label="prazo em dias" />
              </div>
            ))}
            <button type="button" className="text-xs underline" onClick={() => setEdit({ ...edit, passos: [...edit.passos, { titulo: "", responsavel: "especialista", prazo_dias: 7 }] })}>+ passo</button>
            <div className="flex gap-2"><Button size="sm" variant="ghost" className="h-8" onClick={() => setEdit(null)}>Cancelar</Button><Button size="sm" className="h-8" loading={salvar.isPending} onClick={() => salvar.mutate()}>Salvar versão</Button></div>
          </div>
        )}
      </div>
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
