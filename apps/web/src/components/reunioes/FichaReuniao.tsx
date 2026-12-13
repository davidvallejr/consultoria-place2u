/**
 * Ficha da reunião: anotações livres (salvam sozinhas), as perguntas do CRM (o copiloto preenche, quem conduz corrige),
 * o resultado e a ida ao CRM. Usada na lateral da sala (ao vivo, atualiza a cada 15 s) e em Reuniões realizadas.
 * O que a pessoa digita nunca é trocado pela IA; campo apagado volta a ficar livre para a IA.
 */
import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Bot, ExternalLink, Send, Sparkles } from "lucide-react";
import { api } from "@/lib/api";
import { cn } from "@/lib/cn";
import { Button, Field, Input, Spinner, Textarea } from "@/components/ui";
import { AvaliacaoCopiloto } from "./PainelVenda";

interface Campo { k: string; rotulo: string; dica: string; longo?: boolean }
interface Valor { valor: string; origem: "ia" | "manual"; em: string }
export interface DetalheReuniao {
  id: string; tipo: string; titulo: string; inicio: string; nome: string; tipo_cliente: string; closer: string; sala: string | null;
  contato: { nome?: string; empresa?: string; email?: string; telefone?: string } | null; descricao: string | null;
  anotacoes: string; ficha: Record<string, Valor>; campos: Campo[]; resultados: { k: string; rotulo: string }[]; resultado: string | null; resultado_obs: string | null;
  leitura: { nota: number; objecoes: string[]; proximo_passo: string; sugestao: string; objetivo: string | null; pilares: { rotulo: string; nota: number; dica: string }[]; riscos: string[]; falta: string[]; sinais: string[] } | null;
  plano: { itens: { id: string; o_que: string; quem: string; quando: string; natureza: string }[]; fase: string } | null;
  pedidos: { id: string; codigo: string; produto: string; total_centavos: number; status: string }[];
  proposta: { dados: import("@place2u/domain").proposta.DadosProposta; em: string | null; link: { url: string; vistas: number; visto_em: string | null } | null } | null;
  transcricao: { tamanho: number; drive_link: string | null } | null;
  crm: { link: string | null; deal_id: string | null; usuario_configurado: boolean; envio: { em?: string; escritos?: string[]; fora?: { campo: string; motivo: string }[]; erro?: string | null } | null };
}
export const COM_FICHA = new Set(["fechamento", "comercial", "growth"]);
const hora = (iso: string) => new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" });

