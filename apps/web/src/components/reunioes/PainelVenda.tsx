/**
 * Painel da reunião de venda (fechamento, comercial, growth), usado na janela da reunião no calendário e no card de
 * Reuniões realizadas: resultado, avaliação e orientações do copiloto, plano montado na reunião, a proposta deste
 * cliente (link para mandar depois, editar, baixar) e o "+" com os dados do negócio que monta/refaz a proposta.
 */
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Copy, Download, ExternalLink, FileText, PenLine } from "lucide-react";
import { proposta as PR } from "@place2u/domain";
import { api } from "@/lib/api";
import { abrirHTML } from "@/lib/proposta";
import { cn } from "@/lib/cn";
import { Button, Spinner } from "@/components/ui";
import { LinkProposta, PropostaNaSala, baixarProposta, copiarResumo } from "@/components/proposta/PropostaNaSala";
import { FichaReuniao, ResultadoVenda, ResumoReuniao, type DetalheReuniao } from "./FichaReuniao";
import { BotaoHistorico } from "@/components/Historico";
import { BotaoNegocioMais } from "./NegocioMais";

/** avaliação do copiloto: nota, objetivo, como foi cada pilar (com a orientação), riscos, o que faltou e o próximo passo */
export function AvaliacaoCopiloto({ d }: { d: DetalheReuniao }) {
  const l = d.leitura;
  if (!l) return <p className="rounded-xl bg-canvas p-3 text-xs text-ink-muted">O copiloto ainda não leu esta reunião. A avaliação aparece aqui quando a conversa acontecer na sala PlaceMeet.</p>;
  const tom = (n: number) => (n >= 70 ? "text-emerald-400" : n >= 45 ? "text-amber-400" : "text-coral-600");
  return (
    <div className="space-y-2 rounded-2xl border border-line p-3" data-avaliacao>
      <div className="flex items-baseline justify-between gap-2">
        <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">Avaliação do copiloto{l.objetivo ? ` · ${l.objetivo}` : ""}</p>
        <p className={cn("text-2xl font-bold tabular-nums", tom(l.nota))}>{l.nota}<span className="text-xs font-medium text-ink-muted">/100</span></p>
      </div>
      {l.sugestao && <p className="rounded-xl bg-brand-500/10 px-3 py-2 text-sm"><b>Orientação:</b> {l.sugestao}</p>}
      {l.proximo_passo && <p className="text-sm"><b>Próximo passo:</b> {l.proximo_passo}</p>}
      {!!l.pilares?.length && (
        <ul className="space-y-1">{l.pilares.map((x) => (
          <li key={x.rotulo} className="rounded-lg bg-canvas px-2.5 py-1.5 text-xs"><span className="flex justify-between gap-2"><b>{x.rotulo}</b><b className={tom(x.nota)}>{x.nota}</b></span>{x.dica && <span className="text-ink-muted">{x.dica}</span>}</li>
        ))}</ul>
      )}
      {!!l.objecoes?.length && <p className="text-xs"><b>Objeções:</b> {l.objecoes.join(" · ")}</p>}
      {!!l.riscos?.length && <p className="text-xs"><b>Riscos:</b> {l.riscos.join(" · ")}</p>}
      {!!l.falta?.length && <p className="text-xs"><b>Faltou:</b> {l.falta.join(" · ")}</p>}
    </div>
  );
}

/** a janela da reunião no calendário: tudo da reunião de venda num lugar só */
export function PainelVendaEvento({ eventoId }: { eventoId: string }) {
  const q = useQuery({ queryKey: ["reuniao", eventoId], queryFn: () => api.get<DetalheReuniao>(`/api/reunioes/${eventoId}`), retry: false });
  if (q.isError) return null; // reunião de outra pessoa: o calendário mostra só o básico
  const d = q.data;
  if (!d) return <Spinner />;
  return (
    <div className="space-y-4 border-t border-line pt-4" data-painel-venda>
      {new Date(d.inicio) < new Date() && <ResultadoVenda d={d} />}
      <ResumoReuniao d={d} semContato />
      <PropostaReuniao d={d} />
      <details className="rounded-2xl border border-line p-3"><summary className="cursor-pointer text-sm font-semibold">Ficha do CRM e anotações</summary><div className="mt-3"><FichaReuniao eventoId={eventoId} comFicha semResultado={new Date(d.inicio) < new Date()} /></div></details>
      <BotaoHistorico url={`/api/reunioes/${eventoId}/historico`} />
    </div>
  );
}

