/**
 * Peças compartilhadas pelo multicalendário e pela visão mensal: o chip do evento, o painel lateral de detalhes
 * (Meet, status, mover, cancelar; nas reuniões de venda: avaliação do copiloto, plano, proposta com link e o "+") e o diálogo "Marcar" que usa o motor de slots (/api/slots) para oferecer as horas livres.
 */
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Sparkles, Video } from "lucide-react";
import { api, ApiError } from "@/lib/api";
import { agendaDeTodos, useMe, podeTela } from "@/lib/session";
import { TIPO, TIPOS, corDe, diaDe, hora, isoSP, type Especialista, type Evento, type TipoEvento } from "@/lib/agenda";
import { fullDate } from "@/lib/format";
import { EnviarParaCliente } from "@/components/EnviarParaCliente";
import { Badge, Button, Dialog, Field, Input, Select, Spinner } from "@/components/ui";
import { BuscarPessoas } from "@/components/BuscarPessoas";
import { cn } from "@/lib/cn";
import { ContatoReuniao, type Contato } from "@/components/agenda/ContatoReuniao";
import { PosReuniao } from "@/components/PosReuniao";
import { GuiaReuniao } from "@/components/GuiaReuniao";
import { liberado } from "@/components/panel/menu";
import { PainelVendaEvento } from "@/components/reunioes/PainelVenda";
import { COM_FICHA } from "@/components/reunioes/FichaReuniao";
import { BotaoHistorico } from "@/components/Historico";

const MOTIVOS_MOVER = ["Data marcada errada", "Hora marcada errada", "Cliente pediu para mudar", "Equipe pediu para mudar"];
const STATUS_TXT = { marcado: "Marcado", realizado: "Realizado", cancelado: "Cancelado", faltou: "Cliente faltou" } as const;
export const ehOcupado = (e: Evento) => e.tipo === "pessoal" || (e.origem === "google_busy" && e.titulo === "Ocupado");
const relogio = (iso: string) => new Date(iso).toLocaleTimeString("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" });
/** a data que fecha a agenda já aparece no dia: some o "Ocupado" que ela mesma gera */
export const semEco = (evs: Evento[], ds: { ocupa: boolean; hora: string | null }[]) => evs.filter((e) => !(ehOcupado(e) && ds.some((d) => d.ocupa && (d.hora ? relogio(e.inicio) === d.hora : relogio(e.inicio) === "00:00" && relogio(e.fim) >= "23:59"))));

/** Chip empilhado dentro da célula do dia: horário em destaque + cliente, na cor do contrato (consultoria azul, assessoria laranja).
 *  Cliente ainda não confirmou → chip vazado e mais claro, como no Google Agenda. Pessoal/Google = cinza "Ocupado". */
export function Chip({ e, onClick, compacto }: { e: Evento; onClick?: () => void; compacto?: boolean }) {
  const ocupado = ehOcupado(e);
  const cor = corDe(e);
  const pendente = !ocupado && e.confirmacao === "pendente" && e.status === "marcado" && !!e.cliente_id;
  const recusou = e.confirmacao === "recusado";
  const texto = ocupado ? "Ocupado" : e.cliente_nome && e.tipo === "reuniao_cliente" ? (e.cliente_empresa ?? e.cliente_nome) : e.titulo.replace(/^\[Place2u\]\s*/, "").replace(/^(Reunião interna|Reunião|Gravação|Encontro|Assessoria|Interno|Fechamento|Capacitação|Treinamento) [—·] /, "");
  return (
    <button type="button" onClick={(ev) => { ev.stopPropagation(); onClick?.(); }} disabled={!onClick}
      title={`${hora(e.inicio)}–${hora(e.fim)} · ${e.titulo}${pendente ? " · aguardando confirmação do cliente" : recusou ? " · cliente recusou" : ""}`}
      className={cn("flex h-[18px] w-full items-center gap-1 overflow-hidden rounded-md border px-1 text-left text-[10px] font-semibold leading-none",
        ocupado ? "border-line bg-surface text-ink-muted" : pendente ? "border-dashed bg-surface opacity-70" : "text-white",
        e.status === "realizado" && "opacity-60", (e.status === "faltou" || recusou) && "line-through opacity-60", onClick && "hover:brightness-95")}
      style={ocupado ? undefined : pendente ? { borderColor: cor, color: cor } : { background: cor, borderColor: cor }}>
      <span className="shrink-0 tabular-nums">{hora(e.inicio)}{!compacto && `–${hora(e.fim)}`}</span>
      {!compacto && <span className="truncate font-medium">{texto}</span>}
    </button>
  );
}

