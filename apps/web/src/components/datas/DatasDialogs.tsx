/**
 * Janelas das datas importantes:
 *  - DataDialog: criar / editar. Primeiro de quem é (só minha, da equipe, da empresa), depois a situação (ícone), quando,
 *    lembretes e, na pessoal, quem consegue ver.
 *  - EnviarDialog: "Enviar para todos" (só datas da empresa) → canal de Avisos do Discord + sininho de cada pessoa ligada
 */
import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Send, Star, Trash2, Users, X } from "lucide-react";
import { datas as D } from "@place2u/domain";
import { api } from "@/lib/api";
import type { Especialista } from "@/lib/agenda";
import { CORES_DATA, TIPOS_DATA, datasQuery, periodoCurto, tipoDe, type Alcance, type DataImportante } from "@/lib/datas";
import { todayISO } from "@/lib/format";
import { useMe } from "@/lib/session";
import { Avatar, Button, Dialog, Field, Input, Select, Switch, Textarea } from "@/components/ui";
import { BuscarPessoas } from "@/components/BuscarPessoas";
import { cn } from "@/lib/cn";

/** data da equipe ou pessoal também muda o "ocupado" da agenda */
const invalidar = (qc: ReturnType<typeof useQueryClient>) => { void qc.invalidateQueries({ queryKey: ["datas-importantes"] }); void qc.invalidateQueries({ queryKey: ["agenda"] }); };

/** situações em que a pessoa costuma estar fora: já sugere fechar a agenda */
const FORA = new Set(["medico", "viagem", "ferias"]);
const LEMBRETES_PADRAO: Record<Alcance, number[]> = { pessoal: [1, 0], equipe: [7, 1], empresa: [7] };
const primeiroTipo = (a: Alcance) => TIPOS_DATA.find((t) => t.em.includes(a) && (a !== "empresa" || t.id === "evento"))!;

type Form = { alcance: Alcance; titulo: string; descricao: string; link: string; data: string; data_fim: string; hora: string; hora_fim: string; tipo: string; cor: string; recorrente: "" | "anual" | "mensal"; ocupa: boolean; reservada: boolean; lembretes: number[]; todos: boolean; pessoas: string[] };
const novo = (alcance: Alcance, dia: string): Form => { const t = primeiroTipo(alcance); return { alcance, titulo: "", descricao: "", link: "", data: dia, data_fim: "", hora: "", hora_fim: "", tipo: t.id, cor: t.cor, recorrente: "", ocupa: alcance === "pessoal" && FORA.has(t.id), reservada: false, lembretes: LEMBRETES_PADRAO[alcance], todos: true, pessoas: [] }; };

