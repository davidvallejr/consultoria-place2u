/** Rituais recorrentes (/rituais): treinamento de consultores, formação, reunião entre times, 1:1 — recorrentes, gerados sozinhos na agenda do dono e dos participantes. */
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Plus, Repeat } from "lucide-react";
import { api } from "@/lib/api";
import { DIAS, TIPO, type Especialista, type TipoEvento } from "@/lib/agenda";
import { Badge, Button, Dialog, Field, Input, LoadError, PageHeader, Select, Spinner, Switch, Textarea } from "@/components/ui";
import { cn } from "@/lib/cn";

interface Ritual { id: string; nome: string; tipo: TipoEvento; dono_id: string; dono_nome: string; participantes: string[]; dia_semana: number; hora: string; duracao_min: number; periodicidade: "semanal" | "quinzenal" | "mensal"; semanas_a_frente: number; descricao: string | null; ativo: boolean; proximos: number }
const SEM = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"];
const EXEMPLOS = [
  { nome: "Formação de consultores", tipo: "treinamento", dia_semana: 2, hora: "09:00", duracao_min: 90, periodicidade: "semanal" },
  { nome: "Treinamento de gestores", tipo: "treinamento", dia_semana: 4, hora: "16:00", duracao_min: 60, periodicidade: "quinzenal" },
  { nome: "Reunião entre times (consultores × especialistas)", tipo: "interno", dia_semana: 1, hora: "09:00", duracao_min: 45, periodicidade: "semanal" },
  { nome: "Revisão de carteira (clientes em risco)", tipo: "interno", dia_semana: 5, hora: "14:00", duracao_min: 60, periodicidade: "semanal" },
  { nome: "Gravação de conteúdo com Marketing", tipo: "gravacao", dia_semana: 3, hora: "15:00", duracao_min: 60, periodicidade: "quinzenal" },
] as const;
const VAZIO = { nome: "", tipo: "treinamento" as TipoEvento, dono_id: "", participantes: [] as string[], dia_semana: 1, hora: "09:00", duracao_min: 60, periodicidade: "semanal" as Ritual["periodicidade"], semanas_a_frente: 6, descricao: "" };

