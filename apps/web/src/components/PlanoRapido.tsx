/**
 * O plano do cliente numa tela só: escreve (ou cola a transcrição), confere as linhas e salva. Depois, cada linha se
 * edita ou se exclui ali mesmo, sem abrir outra janela. Tudo fica no histórico.
 */
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronRight, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { cn } from "@/lib/cn";
import { addDays, dayMonth, todayISO } from "@/lib/format";
import { diaDe } from "@/lib/agenda";
import { Button, Input, Select, Textarea } from "@/components/ui";
import type { Resp, Tarefa } from "@/components/PlanoAcao";

export interface Linha { titulo: string; responsavel: Resp; prazo: string | null; passos: string[] }
const QUEM: [Resp, string][] = [["cliente", "Cliente"], ["especialista", "Consultor"], ["equipe", "Equipe"], ["sistema", "Sistema"]];
const campo = "border-transparent bg-transparent hover:border-line focus:border-brand-300 focus:bg-surface";

/** uma linha do plano: o que fazer, quem faz e até quando */
export function LinhaPlano({ l, onMudar, onTirar, inicio, fim, feita, atrasada, estreita }: { l: { titulo: string; responsavel: Resp; prazo: string | null }; onMudar: (p: Partial<Linha>) => void; onTirar?: () => void; inicio?: React.ReactNode; fim?: React.ReactNode; feita?: boolean; atrasada?: boolean; /** painel lateral: quem e quando descem para a segunda linha, como no celular */ estreita?: boolean }) {
  // o texto só é gravado ao sair do campo
  const [t, setT] = useState<string | null>(null);
  const gravar = () => { const v = t?.trim(); if (v && v.length > 1 && v !== l.titulo) onMudar({ titulo: v }); setT(null); };
  return (
    <li className={cn("flex flex-wrap items-center gap-x-1 gap-y-0.5 py-1.5", !estreita && "sm:flex-nowrap")}>
      {inicio}
      <Textarea aria-label="Tarefa" rows={1} maxLength={160} value={t ?? l.titulo} onChange={(e) => setT(e.target.value.replace(/\n/g, " "))} onBlur={gravar} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); e.currentTarget.blur(); } }}
        className={cn(campo, "min-h-10 min-w-0 flex-1 resize-none px-2 py-2 text-sm font-medium [field-sizing:content] max-sm:basis-[45%]", estreita && "basis-[45%]", feita && "text-ink-muted line-through")} />
      <span className={cn("flex items-center gap-1", estreita ? "order-last w-full" : "max-sm:order-last max-sm:w-full max-sm:pl-9")}>
        <Select aria-label="Quem faz" value={l.responsavel} onChange={(e) => onMudar({ responsavel: e.target.value as Resp })} className={cn(campo, "h-10 w-32 text-sm")}>{QUEM.filter(([v]) => v !== "sistema" || l.responsavel === v).map(([v, n]) => <option key={v} value={v}>{n}</option>)}</Select>
        <Input aria-label="Até quando" type="date" value={l.prazo?.slice(0, 10) ?? ""} onChange={(e) => onMudar({ prazo: e.target.value || null })} className={cn(campo, "h-10 w-[9.5rem] px-2 text-sm", atrasada && "font-semibold text-coral-700")} />
      </span>
      {fim}
      {onTirar && <button type="button" aria-label={`Excluir: ${l.titulo}`} title="Excluir" onClick={onTirar} className="grid h-10 w-10 shrink-0 place-items-center rounded-full text-ink-soft hover:bg-canvas hover:text-coral-600"><Trash2 className="h-4 w-4" /></button>}
    </li>
  );
}

