/**
 * O painel do Sucesso do cliente: quem está na entrada, quem parou e o que falta fazer por dentro. O sistema explica e ensina;
 * o CS só entra quando o cliente trava ou quando a parte interna depende de gente.
 */
import { useState } from "react";
import { Link } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Copy, MessageCircle } from "lucide-react";
import { dna as DNA, onboarding as O } from "@place2u/domain";
import { api } from "@/lib/api";
import { useMe } from "@/lib/session";
import { useConsultoria } from "@/lib/consultoria";
import { diaDe, hora } from "@/lib/agenda";
import { dateTime, dayMonth, plural, whatsappLink } from "@/lib/format";
import { Button, Dialog, Field, Select, Textarea } from "@/components/ui";
import { EscolherHorario } from "@/components/EscolherHorario";
import { ImplantacaoContrato } from "@/components/ImplantacaoContrato";
import { Tabela } from "@/components/Tabela";
import { cn } from "@/lib/cn";

export interface LinhaCS {
  cliente_id: string; nome: string; contato: string; telefone: string | null; token: string; contrato_id: string | null; tipo: string | null; consultor: string | null; situacao: O.SituacaoCS; refazendo: boolean;
  feitos: number; total: number; passo: string | null; desde: string; mexeu_em: string | null; concluido_em: string | null; proximo: string | null; novo: boolean; objetivo: string | null; cenario: { nome: string; acao: string } | null;
  contatos: { motivo: O.Dificuldade; nota: string | null; por: string; em: string }[];
  /** o que ainda segura a agenda, e quantos itens o cliente enviou e esperam a equipe */
  falta: string[]; conferir: number;
  /** o que fazer agora, conforme a causa; null = está andando */
  decisao: DNA.Decisao | null;
}
const CHAVE = ["onboarding-clientes"];
/** quem precisa de alguém primeiro */
const ORDEM: O.SituacaoCS[] = ["parado", "nao_comecou", "sem_contrato", "liberar", "agendar", "andando", "marcado", "pronto"];
const precisa = (s: O.SituacaoCS) => ORDEM.indexOf(s) < 5;
const dias = (iso: string) => Math.floor((Date.now() - Date.parse(iso)) / 86_400_000);
const haQuanto = (iso: string) => { const d = dias(iso); return d <= 0 ? "hoje" : d === 1 ? "ontem" : `há ${d} dias`; };
/** pedido de ajuda que ninguém respondeu ainda: o contato mais recente é do cliente */
const esperando = (l: LinhaCS) => l.contatos[0]?.motivo === "pediu_ajuda" && !l.concluido_em;
const FILTROS = { agora: "Entrando agora", chamar: "Para chamar", liberar: "Para liberar", agendar: "Para agendar", todos: "Todos" } as const;
type Filtro = keyof typeof FILTROS;
const passa: Record<Filtro, (l: LinhaCS) => boolean> = { agora: (l) => l.novo, chamar: (l) => l.novo && (esperando(l) || l.situacao === "parado" || l.situacao === "nao_comecou"), liberar: (l) => l.situacao === "liberar" || (l.novo && l.conferir > 0), agendar: (l) => l.situacao === "agendar" || l.situacao === "sem_contrato", todos: () => true };

