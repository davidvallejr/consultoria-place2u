/**
 * Datas importantes — a lista completa (12 meses), o link para o iPhone/Outlook/Google e, para a gestão:
 * nova data, calendário do varejo em um clique, importar iCal de fora, Discord (canal de Avisos) e o histórico de avisos.
 */
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Check, Copy, Link2, MessageSquare, Pencil, Plus, RefreshCw, Send, Sparkles, Trash2, Upload } from "lucide-react";
import { api } from "@/lib/api";
import { useMe } from "@/lib/session";
import { CORES_DATA, datasQuery, faltam, periodoCurto, tipoTxt, type DataImportante } from "@/lib/datas";
import { MESES_LONGOS, addDays, todayISO } from "@/lib/format";
import { Avatar, Button, Dialog, Field, Input, LoadError, PageHeader, Spinner } from "@/components/ui";
import { DataDialog, EnviarDialog } from "@/components/datas/DatasDialogs";
import { cn } from "@/lib/cn";

type Calendario = { id: string; nome: string; url_mascara: string; cor: string; ativo: boolean; lida_em: string | null; erro: string | null; eventos_count: number };
type Comunicado = { id: string; titulo: string; enviado_em: string; erro: string | null; enviado_por_nome: string | null };

export default function DatasImportantesPage() {
  const me = useMe();
  const qc = useQueryClient();
  const hoje = todayISO();
  const q = useQuery(datasQuery(addDays(hoje, -7), addDays(hoje, 365)));
  const pode = !!q.data?.pode_gerir;
  const diretoria = !!me.data && (me.data.isAdmin || me.data.papel === "admin" || me.data.papel === "head");
  const [editar, setEditar] = useState<DataImportante | null>(null), [nova, setNova] = useState(false), [enviar, setEnviar] = useState<DataImportante | null>(null);
  const [importar, setImportar] = useState(false), [discord, setDiscord] = useState(false);

  const varejo = useMutation({
    mutationFn: () => api.post<{ criadas: number }>("/api/datas-importantes/varejo"),
    onSuccess: (r) => { qc.invalidateQueries({ queryKey: ["datas-importantes"] }); toast.success(r.criadas ? `${r.criadas} data(s) do varejo adicionada(s), com a equipe toda ligada.` : "As datas do varejo já estavam todas aqui."); },
    onError: (e: Error) => toast.error(e.message),
  });

  const porMes = new Map<string, DataImportante[]>();
  for (const d of q.data?.datas ?? []) { const m = d.data.slice(0, 7); porMes.set(m, [...(porMes.get(m) ?? []), d]); }

  return (
    <div className="mx-auto max-w-5xl space-y-6 px-4 py-6 sm:px-6">
      <PageHeader title="Datas importantes" subtitle="Black Friday, Dia das Mães, Amazon SPN, Shopee Trends… acima do multicalendário, no iCal de cada um e no aviso do Discord."
        actions={pode && <div className="flex flex-wrap gap-2">
          <Button variant="outline" loading={varejo.isPending} onClick={() => varejo.mutate()}><Sparkles className="h-4 w-4" />Datas do varejo</Button>
          <Button variant="outline" onClick={() => setImportar(true)}><Upload className="h-4 w-4" />Importar iCal</Button>
          {diretoria && <Button variant="outline" onClick={() => setDiscord(true)}><MessageSquare className="h-4 w-4" />Discord</Button>}
          <Button onClick={() => setNova(true)}><Plus className="h-4 w-4" />Nova data</Button>
        </div>} />

      <LinkIcal />

      {q.error ? <LoadError error={q.error} retry={() => q.refetch()} /> : q.isLoading ? <div className="flex h-40 items-center justify-center"><Spinner className="h-7 w-7" /></div>
        : !porMes.size ? <p className="py-10 text-center text-ink-muted">Nenhuma data ainda.{pode && " Comece por \"Datas do varejo\"."}</p> : (
        <div className="space-y-6">
          {[...porMes.entries()].map(([m, ds]) => (
            <section key={m}>
              <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-ink-soft">{MESES_LONGOS[Number(m.slice(5)) - 1]} {m.slice(0, 4)}</h2>
              <div className="space-y-2">{ds.map((d) => {
                const n = faltam(d.data, hoje), passou = (d.data_fim ?? d.data) < hoje;
                return (
                  <div key={`${d.id}-${d.data}`} className={cn("flex flex-wrap items-center gap-4 rounded-2xl border border-line bg-surface px-5 py-4 shadow-card", passou && "opacity-60")} style={{ boxShadow: `inset 4px 0 0 ${d.cor}` }}>
                    <div className="w-24 shrink-0"><div className="text-lg font-bold">{periodoCurto(d)}</div><div className="text-xs text-ink-muted">{passou ? "passou" : n > 1 ? `em ${n} dias` : n === 1 ? "amanhã" : "acontecendo"}</div></div>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2"><span className="font-semibold">{d.titulo}</span><span className="rounded-full px-2 py-0.5 text-[11px] font-bold text-white" style={{ background: d.cor }}>{tipoTxt(d.tipo)}</span>{d.recorrente && <span className="text-[11px] text-ink-soft">todo {d.recorrente === "anual" ? "ano" : "mês"}</span>}{d.origem === "ical" && <span className="text-[11px] text-ink-soft">importada</span>}</div>
                      {d.descricao && <p className="mt-0.5 line-clamp-2 text-sm text-ink-muted">{d.descricao}</p>}
                      {d.pessoas.length > 0 && <div className="mt-1.5 flex items-center gap-1">{d.pessoas.slice(0, 8).map((p) => <Avatar key={p.id} name={p.nome} src={p.foto_url} className={cn("h-6 w-6 text-[9px]", p.papel === "responsavel" && "ring-2 ring-amber-400")} />)}<span className="ml-1 text-xs text-ink-muted">{d.pessoas.length} pessoa(s){d.avisado_em ? ` · avisado ${new Date(d.avisado_em).toLocaleDateString("pt-BR")}` : ""}</span></div>}
                    </div>
                    {pode && <div className="flex gap-2">
                      <Button size="sm" variant="outline" onClick={() => setEditar(d)}><Pencil className="h-4 w-4" />{d.origem === "ical" ? "Pessoas" : "Editar"}</Button>
                      <Button size="sm" onClick={() => setEnviar(d)}><Send className="h-4 w-4" />Enviar para todos</Button>
                    </div>}
                  </div>
                );
              })}</div>
            </section>
          ))}
        </div>
      )}

      {pode && <Calendarios />}
      {pode && <Historico />}

      <DataDialog aberto={nova || !!editar} data={editar} onClose={() => { setNova(false); setEditar(null); }} />
      <EnviarDialog data={enviar} onClose={() => setEnviar(null)} />
      <ImportarDialog aberto={importar} onClose={() => setImportar(false)} />
      <DiscordDialog aberto={discord} onClose={() => setDiscord(false)} />
    </div>
  );
}

