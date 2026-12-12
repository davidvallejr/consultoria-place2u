/**
 * Nova reunião (liderança): diretor, gerente, head e supervisor convocam uma reunião interna direto pelo sistema.
 * Gera a sala PlaceMeet (link), entra na agenda de quem convoca e de cada participante, e — com o Google conectado —
 * manda o convite do Google Agenda (com Meet) para todos, inclusive e-mails de fora.
 * Consultor, especialista e afins não veem este botão (e a API recusa).
 */
import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Copy, ExternalLink, Plus } from "lucide-react";
import { toast } from "sonner";
import { api, ApiError } from "@/lib/api";
import { useMe } from "@/lib/session";
import { hora, isoSP, type Especialista } from "@/lib/agenda";
import { addDays, todayISO } from "@/lib/format";
import { Button, Dialog, Field, Input, Select, Textarea } from "@/components/ui";
import { BuscarPessoas } from "@/components/BuscarPessoas";

type Pessoa = Pick<Especialista, "id" | "nome" | "cargo" | "ativo" | "foto_url">;
/** próxima hora cheia dentro do expediente; de noite, amanhã às 9h */
const proximaHora = () => { const h = Number(hora(new Date().toISOString()).slice(0, 2)) + 1; return h < 8 ? { dia: todayISO(), hora: "09:00" } : h > 19 ? { dia: addDays(todayISO(), 1), hora: "09:00" } : { dia: todayISO(), hora: `${String(h).padStart(2, "0")}:00` }; };
const vazio = () => ({ titulo: "", pauta: "", ...proximaHora(), duracao: 60, participantes: [] as string[], convidados: "" });

export function NovaReuniaoDialog({ aberto, onClose }: { aberto: boolean; onClose: () => void }) {
  const me = useMe();
  const qc = useQueryClient();
  const pessoas = useQuery({ queryKey: ["especialistas"], queryFn: () => api.get<{ items: Pessoa[] }>("/api/especialistas"), enabled: aberto });
  const [f, setF] = useState(vazio);
  const [mais, setMais] = useState(false);
  const [forcar, setForcar] = useState(false);
  const [conflito, setConflito] = useState<string | null>(null);
  const [pronto, setPronto] = useState<{ link: string; aviso: string | null; nomes: string[] } | null>(null);
  useEffect(() => { if (aberto) { setF(vazio()); setMais(false); setForcar(false); setConflito(null); setPronto(null); } }, [aberto]);

  const ativos = useMemo(() => (pessoas.data?.items ?? []).filter((p) => p.ativo && p.id !== me.data?.especialistaId).sort((a, b) => a.nome.localeCompare(b.nome)), [pessoas.data, me.data]);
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
      footer={<><Button variant="ghost" onClick={onClose}>Cancelar</Button><Button loading={criar.isPending} disabled={!pode} onClick={() => { setConflito(null); criar.mutate(); }}>Marcar reunião</Button></>}>
      <div className="space-y-4">
        <Field label="Assunto"><Input autoFocus value={f.titulo} maxLength={200} onChange={(e) => setF({ ...f, titulo: e.target.value })} /></Field>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          <Field label="Dia" className="col-span-2 sm:col-span-1"><Input type="date" min={todayISO()} value={f.dia} onChange={(e) => setF({ ...f, dia: e.target.value })} /></Field>
          <Field label="Hora"><Input type="time" step={300} value={f.hora} onChange={(e) => setF({ ...f, hora: e.target.value })} /></Field>
          <Field label="Duração"><Select value={f.duracao} onChange={(e) => setF({ ...f, duracao: Number(e.target.value) })}>{[30, 45, 60, 90, 120, 180, 240].map((d) => <option key={d} value={d}>{d < 60 ? `${d} min` : `${d / 60} h`}</option>)}</Select></Field>
        </div>
        {pessoas.error ? <p className="text-sm text-coral-700">A equipe não carregou. <button type="button" className="underline" onClick={() => pessoas.refetch()}>Tentar de novo</button></p>
          : <BuscarPessoas label="Participantes" pessoas={ativos} valor={f.participantes} onChange={(participantes) => setF({ ...f, participantes })} />}
        {!mais ? <button type="button" onClick={() => setMais(true)} className="flex min-h-10 items-center gap-1.5 text-sm font-semibold text-ink-muted hover:text-ink"><Plus className="h-4 w-4" />Convidado de fora ou pauta</button> : <>
          <Field label="E-mail de quem é de fora" error={emailRuim ? `E-mail inválido: ${emailRuim}` : null}><Input value={f.convidados} placeholder="nome@empresa.com.br, outro@empresa.com.br" onChange={(e) => setF({ ...f, convidados: e.target.value })} /></Field>
          <Field label="Pauta"><Textarea rows={3} value={f.pauta} maxLength={2000} onChange={(e) => setF({ ...f, pauta: e.target.value })} /></Field>
        </>}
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