export function PainelCS() {
  const q = useQuery({ queryKey: CHAVE, queryFn: () => api.get<{ items: LinhaCS[] }>("/api/onboarding/clientes") });
  const [filtro, setFiltro] = useState<Filtro>("agora"), [aberto, setAberto] = useState<{ id: string; tela: "ficha" | "chamar" | "agendar" } | null>(null);
  const todos = q.data?.items, linha = todos?.find((l) => l.cliente_id === aberto?.id) ?? null;
  return (
    <>
      <Tabela nome="Clientes no onboarding" erro={q.error} tentar={() => q.refetch()} chave={(l) => l.cliente_id} texto={(l) => `${l.nome} ${l.contato} ${l.consultor ?? ""} ${O.SITUACAO_CS[l.situacao]}`} placeholder="Buscar cliente ou consultor" aoAbrir={(l) => setAberto({ id: l.cliente_id, tela: "ficha" })}
        itens={todos?.filter(passa[filtro]).sort((a, b) => Number(esperando(b)) - Number(esperando(a)) || ORDEM.indexOf(a.situacao) - ORDEM.indexOf(b.situacao))}
        vazio={filtro === "agora" ? "Ninguém entrando agora. Cliente novo aparece aqui quando a venda é ganha ou o contrato é criado." : "Ninguém aqui agora."}
        filtros={<div className="flex flex-wrap gap-1.5" role="group" aria-label="Mostrar">{(Object.keys(FILTROS) as Filtro[]).map((f) => <button key={f} type="button" aria-pressed={filtro === f} onClick={() => setFiltro(f)} className={cn("chip min-h-10", filtro === f && "chip-on")}>{FILTROS[f]}{todos && f !== "todos" && <span className="tabular-nums opacity-70">{todos.filter(passa[f]).length}</span>}</button>)}</div>}
        colunas={[
          { t: "Cliente", v: (l) => l.nome, ord: (l) => l.nome },
          { t: "Situação", ord: (l) => ORDEM.indexOf(l.situacao), v: (l) => <span className={cn((precisa(l.situacao) || esperando(l)) && "font-semibold")}>{esperando(l) ? "Pediu ajuda" : O.SITUACAO_CS[l.situacao]}{l.conferir > 0 && <span className="block text-xs font-semibold">{plural(l.conferir, "item para conferir", "itens para conferir")}</span>}{l.situacao === "marcado" && l.proximo && <span className="block text-xs font-normal text-ink-muted">{dayMonth(diaDe(l.proximo))} às {hora(l.proximo)}</span>}</span> },
          { t: "Onde está", a: "md", ord: (l) => l.feitos / Math.max(1, l.total), v: (l) => l.situacao === "liberar" ? <span className="block max-w-64 text-ink-muted">Falta: {l.falta.join(", ")}</span> : l.concluido_em || !l.passo ? <span className="text-ink-muted">{l.concluido_em ? `Concluiu ${haQuanto(l.concluido_em)}` : "Completo"}</span> : <span className="block max-w-64"><span className="block truncate" title={l.passo}>{l.passo}</span><span className="text-xs text-ink-muted">{l.feitos} de {l.total} passos{l.mexeu_em && l.feitos > 0 ? `, mexeu ${haQuanto(l.mexeu_em)}` : ""}</span></span> },
          { t: "Entrou", a: "lg", ord: (l) => l.desde, v: (l) => haQuanto(l.desde) },
          { t: "Consultor", a: "lg", ord: (l) => l.consultor, v: (l) => l.consultor ?? <span className="text-ink-muted">a definir</span> },
        ]}
        acoes={(l) => l.situacao === "liberar" || (l.novo && l.conferir > 0) ? <Button size="sm" onClick={() => setAberto({ id: l.cliente_id, tela: "ficha" })}>Conferir</Button> : l.situacao === "agendar" ? <Button size="sm" onClick={() => setAberto({ id: l.cliente_id, tela: "agendar" })}>Agendar</Button>
          : ["parado", "nao_comecou", "andando"].includes(l.situacao) ? <Button size="sm" variant={precisa(l.situacao) || esperando(l) ? "primary" : "secondary"} onClick={() => setAberto({ id: l.cliente_id, tela: "chamar" })}>Chamar</Button> : null} />
      {linha && aberto!.tela === "ficha" && <Ficha l={linha} onClose={() => setAberto(null)} ir={(tela) => setAberto({ id: linha.cliente_id, tela })} />}
      {linha && aberto!.tela === "chamar" && <Chamar l={linha} onClose={() => setAberto(null)} />}
      {linha && aberto!.tela === "agendar" && <Agendar l={linha} onClose={() => setAberto(null)} />}
    </>
  );
}

