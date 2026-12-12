/**
 * Datas importantes — a lista completa (12 meses), o link para o iPhone/Outlook/Google e, para a gestão:
 * nova data, calendário do varejo em um clique, importar iCal de fora, Discord (canal de Avisos) e o histórico de avisos.
 */
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Check, ChevronDown, Copy, Plus, RefreshCw, Trash2 } from "lucide-react";
import { api } from "@/lib/api";
import { useMe } from "@/lib/session";
import { CORES_DATA, datasQuery, deQuem, fimDe, horaTxt, periodoCurto, rotuloFalta, tipoTxt, type DataImportante } from "@/lib/datas";
import { MESES_LONGOS, addDays, todayISO } from "@/lib/format";
import { Button, Dialog, Field, Input, Menu, MenuContent, MenuItem, MenuTrigger, PageHeader, Select, Tabs } from "@/components/ui";
import { Tabela } from "@/components/Tabela";
import { DataDetalhe, NomeData } from "@/components/datas/IconeData";
import { DataDialog } from "@/components/datas/DatasDialogs";
import { cn } from "@/lib/cn";

type Calendario = { id: string; nome: string; url_mascara: string; cor: string; ativo: boolean; lida_em: string | null; erro: string | null; eventos_count: number };
type Comunicado = { id: string; titulo: string; enviado_em: string; erro: string | null; enviado_por_nome: string | null };

type Aba = "todas" | "eu" | "equipe" | "empresa";
const daAba = (d: DataImportante, a: Aba) => a === "todas" || (a === "eu" ? d.relacao === "eu" : a === "empresa" ? d.relacao === "empresa" : d.relacao === "abaixo" || d.relacao === "acima");