interface ReuniaoPlano { id: string; titulo: string; inicio: string; tem_transcricao: boolean }
/** Escreva ou cole o que ficou combinado → linhas para conferir → no plano. */
export function MontarDoTexto({ contratoId, onFeito }: { contratoId: string; onFeito: () => void }) {
  const qc = useQueryClient();
  const [texto, setTexto] = useState(""), [evento, setEvento] = useState<string | null>(null);
  const [linhas, setLinhas] = useState<(Linha & { k: number })[] | null>(null), [onde, setOnde] = useState(""), [origem, setOrigem] = useState(""), [avisar, setAvisar] = useState(false);
  const reunioes = useQuery({ queryKey: ["plano-reunioes", contratoId], queryFn: () => api.get<{ items: ReuniaoPlano[] }>(`/api/contratos/${contratoId}/plano/reunioes`) });
  const ler = useMutation({
    mutationFn: (b: { texto?: string; evento_id?: string }) => api.post<{ origem: string; onde_paramos: string; itens: Linha[] }>(`/api/contratos/${contratoId}/plano/ler`, b),
    onSuccess: (r) => { if (!r.itens.length) toast.warning("Não achei nenhuma tarefa nesse texto. Escreva uma tarefa por linha."); setOrigem(r.origem); setOnde(r.onde_paramos); setLinhas(r.itens.map((x, k) => ({ ...x, k }))); },
    onError: (e) => toast.error((e as Error).message),
  });
  const limpar = () => { setLinhas(null); setTexto(""); setEvento(null); setOnde(""); };
  const prontas = (linhas ?? []).filter((l) => l.titulo.trim().length > 1);
  const salvar = useMutation({
    mutationFn: () => api.post<{ ids: string[]; avisado: number }>(`/api/contratos/${contratoId}/plano/itens`, { itens: prontas.map(({ k, ...l }) => l), evento_id: evento, onde_paramos: onde.trim() || undefined, avisar }),
    onSuccess: (r) => { toast.success((r.ids.length === 1 ? "1 tarefa entrou no plano." : `${r.ids.length} tarefas entraram no plano.`) + avisoTxt(r.avisado)); setAvisar(false); limpar(); void qc.invalidateQueries({ queryKey: ["plano-reunioes", contratoId] }); void qc.invalidateQueries({ queryKey: ["hoje", "pendencias"] }); onFeito(); },
    onError: (e) => toast.error((e as Error).message),
  });
  const mudar = (k: number, p: Partial<Linha>) => setLinhas((xs) => xs!.map((x) => (x.k === k ? { ...x, ...p } : x)));
  const dia = (r: ReuniaoPlano) => dayMonth(diaDe(r.inicio));
  if (linhas) return (
    <div className="space-y-3" data-conferir>
      <p className="text-sm"><b>Confira antes de salvar.</b> <span className="text-ink-muted">Mude o que quiser; nada foi gravado ainda.{origem === "palavras" && " A leitura automática não estava disponível: separei pelas palavras-chave, revise com atenção."}</span></p>
      <ul className="divide-y divide-line">{linhas.map((l) => <LinhaPlano key={l.k} l={l} onMudar={(p) => mudar(l.k, p)} onTirar={() => setLinhas(linhas.filter((x) => x.k !== l.k))} fim={l.passos.length > 0 && <span className="hidden shrink-0 text-xs text-ink-soft md:block">{l.passos.length} passos</span>} />)}</ul>
      <button type="button" onClick={() => setLinhas([...linhas, { k: Math.max(-1, ...linhas.map((x) => x.k)) + 1, titulo: "", responsavel: "cliente", prazo: addDays(todayISO(), 7), passos: [] }])} className="inline-flex h-10 items-center gap-1.5 text-sm font-semibold text-ink-muted hover:text-ink"><Plus className="h-4 w-4" />Outra tarefa</button>
      {onde && <label className="block text-sm text-ink-muted">Onde paramos<Textarea value={onde} maxLength={600} onChange={(e) => setOnde(e.target.value)} className="mt-1 min-h-[52px] text-sm text-ink" /></label>}
      <AvisarCliente v={avisar} on={setAvisar} />
      <div className="flex flex-wrap gap-2"><Button loading={salvar.isPending} disabled={!prontas.length} onClick={() => salvar.mutate()}>{prontas.length === 1 ? "Pôr 1 tarefa no plano" : `Pôr ${prontas.length} tarefas no plano`}</Button><Button variant="ghost" onClick={() => setLinhas(null)}>Voltar ao texto</Button></div>
    </div>
  );
  const rs = reunioes.data?.items ?? [], comTexto = rs.filter((r) => r.tem_transcricao);
  return (
    <div className="space-y-2.5">
      <Textarea aria-label="O que ficou combinado" value={texto} onChange={(e) => setTexto(e.target.value)} placeholder={"Escreva uma tarefa por linha, ou cole a transcrição da reunião.\nEx.: trocar as fotos dos 5 mais vendidos"} className="min-h-[84px] text-[15px]" />
      <div className="flex flex-wrap items-center gap-2">
        <Button loading={ler.isPending} disabled={texto.trim().length < 3} onClick={() => ler.mutate({ texto, ...(evento ? { evento_id: evento } : {}) })}>Montar o plano</Button>
        {comTexto.map((r) => <Button key={r.id} variant="outline" disabled={ler.isPending} onClick={() => { setEvento(r.id); ler.mutate({ evento_id: r.id }); }}>Usar a reunião de {dia(r)}</Button>)}
        {!!texto.trim() && rs.length > 0 && <Select aria-label="De qual reunião" value={evento ?? ""} onChange={(e) => setEvento(e.target.value || null)} className="h-10 w-auto text-sm"><option value="">Sem reunião</option>{rs.map((r) => <option key={r.id} value={r.id}>Reunião de {dia(r)}</option>)}</Select>}
      </div>
    </div>
  );
}

