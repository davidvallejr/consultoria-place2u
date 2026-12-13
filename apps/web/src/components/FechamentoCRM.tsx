/**
 * Reunião de fechamento: roteiro e objeções ao vivo (sem esperar a IA) e o encerramento que monta o que vai para o CRM
 * (anotação no negócio, retorno na agenda do closer, mudança de etapa). Sem a chave do CRM, fica na fila e sai depois.
 */
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { crm as CRM } from "@place2u/domain";
import { api } from "@/lib/api";
import { Button, Dialog, Field, Input, Select, Textarea } from "@/components/ui";
import { cn } from "@/lib/cn";

/** Roteiro do fechamento com check ao vivo + resposta pronta para a objeção que acabou de aparecer. */
export function RoteiroFechamento({ texto }: { texto: string }) {
  const feito = CRM.roteiroCoberto(texto);
  const obj = CRM.objecoesNaFala(texto);
  return (
    <div className="space-y-3 text-sm">
      <ul className="space-y-1.5">{CRM.ROTEIRO_FECHAMENTO.map((e) => (
        <li key={e.id} className={cn("rounded-xl px-3 py-2", feito.has(e.id) ? "bg-emerald-950/40 text-emerald-300" : "bg-canvas")}>
          <b>{feito.has(e.id) ? "✓" : "○"} {e.titulo}</b>{!feito.has(e.id) && <p className="mt-0.5 text-xs text-ink-muted">“{e.pergunta}”</p>}
        </li>))}
      </ul>
      {obj.length > 0 && <div className="space-y-1.5">{obj.map((o) => <p key={o.id} className="rounded-xl bg-amber-950/40 px-3 py-2 text-xs text-amber-200"><b>Objeção: {o.titulo}.</b> {o.resposta}</p>)}</div>}
    </div>
  );
}

interface Envio { id: string; acao: "nota" | "atividade" | "etapa"; corpo: Record<string, unknown>; status: "pendente" | "enviado" | "erro"; resposta: { http?: number; corpo?: unknown } | null; enviado_em: string | null }
interface Estado { configurado: boolean; crm: { deal_id?: string; lead_id?: string; link?: string; fechamento?: { resultado: string } } | null; envios: Envio[] }
const ACAO = { nota: "Anotação no negócio", atividade: "Retorno na agenda do CRM", etapa: "Mudar etapa do funil" };
const STATUS = { pendente: "na fila", enviado: "enviado ✓", erro: "erro" };

/** O que foi e o que vai para o CRM, com o botão de enviar. */
export function EnviosCRM({ eventoId }: { eventoId: string }) {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["crm", eventoId], queryFn: () => api.get<Estado>(`/api/eventos/${eventoId}/crm`) });
  const enviar = useMutation({ mutationFn: () => api.post<{ envios: Envio[] }>(`/api/eventos/${eventoId}/crm/enviar`, {}), onSuccess: (r) => { qc.invalidateQueries({ queryKey: ["crm", eventoId] }); r.envios.some((x) => x.status === "erro") ? toast.error("O CRM recusou parte do envio. Veja o erro em cada item.") : toast.success("Enviado ao CRM."); }, onError: (e) => toast.error((e as Error).message) });
  const d = q.data;
  if (!d?.envios.length) return null;
  const falta = d.envios.some((x) => x.status !== "enviado");
  return (
    <section className="card space-y-2 p-4 text-sm">
      <div className="flex items-center gap-2"><p className="text-xs font-semibold uppercase text-ink-soft">Vai para o CRM</p>{d.crm?.link && <a href={d.crm.link} target="_blank" rel="noreferrer" className="ml-auto text-xs underline">abrir negócio</a>}</div>
      {d.envios.map((x) => (
        <details key={x.id} className="rounded-xl bg-canvas px-3 py-2">
          <summary className="cursor-pointer"><b>{ACAO[x.acao]}</b> · <span className={x.status === "erro" ? "text-coral-700" : x.status === "enviado" ? "text-emerald-400" : "text-ink-muted"}>{STATUS[x.status]}</span></summary>
          <pre className="mt-2 whitespace-pre-wrap text-xs text-ink-muted">{x.acao === "nota" ? String(x.corpo.content) : JSON.stringify(x.corpo, null, 1)}</pre>
          {x.status === "erro" && <p className="mt-1 text-xs text-coral-700">HTTP {x.resposta?.http ?? "—"}: {JSON.stringify(x.resposta?.corpo ?? "").slice(0, 200)}</p>}
        </details>
      ))}
      {falta && (d.configurado ? <Button size="sm" loading={enviar.isPending} onClick={() => enviar.mutate()}>Enviar ao CRM agora</Button>
        : <p className="text-xs text-ink-muted">Guardado na fila. Sai quando o gestor configurar a chave do CRM no servidor (CRM_API_KEY = SDR_AI_API_KEY do CRM).</p>)}
    </section>
  );
}