function LinkIcal() {
  const q = useQuery({ queryKey: ["datas-ical"], queryFn: () => api.get<{ url: string }>("/api/datas-importantes/ical") });
  const [ok, setOk] = useState(false);
  const url = q.data?.url ?? "";
  const webcal = url.replace(/^https:/, "webcal:");
  return (
    <div className="rounded-2xl border border-line bg-surface p-5 shadow-card">
      <div className="flex items-center gap-2 font-semibold"><Link2 className="h-4 w-4" />Pôr na agenda do celular</div>
      <p className="mt-1 text-sm text-ink-muted">Quem já assinou o <b>link da própria agenda</b> (menu da sua foto › Minha agenda, Google e iCal) já recebe sozinho, junto com as reuniões, as datas em que está ligado. Este link aqui traz <b>todas</b> as datas da empresa.</p>
      <div className="mt-3 flex gap-2">
        <Input readOnly value={url} className="font-mono text-xs" onFocus={(e) => e.target.select()} />
        <Button variant="outline" disabled={!url} onClick={() => { navigator.clipboard.writeText(url); setOk(true); setTimeout(() => setOk(false), 2000); }}>{ok ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}Copiar</Button>
        {url && <a href={webcal} className="hidden h-10 items-center rounded-full bg-ink px-4 text-sm font-semibold text-white sm:flex">Abrir no iPhone/Mac</a>}
      </div>
      <ul className="mt-3 space-y-1 text-xs text-ink-muted">
        <li><b>iPhone:</b> Ajustes › Calendário › Contas › Adicionar Conta › Outra › Adicionar Calendário Assinado › cole o link.</li>
        <li><b>Outlook:</b> Calendário › Adicionar calendário › Assinar da Web › cole o link.</li>
        <li><b>Google Agenda:</b> Outras agendas (+) › Do URL › cole o link (atualiza a cada poucas horas).</li>
      </ul>
    </div>
  );
}

