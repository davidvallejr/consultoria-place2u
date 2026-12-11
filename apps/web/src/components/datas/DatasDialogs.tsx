/**
 * Janelas das datas importantes:
 *  - DataDialog: criar / editar (título, quando, tipo, cor, repetir) + quem está ligado (responsável ⭐ / envolvido)
 *  - EnviarDialog: "Enviar para todos" → canal de Avisos do Discord + sininho de cada pessoa ligada
 */
import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Send, Star, Trash2, Users } from "lucide-react";
import { api } from "@/lib/api";
import type { Especialista } from "@/lib/agenda";
import { CORES_DATA, TIPOS_DATA, periodoCurto, type DataImportante, type TipoData } from "@/lib/datas";
import { Avatar, Button, Dialog, Field, Input, Select, Switch, Textarea } from "@/components/ui";
import { cn } from "@/lib/cn";

const invalidar = (qc: ReturnType<typeof useQueryClient>) => qc.invalidateQueries({ queryKey: ["datas-importantes"] });

export function DataDialog({ aberto, data, onClose }: { aberto: boolean; data?: DataImportante | null; onClose: () => void }) {
  const qc = useQueryClient();
  const editar = !!data;
  const vazio = { titulo: "", descricao: "", data: new Date().toISOString().slice(0, 10), data_fim: "", tipo: "evento" as TipoData, cor: "#6366f1", recorrente: "" as "" | "anual" | "mensal", todos: true };
  const [f, setF] = useState(vazio);
  useEffect(() => {
    if (!aberto) return;
    setF(data ? { titulo: data.titulo, descricao: data.descricao ?? "", data: data.data_base ?? data.data, data_fim: data.data_fim && data.data_base ? shift(data.data_base, data.data, data.data_fim) : data.data_fim ?? "", tipo: data.tipo, cor: data.cor, recorrente: data.recorrente ?? "", todos: false } : vazio);
  }, [aberto, data?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const corpo = () => ({ titulo: f.titulo, descricao: f.descricao || null, data: f.data, data_fim: f.data_fim || null, tipo: f.tipo, cor: f.cor, recorrente: f.recorrente || null });
  const salvar = useMutation({
    mutationFn: () => (editar ? api.patch(`/api/datas-importantes/${data!.id}`, corpo()) : api.post("/api/datas-importantes", { ...corpo(), todos: f.todos })),
    onSuccess: () => { invalidar(qc); toast.success(editar ? "Data salva." : "Data criada."); onClose(); },
    onError: (e: Error) => toast.error(e.message),
  });
  const excluir = useMutation({
    mutationFn: () => api.del(`/api/datas-importantes/${data!.id}`),
    onSuccess: () => { invalidar(qc); toast.success("Data excluída."); onClose(); },
    onError: (e: Error) => toast.error(e.message),
  });
  const doIcal = data?.origem === "ical";

  return (
    <Dialog open={aberto} onOpenChange={(v) => !v && onClose()} title={editar ? "Editar data" : "Nova data importante"} description={doIcal ? "Veio de um calendário importado: só dá para mudar as pessoas." : "Black Friday, Dia das Mães, Amazon SPN, Shopee Trends…"} size="md"
      footer={<>
        {editar && !doIcal && <Button variant="ghost" className="mr-auto text-coral-700" loading={excluir.isPending} onClick={() => confirm(`Excluir "${data!.titulo}"?`) && excluir.mutate()}><Trash2 className="h-4 w-4" />Excluir</Button>}
        <Button variant="outline" onClick={onClose}>Fechar</Button>
        {!doIcal && <Button loading={salvar.isPending} disabled={!f.titulo.trim() || !f.data} onClick={() => salvar.mutate()}>{editar ? "Salvar" : "Criar"}</Button>}
      </>}>
      <div className="space-y-4">
        {!doIcal && <>
          <Field label="O que é"><Input value={f.titulo} onChange={(e) => setF({ ...f, titulo: e.target.value })} placeholder="Black Friday" autoFocus /></Field>
          <Field label="Explicação" hint="Vai no aviso do Discord: o que fazer, o que preparar.">
            <Textarea rows={3} value={f.descricao} onChange={(e) => setF({ ...f, descricao: e.target.value })} placeholder="Revisar estoque, preços e anúncios dos clientes; campanhas no ar até dia 20." />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Dia"><Input type="date" value={f.data} onChange={(e) => setF({ ...f, data: e.target.value })} /></Field>
            <Field label="Até (se durar mais de um dia)"><Input type="date" value={f.data_fim} min={f.data} onChange={(e) => setF({ ...f, data_fim: e.target.value })} /></Field>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Tipo">
              <Select value={f.tipo} onChange={(e) => { const t = e.target.value as TipoData; setF({ ...f, tipo: t, cor: TIPOS_DATA.find((x) => x.value === t)?.cor ?? f.cor }); }}>
                {TIPOS_DATA.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
              </Select>
            </Field>
            <Field label="Repetir">
              <Select value={f.recorrente} onChange={(e) => setF({ ...f, recorrente: e.target.value as typeof f.recorrente })}>
                <option value="">Não repete</option><option value="anual">Todo ano</option><option value="mensal">Todo mês</option>
              </Select>
            </Field>
          </div>
          <Field label="Cor">
            <div className="flex gap-2">{CORES_DATA.map((c) => <button key={c} type="button" aria-label={c} onClick={() => setF({ ...f, cor: c })} className={cn("h-7 w-7 rounded-full ring-2 ring-offset-2 ring-offset-surface", f.cor === c ? "ring-ink" : "ring-transparent")} style={{ background: c }} />)}</div>
          </Field>
          {!editar && <Switch checked={f.todos} onChange={(v) => setF({ ...f, todos: v })} label="Ligar a equipe toda" description="Todo mundo recebe a data no próprio iCal (iPhone/Outlook) e no aviso. Depois dá para tirar ou marcar responsáveis." />}
        </>}
        {editar && <PessoasDaData data={data!} />}
      </div>
    </Dialog>
  );
}
/** a data-base de uma repetição: desloca o "até" junto */
function shift(base: string, oc: string, fimOc: string) {
  const d = Math.round((Date.parse(fimOc) - Date.parse(oc)) / 86_400_000);
  return new Date(Date.parse(`${base}T12:00:00Z`) + d * 86_400_000).toISOString().slice(0, 10);
}

function PessoasDaData({ data }: { data: DataImportante }) {
  const qc = useQueryClient();
  const [pessoas, setPessoas] = useState(data.pessoas);
  useEffect(() => setPessoas(data.pessoas), [data.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const equipe = useQuery({ queryKey: ["especialistas"], queryFn: () => api.get<{ items: Especialista[] }>("/api/especialistas") });
  const ativos = useMemo(() => (equipe.data?.items ?? []).filter((e) => e.ativo), [equipe.data]);
  const papel = new Map(pessoas.map((p) => [p.id, p.papel]));
  const mudar = useMutation({
    mutationFn: ({ id, p }: { id: string | "todos"; p: "responsavel" | "envolvido" | null }) =>
      id === "todos" ? api.post<DataImportante>(`/api/datas-importantes/${data.id}/pessoas/todos`)
        : p ? api.post<DataImportante>(`/api/datas-importantes/${data.id}/pessoas`, { especialista_id: id, papel: p })
        : api.del<DataImportante>(`/api/datas-importantes/${data.id}/pessoas/${id}`),
    onSuccess: (d) => { setPessoas(d.pessoas); invalidar(qc); },
    onError: (e: Error) => toast.error(e.message),
  });
  return (
    <div>
      <div className="mb-2 flex items-center justify-between">
        <p className="text-sm font-semibold">Quem está ligado <span className="font-normal text-ink-muted">({pessoas.length} de {ativos.length})</span></p>
        <Button size="sm" variant="outline" onClick={() => mudar.mutate({ id: "todos", p: "envolvido" })}><Users className="h-4 w-4" />Equipe toda</Button>
      </div>
      <p className="mb-2 text-xs text-ink-muted">Toque no nome para ligar/desligar; na ⭐ para marcar como responsável.</p>
      <div className="max-h-72 space-y-1 overflow-y-auto">
        {ativos.map((e) => {
          const p = papel.get(e.id);
          return (
            <div key={e.id} className={cn("flex items-center gap-2 rounded-xl px-2 py-1.5", p ? "bg-canvas" : "opacity-60")}>
              <button type="button" className="flex min-w-0 flex-1 items-center gap-2 text-left" onClick={() => mudar.mutate({ id: e.id, p: p ? null : "envolvido" })}>
                <input type="checkbox" readOnly checked={!!p} className="pointer-events-none" />
                <Avatar name={e.nome} src={e.foto_url} className="h-7 w-7 text-[10px]" />
                <span className="truncate text-sm">{e.nome}</span>
                {e.cargo && <span className="truncate text-[11px] text-ink-soft">{e.cargo}</span>}
              </button>
              <button type="button" title="Responsável" aria-label="Responsável" onClick={() => mudar.mutate({ id: e.id, p: p === "responsavel" ? "envolvido" : "responsavel" })} className={cn("rounded-full p-1.5", p === "responsavel" ? "text-amber-400" : "text-ink-soft hover:text-ink")}>
                <Star className={cn("h-4 w-4", p === "responsavel" && "fill-current")} />
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function EnviarDialog({ data, onClose }: { data: DataImportante | null; onClose: () => void }) {
  const qc = useQueryClient();
  const [titulo, setTitulo] = useState(""), [texto, setTexto] = useState("");
  const padrao = useQuery({ queryKey: ["datas-texto", data?.id], queryFn: () => api.get<{ texto: string }>(`/api/datas-importantes/${data!.id}/texto-padrao`), enabled: !!data });
  const discord = useQuery({ queryKey: ["datas-discord"], queryFn: () => api.get<{ configurado: boolean }>("/api/datas-importantes/discord"), enabled: !!data });
  useEffect(() => { if (data) { setTitulo(""); setTexto(""); } }, [data?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (padrao.data && !texto) setTexto(padrao.data.texto); }, [padrao.data]); // eslint-disable-line react-hooks/exhaustive-deps
  const enviar = useMutation({
    mutationFn: () => api.post<{ discord: boolean; erro: string | null; notificados: number }>(`/api/datas-importantes/${data!.id}/enviar`, { titulo: titulo || undefined, texto: texto || undefined, ocorrencia: data!.data }),
    onSuccess: (r) => {
      invalidar(qc);
      if (r.discord) toast.success(`Enviado no Discord e no sininho de ${r.notificados} pessoa(s).`);
      else toast.warning(`Sininho de ${r.notificados} pessoa(s) avisado. Discord: ${r.erro}`);
      onClose();
    },
    onError: (e: Error) => toast.error(e.message),
  });
  if (!data) return null;
  return (
    <Dialog open={!!data} onOpenChange={(v) => !v && onClose()} size="md" title="Enviar para todos" description={`${data.titulo} · ${periodoCurto(data)} · ${data.pessoas.length || "equipe toda"} pessoa(s)`}
      footer={<><Button variant="outline" onClick={onClose}>Cancelar</Button><Button loading={enviar.isPending} disabled={!texto.trim()} onClick={() => enviar.mutate()}><Send className="h-4 w-4" />Enviar</Button></>}>
      <div className="space-y-4">
        <Field label="Título" hint="Em branco: o tipo + o nome da data."><Input value={titulo} onChange={(e) => setTitulo(e.target.value)} placeholder={`Data importante: ${data.titulo}`} /></Field>
        <Field label="Mensagem" hint="Vai no canal de Avisos do Discord com o link para pôr na agenda (iPhone, Outlook, Google)."><Textarea rows={7} value={texto} onChange={(e) => setTexto(e.target.value)} /></Field>
        {discord.data && !discord.data.configurado && <p className="rounded-xl bg-coral-50 px-3 py-2 text-xs text-coral-700">O Discord ainda não está conectado: o aviso vai só para o sininho. A diretoria conecta em Datas importantes › Discord.</p>}
        {data.avisado_em && <p className="text-xs text-ink-muted">Já foi avisado em {new Date(data.avisado_em).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })}.</p>}
      </div>
    </Dialog>
  );
}
