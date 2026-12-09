/**
 * Nova reunião (liderança): diretor, gerente, head e supervisor convocam uma reunião interna direto pelo sistema.
 * Gera a sala PlaceMeet (link), entra na agenda de quem convoca e de cada participante, e — com o Google conectado —
 * manda o convite do Google Agenda (com Meet) para todos, inclusive e-mails de fora.
 * Consultor, especialista e afins não veem este botão (e a API recusa).
 */
import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Copy, ExternalLink, Users } from "lucide-react";
import { toast } from "sonner";
import { api, ApiError } from "@/lib/api";
import { useMe } from "@/lib/session";
import { CARGOS_LIDERANCA, isoSP, type Especialista } from "@/lib/agenda";
import { todayISO } from "@/lib/format";
import { Button, Dialog, Field, Input, Select, Textarea } from "@/components/ui";
import { cn } from "@/lib/cn";

type Pessoa = Pick<Especialista, "id" | "nome" | "cargo" | "ativo" | "email_google">;

export function NovaReuniaoDialog({ aberto, onClose }: { aberto: boolean; onClose: () => void }) {
  const me = useMe();
  const qc = useQueryClient();
  const pessoas = useQuery({ queryKey: ["especialistas"], queryFn: () => api.get<{ items: Pessoa[] }>("/api/especialistas"), enabled: aberto });
  const [f, setF] = useState({ titulo: "", pauta: "", dia: todayISO(), hora: "", duracao: 60, participantes: [] as string[], convidados: "", busca: "" });
  const [forcar, setForcar] = useState(false);
  const [conflito, setConflito] = useState<string | null>(null);
  const [pronto, setPronto] = useState<{ link: string; aviso: string | null; nomes: string[] } | null>(null);
  useEffect(() => { if (aberto) { setF({ titulo: "", pauta: "", dia: todayISO(), hora: "", duracao: 60, participantes: [], convidados: "", busca: "" }); setForcar(false); setConflito(null); setPronto(null); } }, [aberto]);

  const ativos = useMemo(() => (pessoas.data?.items ?? []).filter((p) => p.ativo && p.id !== me.data?.especialistaId).sort((a, b) => a.nome.localeCompare(b.nome)), [pessoas.data, me.data]);
  const lideranca = ativos.filter((p) => (CARGOS_LIDERANCA as readonly string[]).includes(p.cargo ?? ""));
  const filtrados = (f.busca ? ativos.filter((p) => `${p.nome} ${p.cargo ?? ""}`.toLowerCase().includes(f.busca.toLowerCase())) : ativos)
    .slice().sort((a, b) => Number(f.participantes.includes(b.id)) - Number(f.participantes.includes(a.id))); // escolhidos primeiro
  const alterna = (id: string) => setF((x) => ({ ...x, participantes: x.participantes.includes(id) ? x.participantes.filter((y) => y !== id) : [...x.participantes, id] }));
  const emails = f.convidados.split(/[\s,;]+/).map((e) => e.trim().toLowerCase()).filter(Boolean);
  const emailRuim = emails.find((e) => !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e));
  // dono da linha na agenda: quem convoca; se o login não tem linha (diretor sem agenda), o primeiro participante
  const dono = me.data?.especialistaId ?? f.participantes[0] ?? null;
  const inicio = f.dia && /^\d{2}:\d{2}$/.test(f.hora) ? isoSP(f.dia, f.hora) : null;
  const pode = !!inicio && !!f.titulo.trim() && !!dono && (f.participantes.length > 0 || emails.length > 0) && !emailRuim;

  const criar = useMutation({
    mutationFn: () => api.post<{ id: string; link: string; aviso: string | null; google: boolean }>("/api/eventos", {
      especialista_id: dono, tipo: "interno", inicio, duracao_min: f.duracao, titulo: f.titulo.trim(), pauta: f.pauta.trim() || undefined,
      participantes: f.participantes.filter((id) => id !== dono), convidados: emails, forcar: forcar || undefined,
    }),
    onSuccess: (r) => {
      qc.invalidateQueries({ queryKey: ["agenda"] });
      const nomes = ativos.filter((p) => f.participantes.includes(p.id)).map((p) => p.nome.split(" ")[0]!);
      setPronto({ link: r.link, aviso: r.aviso ?? (r.google ? null : "Google Agenda não conectado: a reunião está na agenda do sistema de cada participante, mas o convite do Google não saiu. Envie o link acima (ou conecte o Google em Integrações)."), nomes });
    },
    onError: (e) => { const m = (e as Error).message; if (e instanceof ApiError && e.status === 409) setConflito(m); else toast.error(m); },
  });
  const copiar = async (t: string) => { try { await navigator.clipboard.writeText(t); toast.success("Link copiado"); } catch { toast.error("Não consegui copiar"); } };

  if (pronto) return (
    <Dialog open={aberto} onOpenChange={(v) => !v && onClose()} size="md" title="Reunião marcada" description={`Já está na sua agenda${pronto.nomes.length ? ` e na de ${pronto.nomes.join(", ")}` : ""}.`}
      footer={<Button onClick={onClose}>Fechar</Button>}>
      <div className="space-y-3">
        <div className="flex items-center gap-2 rounded-2xl border border-line bg-canvas p-3">
          <span className="min-w-0 flex-1 truncate font-mono text-sm">{pronto.link}</span>
          <Button size="sm" variant="outline" onClick={() => copiar(pronto.link)}><Copy className="h-4 w-4" />Copiar</Button>
          <a href={pronto.link} target="_blank" rel="noreferrer" className="inline-flex h-9 items-center gap-1 rounded-xl border border-line px-3 text-sm font-semibold"><ExternalLink className="h-4 w-4" />Abrir sala</a>
        </div>
        <p className="text-sm text-ink-muted">{pronto.aviso ?? "O convite do Google Agenda saiu para os participantes com e-mail cadastrado."}</p>
      </div>
    </Dialog>
  );

  return (
    <Dialog open={aberto} onOpenChange={(v) => !v && onClose()} size="md" title="Nova reunião"
      description="Gera o link da sala e coloca a reunião na agenda de cada participante."
      footer={<><Button variant="ghost" onClick={onClose}>Cancelar</Button><Button loading={criar.isPending} disabled={!pode} onClick={() => { setConflito(null); criar.mutate(); }}>Marcar e gerar link</Button></>}>
      <div className="space-y-3">
        <Field label="Assunto"><Input value={f.titulo} maxLength={200} placeholder="Ex.: Alinhamento de liderança — metas de dezembro" onChange={(e) => setF({ ...f, titulo: e.target.value })} /></Field>
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Dia"><Input type="date" min={todayISO()} value={f.dia} onChange={(e) => setF({ ...f, dia: e.target.value })} /></Field>
          <Field label="Hora"><Input type="time" step={300} value={f.hora} onChange={(e) => setF({ ...f, hora: e.target.value })} /></Field>
          <Field label="Duração"><Select value={f.duracao} onChange={(e) => setF({ ...f, duracao: Number(e.target.value) })}>{[30, 45, 60, 90, 120, 180, 240].map((d) => <option key={d} value={d}>{d < 60 ? `${d} min` : `${d / 60} h`}</option>)}</Select></Field>
        </div>
        <Field label={`Participantes${f.participantes.length ? ` (${f.participantes.length})` : ""}`} hint="Cada um recebe na própria agenda; com o Google conectado, também o convite.">
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <Input value={f.busca} placeholder="Buscar pessoa" className="h-9 max-w-[14rem]" onChange={(e) => setF({ ...f, busca: e.target.value })} />
            {lideranca.length > 0 && <button type="button" className="chip h-8 px-3 text-xs" onClick={() => setF({ ...f, participantes: [...new Set([...f.participantes, ...lideranca.map((p) => p.id)])] })}><Users className="h-3.5 w-3.5" />Toda a liderança</button>}
            {f.participantes.length > 0 && <button type="button" className="text-xs font-semibold text-ink-muted underline" onClick={() => setF({ ...f, participantes: [] })}>limpar</button>}
          </div>
          {pessoas.isLoading ? <p className="text-sm text-ink-muted">Carregando…</p> : (
            <div className="flex max-h-44 flex-wrap gap-1.5 overflow-y-auto pb-1">
              {filtrados.map((p) => { const on = f.participantes.includes(p.id); return (
                <button key={p.id} type="button" onClick={() => alterna(p.id)} className={cn("chip h-8 px-3 text-xs", on && "chip-on")} title={p.email_google ? undefined : "Sem e-mail do Google: aparece só na agenda do sistema"}>
                  {on && <Check className="h-3 w-3" />}{p.nome.split(" ").slice(0, 2).join(" ")}{p.cargo ? <span className="opacity-60"> · {p.cargo}</span> : null}
                </button>); })}
            </div>
          )}
        </Field>
        <Field label="Convidados de fora (opcional)" hint="E-mails separados por vírgula: recebem o convite do Google com o link.">
          <Input value={f.convidados} placeholder="nome@empresa.com.br" onChange={(e) => setF({ ...f, convidados: e.target.value })} />
          {emailRuim && <p className="mt-1 text-xs text-coral-700">E-mail inválido: {emailRuim}</p>}
        </Field>
        <Field label="Pauta (opcional)" hint="Vai no convite e fica nas anotações da reunião."><Textarea rows={3} value={f.pauta} maxLength={2000} onChange={(e) => setF({ ...f, pauta: e.target.value })} /></Field>
        {!me.data?.especialistaId && <p className="text-xs text-ink-muted">Seu login não tem agenda própria: a reunião fica na agenda dos participantes.</p>}
        {conflito && (
          <div className="rounded-xl border border-amber-900 bg-amber-950/40 p-3 text-sm text-amber-300">
            <p>{conflito}</p>
            <label className="mt-2 flex items-center gap-2 text-xs"><input type="checkbox" checked={forcar} onChange={(e) => setForcar(e.target.checked)} />Marcar mesmo assim (o compromisso que a pessoa já tem continua na agenda dela)</label>
          </div>
        )}
      </div>
    </Dialog>
  );
}