const Bloco = ({ t, children }: { t: string; children: React.ReactNode }) => <section><h3 className="font-semibold">{t}</h3><div className="mt-1.5 text-sm leading-relaxed">{children}</div></section>;
function Ficha({ l, onClose, ir }: { l: LinhaCS; onClose: () => void; ir: (t: "chamar" | "agendar") => void }) {
  const me = useMe().data, naEntrada = ["parado", "nao_comecou", "andando"].includes(l.situacao);
  return (
    <Dialog open onOpenChange={(v) => !v && onClose()} side size="lg" title={l.nome} description={`${O.SITUACAO_CS[l.situacao]}. Entrou ${haQuanto(l.desde)}.`}
      footer={<><Link to={`/clientes/${l.cliente_id}`} className="mr-auto inline-flex min-h-11 items-center text-sm font-semibold underline underline-offset-4">Abrir a ficha</Link>{naEntrada && <Button onClick={() => ir("chamar")}>Chamar o cliente</Button>}{l.situacao === "agendar" && <Button onClick={() => ir("agendar")}>Agendar com {l.consultor?.split(" ")[0]}</Button>}</>}>
      <div className="space-y-7" data-ficha-cs>
        {l.decisao && <OQueFazer key={l.decisao.causa} l={l} d={l.decisao} />}
        <Bloco t="Onboarding">
          <div className="h-2 overflow-hidden rounded-full bg-ink/10" role="progressbar" aria-label="Passos concluídos" aria-valuemin={0} aria-valuemax={l.total} aria-valuenow={l.concluido_em ? l.total : l.feitos}><div className="h-full rounded-full bg-emerald-600" style={{ width: `${l.concluido_em ? 100 : (100 * l.feitos) / Math.max(1, l.total)}%` }} /></div>
          <p className="mt-2">{l.concluido_em ? `Concluiu em ${dateTime(l.concluido_em)}.` : l.passo ? <>Está em <b>{l.passo}</b>, {l.feitos} de {l.total} passos.</> : "Completo."}</p>
          {l.situacao === "sem_contrato" && <p className="mt-1">Falta criar o contrato e escolher o consultor. Venda paga e assinada, com o número de encontros, faz isso sozinha.{me?.isAdmin && <> <Link to="/contratos" className="font-semibold underline underline-offset-4">Ir para Contratos</Link></>}</p>}
          {l.proximo && <p className="mt-1">Encontro marcado para {dateTime(l.proximo)}{l.consultor ? ` com ${l.consultor}` : ""}.</p>}
        </Bloco>
        <Bloco t="Contexto para o consultor">
          {l.objetivo ? <p className="whitespace-pre-line">“{l.objetivo}”</p> : <p className="text-ink-muted">O cliente ainda não disse o que espera alcançar.</p>}
          {l.cenario && <p className="mt-2"><b>{l.cenario.nome}.</b> {l.cenario.acao}</p>}
        </Bloco>
        {l.contrato_id ? <Bloco t="Procedimentos internos"><ImplantacaoContrato contratoId={l.contrato_id} /></Bloco> : null}
        <Bloco t="Contatos">{l.contatos.length ? <ul className="space-y-3">{l.contatos.map((c, i) => <li key={i}><b>{O.DIFICULDADES[c.motivo] ?? c.motivo}</b>{c.nota && <span className="block whitespace-pre-line">{c.nota}</span>}<span className="block text-xs text-ink-muted">{c.por}, {dateTime(c.em)}</span></li>)}</ul> : <p className="text-ink-muted">Ninguém falou com ele sobre o onboarding ainda.</p>}</Bloco>
      </div>
    </Dialog>
  );
}