export function DataDialog({ aberto, data, inicial, onClose }: { aberto: boolean; data?: DataImportante | null; inicial?: { alcance?: Alcance; dia?: string }; onClose: () => void }) {
  const qc = useQueryClient();
  const me = useMe();
  const hoje = todayISO();
  const editar = !!data, doIcal = data?.origem === "ical";
  const pode = useQuery({ ...datasQuery(hoje, hoje), enabled: aberto });
  const gere = !!pode.data?.pode_gerir, temPessoa = !!me.data?.especialistaId;
  const alcances = D.ALCANCES.filter((a) => (a.id === "pessoal" ? temPessoa : gere));
  const [f, setF] = useState<Form>(() => novo("pessoal", hoje));
  useEffect(() => {
    if (!aberto) return;
    setF(data ? { alcance: data.alcance, titulo: data.titulo, descricao: data.descricao ?? "", link: data.link ?? "", data: data.data_base ?? data.data, data_fim: data.data_fim && data.data_base ? shift(data.data_base, data.data, data.data_fim) : data.data_fim ?? "", hora: data.hora ?? "", hora_fim: data.hora_fim ?? "",
      tipo: data.tipo, cor: data.cor, recorrente: data.recorrente ?? "", ocupa: data.ocupa, reservada: data.reservada, lembretes: data.lembretes, todos: false, pessoas: [] } : novo(inicial?.alcance ?? (temPessoa ? "pessoal" : "empresa"), inicial?.dia ?? hoje));
  }, [aberto, data?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const pessoal = f.alcance === "pessoal";
  const quemVe = useQuery({ queryKey: ["minhas-datas", "quem-ve"], queryFn: () => api.get<{ nomes: string[] }>("/api/minhas-datas/quem-ve"), enabled: aberto && pessoal && temPessoa, staleTime: 300_000 });
  const equipe = useQuery({ queryKey: ["especialistas"], queryFn: () => api.get<{ items: Especialista[] }>("/api/especialistas"), enabled: aberto && f.alcance === "equipe" });
  const base = pessoal ? "/api/minhas-datas" : "/api/datas-importantes";
  const tipos = TIPOS_DATA.filter((t) => t.em.includes(f.alcance) || t.id === data?.tipo);
  const escolher = (id: string) => setF({ ...f, tipo: id, cor: tipoDe(id).cor, ...(editar ? {} : { ocupa: f.alcance !== "empresa" && FORA.has(id), recorrente: id === "aniversario" ? "anual" as const : f.recorrente }) });
  const trocarAlcance = (a: Alcance) => { const t = tipoDe(f.tipo).em.includes(a) ? tipoDe(f.tipo) : primeiroTipo(a); setF({ ...f, alcance: a, tipo: t.id, cor: t.cor, lembretes: LEMBRETES_PADRAO[a], ocupa: a !== "empresa" && FORA.has(t.id) }); };
  const corpo = () => ({ titulo: f.titulo.trim() || tipoDe(f.tipo).label, descricao: f.descricao || null, link: f.link.trim() ? (/^https?:\/\//i.test(f.link.trim()) ? f.link.trim() : `https://${f.link.trim()}`) : null, data: f.data, data_fim: f.data_fim && f.data_fim !== f.data ? f.data_fim : null, hora: f.hora || null, hora_fim: f.hora && f.hora_fim ? f.hora_fim : null,
    tipo: f.tipo, cor: f.cor, recorrente: f.recorrente || null, lembretes: f.lembretes, ...(f.alcance !== "empresa" ? { ocupa: f.ocupa } : {}), ...(pessoal ? { reservada: f.reservada } : {}) });
  const salvar = useMutation({
    mutationFn: () => editar ? api.patch(`${base}/${data!.id}`, corpo()) : api.post(base, { ...corpo(), ...(pessoal ? {} : { alcance: f.alcance, todos: f.todos, pessoas: f.pessoas }) }),
    onSuccess: () => { invalidar(qc); toast.success(editar ? "Data salva." : "Data criada."); onClose(); },
    onError: (e: Error) => toast.error(e.message),
  });
  const excluir = useMutation({
    mutationFn: () => api.del(`${base}/${data!.id}`),
    onSuccess: () => { invalidar(qc); toast.success("Data excluída."); onClose(); },
    onError: (e: Error) => toast.error(e.message),
  });
  const erroHora = !!f.hora && !!f.hora_fim && f.hora_fim <= f.hora, erroDia = !!f.data_fim && f.data_fim < f.data;

  return (
    <Dialog open={aberto} onOpenChange={(v) => !v && onClose()} title={editar ? "Editar data" : "Nova data importante"} description={doIcal ? "Veio de um calendário importado: só dá para mudar as pessoas." : undefined} size="md"
      footer={<>
        {editar && !doIcal && <Button variant="ghost" className="mr-auto text-coral-700" loading={excluir.isPending} onClick={() => confirm(`Excluir "${data!.titulo}"?${data!.recorrente ? " Ela some de todos os anos e meses." : ""}`) && excluir.mutate()}><Trash2 className="h-4 w-4" />Excluir</Button>}
        <Button variant="outline" onClick={onClose}>Fechar</Button>
        {!doIcal && <Button loading={salvar.isPending} disabled={!f.data || erroHora || erroDia} onClick={() => salvar.mutate()}>{editar ? "Salvar" : "Criar"}</Button>}
      </>}>
      <div className="space-y-5">
        {!doIcal && <>
          {!editar && alcances.length > 1 && (
            <div role="radiogroup" aria-label="De quem é esta data" className="flex rounded-full bg-canvas p-1">{alcances.map((a) => <button key={a.id} type="button" role="radio" aria-checked={f.alcance === a.id} onClick={() => trocarAlcance(a.id)} className={cn("min-h-10 flex-1 rounded-full text-sm font-semibold transition", f.alcance === a.id ? "bg-surface text-ink shadow-card" : "text-ink-muted hover:text-ink")}>{a.label}</button>)}</div>
          )}
          <p className="!mt-2 text-xs text-ink-muted">{pessoal ? (quemVe.data?.nomes.length ? <>Quem vê: você, {quemVe.data.nomes.map((n) => n.split(" ").slice(0, 2).join(" ")).join(", ")}.</> : D.ALCANCES[0]!.quemVe) : D.ALCANCES.find((a) => a.id === f.alcance)!.quemVe}</p>

          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Situação"><Select value={f.tipo} onChange={(e) => escolher(e.target.value)}>{tipos.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}</Select></Field>
            <Field label="Título"><Input value={f.titulo} maxLength={200} onChange={(e) => setF({ ...f, titulo: e.target.value })} placeholder={tipoDe(f.tipo).label} /></Field>
            <Field label="Dia"><Input type="date" value={f.data} onChange={(e) => setF({ ...f, data: e.target.value })} /></Field>
            <Field label="Hora (vazio = dia inteiro)"><Input type="time" value={f.hora} onChange={(e) => setF({ ...f, hora: e.target.value })} /></Field>
          </div>
          {!editar && f.alcance === "equipe" && <BuscarPessoas label="Quem participa, além de você" pessoas={(equipe.data?.items ?? []).filter((e) => e.ativo && e.id !== me.data?.especialistaId)} valor={f.pessoas} onChange={(pessoas) => setF({ ...f, pessoas })} />}
          {f.alcance !== "empresa" && <Switch checked={f.ocupa} onChange={(v) => setF({ ...f, ocupa: v })} label="Fechar a agenda nesse período" />}
          {pessoal && <Switch checked={f.reservada} onChange={(v) => setF({ ...f, reservada: v })} label="Esconder o motivo da liderança" />}

          <details className="rounded-2xl border border-line px-4 py-3" open={erroDia || erroHora || undefined}>
            <summary className="cursor-pointer text-sm font-semibold">Mais opções</summary>
            <div className="mt-3 space-y-4">
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Até o dia" error={erroDia ? "Vem antes do início." : null}><Input type="date" value={f.data_fim} min={f.data} onChange={(e) => setF({ ...f, data_fim: e.target.value })} /></Field>
                <Field label="Termina às" error={erroHora ? "Precisa ser depois do início." : null}><Input type="time" value={f.hora_fim} disabled={!f.hora} onChange={(e) => setF({ ...f, hora_fim: e.target.value })} /></Field>
              </div>
              <div>
                <p className="label">Lembrar no sininho</p>
                <div className="flex flex-wrap gap-1.5">{D.LEMBRETES.map((l) => { const on = f.lembretes.includes(l.dias); return <button key={l.dias} type="button" aria-pressed={on} onClick={() => setF({ ...f, lembretes: on ? f.lembretes.filter((x) => x !== l.dias) : [...f.lembretes, l.dias] })} className={cn("chip h-9 px-3 text-xs", on && "chip-on")}>{l.label}</button>; })}</div>
              </div>
              {!editar && f.alcance === "empresa" && <Switch checked={f.todos} onChange={(v) => setF({ ...f, todos: v })} label="Pôr na agenda do celular de toda a equipe" />}
              <Field label="Explicação"><Textarea rows={3} maxLength={2000} value={f.descricao} onChange={(e) => setF({ ...f, descricao: e.target.value })} placeholder={f.alcance === "empresa" ? "O que fazer e o que preparar. Vai também no aviso do Discord." : "Endereço, o que levar, o que preparar."} /></Field>
              <Field label="Site ou compra de ingresso"><Input type="url" value={f.link} maxLength={500} onChange={(e) => setF({ ...f, link: e.target.value })} placeholder="https://" /></Field>
              <Field label="Repetir">
                <Select value={f.recorrente} onChange={(e) => setF({ ...f, recorrente: e.target.value as Form["recorrente"] })}><option value="">Não repete</option><option value="anual">Todo ano</option><option value="mensal">Todo mês</option></Select>
              </Field>
              {f.alcance !== "empresa" && <Field label="Cor"><div className="flex flex-wrap gap-2">{[...new Set([tipoDe(f.tipo).cor, ...CORES_DATA])].map((c) => <button key={c} type="button" aria-label={`Cor ${c}`} onClick={() => setF({ ...f, cor: c })} className={cn("h-7 w-7 rounded-full ring-2 ring-offset-2 ring-offset-surface", f.cor === c ? "ring-ink" : "ring-transparent")} style={{ background: c }} />)}</div></Field>}
            </div>
          </details>
        </>}
        {editar && !pessoal && <PessoasDaData data={data!} />}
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
        <p className="text-sm font-semibold">Quem está ligado <span className="font-normal text-ink-muted">({pessoas.length})</span></p>
        <Button size="sm" variant="outline" className={data.alcance === "empresa" ? undefined : "hidden"} onClick={() => mudar.mutate({ id: "todos", p: "envolvido" })}><Users className="h-4 w-4" />Equipe toda</Button>
      </div>
      <BuscarPessoas label="Adicionar pessoa" pessoas={ativos.filter((e) => !papel.has(e.id))} valor={[]} onChange={([id]) => id && mudar.mutate({ id, p: "envolvido" })} />
      <ul className="mt-2 max-h-56 space-y-0.5 overflow-y-auto">{pessoas.map((p) => (
        <li key={p.id} className="flex items-center gap-2 rounded-xl px-2 py-1 text-sm hover:bg-canvas"><Avatar name={p.nome} src={p.foto_url} className="h-7 w-7 text-[10px]" /><span className="min-w-0 flex-1 truncate">{p.nome}</span>
          <button type="button" title="Responsável" aria-label={`${p.nome}: responsável`} aria-pressed={p.papel === "responsavel"} onClick={() => mudar.mutate({ id: p.id, p: p.papel === "responsavel" ? "envolvido" : "responsavel" })} className={cn("rounded-full p-2", p.papel === "responsavel" ? "text-amber-400" : "text-ink-soft hover:text-ink")}><Star className={cn("h-4 w-4", p.papel === "responsavel" && "fill-current")} /></button>
          <button type="button" aria-label={`Tirar ${p.nome}`} onClick={() => mudar.mutate({ id: p.id, p: null })} className="rounded-full p-2 text-ink-soft hover:text-ink"><X className="h-4 w-4" /></button></li>))}</ul>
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