export function FichaReuniao({ eventoId, aoVivo = false, comFicha = true, semResultado = false }: { eventoId: string; /** a tela já mostra o resultado em cima */ semResultado?: boolean; aoVivo?: boolean; comFicha?: boolean }) {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["reuniao", eventoId], queryFn: () => api.get<DetalheReuniao>(`/api/reunioes/${eventoId}`), refetchInterval: aoVivo ? 15_000 : false });
  const inval = () => { qc.invalidateQueries({ queryKey: ["reuniao", eventoId] }); qc.invalidateQueries({ queryKey: ["reunioes-realizadas"] }); };
  const salvar = useMutation({ mutationFn: (b: Record<string, unknown>) => api.patch(`/api/reunioes/${eventoId}`, b), onSuccess: inval, onError: (e) => toast.error((e as Error).message) });
  const ia = useMutation({ mutationFn: () => api.post<{ preenchidos: number }>(`/api/reunioes/${eventoId}/ficha/ia`, {}), onSuccess: (r) => { toast.success(r.preenchidos ? `A IA preencheu ${r.preenchidos} campo${r.preenchidos > 1 ? "s" : ""}.` : "A IA não achou nada novo na conversa."); inval(); }, onError: (e) => toast.error((e as Error).message) });
  const crm = useMutation({ mutationFn: () => api.post<{ ok: boolean; motivo?: string; escritos?: string[] }>(`/api/reunioes/${eventoId}/crm`, {}), onSuccess: (r) => { if (r.ok) toast.success(r.escritos?.length ? `CRM: ${r.escritos.length} campo(s) preenchido(s).` : "CRM: nada novo para preencher (campos já preenchidos lá)."); else toast.error(r.motivo ?? "Não enviou."); inval(); }, onError: (e) => toast.error((e as Error).message) });

  // anotações: salvam sozinhas 1,2 s depois de parar de digitar
  const [notas, setNotas] = useState<string | null>(null);
  const [salvoEm, setSalvoEm] = useState<string | null>(null);
  const d = q.data;
  useEffect(() => { if (d && notas === null) setNotas(d.anotacoes); }, [d, notas]);
  useEffect(() => {
    if (notas === null || !d || notas === d.anotacoes) return;
    const t = setTimeout(() => salvar.mutate({ anotacoes: notas }, { onSuccess: () => setSalvoEm(new Date().toISOString()) }), 1200);
    return () => clearTimeout(t);
  }, [notas]); // eslint-disable-line react-hooks/exhaustive-deps

  const [link, setLink] = useState("");
  if (!d) return <Spinner />;
  const preenchidos = d.campos.filter((c) => d.ficha[c.k]?.valor).length;

  return (
    <div className="space-y-4">
      <section className="space-y-1.5">
        <div className="flex items-center justify-between"><p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">Minhas anotações</p><span className="text-[11px] text-ink-muted">{salvar.isPending && notas !== d.anotacoes ? "salvando…" : salvoEm ? `salvo ${hora(salvoEm)}` : "salva sozinha"}</span></div>
        <Textarea rows={aoVivo ? 6 : 5} value={notas ?? ""} onChange={(e) => setNotas(e.target.value)} placeholder="Vá anotando durante a reunião: o que ele contou, números, combinados…" data-anotacoes />
      </section>

      {comFicha && (
        <section className="space-y-2" data-ficha>
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">Perguntas do CRM <span className="font-normal normal-case">· {preenchidos}/{d.campos.length}</span></p>
            <Button size="sm" variant="ghost" className="h-7" loading={ia.isPending} disabled={!d.transcricao && aoVivo} title={d.transcricao ? "A IA lê a conversa inteira e preenche o que falta" : "Ao vivo, o copiloto já vai preenchendo; depois da reunião, com a transcrição salva, dá para pedir a leitura completa"} onClick={() => ia.mutate()}><Sparkles className="h-3.5 w-3.5" />Preencher com a IA</Button>
          </div>
          {aoVivo && <p className="text-[11px] text-ink-muted">O copiloto vai respondendo conforme a conversa (marcado com <Bot className="inline h-3 w-3" />). O que você digitar vale mais que a IA.</p>}
          <div className="space-y-2">{d.campos.map((c) => <CampoFicha key={c.k} c={c} v={d.ficha[c.k]} onSalvar={(valor) => salvar.mutate({ ficha: { [c.k]: valor } })} />)}</div>
        </section>
      )}

      {comFicha && (
        !semResultado && <ResultadoVenda d={d} className="border-t border-line pt-3" />
      )}

      {comFicha && (
        <section className="space-y-2 border-t border-line pt-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">CRM</p>
          {d.crm.deal_id ? (
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <a href={d.crm.link ?? "#"} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-semibold text-brand-700 hover:underline">Negócio no CRM <ExternalLink className="h-3.5 w-3.5" /></a>
              <Button size="sm" variant="outline" className="h-7" loading={crm.isPending} disabled={!d.crm.usuario_configurado} onClick={() => crm.mutate()}><Send className="h-3.5 w-3.5" />Enviar ficha ao CRM</Button>
              <button type="button" className="text-xs text-ink-muted underline" onClick={() => salvar.mutate({ crm_link: null })}>desligar</button>
            </div>
          ) : (
            <div className="flex gap-2"><Input value={link} onChange={(e) => setLink(e.target.value)} placeholder="Cole o link do negócio no CRM (…/deal/…)" /><Button variant="outline" disabled={!link.trim()} onClick={() => salvar.mutate({ crm_link: link.trim() }, { onSuccess: () => setLink("") })}>Ligar</Button></div>
          )}
          <p className="text-[11px] text-ink-muted">
            {!d.crm.usuario_configurado ? "A ficha fica guardada aqui no sistema. A ida automática ao CRM liga quando o usuário do sistema no CRM for configurado no servidor."
              : d.crm.envio?.erro ? `Último envio falhou: ${d.crm.envio.erro}`
              : d.crm.envio?.em ? `Último envio ${hora(d.crm.envio.em)}: ${d.crm.envio.escritos?.length ? `preencheu ${d.crm.envio.escritos.join(", ")}` : "nada novo"}${d.crm.envio.fora?.length ? ` · ficaram de fora: ${d.crm.envio.fora.map((f) => `${f.campo} (${f.motivo})`).join("; ")}` : ""}`
              : "Vai sozinho durante a reunião (só campos vazios no CRM; etapa e status não são mexidos)."}
          </p>
        </section>
      )}
    </div>
  );
}