/** Painel lateral com os detalhes do evento. Gravação e plano de ação entram no passo 7. */
export function DetalheEvento({ e, onClose }: { e: Evento | null; onClose: () => void }) {
  const qc = useQueryClient();
  const me = useMe();
  const [mover, setMover] = useState<{ dia: string; hora: string; motivo: string } | null>(null);
  const [sair, setSair] = useState<{ engano: boolean; motivo: string } | null>(null);
  useEffect(() => { setMover(null); setSair(null); }, [e?.id]);
  const invalidar = () => { qc.invalidateQueries({ queryKey: ["agenda"] }); };
  const patch = useMutation({
    mutationFn: (b: Record<string, unknown>) => api.patch<{ aviso?: string | null }>(`/api/eventos/${e!.id}`, b),
    onSuccess: (r) => { if (r.aviso) toast.warning(r.aviso, { duration: 12_000 }); else toast.success("Atualizado."); invalidar(); onClose(); },
    // conflito: quem cuida da agenda de todos pode mover assim mesmo (dois compromissos da mesma pessoa no sistema continuam barrados no banco)
    onError: (x, b) => { const m = (x as Error).message; if (x instanceof ApiError && x.status === 409 && b.inicio && !b.forcar && agendaDeTodos(me.data) && confirm(`${m}\n\nMover mesmo assim?`)) patch.mutate({ ...b, forcar: true }); else toast.error(m); },
  });
  const cancelar = useMutation({
    mutationFn: (s: { engano: boolean; motivo: string }) => api.del(`/api/eventos/${e!.id}?${new URLSearchParams({ engano: s.engano ? "1" : "0", ...(s.motivo.trim() ? { motivo: s.motivo.trim() } : {}) })}`),
    onSuccess: (_r, s) => { toast.success(s.engano ? "Excluído da agenda. Continua no histórico." : "Compromisso cancelado. Continua no histórico."); invalidar(); onClose(); }, onError: (x) => toast.error((x as Error).message),
  });
  const podeEditar = !!e && !ehOcupado(e) && e.origem !== "google_sync" && e.origem !== "google_busy" && e.status === "marcado" &&
    (agendaDeTodos(me.data) || me.data?.especialistaId === e.especialista_id || (!!e.criado_por && e.criado_por === me.data?.id) || (me.data?.cargo === "Atendimento" && e.tipo === "encontro_consultoria")
      || (!!me.data?.especialistaId && (e.participantes ?? []).includes(me.data.especialistaId)) || (me.data?.papel === "marketing" && (e.tipo === "gravacao" || e.tipo === "interno")));
  const t = e ? TIPO[e.tipo] ?? TIPO.interno : null;
  const venda = !!e && !ehOcupado(e) && e.origem !== "google_busy" && COM_FICHA.has(e.tipo) && e.status !== "cancelado" && me.data?.papel !== "marketing";
  return (
    <Dialog open={!!e} onOpenChange={(v) => !v && onClose()} side size={venda ? "lg" : "sm"} title={e ? (ehOcupado(e) ? "Ocupado" : e.titulo.replace(/^\[Place2u\]\s*/, "")) : ""}
      description={e ? `${fullDate(diaDe(e.inicio))} · ${hora(e.inicio)}–${hora(e.fim)}` : undefined}
      footer={podeEditar ? (
        <>
          <Button variant="ghost" className="text-coral-600" onClick={() => setSair(sair ? null : { engano: true, motivo: "" })}>Excluir ou cancelar</Button>
          <Button variant="outline" onClick={() => patch.mutate({ status: "faltou" })}>Faltou</Button>
          <Button onClick={() => patch.mutate({ status: "realizado" })} loading={patch.isPending}>Realizado</Button>
        </>
      ) : undefined}>
      {e && (
        <div className="space-y-4 text-sm">
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-full px-2.5 py-0.5 text-xs font-semibold text-white" style={{ background: t!.cor }}>{ehOcupado(e) ? "Agenda pessoal (Google)" : t!.label}</span>
            <Badge>{STATUS_TXT[e.status]}</Badge>
            {!ehOcupado(e) && e.cliente_id && e.status === "marcado" && <Badge tone={e.confirmacao === "confirmado" ? "bg-emerald-950/50 text-emerald-300 ring-emerald-900" : e.confirmacao === "recusado" ? "bg-coral-950 text-coral-700 ring-coral-900" : "bg-amber-950/50 text-amber-300 ring-amber-900"}>{e.confirmacao === "confirmado" ? "cliente confirmou" : e.confirmacao === "recusado" ? "cliente recusou" : "aguardando confirmação"}</Badge>}
            {(e.origem === "google_sync" || e.origem === "google_busy") && !ehOcupado(e) && <Badge>criado no Google</Badge>}
          </div>
          {ehOcupado(e) && <p className="text-ink-muted">Compromisso da agenda pessoal do especialista no Google Calendar. Só o horário entra aqui; o título fica lá.</p>}
          {(e.tipo === "escalacao" || e.tipo === "treinamento") && <p className="text-ink-muted">{e.tipo === "escalacao" ? "Escalação: o consultor leva um problema do cliente para o especialista." : "Treinamento do especialista para consultores."}</p>}
          {e.tipo === "fechamento" && <p className="text-ink-muted">Fechamento com lead: o coach acompanha a conversa na sala e, ao encerrar, o resultado vai para o negócio no CRM.{e.crm?.link ? <> <a href={e.crm.link} target="_blank" rel="noreferrer" className="font-semibold text-brand-700 underline">Abrir no CRM</a></> : " Sem negócio do CRM ligado ainda: cole o link ao encerrar."}{e.crm?.fechamento ? ` · Encerrada: ${e.crm.fechamento.resultado}` : ""}</p>}
          {!ehOcupado(e) && e.contato && (e.contato.nome || e.contato.email || e.contato.empresa) && (
            <div className="rounded-2xl bg-canvas p-3" data-contato>
              <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">{e.contato.cliente ? "Cliente" : "Lead"}</p>
              <p className="font-semibold">{[e.contato.empresa, e.contato.nome].filter(Boolean).join(" · ") || e.contato.email}</p>
              <p className="text-xs text-ink-muted">{[e.contato.email, e.contato.telefone, e.contato.origem ? `origem: ${e.contato.origem}` : null].filter(Boolean).join(" · ")}</p>
              {e.contato.site && <a href={/^https?:/.test(e.contato.site) ? e.contato.site : `https://${e.contato.site}`} target="_blank" rel="noreferrer" className="text-xs text-brand-700 underline">{e.contato.site}</a>}
            </div>
          )}
          {!ehOcupado(e) && e.descricao && <div data-descricao><p className="mb-1 text-xs font-semibold uppercase tracking-wide text-ink-muted">Descrição</p><p className="whitespace-pre-wrap rounded-2xl bg-canvas p-3 text-sm">{e.descricao}</p></div>}
          {e.cliente_nome && <p><span className="text-ink-muted">Cliente: </span><b>{e.cliente_empresa ?? e.cliente_nome}</b>{e.cliente_empresa ? ` · ${e.cliente_nome}` : ""}</p>}
          {!ehOcupado(e) && e.sala && e.status === "marcado" && (
            <div className="flex flex-wrap items-center gap-2">
              <a href={`/sala/${e.sala}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 rounded-full bg-ink px-4 py-2 font-semibold text-canvas"><Video className="h-4 w-4" />Entrar na sala PlaceMeet</a>
              <button type="button" className="text-xs underline" onClick={() => navigator.clipboard.writeText(`${location.origin}/sala/${e.sala}`).then(() => toast.success("Link da sala copiado."))}>copiar link</button>
            </div>
          )}
          {venda && <PainelVendaEvento eventoId={e.id} />}
          {!ehOcupado(e) && e.cliente_id && ["reuniao_cliente", "encontro_consultoria", "assessoria"].includes(e.tipo) && me.data?.papel !== "marketing" && (
            <details open={e.status === "marcado"} className="rounded-2xl border border-line p-3"><summary className="cursor-pointer text-sm font-semibold">📋 Guia da reunião</summary><div className="mt-3"><GuiaReuniao eventoId={e.id} compacto podeEditar={!!(me.data?.isAdmin || me.data?.especialistaId === e.especialista_id)} /></div></details>
          )}
          {!ehOcupado(e) && (e.tipo === "reuniao_cliente" || (e.tipo === "fechamento" && !e.crm?.fechamento)) && e.status !== "cancelado" && (e.status === "marcado" || e.tipo === "fechamento") && me.data?.papel !== "marketing" && <Link to={`/copiloto/${e.id}`} className="inline-flex items-center gap-2 rounded-full border border-brand-200 bg-brand-50 px-4 py-2 font-semibold text-brand-800"><Sparkles className="h-4 w-4" />{e.tipo === "fechamento" ? "Coach de fechamento" : "Copiloto ao vivo"}</Link>}
          {e.meet_link ? <a href={e.meet_link} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 rounded-full bg-brand-700 px-4 py-2 font-semibold text-white"><Video className="h-4 w-4" />Abrir Google Meet</a>
            : !ehOcupado(e) && e.origem !== "google_busy" && !e.sala && <p className="rounded-xl bg-amber-950/50 px-3 py-2 text-xs text-amber-300">Sem link do Meet: o Google Calendar ainda não está configurado (GOOGLE_SA_JSON).</p>}
          {podeEditar && e.cliente_id && COM_CLIENTE.includes(e.tipo) && e.status === "marcado" && e.inicio > new Date().toISOString() && me.data?.papel !== "marketing" && <EnviarParaCliente pequeno tipo="reuniao" refId={e.id} />}
          {podeEditar && e.cliente_id && e.confirmacao !== "confirmado" && <Button size="sm" variant="outline" loading={patch.isPending} onClick={() => patch.mutate({ confirmacao: "confirmado" })}>Marcar como confirmada pelo cliente</Button>}
          {podeEditar && (
            <div className="rounded-2xl border border-line p-3">
              {!mover ? <button type="button" className="text-sm font-semibold text-brand-700 hover:underline" onClick={() => setMover({ dia: diaDe(e.inicio), hora: hora(e.inicio), motivo: "Data marcada errada" })}>Corrigir data ou remarcar</button> : (
                <div className="space-y-2">
                  <div className="flex flex-wrap items-end gap-2">
                    <Field label="Dia"><Input type="date" value={mover.dia} onChange={(x) => setMover({ ...mover, dia: x.target.value })} className="h-10" /></Field>
                    <Field label="Hora"><Input type="time" step={1800} value={mover.hora} onChange={(x) => setMover({ ...mover, hora: x.target.value })} className="h-10" /></Field>
                  </div>
                  <Field label="Por que mudou (fica no histórico)">
                    <Select value={MOTIVOS_MOVER.includes(mover.motivo) ? mover.motivo : "outro"} onChange={(x) => setMover({ ...mover, motivo: x.target.value === "outro" ? "" : x.target.value })}>
                      {MOTIVOS_MOVER.map((m) => <option key={m} value={m}>{m}</option>)}<option value="outro">Outro motivo…</option>
                    </Select>
                  </Field>
                  {!MOTIVOS_MOVER.includes(mover.motivo) && <Input placeholder="Escreva o motivo" value={mover.motivo} maxLength={300} onChange={(x) => setMover({ ...mover, motivo: x.target.value })} />}
                  <div className="flex gap-2">
                    <Button size="sm" loading={patch.isPending} onClick={() => patch.mutate({ inicio: isoSP(mover.dia, mover.hora), ...(mover.motivo.trim() ? { motivo: mover.motivo.trim() } : {}) })}>Salvar nova data</Button>
                    <Button size="sm" variant="ghost" onClick={() => setMover(null)}>Voltar</Button>
                  </div>
                </div>
              )}
            </div>
          )}
          {podeEditar && sair && (
            <div className="space-y-2 rounded-2xl border border-coral-900 p-3" data-sair>
              <p className="font-semibold">Tirar da agenda</p>
              <label className="flex items-start gap-2"><input type="radio" checked={sair.engano} onChange={() => setSair({ ...sair, engano: true })} className="mt-1" /><span><b>Excluir: foi marcada por engano</b><br /><span className="text-ink-muted">Data, pessoa ou cliente errado. Para só trocar a data, use "Corrigir data" acima.</span></span></label>
              <label className="flex items-start gap-2"><input type="radio" checked={!sair.engano} onChange={() => setSair({ ...sair, engano: false })} className="mt-1" /><span><b>Cancelar: a reunião não vai acontecer</b><br /><span className="text-ink-muted">O cliente ou a equipe desmarcou.</span></span></label>
              <Input placeholder={sair.engano ? "O que estava errado (opcional)" : "Motivo do cancelamento"} value={sair.motivo} maxLength={300} onChange={(x) => setSair({ ...sair, motivo: x.target.value })} />
              <p className="text-xs text-ink-muted">Some da agenda e o convite do Google é cancelado. Nada é apagado: quem fez, quando e por quê ficam no histórico.</p>
              <div className="flex gap-2">
                <Button size="sm" className="bg-coral-600 text-white" loading={cancelar.isPending} disabled={!sair.engano && !sair.motivo.trim()} onClick={() => cancelar.mutate(sair)}>{sair.engano ? "Excluir da agenda" : "Cancelar reunião"}</Button>
                <Button size="sm" variant="ghost" onClick={() => setSair(null)}>Voltar</Button>
              </div>
            </div>
          )}
          {!ehOcupado(e) && e.origem !== "google_busy" && <BotaoHistorico url={`/api/eventos/${e.id}/historico`} className="-ml-2" />}
          {!ehOcupado(e) && ["reuniao_cliente", "encontro_consultoria", "assessoria"].includes(e.tipo) && e.status !== "cancelado" && me.data?.papel !== "marketing" && (e.status !== "marcado" || e.fim < new Date().toISOString()) &&
            <PosReuniao key={e.id} eventoId={e.id} titulo={e.titulo} podeEditar={!!(agendaDeTodos(me.data) || me.data?.especialistaId === e.especialista_id)} />}
        </div>
      )}
    </Dialog>
  );
}

export interface MarcarInicial { especialista_id?: string; dia?: string; tipo?: TipoEvento }

/** Diálogo "Marcar": tipo, especialista, dia, duração → hora livre (motor de slots) OU hora digitada (manual) → cria o evento.
 *  Manual: qualquer horário; o servidor ainda recusa conflito, e o gestor (agenda de todos) pode marcar mesmo assim.
 *  Objetivo da reunião vai junto: o termômetro ao vivo já entra sabendo o que medir. */
const OBJETIVOS_REUNIAO = [
  { k: "", t: "Automático (pelo tipo e contrato)" }, { k: "sucesso", t: "Sucesso do Cliente — Apoio + Acolhimento + Entendimento + Solução" },
  { k: "consultoria", t: "Consultoria — Resultado + Progresso + Aprendizagem" }, { k: "assessoria", t: "Assessoria — Resultado + Execução" },
  { k: "venda", t: "Venda — Fechamento de portas + Persuasão + Gatilhos + Percepção" },
] as const;
const SEM_OBJETIVO: TipoEvento[] = ["gravacao", "interno", "pessoal", "treinamento"];
/** reunião com o cliente do contrato: escolhe o contrato, conta na cota e o cliente recebe o convite */
const COM_CLIENTE: TipoEvento[] = ["reuniao_cliente", "encontro_consultoria", "assessoria"];
export function MarcarDialog({ aberto, inicial, especialistas, onClose }: { aberto: boolean; inicial: MarcarInicial; especialistas: Pick<Especialista, "id" | "nome" | "funcao">[]; onClose: () => void }) {
  const me = useMe();
  const qc = useQueryClient();
  const marketing = me.data?.papel === "marketing";
  const [f, setF] = useState<{ especialista_id: string; dia: string; tipo: TipoEvento; duracao: number; titulo: string; hora: string | null; contrato_id: string; participantes: string[]; crm_link?: string; crm_email?: string; objetivo: string; cliente_id?: string; contato?: Contato; descricao?: string }>({ especialista_id: "", dia: "", tipo: "reuniao_cliente", duracao: 60, titulo: "", hora: null, contrato_id: "", participantes: [], objetivo: "" });
  const [modo, setModo] = useState<"livres" | "manual">("livres");
  const [horaManual, setHoraManual] = useState("");
  const [forcar, setForcar] = useState(false);
  const gestor = agendaDeTodos(me.data);
  const dono = especialistas.find((x) => x.id === f.especialista_id);
  const ehEsp = dono?.funcao === "especialista";
  const consultores = especialistas.filter((x) => x.funcao !== "especialista");
  const contratos = useQuery({ queryKey: ["contratos"], queryFn: () => api.get<{ items: { id: string; especialista_id: string; tipo?: string; cliente_empresa: string | null; cliente_nome: string; duracao_min: number; status: string; reunioes_mes: number; reunioes_por_mes: number }[] }>("/api/contratos"), enabled: aberto && !marketing });
  const donoContratos = f.tipo === "escalacao" ? f.participantes[0] : f.especialista_id;
  const contratosDoEsp = (contratos.data?.items ?? []).filter((k) => k.status === "ativo" && k.especialista_id === donoContratos
    && (f.tipo === "encontro_consultoria" ? k.tipo !== "assessoria" : f.tipo === "assessoria" ? k.tipo !== "consultoria" : true));
  useEffect(() => {
    if (aberto) {
      const eid = inicial.especialista_id ?? me.data?.especialistaId ?? especialistas[0]?.id ?? "";
      const esp = especialistas.find((x) => x.id === eid)?.funcao === "especialista";
      setF({ especialista_id: eid, dia: inicial.dia ?? new Date().toISOString().slice(0, 10), tipo: marketing ? "gravacao" : inicial.tipo ?? (esp ? "escalacao" : "reuniao_cliente"), duracao: esp ? 30 : 60, titulo: "", hora: null, contrato_id: "", participantes: [], objetivo: "" });
      setModo("livres"); setHoraManual(""); setForcar(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aberto]);
  const slots = useQuery({
    queryKey: ["slots", f.especialista_id, f.tipo, f.duracao, f.dia], enabled: aberto && !!f.especialista_id && !!f.dia,
    queryFn: () => api.get<{ slots: { inicio: string; fim: string }[] }>(`/api/slots?especialista=${f.especialista_id}&tipo=${f.tipo}&duracao=${f.duracao}&de=${f.dia}&ate=${f.dia}`),
  });
  const inicioEscolhido = modo === "manual" ? (f.dia && /^\d{2}:\d{2}$/.test(horaManual) ? isoSP(f.dia, horaManual) : null) : f.hora;
  const criar = useMutation({
    mutationFn: () => api.post<{ id: string; aviso: string | null }>("/api/eventos", { especialista_id: f.especialista_id, tipo: f.tipo, inicio: inicioEscolhido, objetivo: f.objetivo || null, forcar: modo === "manual" && gestor && forcar ? true : undefined, duracao_min: f.duracao, titulo: f.titulo || undefined, contrato_id: (COM_CLIENTE.includes(f.tipo) || f.tipo === "escalacao") && f.contrato_id ? f.contrato_id : undefined, participantes: f.participantes, ...(f.tipo === "fechamento" ? { crm_link: f.crm_link?.trim() || undefined, crm_email: f.crm_email?.trim() || undefined } : {}),
      ...(f.tipo === "comercial" || f.tipo === "growth" ? { cliente_id: f.cliente_id || undefined, contato: f.cliente_id ? undefined : f.contato, descricao: f.descricao?.trim() || undefined } : {}) }),
    onSuccess: (r) => { if (r.aviso) toast.warning(r.aviso, { duration: 12_000 }); else toast.success("Marcado."); qc.invalidateQueries({ queryKey: ["agenda"] }); qc.invalidateQueries({ queryKey: ["slots"] }); onClose(); },
    onError: (e) => toast.error((e as Error).message),
  });
  const set = (p: Partial<typeof f>) => setF({ ...f, ...p, hora: null });
  return (
    <Dialog open={aberto} onOpenChange={(v) => !v && onClose()} size="md" title="Marcar compromisso"
      footer={<><Button variant="ghost" onClick={onClose}>Cancelar</Button><Button loading={criar.isPending} disabled={!inicioEscolhido} onClick={() => criar.mutate()}>Marcar{inicioEscolhido ? ` · ${hora(inicioEscolhido)}` : ""}</Button></>}>
      <div className="space-y-3">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Tipo"><Select value={f.tipo} onChange={(e) => set({ tipo: e.target.value as TipoEvento })}>{TIPOS.filter((t) => t.value !== "pessoal" && (t.value !== "gravacao" || podeTela(me.data, "/gravar")) && (t.value !== "encontro_consultoria" || gestor) && (t.value !== "fechamento" || (!!me.data && liberado(me.data, "fechamento"))) && (marketing ? ["gravacao", "interno"].includes(t.value) : true) && (ehEsp ? ["escalacao", "treinamento", "gravacao", "interno", "comercial", "growth"].includes(t.value) : !["escalacao", "treinamento"].includes(t.value))).map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}</Select></Field>
          <Field label="Na agenda de"><Select value={f.especialista_id} disabled={me.data?.papel === "especialista" && !inicial.especialista_id} onChange={(e) => { const esp = especialistas.find((x) => x.id === e.target.value)?.funcao === "especialista"; set({ especialista_id: e.target.value, participantes: [], contrato_id: "", tipo: marketing ? "gravacao" : esp ? "escalacao" : "reuniao_cliente", duracao: esp ? 30 : 60 }); }}>{especialistas.map((x) => <option key={x.id} value={x.id}>{x.nome} · {x.funcao === "especialista" ? "especialista" : "consultor"}</option>)}</Select></Field>
          <Field label="Dia"><Input type="date" value={f.dia} onChange={(e) => set({ dia: e.target.value })} /></Field>
          <Field label="Duração"><Select value={f.duracao} onChange={(e) => set({ duracao: Number(e.target.value) })}>{[30, 45, 60, 90, 120, 180, 240, 360, 480].map((d) => <option key={d} value={d}>{d < 60 ? `${d} min` : d === 480 ? "8 h (dia todo)" : `${d / 60} h`}</option>)}</Select></Field>
        </div>
        {(f.tipo === "escalacao" || f.tipo === "treinamento") && (
          <BuscarPessoas label={f.tipo === "escalacao" ? "Consultor que pediu" : "Consultores no treinamento"} pessoas={consultores} valor={f.participantes} umaSo={f.tipo === "escalacao"} onChange={(participantes) => setF({ ...f, participantes })} />
        )}
        {(COM_CLIENTE.includes(f.tipo) || f.tipo === "escalacao") && !marketing && (
          <Field label={f.tipo === "escalacao" ? "Contrato (cliente com problema)" : "Cliente (contrato)"} hint={contratosDoEsp.length ? undefined : "Sem contrato ativo."}>
            <Select value={f.contrato_id} onChange={(e) => { const k = contratosDoEsp.find((x) => x.id === e.target.value); setF({ ...f, contrato_id: e.target.value, duracao: k?.duracao_min ?? f.duracao, hora: null }); }}>
              <option value="">Sem cliente</option>
              {contratosDoEsp.map((k) => <option key={k.id} value={k.id}>{k.cliente_empresa || k.cliente_nome} · {k.reunioes_mes}/{k.reunioes_por_mes} no mês</option>)}
            </Select>
          </Field>
        )}
        {(f.tipo === "comercial" || f.tipo === "growth") && (
          <ContatoReuniao clienteId={f.cliente_id ?? ""} contato={f.contato ?? {}} descricao={f.descricao ?? ""}
            onCliente={(id) => setF({ ...f, cliente_id: id })} onContato={(c) => setF({ ...f, contato: c })} onDescricao={(d) => setF({ ...f, descricao: d })} />
        )}
        {f.tipo === "fechamento" && (
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Negócio no CRM" hint="Cole o link do negócio (…/deal/…) ou do lead (…/lead/…). Pode ficar para o encerramento."><Input value={f.crm_link ?? ""} placeholder="https://crm.place2u.com.br/deal/…" onChange={(e) => setF({ ...f, crm_link: e.target.value })} /></Field>
            <Field label="E-mail do lead" hint="Recebe o convite com o link da sala."><Input type="email" value={f.crm_email ?? ""} onChange={(e) => setF({ ...f, crm_email: e.target.value })} /></Field>
          </div>
        )}
        {!SEM_OBJETIVO.includes(f.tipo) && (
          <Field label="Objetivo da reunião">
            <Select value={f.objetivo} onChange={(e) => setF({ ...f, objetivo: e.target.value })}>{OBJETIVOS_REUNIAO.map((o) => <option key={o.k} value={o.k}>{o.t}</option>)}</Select>
          </Field>
        )}
        <Field label="Título (opcional)">
          <Input value={f.titulo} onChange={(e) => setF({ ...f, titulo: e.target.value })} /></Field>
        <div>
          <div className="mb-1.5 flex items-center gap-1.5" role="tablist">
            <span className="label mb-0 mr-1">Horário</span>
            <button type="button" role="tab" aria-selected={modo === "livres"} onClick={() => setModo("livres")} className={cn("chip h-8 px-3 text-xs", modo === "livres" && "chip-on")}>Horários livres</button>
            <button type="button" role="tab" aria-selected={modo === "manual"} onClick={() => setModo("manual")} className={cn("chip h-8 px-3 text-xs", modo === "manual" && "chip-on")}>Digitar a hora</button>
          </div>
          {modo === "livres" ? (slots.isLoading ? <Spinner /> : !slots.data?.slots.length ? (
            <p className="rounded-xl bg-canvas px-3 py-2 text-sm text-ink-muted">Nenhum horário livre neste dia. <button type="button" className="font-semibold text-brand-700 underline" onClick={() => setModo("manual")}>Digitar a hora</button></p>
          ) : (
            <div className="flex flex-wrap gap-1.5">
              {slots.data.slots.map((s) => <button key={s.inicio} type="button" onClick={() => setF({ ...f, hora: s.inicio })} className={cn("chip h-9 px-3 text-sm", f.hora === s.inicio && "chip-on")}>{hora(s.inicio)}</button>)}
            </div>
          )) : (
            <div className="space-y-2 rounded-xl bg-canvas p-3">
              <div className="flex flex-wrap items-end gap-3">
                <Field label="Hora de início"><Input type="time" step={300} value={horaManual} onChange={(e) => setHoraManual(e.target.value)} className="w-32" /></Field>
                {inicioEscolhido && <p className="pb-2 text-sm text-ink-muted">{fullDate(f.dia)} · {hora(inicioEscolhido)}–{hora(new Date(new Date(inicioEscolhido).getTime() + f.duracao * 60_000).toISOString())}</p>}
              </div>
              {gestor && <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={forcar} onChange={(e) => setForcar(e.target.checked)} />Marcar mesmo se o Google mostrar ocupado</label>}
            </div>
          )}
        </div>
      </div>
    </Dialog>
  );
}