export default function RituaisPage() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["rituais"], queryFn: () => api.get<{ items: Ritual[] }>("/api/rituais") });
  const equipe = useQuery({ queryKey: ["especialistas"], queryFn: () => api.get<{ items: Especialista[] }>("/api/especialistas") });
  const pessoas = (equipe.data?.items ?? []).filter((e) => e.ativo);
  const [edit, setEdit] = useState<(typeof VAZIO & { id?: string }) | null>(null);
  const inval = () => { qc.invalidateQueries({ queryKey: ["rituais"] }); qc.invalidateQueries({ queryKey: ["agenda"] }); };
  const salvar = useMutation({
    mutationFn: (f: typeof VAZIO & { id?: string }) => { const b = { ...f, id: undefined, descricao: f.descricao || null }; return f.id ? api.patch<{ criados: number }>(`/api/rituais/${f.id}`, b) : api.post<{ criados: number }>("/api/rituais", b); },
    onSuccess: (r) => { toast.success(`Ritual salvo: ${r.criados} compromisso(s) gerado(s) na agenda.`); setEdit(null); inval(); },
    onError: (e) => toast.error((e as Error).message),
  });
  const ativar = useMutation({ mutationFn: (x: { id: string; ativo: boolean }) => api.patch(`/api/rituais/${x.id}`, { ativo: x.ativo }), onSuccess: inval, onError: (e) => toast.error((e as Error).message) });
  const abrirExemplo = (ex: (typeof EXEMPLOS)[number]) => setEdit({ ...VAZIO, ...ex, dono_id: pessoas.find((p) => p.funcao === "especialista")?.id ?? pessoas[0]?.id ?? "", participantes: ex.tipo === "treinamento" ? pessoas.filter((p) => p.funcao !== "especialista").map((p) => p.id) : [] });
  return (
    <div className="page py-6">
      <PageHeader title="Rituais recorrentes" subtitle="Treinamentos, formação de consultores, reuniões entre times, 1:1: você define uma vez e a agenda das próximas semanas já nasce preenchida — na linha de quem conduz e de cada participante."
        actions={<Button onClick={() => setEdit({ ...VAZIO, dono_id: pessoas[0]?.id ?? "" })}><Plus className="h-4 w-4" />Novo ritual</Button>} />
      {q.error ? <LoadError error={q.error} retry={() => q.refetch()} /> : !q.data ? <Spinner /> : (
        <>
          {!q.data.items.length && (
            <div className="card mb-4 p-5">
              <p className="mb-2 text-sm font-semibold">Comece por um modelo:</p>
              <div className="flex flex-wrap gap-2">{EXEMPLOS.map((ex) => <button key={ex.nome} type="button" className="chip" onClick={() => abrirExemplo(ex)}><Repeat className="h-3.5 w-3.5" />{ex.nome}</button>)}</div>
            </div>
          )}
          <ul className="card divide-y divide-line">
            {q.data.items.map((r) => (
              <li key={r.id} className={cn("flex flex-wrap items-center gap-3 px-5 py-3", !r.ativo && "opacity-60")}>
                <span className="h-3 w-3 shrink-0 rounded-full" style={{ background: TIPO[r.tipo]?.cor }} />
                <button type="button" className="min-w-0 flex-1 text-left hover:underline" onClick={() => setEdit({ ...r, descricao: r.descricao ?? "" })}>
                  <span className="block truncate font-semibold">{r.nome}</span>
                  <span className="block truncate text-xs text-ink-muted">{SEM[r.dia_semana]} {r.hora} · {r.duracao_min} min · {r.periodicidade} · conduz {r.dono_nome} · {r.participantes.length} participante(s)</span>
                </button>
                <Badge>{r.proximos} marcado(s)</Badge>
                <Switch checked={r.ativo} onChange={(v) => ativar.mutate({ id: r.id, ativo: v })} />
              </li>
            ))}
          </ul>
        </>
      )}
      <Dialog open={!!edit} onOpenChange={(v) => !v && setEdit(null)} title={edit?.id ? "Editar ritual" : "Novo ritual"} description="Mudar dia, hora ou participantes refaz as ocorrências futuras."
        footer={<><Button variant="ghost" onClick={() => setEdit(null)}>Cancelar</Button><Button loading={salvar.isPending} disabled={!edit?.nome || !edit?.dono_id} onClick={() => edit && salvar.mutate(edit)}>Salvar e gerar</Button></>}>
        {edit && (
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Nome" className="sm:col-span-2"><Input value={edit.nome} onChange={(e) => setEdit({ ...edit, nome: e.target.value })} autoFocus /></Field>
            <Field label="Tipo"><Select value={edit.tipo} onChange={(e) => setEdit({ ...edit, tipo: e.target.value as TipoEvento })}><option value="treinamento">Treinamento / formação</option><option value="interno">Reunião interna (entre times, 1:1)</option><option value="encontro_consultoria">Encontro da consultoria</option><option value="gravacao">Gravação de conteúdo</option></Select></Field>
            <Field label="Quem conduz" hint="Fica na agenda dele(a)."><Select value={edit.dono_id} onChange={(e) => setEdit({ ...edit, dono_id: e.target.value })}>{pessoas.map((p) => <option key={p.id} value={p.id}>{p.nome} · {p.funcao === "especialista" ? "especialista" : "consultor"}</option>)}</Select></Field>
            <Field label="Participantes" hint="Aparece na agenda de cada um." className="sm:col-span-2">
              <div className="flex flex-wrap gap-1.5">
                <button type="button" className="text-xs underline" onClick={() => setEdit({ ...edit, participantes: pessoas.filter((p) => p.id !== edit.dono_id).map((p) => p.id) })}>todos</button>
                <button type="button" className="text-xs underline" onClick={() => setEdit({ ...edit, participantes: pessoas.filter((p) => p.funcao !== "especialista" && p.id !== edit.dono_id).map((p) => p.id) })}>só consultores</button>
                <button type="button" className="text-xs underline" onClick={() => setEdit({ ...edit, participantes: [] })}>ninguém</button>
                {pessoas.filter((p) => p.id !== edit.dono_id).map((p) => { const on = edit.participantes.includes(p.id); return <button key={p.id} type="button" onClick={() => setEdit({ ...edit, participantes: on ? edit.participantes.filter((x) => x !== p.id) : [...edit.participantes, p.id] })} className={cn("chip h-8 px-3 text-xs", on && "chip-on")}>{p.nome.split(" ")[0]}</button>; })}
              </div>
            </Field>
            <Field label="Dia da semana"><Select value={edit.dia_semana} onChange={(e) => setEdit({ ...edit, dia_semana: Number(e.target.value) })}>{DIAS.map((d) => <option key={d.key} value={SEM.findIndex((x) => x.toLowerCase().startsWith(d.key.slice(0, 3)))}>{d.label}</option>)}</Select></Field>
            <Field label="Hora"><Input type="time" step={900} value={edit.hora} onChange={(e) => setEdit({ ...edit, hora: e.target.value })} /></Field>
            <Field label="Duração"><Select value={edit.duracao_min} onChange={(e) => setEdit({ ...edit, duracao_min: Number(e.target.value) })}>{[15, 30, 45, 60, 90, 120, 180].map((d) => <option key={d} value={d}>{d} min</option>)}</Select></Field>
            <Field label="Periodicidade"><Select value={edit.periodicidade} onChange={(e) => setEdit({ ...edit, periodicidade: e.target.value as Ritual["periodicidade"] })}><option value="semanal">Toda semana</option><option value="quinzenal">A cada 15 dias</option><option value="mensal">Mensal (1ª semana)</option></Select></Field>
            <Field label="Gerar quantas semanas à frente"><Input type="number" min={1} max={26} value={edit.semanas_a_frente} onChange={(e) => setEdit({ ...edit, semanas_a_frente: Number(e.target.value) })} /></Field>
            <Field label="Pauta / descrição" className="sm:col-span-2"><Textarea value={edit.descricao} onChange={(e) => setEdit({ ...edit, descricao: e.target.value })} className="min-h-[70px]" /></Field>
          </div>
        )}
      </Dialog>
    </div>
  );
}