/** a sugestão para esta parada, com o que a sustenta. Discordar manda a correção para a diretoria: não muda a regra na hora. */
function OQueFazer({ l, d }: { l: LinhaCS; d: DNA.Decisao }) {
  const [outra, setOutra] = useState(false), [faria, setFaria] = useState(""), [motivo, setMotivo] = useState("");
  const m = useMutation({ mutationFn: (certa: boolean) => api.post(`/api/onboarding/cliente/${l.cliente_id}/decisao`, { causa: d.causa, certa, faria, motivo }), onSuccess: (_, certa) => { setOutra(false); toast.success(certa ? "Anotado." : "Enviado para a diretoria aprovar."); }, onError: (e) => toast.error((e as Error).message) });
  return (
    <Bloco t="O que fazer agora">
      <p className="text-base font-semibold">{d.acao}</p>
      <p className="mt-1">{d.diagnostico}. {d.evidencias.join(" ")}</p>
      {d.falta_saber.length > 0 && <p className="mt-1"><b>Falta saber:</b> {d.falta_saber.join(" ")}</p>}
      <p className="mt-2 text-ink-muted">{d.responsavel}, em {plural(d.prazo_dias, "dia", "dias")}. Termina quando: {d.concluido_quando} {DNA.AUTONOMIA[d.nivel]}.{d.segura_lembrete && " O lembrete automático está parado até isso se resolver."}{d.criterio && ` Critério da diretoria: ${d.criterio}.`}</p>
      {m.isSuccess ? null : outra ? <form className="mt-3 space-y-3 rounded-2xl bg-canvas p-4" onSubmit={(e) => { e.preventDefault(); m.mutate(false); }}>
        <Field label="O que você faria"><Textarea rows={2} maxLength={600} value={faria} onChange={(e) => setFaria(e.target.value)} /></Field><Field label="Por quê"><Textarea rows={2} maxLength={600} value={motivo} onChange={(e) => setMotivo(e.target.value)} /></Field>
        <div className="flex justify-end gap-2"><Button size="sm" variant="ghost" onClick={() => setOutra(false)}>Voltar</Button><Button size="sm" type="submit" loading={m.isPending} disabled={faria.trim().length < 10 || motivo.trim().length < 5}>Enviar para aprovação</Button></div></form>
        : <div className="mt-3 flex flex-wrap gap-2"><Button size="sm" variant="outline" loading={m.isPending} onClick={() => m.mutate(true)}>Serviu</Button><Button size="sm" variant="ghost" onClick={() => setOutra(true)}>Eu faria diferente</Button></div>}
    </Bloco>
  );
}