/** a proposta deste cliente: resumo + abrir/copiar/baixar; "Editar" abre o mesmo editor da sala (salva sozinho na reunião) */
export function PropostaReuniao({ d }: { d: DetalheReuniao }) {
  const qc = useQueryClient();
  const [editar, setEditar] = useState(false);
  const [montando, setMontando] = useState(false);
  const p = d.proposta?.dados;
  const atualizar = () => { void qc.invalidateQueries({ queryKey: ["reuniao", d.id] }); void qc.invalidateQueries({ queryKey: ["reunioes-realizadas"] }); };
  const montar = async () => {
    setMontando(true);
    try { const r = await api.get<{ dados: PR.DadosProposta }>(`/api/reunioes/${d.id}/proposta?montar=1`); await api.put(`/api/reunioes/${d.id}/proposta`, { dados: r.dados }); atualizar(); setEditar(true); toast.success("Proposta montada com a ficha e o plano deste cliente."); }
    catch (e) { toast.error((e as Error).message); } finally { setMontando(false); }
  };
  // "+": dados do negócio salvos → refaz a proposta com eles (mantém produto e valores já ajustados) e abre a edição
  const depoisDoMais = async () => {
    try {
      const r = await api.get<{ dados: PR.DadosProposta }>(`/api/reunioes/${d.id}/proposta?montar=1`);
      const dados = p ? { ...r.dados, produto: p.produto, valores: p.valores, validade: p.validade, data: p.data, mostrar: p.mostrar } : r.dados;
      await api.put(`/api/reunioes/${d.id}/proposta`, { dados }); atualizar(); setEditar(true);
    } catch (e) { toast.error((e as Error).message); }
  };
  const conta = p ? PR.calcular(p.valores) : null;
  return (
    <div className="border-t border-line pt-4">
      <div className="mb-2 flex items-center justify-between gap-2">
        <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">Proposta</p>
        <div className="flex items-center gap-1">
          {p && <Button variant="ghost" size="sm" onClick={() => setEditar((x) => !x)}><PenLine className="h-4 w-4" />{editar ? "Fechar edição" : "Editar"}</Button>}
          <BotaoNegocioMais eventoId={d.id} onSalvou={() => void depoisDoMais()} />
        </div>
      </div>
      {!p ? (
        <div className="rounded-xl bg-canvas p-3 text-sm">
          <p className="text-ink-muted">Ainda não há proposta para este cliente. Ela sai montada com a ficha (dor, objetivos, nicho, faturamento, produto, prazo, valor) e o plano do copiloto; depois é só ajustar.</p>
          <Button size="sm" className="mt-2" loading={montando} onClick={montar}><FileText className="h-4 w-4" />Montar proposta deste cliente</Button>
        </div>
      ) : (
        <div className="space-y-2">
          <div className="rounded-xl bg-canvas p-3 text-sm">
            <p className="font-semibold">{PR.nomeProduto(p)} · {p.produto.meses} {p.produto.meses === 1 ? "mês" : "meses"} · {p.cliente.nome}</p>
            {conta && <p className="mt-0.5">{p.valores.entrada_centavos ? `${PR.moeda(p.valores.entrada_centavos)} no aceite + ` : ""}{conta.cronograma.length}x de {PR.moeda(conta.parcela_centavos)} · total <b>{PR.moeda(p.valores.final_centavos)}</b></p>}
            <p className="text-xs text-ink-muted">Vale até {PR.dataBR(p.validade)}{d.proposta?.em ? ` · salva ${new Date(d.proposta.em).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Sao_Paulo" })}` : ""}</p>
          </div>
          {!editar && <LinkProposta eventoId={d.id} d={p} inicial={d.proposta?.link ?? null} telefone={d.contato?.telefone} />}
          {!editar && <div className="flex flex-wrap gap-1">
            <Button variant="ghost" size="sm" onClick={() => abrirHTML(PR.renderPropostaHTML(p))}><ExternalLink className="h-4 w-4" />Abrir</Button>
            <Button variant="ghost" size="sm" onClick={() => void copiarResumo(p)}><Copy className="h-4 w-4" />Resumo WhatsApp</Button>
            <Button variant="ghost" size="sm" onClick={() => baixarProposta(p)}><Download className="h-4 w-4" />Baixar</Button>
          </div>}
        </div>
      )}
      {editar && p && <div className="mt-3"><PropostaNaSala key={d.proposta?.em ?? "nova"} eventoId={d.id} p2p={false} naSala={false} onSalvou={atualizar} telefone={d.contato?.telefone} /></div>}
    </div>
  );
}