/** A lista do plano: cada linha se edita no lugar; a última acrescenta uma tarefa. */
export function PlanoLista({ contratoId, tarefas, onAbrir, onMudou, podeEditar = true }: { contratoId: string; tarefas: Tarefa[]; onAbrir: (t: Tarefa) => void; onMudou: () => void; podeEditar?: boolean }) {
  const [nova, setNova] = useState(""), [verFeitas, setVerFeitas] = useState(false), [avisar, setAvisar] = useState(false);
  const erro = (e: unknown) => toast.error((e as Error).message);
  const mudar = useMutation({ mutationFn: (x: { id: string; b: Record<string, unknown> }) => api.patch(`/api/tarefas/${x.id}`, x.b), onSettled: onMudou, onError: erro });
  const excluir = useMutation({
    mutationFn: (t: Tarefa) => api.patch(`/api/tarefas/${t.id}`, { status: "cancelada" }), onError: erro,
    onSuccess: (_, t) => { onMudou(); toast.success("Tarefa excluída.", { action: { label: "Desfazer", onClick: () => mudar.mutate({ id: t.id, b: { status: t.status } }) } }); },
  });
  const criar = useMutation({ mutationFn: () => api.post<{ avisado: number }>(`/api/contratos/${contratoId}/plano/itens`, { itens: [{ titulo: nova.trim() }], avisar }),
    onSuccess: (r) => { setNova(""); onMudou(); if (avisar) toast.success(`Tarefa no plano.${avisoTxt(r.avisado)}`); }, onError: erro });
  const hoje = todayISO(), abertas = tarefas.filter((t) => t.status !== "feita").sort((a, b) => (a.prazo ?? "9").localeCompare(b.prazo ?? "9")), feitas = tarefas.filter((t) => t.status === "feita");
  const linha = (t: Tarefa) => (
    <LinhaPlano key={t.id} l={t} feita={t.status === "feita"} atrasada={t.status !== "feita" && !!t.prazo && t.prazo.slice(0, 10) < hoje} onMudar={(b) => mudar.mutate({ id: t.id, b })} onTirar={podeEditar ? () => excluir.mutate(t) : undefined}
      inicio={<input type="checkbox" aria-label={t.status === "feita" ? `Reabrir: ${t.titulo}` : `Concluir: ${t.titulo}`} checked={t.status === "feita"} disabled={!podeEditar} onChange={(e) => mudar.mutate({ id: t.id, b: { status: e.target.checked ? "feita" : "aberta" } })} className="mx-1.5 h-5 w-5 shrink-0 accent-emerald-600" />}
      fim={<button type="button" onClick={() => onAbrir(t)} aria-label={`Abrir: ${t.titulo}`} title="Passo a passo, vídeos e provas" className="grid h-10 w-10 shrink-0 place-items-center rounded-full text-ink-soft hover:bg-canvas hover:text-ink"><ChevronRight className="h-4 w-4" /></button>} />);
  return (
    <div>
      <ul className="divide-y divide-line">{abertas.map(linha)}</ul>
      {podeEditar && <div className="flex items-center gap-2 border-t border-line py-2"><Plus className="ml-1.5 h-5 w-5 shrink-0 text-ink-soft" /><Input aria-label="Nova tarefa" value={nova} maxLength={160} onChange={(e) => setNova(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && nova.trim().length > 1 && !criar.isPending) criar.mutate(); }} placeholder="Nova tarefa" className={cn(campo, "h-10 flex-1 px-2 text-sm")} />{nova.trim().length > 1 && <Button size="sm" loading={criar.isPending} onClick={() => criar.mutate()}>Adicionar</Button>}</div>}
      {podeEditar && nova.trim().length > 1 && <AvisarCliente v={avisar} on={setAvisar} />}
      {feitas.length > 0 && <><button type="button" aria-expanded={verFeitas} onClick={() => setVerFeitas(!verFeitas)} className="mt-1 h-10 px-1.5 text-sm font-semibold text-ink-muted hover:text-ink">{verFeitas ? "Esconder" : "Ver"} {feitas.length === 1 ? "1 feita" : `${feitas.length} feitas`}</button>{verFeitas && <ul className="divide-y divide-line">{feitas.map(linha)}</ul>}</>}
    </div>
  );
}

const avisoTxt = (n: number) => (n > 0 ? " O cliente vai receber o link do painel no WhatsApp." : n === -1 ? " O cliente não tem WhatsApp cadastrado: avise por outro canal." : "");
/** a cada tarefa nova no plano, quem adiciona decide se o cliente recebe o aviso com o link do painel */
function AvisarCliente({ v, on }: { v: boolean; on: (v: boolean) => void }) {
  return <label className="flex items-center gap-2 px-1.5 py-1 text-sm"><input type="checkbox" checked={v} onChange={(e) => on(e.target.checked)} />Avisar o cliente no WhatsApp: “uma tarefa nova foi adicionada”, com o link do painel</label>;
}