/** o resultado em um toque: fica no topo da reunião de venda e dentro da ficha */
export function ResultadoVenda({ d, className }: { d: DetalheReuniao; className?: string }) {
  const qc = useQueryClient();
  const salvar = useMutation({ mutationFn: (b: Record<string, unknown>) => api.patch(`/api/reunioes/${d.id}`, b), onSuccess: () => { for (const k of [["reuniao", d.id], ["reunioes-realizadas"], ["agenda"], ["hoje"]]) void qc.invalidateQueries({ queryKey: k }); }, onError: (e) => toast.error((e as Error).message) });
  return (
        <section className={cn("space-y-2", className)} data-resultado>
          <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">{d.resultado ? "Resultado da reunião" : "Como terminou?"}</p>
          <div className="flex flex-wrap gap-1.5">{d.resultados.map((r) => (
            <button key={r.k} type="button" onClick={() => salvar.mutate({ resultado: d.resultado === r.k ? null : r.k })}
              className={cn("h-8 rounded-full px-3 text-sm font-semibold ring-1 transition", d.resultado === r.k ? (r.k === "fechou" ? "bg-emerald-600 text-white ring-emerald-600" : "bg-brand-600 text-white ring-brand-600") : "bg-surface text-ink-muted ring-line hover:text-ink")}>{r.rotulo}</button>
          ))}</div>
          <ObsResultado valor={d.resultado_obs ?? ""} onSalvar={(v) => salvar.mutate({ resultado_obs: v || null })} />
        </section>
  );
}

function CampoFicha({ c, v, onSalvar }: { c: Campo; v?: Valor; onSalvar: (valor: string | null) => void }) {
  const [txt, setTxt] = useState(v?.valor ?? "");
  const editando = useRef(false);
  useEffect(() => { if (!editando.current) setTxt(v?.valor ?? ""); }, [v?.valor]);
  const sair = () => { editando.current = false; if (txt.trim() !== (v?.valor ?? "")) onSalvar(txt.trim() || null); };
  const props = { value: txt, placeholder: c.dica, onFocus: () => { editando.current = true; }, onBlur: sair, onChange: (e: React.ChangeEvent<HTMLInputElement & HTMLTextAreaElement>) => setTxt(e.target.value) };
  return (
    <Field label={<span className="flex items-center gap-1.5">{c.rotulo}{v?.origem === "ia" && <span title="Preenchido pelo copiloto" className="inline-flex items-center gap-0.5 rounded-full bg-brand-50 px-1.5 text-[10px] font-semibold text-brand-700 ring-1 ring-brand-200"><Bot className="h-3 w-3" />IA</span>}</span>}>
      {c.longo ? <Textarea rows={2} {...props} /> : <Input {...props} />}
    </Field>
  );
}

function ObsResultado({ valor, onSalvar }: { valor: string; onSalvar: (v: string) => void }) {
  const [t, setT] = useState(valor);
  useEffect(() => setT(valor), [valor]);
  return <Input value={t} onChange={(e) => setT(e.target.value)} onBlur={() => t.trim() !== valor && onSalvar(t.trim())} placeholder="Observação do resultado (opcional): ex. retorno sexta 10h, mandar proposta" />;
}

/** resumo para Reuniões realizadas (plano e PlacePay ao lado da ficha) */
export function ResumoReuniao({ d, semContato = false }: { d: DetalheReuniao; semContato?: boolean }) {
  const brl = (c: number) => (c / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
  return (
    <div className="space-y-3 text-sm">
      {(d.resultado || d.resultado_obs) && (
        <p className={cn("rounded-xl px-3 py-2 text-sm font-semibold", d.resultado === "fechou" ? "bg-emerald-500/10 text-emerald-400" : d.resultado === "nao_fechou" || d.resultado === "no_show" ? "bg-coral-500/10 text-coral-600" : "bg-brand-500/10 text-brand-600")}>
          Resultado: {d.resultados.find((r) => r.k === d.resultado)?.rotulo ?? "a marcar"}{d.resultado_obs ? <span className="font-normal text-ink"> · {d.resultado_obs}</span> : null}
        </p>
      )}
      {!semContato && d.contato && <p className="text-ink-muted">{[d.contato.nome, d.contato.empresa, d.contato.email, d.contato.telefone].filter(Boolean).join(" · ")}</p>}
      {!semContato && d.descricao && <p className="rounded-xl bg-canvas p-3 text-xs"><b>Descrição do SDR:</b> {d.descricao}</p>}
      <AvaliacaoCopiloto d={d} />
      {!!d.plano?.itens.length && (
        <div><p className="mb-1 text-xs font-semibold uppercase tracking-wide text-ink-muted">Plano montado na reunião</p>
          <ul className="space-y-1">{d.plano.itens.map((i) => <li key={i.id} className="rounded-lg bg-canvas px-2.5 py-1.5 text-xs"><b>{i.o_que}</b>{i.quem ? ` · ${i.quem}` : ""}{i.quando ? ` · ${i.quando.split("-").reverse().join("/")}` : ""}</li>)}</ul></div>
      )}
      {!!d.pedidos.length && (
        <div><p className="mb-1 text-xs font-semibold uppercase tracking-wide text-ink-muted">PlacePay</p>
          <ul className="space-y-1">{d.pedidos.map((p) => <li key={p.id} className="flex justify-between rounded-lg bg-canvas px-2.5 py-1.5 text-xs"><span>{p.produto} · {p.codigo} · {p.status}</span><b>{brl(p.total_centavos)}</b></li>)}</ul></div>
      )}
    </div>
  );
}