function Chamar({ l, onClose }: { l: LinhaCS; onClose: () => void }) {
  const me = useMe().data, casa = useConsultoria().data, qc = useQueryClient(), link = `${location.origin}/c/${l.token}`;
  const [texto, setTexto] = useState(() => `Oi, ${l.contato.split(" ")[0]}! Aqui é ${me?.nome.split(" ")[0] ?? "a equipe"}, do Sucesso do cliente${casa?.nome ? ` da ${casa.nome}` : ""}. ${l.feitos > 0 && l.passo ? `Vi que o seu onboarding parou em "${l.passo}".` : "Vi que você ainda não começou o seu onboarding."} Teve alguma dificuldade? Se preferir, fazemos juntos por aqui.\n\nÉ só continuar neste link: ${link}`);
  const [motivo, setMotivo] = useState<O.Dificuldade | "">(""), [nota, setNota] = useState("");
  const gravar = useMutation({ mutationFn: () => api.post(`/api/onboarding/cliente/${l.cliente_id}/contato`, { motivo, nota }), onSuccess: () => { toast.success("Contato registrado."); void qc.invalidateQueries({ queryKey: CHAVE }); onClose(); }, onError: (e) => toast.error((e as Error).message) });
  const zap = whatsappLink(l.telefone, texto), motivos = Object.entries(O.DIFICULDADES).filter(([k]) => k !== "pediu_ajuda");
  return (
    <Dialog open onOpenChange={(v) => !v && onClose()} size="lg" title={`Chamar ${l.nome}`} description="Confira a mensagem. Nada é enviado sozinho: quem envia é você." footer={<><Button variant="ghost" onClick={onClose}>Fechar</Button><Button disabled={!motivo || (motivo === "outro" && !nota.trim())} loading={gravar.isPending} onClick={() => gravar.mutate()}>Registrar o contato</Button></>}>
      <div className="space-y-6">
        {esperando(l) && <p className="rounded-2xl bg-canvas p-4 text-sm"><b>Ele pediu ajuda {haQuanto(l.contatos[0]!.em)}.</b> {l.contatos[0]!.nota}</p>}
        <div><Field label="Mensagem"><Textarea rows={6} value={texto} onChange={(e) => setTexto(e.target.value)} /></Field>
          <div className="mt-3 flex flex-wrap gap-2">{zap && <a href={zap} target="_blank" rel="noreferrer" className="inline-flex h-10 items-center gap-2 rounded-full bg-ink px-5 text-sm font-semibold text-canvas"><MessageCircle className="h-4 w-4" aria-hidden />Abrir no WhatsApp</a>}<Button variant="outline" onClick={() => void navigator.clipboard.writeText(texto).then(() => toast.success("Mensagem copiada."))}><Copy className="h-4 w-4" />Copiar</Button>{!zap && <span className="self-center text-sm text-ink-muted">Sem telefone no cadastro.</span>}</div></div>
        <div className="grid gap-3 border-t border-line pt-5"><h3 className="font-semibold">O que ele respondeu?</h3>
          <Field label="O que travou"><Select value={motivo} onChange={(e) => setMotivo(e.target.value as O.Dificuldade)}><option value="">Escolher</option>{motivos.map(([k, t]) => <option key={k} value={k}>{t}</option>)}</Select></Field>
          <Field label={motivo === "outro" ? "O que aconteceu" : "Detalhes (opcional)"}><Textarea rows={2} maxLength={600} value={nota} onChange={(e) => setNota(e.target.value)} /></Field></div>
      </div>
    </Dialog>
  );
}

function Agendar({ l, onClose }: { l: LinhaCS; onClose: () => void }) {
  const qc = useQueryClient(), [hora1, setHora1] = useState<string | null>(null), url = `/api/onboarding/cliente/${l.cliente_id}`;
  const pronto = (aviso: string) => { toast.success(aviso); void qc.invalidateQueries({ queryKey: CHAVE }); void qc.invalidateQueries({ queryKey: ["escolher-horario"] }); onClose(); };
  const erro = (e: unknown) => toast.error((e as Error).message);
  const um = useMutation({ mutationFn: () => api.post(`${url}/agendar`, { inicio: hora1 }), onSuccess: () => pronto("Encontro marcado. O cliente já vê no painel."), onError: erro });
  const todos = useMutation({ mutationFn: () => api.post<{ marcados: number; sem_horario: string[] }>(`${url}/agendar-todos`, {}), onSuccess: (r) => pronto(`${plural(r.marcados, "encontro marcado", "encontros marcados")}${r.sem_horario.length ? `. ${r.sem_horario.length} sem horário livre` : ""}.`), onError: erro });
  return (
    <Dialog open onOpenChange={(v) => !v && onClose()} size="xl" title={`Agendar com ${l.consultor ?? "o consultor"}`} description={`${l.nome} está com a conta pronta. Estes são os horários livres.`}
      footer={<>{l.tipo === "consultoria" && <Button variant="ghost" className="mr-auto" loading={todos.isPending} disabled={um.isPending} onClick={() => { if (confirm(`Marcar todos os encontros do contrato de ${l.nome} nos primeiros horários livres?`)) todos.mutate(); }}>Marcar todos do contrato</Button>}<Button disabled={!hora1 || todos.isPending} loading={um.isPending} onClick={() => um.mutate()}>{hora1 ? `Marcar ${dayMonth(diaDe(hora1))} às ${hora(hora1)}` : "Escolha um horário"}</Button></>}>
      <EscolherHorario base={`${url}/slots`} escolhido={hora1} onEscolher={setHora1} />
    </Dialog>
  );
}
