/**
 * Reunião comercial (lateral da equipe na sala): o closer escolhe o produto configurado, ajusta a condição e a proposta
 * aparece na tela do cliente — já com a forma de pagamento — e se atualiza sozinha a cada ajuste.
 * A história vem do rascunho do Gerador de proposta (/propostas); o nome do cliente é trocado aqui.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { ExternalLink, MonitorUp, MonitorX, PenLine } from "lucide-react";
import { proposta as P } from "@place2u/domain";
import { api } from "@/lib/api";
import { abrirHTML, lerProdutos, lerRascunho, salvarRascunho } from "@/lib/proposta";
import { Button, Field, Input } from "@/components/ui";
import { cn } from "@/lib/cn";
import { Dinheiro } from "./Dinheiro";

/** troca o nome do cliente também na história (título e abertura começam pelo nome) */
function trocarNome(d: P.DadosProposta, novo: string): P.DadosProposta {
  const velho = d.cliente.nome.trim().split(/\s+/)[0];
  const curto = novo.trim().split(/\s+/)[0];
  const troca = (s: string) => (velho && curto && velho !== curto ? s.replace(new RegExp(`\\b${velho.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "g"), curto) : s);
  return { ...d, cliente: { ...d.cliente, nome: novo }, historia: { ...d.historia, titulo: troca(d.historia.titulo), abertura: troca(d.historia.abertura) } };
}

export function PropostaNaSala({ eventoId, cliente, p2p }: { eventoId: string; cliente?: string | null; p2p: boolean }) {
  const [d, setD] = useState<P.DadosProposta>(() => { const r = lerRascunho(); return cliente && !r.cliente.nome.trim() ? trocarNome(r, cliente) : r; });
  const [produtos] = useState(lerProdutos);
  const [aberta, setAberta] = useState(false);
  const [convidados, setConvidados] = useState<number | null>(null);
  useEffect(() => salvarRascunho(d), [d]);

  const erros = useMemo(() => P.validar(d), [d]);
  const conta = useMemo(() => P.calcular(d.valores), [d.valores]);
  const setV = (p: Partial<P.DadosProposta["valores"]>) => setD((x) => ({ ...x, valores: { ...x.valores, ...p } }));
  const ativo = produtos.find((p) => p.produto.meses === d.produto.meses && p.valores.final_centavos === d.valores.final_centavos && p.produto.tipo === d.produto.tipo)?.id;

  const enviar = async (dados: P.DadosProposta | null) => {
    try {
      const r = await api.post<{ convidados: number }>("/api/placepay/proposta/sala", { evento_id: eventoId, dados });
      setConvidados(r.convidados); return true;
    } catch (e) { toast.error((e as Error).message); return false; }
  };
  // aberta: cada ajuste vai para a tela do cliente (meio segundo depois de parar de digitar)
  const primeiro = useRef(true);
  useEffect(() => {
    if (!aberta) { primeiro.current = true; return; }
    if (primeiro.current) { primeiro.current = false; return; }
    if (erros.length) return;
    const t = setTimeout(() => void enviar(d), 500);
    return () => clearTimeout(t);
  }, [d, aberta]); // eslint-disable-line react-hooks/exhaustive-deps

  const mostrar = async () => { if (await enviar(d)) { setAberta(true); toast.success("Proposta na tela do cliente. Os ajustes vão ao vivo."); } };
  const fechar = async () => { if (await enviar(null)) setAberta(false); };

  return (
    <div className="space-y-4">
      <div>
        <p className="mb-1.5 text-xs font-semibold text-ink-muted">Produto</p>
        <div className="flex flex-wrap gap-1.5">
          {produtos.map((p) => (
            <button key={p.id} type="button" onClick={() => setD((x) => P.aplicarProduto(x, p))}
              className={cn("rounded-full border px-3 py-1.5 text-xs font-semibold transition", ativo === p.id ? "border-ink bg-ink text-canvas" : "border-line text-ink-muted hover:text-ink")}>{p.rotulo}</button>
          ))}
        </div>
      </div>

      <Field label="Cliente"><Input className="h-10" value={d.cliente.nome} onChange={(e) => setD((x) => trocarNome(x, e.target.value))} /></Field>
      <div className="grid grid-cols-2 gap-2">
        <Field label="Tabela (R$)"><Dinheiro className="h-10" valor={d.valores.tabela_centavos} onChange={(c) => setV({ tabela_centavos: c })} /></Field>
        <Field label="Condição (R$)"><Dinheiro className="h-10" valor={d.valores.final_centavos} onChange={(c) => setV({ final_centavos: c })} /></Field>
        <Field label="Entrada (R$)"><Dinheiro className="h-10" valor={d.valores.entrada_centavos} onChange={(c) => setV({ entrada_centavos: c })} /></Field>
        <Field label="Parcelas"><Input className="h-10" type="number" min={1} max={24} value={d.valores.parcelas} onChange={(e) => setV({ parcelas: Number(e.target.value) || 1 })} /></Field>
        <Field label="1ª parcela"><Input className="h-10" type="date" value={d.valores.primeira_parcela} onChange={(e) => setV({ primeira_parcela: e.target.value })} /></Field>
        <Field label="Vale até"><Input className="h-10" type="date" value={d.validade} onChange={(e) => setD((x) => ({ ...x, validade: e.target.value }))} /></Field>
      </div>

      <div className="rounded-2xl bg-canvas p-3 text-sm">
        <p className="font-semibold">{P.nomeProduto(d)} · {d.produto.meses} {d.produto.meses === 1 ? "mês" : "meses"}</p>
        <p className="mt-1">{d.valores.entrada_centavos ? `${P.moeda(d.valores.entrada_centavos)} no aceite + ` : ""}{conta.cronograma.length}x de {P.moeda(conta.parcela_centavos)} · total {P.moeda(d.valores.final_centavos)}</p>
        <p className="text-xs text-ink-muted">Parcelas de {P.dataBR(conta.cronograma[0].vencimento)} a {P.dataBR(conta.ultima)}{conta.economia_centavos ? ` · economia ${P.moeda(conta.economia_centavos)}` : ""}</p>
        {erros.map((e) => <p key={e} className="mt-1 text-xs font-medium text-coral-600">⚠️ {e}</p>)}
      </div>

      {p2p ? (
        aberta
          ? <div className="space-y-2">
              <p className="rounded-xl bg-emerald-500/10 px-3 py-2 text-xs font-semibold text-emerald-600">● Ao vivo na tela do cliente{convidados === 0 ? " (abre quando ele entrar)" : ""}. Cada ajuste aparece para ele.</p>
              <Button variant="outline" className="w-full" onClick={fechar}><MonitorX className="h-4 w-4" />Fechar a proposta na tela dele</Button>
            </div>
          : <Button size="lg" className="w-full" disabled={erros.length > 0} onClick={mostrar}><MonitorUp className="h-4 w-4" />Mostrar na tela do cliente</Button>
      ) : <p className="text-xs text-ink-muted">Mostrar na tela do cliente funciona na sala nativa (P2P). Aqui, abra a proposta e compartilhe a tela.</p>}
      <div className="flex gap-2">
        <Button variant="ghost" size="sm" onClick={() => abrirHTML(P.renderPropostaHTML(d, { pagamentoPrimeiro: true }))}><ExternalLink className="h-4 w-4" />Abrir</Button>
        <Button variant="ghost" size="sm" onClick={() => window.open("/propostas", "_blank", "noopener")}><PenLine className="h-4 w-4" />Editar a história</Button>
      </div>
    </div>
  );
}