export default function DatasImportantesPage() {
  const me = useMe();
  const qc = useQueryClient();
  const hoje = todayISO();
  const [periodo, setPeriodo] = useState<"vem" | "foi">("vem"), [aba, setAba] = useState<Aba>("todas");
  const q = useQuery(periodo === "vem" ? datasQuery(hoje, addDays(hoje, 365)) : datasQuery(addDays(hoje, -365), addDays(hoje, -1)));
  const gere = !!q.data?.pode_gerir, lidera = !!q.data?.pessoas.length;
  const diretoria = !!me.data && (me.data.isAdmin || me.data.papel === "admin" || me.data.papel === "head");
  const [ver, setVer] = useState<DataImportante | null>(null), [janela, setJanela] = useState<"" | "nova" | "importar" | "discord" | "celular" | "historico">("");
  const fechar = () => setJanela("");

  const varejo = useMutation({
    mutationFn: () => api.post<{ criadas: number }>("/api/datas-importantes/varejo"),
    onSuccess: (r) => { qc.invalidateQueries({ queryKey: ["datas-importantes"] }); toast.success(r.criadas ? `${r.criadas} data(s) do varejo adicionada(s), com a equipe toda ligada.` : "As datas do varejo já estavam todas aqui."); },
    onError: (e: Error) => toast.error(e.message),
  });
  const datas = q.data?.datas.filter((d) => periodo === "vem" || fimDe(d) < hoje), conta = (a: Aba) => datas?.filter((d) => daAba(d, a)).length;
  const lista = datas?.filter((d) => daAba(d, aba));

  return (
    <div className="page py-6">
      <PageHeader title="Datas importantes" actions={<>
        <Menu>
          <MenuTrigger className="flex h-10 items-center gap-1.5 rounded-full border border-line px-4 text-sm font-semibold hover:shadow-card">Mais<ChevronDown className="h-4 w-4 text-ink-muted" /></MenuTrigger>
          <MenuContent align="end" className="w-64">
            <MenuItem onSelect={() => setJanela("celular")}>Pôr na agenda do celular</MenuItem>
            {gere && <><MenuItem onSelect={() => varejo.mutate()}>Adicionar feriados, varejo e eventos</MenuItem><MenuItem onSelect={() => setJanela("importar")}>Importar calendário (iCal)</MenuItem><MenuItem onSelect={() => setJanela("historico")}>Avisos e calendários importados</MenuItem></>}
            {gere && diretoria && <MenuItem onSelect={() => setJanela("discord")}>Canal do Discord</MenuItem>}
          </MenuContent>
        </Menu>
        {(gere || q.data?.pode_criar) && <Button onClick={() => setJanela("nova")}><Plus className="h-4 w-4" />Nova data</Button>}
      </>} />
      <Tabs<Aba> value={aba} onChange={setAba} className="mb-3" items={[{ value: "todas", label: "Todas" }, { value: "eu", label: "Minhas", count: conta("eu") }, ...(lidera ? [{ value: "equipe" as const, label: "Das pessoas", count: conta("equipe") }] : []), { value: "empresa", label: "Da empresa", count: conta("empresa") }]} />
      <Tabela key={`${aba}${periodo}`} nome="Datas importantes" itens={lista} chave={(d) => `${d.id}-${d.data}`} texto={(d) => `${d.titulo} ${d.oculta ? "" : tipoTxt(d.tipo)} ${d.dono?.nome ?? ""} ${d.alcance === "equipe" ? d.pessoas.map((p) => p.nome).join(" ") : ""} ${periodoCurto(d)} ${MESES_LONGOS[Number(d.data.slice(5, 7)) - 1]}`} placeholder={lidera ? "Buscar data, pessoa ou mês" : "Buscar data ou mês"} aoAbrir={setVer} erro={q.error} tentar={() => q.refetch()} vazio={aba === "eu" ? "Você ainda não tem datas suas. Médico, filhos, viagem, entrega de projeto: crie em “Nova data”." : "Nenhuma data aqui."}
        filtros={<Select aria-label="Período" value={periodo} onChange={(e) => setPeriodo(e.target.value as typeof periodo)} className="h-11 w-full sm:w-56"><option value="vem">Próximos 12 meses</option><option value="foi">Últimos 12 meses</option></Select>}
        colunas={[
          { t: "Data importante", v: (d) => <NomeData d={d} />, ord: (d) => d.titulo },
          { t: "Quando", v: (d) => <>{periodoCurto(d)}{d.hora && <span className="text-ink-muted"> · {horaTxt(d)}</span>}</>, ord: (d) => `${d.data} ${d.hora ?? ""}`, className: "whitespace-nowrap" },
          { t: "Falta", v: (d) => rotuloFalta(d, hoje), ord: (d) => d.data, a: "sm", className: "whitespace-nowrap text-ink-muted" },
          { t: "Situação", v: (d) => (d.oculta ? "reservado" : tipoTxt(d.tipo)), ord: (d) => tipoTxt(d.tipo), a: "md" },
          { t: "De quem", v: (d) => (d.alcance === "pessoal" && d.relacao !== "eu" ? d.dono?.nome : deQuem(d)), ord: (d) => (d.relacao === "empresa" ? "" : d.dono?.nome ?? deQuem(d)), a: "sm" },
        ]} />

      <DataDetalhe d={ver} onClose={() => setVer(null)} />
      <DataDialog aberto={janela === "nova"} inicial={aba === "empresa" ? { alcance: "empresa" } : undefined} onClose={fechar} />
      <ImportarDialog aberto={janela === "importar"} onClose={fechar} />
      <DiscordDialog aberto={janela === "discord"} onClose={fechar} />
      <Dialog open={janela === "celular"} onOpenChange={(v) => !v && fechar()} size="md" title="Pôr na agenda do celular"><LinkIcal /></Dialog>
      <Dialog open={janela === "historico"} onOpenChange={(v) => !v && fechar()} size="md" title="Avisos e calendários"><div className="space-y-6"><Calendarios /><Historico /></div></Dialog>
    </div>
  );
}

function LinkIcal() {
  const q = useQuery({ queryKey: ["datas-ical"], queryFn: () => api.get<{ url: string }>("/api/datas-importantes/ical") });
  const [ok, setOk] = useState(false);
  const url = q.data?.url ?? "";
  const webcal = url.replace(/^https:/, "webcal:");
  return (
    <div>
      <p className="text-sm text-ink-muted">Este link traz as datas da empresa. As suas datas pessoais e as da equipe chegam pelo link da sua própria agenda (menu da sua foto › Minha agenda, Google e iCal).</p>
      <div className="mt-3 flex gap-2">
        <Input readOnly value={url} className="font-mono text-xs" onFocus={(e) => e.target.select()} />
        <Button variant="outline" disabled={!url} onClick={() => { navigator.clipboard.writeText(url); setOk(true); setTimeout(() => setOk(false), 2000); }}>{ok ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}Copiar</Button>
        {url && <a href={webcal} className="hidden h-10 items-center rounded-full bg-ink px-4 text-sm font-semibold text-canvas sm:flex">Abrir no iPhone/Mac</a>}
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