function Calendarios() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["datas-calendarios"], queryFn: () => api.get<Calendario[]>("/api/datas-importantes/calendarios") });
  const sinc = useMutation({ mutationFn: (id: string) => api.post<{ ok: boolean; erro?: string; eventos?: number }>(`/api/datas-importantes/calendarios/${id}/sincronizar`), onSuccess: (r) => { qc.invalidateQueries({ queryKey: ["datas-calendarios"] }); qc.invalidateQueries({ queryKey: ["datas-importantes"] }); r.ok ? toast.success(`${r.eventos} data(s) lidas.`) : toast.error(r.erro ?? "Falhou."); } });
  const tirar = useMutation({ mutationFn: (id: string) => api.del(`/api/datas-importantes/calendarios/${id}`), onSuccess: () => { qc.invalidateQueries({ queryKey: ["datas-calendarios"] }); qc.invalidateQueries({ queryKey: ["datas-importantes"] }); } });
  if (!q.data?.length) return null;
  return (
    <section>
      <h2 className="mb-2 text-lg font-semibold">Calendários importados</h2>
      <div className="space-y-2">{q.data.map((c) => (
        <div key={c.id} className="flex items-center gap-3 rounded-2xl border border-line bg-surface px-4 py-3" style={{ boxShadow: `inset 4px 0 0 ${c.cor}` }}>
          <div className="min-w-0 flex-1"><div className="font-semibold">{c.nome} <span className="text-sm font-normal text-ink-muted">· {c.eventos_count} data(s)</span></div><div className="truncate font-mono text-[11px] text-ink-soft">{c.url_mascara}</div>{c.erro && <div className="text-xs text-coral-700">{c.erro}</div>}</div>
          <span className="hidden text-xs text-ink-soft sm:inline">{c.lida_em ? `lido ${new Date(c.lida_em).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })}` : "nunca lido"}</span>
          <Button size="icon" variant="ghost" aria-label="Ler agora" onClick={() => sinc.mutate(c.id)}><RefreshCw className={cn("h-4 w-4", sinc.isPending && sinc.variables === c.id && "animate-spin")} /></Button>
          <Button size="icon" variant="ghost" aria-label="Remover" onClick={() => confirm(`Remover "${c.nome}" e as datas que vieram dele?`) && tirar.mutate(c.id)}><Trash2 className="h-4 w-4" /></Button>
        </div>
      ))}</div>
    </section>
  );
}

function Historico() {
  const q = useQuery({ queryKey: ["datas-comunicados"], queryFn: () => api.get<Comunicado[]>("/api/datas-importantes/comunicados") });
  if (!q.data?.length) return null;
  return (
    <section>
      <h2 className="mb-2 text-lg font-semibold">Avisos enviados</h2>
      <ul className="divide-y divide-line rounded-2xl border border-line bg-surface text-sm">{q.data.slice(0, 20).map((c) => (
        <li key={c.id} className="flex items-center gap-3 px-4 py-2.5">
          <span className="min-w-0 flex-1 truncate">{c.titulo}</span>
          <span className="text-xs text-ink-muted">{c.enviado_por_nome?.split(" ")[0]} · {new Date(c.enviado_em).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })}</span>
          <span className={cn("rounded-full px-2 py-0.5 text-[11px] font-semibold", c.erro ? "bg-coral-50 text-coral-700" : "bg-emerald-950/40 text-emerald-500")} title={c.erro ?? ""}>{c.erro ? "só sininho" : "Discord ✓"}</span>
        </li>
      ))}</ul>
    </section>
  );
}