/** Encerrar o fechamento: resultado, próximo passo, retorno e etapa → fila do CRM. */
export function EncerrarFechamento({ eventoId, aberto, onClose, sugestaoProximo, temLink }: { eventoId: string; aberto: boolean; onClose: () => void; sugestaoProximo?: string; temLink: boolean }) {
  const qc = useQueryClient();
  const [f, setF] = useState<{ resultado: CRM.ResultadoFechamento; motivo: string; proximo_passo: string; retorno: string; stage_id: string; valor: string; crm_link: string }>({ resultado: "proposta", motivo: "", proximo_passo: sugestaoProximo ?? "", retorno: "", stage_id: "", valor: "", crm_link: "" });
  const cfg = useQuery({ queryKey: ["crm", eventoId], queryFn: () => api.get<Estado>(`/api/eventos/${eventoId}/crm`), enabled: aberto });
  const etapas = useQuery({ queryKey: ["crm-etapas", eventoId], queryFn: () => api.get<{ funnels: { id: string; name: string; stages: { id: string; name: string }[] }[] }>(`/api/eventos/${eventoId}/crm/etapas`), enabled: aberto && !!cfg.data?.configurado, retry: false });
  const salvar = useMutation({
    mutationFn: (enviar: boolean) => api.post<{ envios: Envio[]; configurado: boolean }>(`/api/eventos/${eventoId}/fechamento`, {
      resultado: f.resultado, motivo: f.motivo.trim() || null, proximo_passo: f.proximo_passo.trim() || null,
      retorno_em: f.retorno ? new Date(`${f.retorno}:00-03:00`).toISOString() : null, stage_id: f.stage_id || null,
      valor: f.valor ? Number(f.valor.replace(/\./g, "").replace(",", ".")) : null, crm_link: f.crm_link.trim() || undefined, enviar }),
    onSuccess: (r, enviar) => { qc.invalidateQueries({ queryKey: ["crm", eventoId] }); qc.invalidateQueries({ queryKey: ["agenda"] }); toast.success(enviar && r.configurado ? "Encerrada e enviada ao CRM." : "Encerrada. O que vai para o CRM ficou na fila."); onClose(); },
    onError: (e) => toast.error((e as Error).message),
  });
  const precisaLink = !temLink && !cfg.data?.crm?.deal_id && !cfg.data?.crm?.lead_id;
  return (
    <Dialog open={aberto} onOpenChange={(v) => !v && onClose()} size="md" title="Como terminou?" description="Escolha o resultado e encerre. A anotação vai pronta para o CRM."
      footer={<><Button variant="ghost" onClick={onClose}>Voltar</Button>
        {cfg.data && !cfg.data.configurado && <Button loading={salvar.isPending && salvar.variables === false} onClick={() => salvar.mutate(false)}>Encerrar</Button>}
        {cfg.data?.configurado && <Button loading={salvar.isPending && salvar.variables === true} onClick={() => salvar.mutate(true)}>Encerrar</Button>}</>}>
      <div className="space-y-3">
        <div className="flex flex-wrap gap-1.5">{(Object.entries(CRM.RESULTADOS_FECHAMENTO) as [CRM.ResultadoFechamento, string][]).map(([k, t]) => <button key={k} type="button" onClick={() => setF({ ...f, resultado: k })} className={cn("chip h-9 px-3 text-sm", f.resultado === k && "chip-on")}>{t}</button>)}</div>
        {precisaLink && <Field label="Negócio no CRM" hint="Cole o link do negócio (…/deal/…) ou do lead (…/lead/…)."><Input value={f.crm_link} placeholder="https://crm.place2u.com.br/deal/…" onChange={(e) => setF({ ...f, crm_link: e.target.value })} /></Field>}
        {f.resultado === "perdido" && <Field label="Motivo da perda"><Textarea rows={2} value={f.motivo} onChange={(e) => setF({ ...f, motivo: e.target.value })} /></Field>}
        {f.resultado !== "perdido" && <Field label="Próximo passo"><Input value={f.proximo_passo} onChange={(e) => setF({ ...f, proximo_passo: e.target.value })} /></Field>}
        <div className="grid gap-3 sm:grid-cols-2">
          {(f.resultado === "proposta" || f.resultado === "retorno") && <Field label="Retorno em" hint="Vira atividade de follow-up no CRM."><Input type="datetime-local" value={f.retorno} onChange={(e) => setF({ ...f, retorno: e.target.value })} /></Field>}
          {f.resultado !== "perdido" && <Field label="Valor (R$)"><Input inputMode="decimal" value={f.valor} onChange={(e) => setF({ ...f, valor: e.target.value })} /></Field>}
        </div>
        {!!etapas.data?.funnels.length && <details className="text-sm"><summary className="cursor-pointer font-semibold text-ink-muted">Mudar a etapa no CRM</summary><div className="mt-2"><Field label="Mover o negócio para" hint="Opcional. Só para negócio (lead da Caixa não tem etapa)."><Select value={f.stage_id} onChange={(e) => setF({ ...f, stage_id: e.target.value })}><option value="">Não mexer na etapa</option>{etapas.data.funnels.map((fu) => <optgroup key={fu.id} label={fu.name}>{fu.stages.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</optgroup>)}</Select></Field></div></details>}
        {f.resultado === "ganho" && <p className="rounded-xl bg-canvas px-3 py-2 text-xs text-ink-muted">A API do CRM ainda não marca o negócio como ganho: marque “Ganho” no CRM. A anotação já registra o fechamento.</p>}
        {cfg.data && !cfg.data.configurado && <p className="rounded-xl bg-amber-950/40 px-3 py-2 text-xs text-amber-300">O CRM ainda não está ligado neste servidor: tudo fica na fila e sai quando a chave for configurada.</p>}
      </div>
    </Dialog>
  );
}