function ImportarDialog({ aberto, onClose }: { aberto: boolean; onClose: () => void }) {
  const qc = useQueryClient();
  const [f, setF] = useState({ nome: "", url: "", cor: "#8b5cf6" });
  const m = useMutation({
    mutationFn: () => api.post<{ ok: boolean; eventos?: number; erro?: string }>("/api/datas-importantes/calendarios", f),
    onSuccess: (r) => { qc.invalidateQueries({ queryKey: ["datas-calendarios"] }); qc.invalidateQueries({ queryKey: ["datas-importantes"] }); toast.success(r.ok ? `Importado: ${r.eventos} data(s). Atualiza sozinho a cada hora.` : `Guardado, mas a leitura falhou: ${r.erro}`); setF({ nome: "", url: "", cor: "#8b5cf6" }); onClose(); },
    onError: (e: Error) => toast.error(e.message),
  });
  return (
    <Dialog open={aberto} onOpenChange={(v) => !v && onClose()} title="Importar calendário (iCal)" description="Feriados, datas do varejo, agenda de eventos dos marketplaces… Lido de novo a cada hora."
      footer={<><Button variant="outline" onClick={onClose}>Cancelar</Button><Button loading={m.isPending} disabled={!f.nome.trim() || !f.url.trim()} onClick={() => m.mutate()}>Importar</Button></>}>
      <div className="space-y-4">
        <Field label="Nome"><Input value={f.nome} onChange={(e) => setF({ ...f, nome: e.target.value })} placeholder="Feriados nacionais" /></Field>
        <Field label="Link iCal" hint="Começa com https:// ou webcal:// e termina, em geral, com .ics"><Input value={f.url} onChange={(e) => setF({ ...f, url: e.target.value })} placeholder="https://…/basic.ics" /></Field>
        <Field label="Cor"><div className="flex gap-2">{CORES_DATA.map((c) => <button key={c} type="button" aria-label={c} onClick={() => setF({ ...f, cor: c })} className={cn("h-7 w-7 rounded-full ring-2 ring-offset-2 ring-offset-surface", f.cor === c ? "ring-ink" : "ring-transparent")} style={{ background: c }} />)}</div></Field>
      </div>
    </Dialog>
  );
}

function DiscordDialog({ aberto, onClose }: { aberto: boolean; onClose: () => void }) {
  const qc = useQueryClient();
  const st = useQuery({ queryKey: ["datas-discord"], queryFn: () => api.get<{ configurado: boolean; mascara: string | null }>("/api/datas-importantes/discord"), enabled: aberto });
  const [url, setUrl] = useState("");
  const m = useMutation({
    mutationFn: (u: string | null) => api.put("/api/datas-importantes/discord", { url: u }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["datas-discord"] }); toast.success("Discord salvo."); setUrl(""); onClose(); },
    onError: (e: Error) => toast.error(e.message),
  });
  return (
    <Dialog open={aberto} onOpenChange={(v) => !v && onClose()} title="Discord · canal de Avisos" description="O botão “Enviar para todos” posta neste canal."
      footer={<>{st.data?.configurado && <Button variant="ghost" className="mr-auto text-coral-700" onClick={() => m.mutate(null)}>Desconectar</Button>}<Button variant="outline" onClick={onClose}>Fechar</Button><Button loading={m.isPending} disabled={!url.trim()} onClick={() => m.mutate(url)}>Salvar</Button></>}>
      <div className="space-y-3">
        {st.data?.configurado ? <p className="rounded-xl bg-canvas px-3 py-2 text-sm">Conectado: <span className="font-mono text-xs">{st.data.mascara}</span></p> : <p className="text-sm text-ink-muted">Ainda não conectado.</p>}
        <Field label={st.data?.configurado ? "Trocar o webhook" : "URL do webhook"} hint="No Discord: canal Avisos › Editar canal › Integrações › Webhooks › Novo webhook › Copiar URL."><Input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://discord.com/api/webhooks/…" /></Field>
      </div>
    </Dialog>
  );
}
