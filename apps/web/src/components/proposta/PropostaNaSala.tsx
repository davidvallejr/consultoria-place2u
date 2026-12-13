/**
 * Proposta de UMA reunião: fica guardada na própria reunião (eventos.proposta) e nasce montada com os dados daquele
 * cliente — ficha do CRM (dor, objetivos, nicho, faturamento, produto, prazo, valor) e o plano do copiloto.
 * Na sala (lateral da equipe): o closer escolhe o produto, ajusta a condição e a proposta aparece na tela do cliente,
 * atualizando a cada ajuste. No card de Reuniões realizadas: o mesmo editor, sem a tela do cliente.
 * Cada ajuste salva sozinho; nada passa de um cliente para outro.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { Copy, Download, ExternalLink, Link2, MessageCircle, MonitorUp, MonitorX, RefreshCw } from "lucide-react";
import { proposta as P } from "@place2u/domain";
import { api } from "@/lib/api";
import { ProdutosDaCasa } from "@/components/proposta/ProdutosDaCasa";
import { abrirHTML, lerProdutos, lerRascunho } from "@/lib/proposta";
import { Button, Field, Input, Spinner, Textarea } from "@/components/ui";
import { cn } from "@/lib/cn";
import { Dinheiro } from "./Dinheiro";

export interface LinkPub { url: string; vistas: number; visto_em: string | null }
interface Resp { dados: P.DadosProposta; salva: boolean; em: string | null; link: LinkPub | null }

/** link da proposta para o cliente (consultoria.playtodigital.com.br/proposta/…): gerar, copiar, mandar pelo WhatsApp */
export function LinkProposta({ eventoId, d, inicial, telefone }: { eventoId: string; d: P.DadosProposta; inicial: LinkPub | null; telefone?: string | null }) {
  const [link, setLink] = useState<LinkPub | null>(inicial);
  const [gerando, setGerando] = useState(false);
  useEffect(() => setLink(inicial), [inicial?.url]); // eslint-disable-line react-hooks/exhaustive-deps
  const gerar = async () => {
    setGerando(true);
    try { const r = await api.post<{ url: string }>("/api/propostas/link", { evento_id: eventoId, dados: d }); setLink({ url: r.url, vistas: link?.vistas ?? 0, visto_em: link?.visto_em ?? null }); await navigator.clipboard.writeText(r.url).catch(() => undefined); toast.success("Link copiado. Ele mostra sempre a versão atual da proposta."); }
    catch (e) { toast.error((e as Error).message); } finally { setGerando(false); }
  };
  const erros = P.validar(d);
  if (!link) return <Button variant="outline" className="w-full" loading={gerando} disabled={erros.length > 0} onClick={gerar}><Link2 className="h-4 w-4" />Gerar link da proposta</Button>;
  const fone = String(telefone ?? "").replace(/\D/g, "");
  const texto = `${P.resumoWhatsApp(d)}\n\nSua proposta completa: ${link.url}`;
  const wa = `https://wa.me/${fone.length >= 10 ? (fone.length <= 11 ? `55${fone}` : fone) : ""}?text=${encodeURIComponent(texto)}`;
  return (
    <div className="space-y-1.5 rounded-xl bg-canvas p-2.5" data-link-proposta>
      <div className="flex items-center gap-1.5">
        <Input readOnly value={link.url} className="h-9 flex-1 text-xs" onFocus={(e) => e.currentTarget.select()} />
        <Button size="sm" variant="outline" onClick={() => void navigator.clipboard.writeText(link.url).then(() => toast.success("Link copiado."))}><Copy className="h-4 w-4" />Copiar</Button>
      </div>
      <div className="flex flex-wrap items-center gap-1">
        <Button size="sm" variant="ghost" onClick={() => window.open(wa, "_blank", "noopener")}><MessageCircle className="h-4 w-4" />Mandar no WhatsApp</Button>
        <Button size="sm" variant="ghost" onClick={() => window.open(link.url, "_blank", "noopener")}><ExternalLink className="h-4 w-4" />Abrir link</Button>
        <span className="ml-auto text-[11px] text-ink-muted">{link.vistas ? `aberto ${link.vistas}×` : "ainda não aberto"}</span>
      </div>
    </div>
  );
}
export const arquivoProposta = (d: P.DadosProposta) => `Proposta_${P.nomeProduto(d)}_${d.cliente.nome || "cliente"}.html`.replace(/[^\p{L}\p{N}._-]+/gu, "_");
export function baixarProposta(d: P.DadosProposta) {
  const url = URL.createObjectURL(new Blob([P.renderPropostaHTML(d)], { type: "text/html;charset=utf-8" }));
  const a = Object.assign(document.createElement("a"), { href: url, download: arquivoProposta(d) });
  a.click(); setTimeout(() => URL.revokeObjectURL(url), 2000);
}
export const copiarResumo = async (d: P.DadosProposta) => { try { await navigator.clipboard.writeText(P.resumoWhatsApp(d)); toast.success("Resumo copiado. Cole no WhatsApp do cliente."); } catch { toast.error("Não consegui copiar."); } };

/** troca o nome do cliente também na história (título e abertura começam pelo nome) */
function trocarNome(d: P.DadosProposta, novo: string): P.DadosProposta {
  const velho = d.cliente.nome.trim().split(/\s+/)[0];
  const curto = novo.trim().split(/\s+/)[0];
  const troca = (s: string) => (velho && curto && velho !== curto ? s.replace(new RegExp(`\\b${velho.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "g"), curto) : s);
  return { ...d, cliente: { ...d.cliente, nome: novo }, historia: { ...d.historia, titulo: troca(d.historia.titulo), abertura: troca(d.historia.abertura) } };
}

export function PropostaNaSala({ eventoId, cliente, p2p, naSala = true, onSalvou, telefone, refazerSinal = 0 }: { eventoId: string; cliente?: string | null; p2p: boolean; naSala?: boolean; onSalvou?: () => void; telefone?: string | null; refazerSinal?: number }) {
  const [link, setLink] = useState<LinkPub | null>(null);
  const [d, setD] = useState<P.DadosProposta | null>(null);
  const [salva, setSalva] = useState<"nao" | "salvando" | "ok">("nao");
  const [produtos] = useState(lerProdutos);
  const [aberta, setAberta] = useState(false);
  const [convidados, setConvidados] = useState<number | null>(null);
  const carregado = useRef(false);

  // a proposta desta reunião (salva, ou montada com a ficha + plano do copiloto)
  useEffect(() => {
    carregado.current = false; setD(null);
    api.get<Resp>(`/api/reunioes/${eventoId}/proposta`)
      .then((r) => { setD(r.dados); setSalva(r.salva ? "ok" : "nao"); setLink(r.link); })
      .catch(() => { const r = lerRascunho(); setD(cliente ? trocarNome(r, cliente) : r); });
  }, [eventoId]); // eslint-disable-line react-hooks/exhaustive-deps
  // cada ajuste salva na reunião (1 s depois de parar de mexer)
  useEffect(() => {
    if (!d) return;
    if (!carregado.current) { carregado.current = true; return; }
    setSalva("salvando");
    const t = setTimeout(() => {
      api.put(`/api/reunioes/${eventoId}/proposta`, { dados: d }).then(() => { setSalva("ok"); onSalvou?.(); }).catch((e) => { setSalva("nao"); toast.error((e as Error).message); });
    }, 1000);
    return () => clearTimeout(t);
  }, [d]); // eslint-disable-line react-hooks/exhaustive-deps

  // o "+" da sala salvou dados do negócio: refaz a história com eles (mantém produto e valores)
  useEffect(() => { if (refazerSinal && d) void refazer(eventoId, d).then(setD).catch(() => undefined); }, [refazerSinal]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!d) return <Spinner />;
  return <Editor link={link} telefone={telefone} d={d} setD={setD as React.Dispatch<React.SetStateAction<P.DadosProposta>>} {...{ eventoId, p2p, naSala, produtos, aberta, setAberta, convidados, setConvidados, salva }} />;
}

/** refaz a história com a ficha e o plano de agora; mantém produto, valores e validade que o closer já ajustou */
async function refazer(eventoId: string, atual: P.DadosProposta): Promise<P.DadosProposta> {
  const r = await api.get<Resp>(`/api/reunioes/${eventoId}/proposta?montar=1`);
  return { ...r.dados, produto: atual.produto, entregaveis: atual.entregaveis, valores: atual.valores, validade: atual.validade, data: atual.data, mostrar: atual.mostrar, closer: { ...r.dados.closer, whatsapp: atual.closer.whatsapp } };
}

function Editor({ link, telefone, d, setD, eventoId, p2p, naSala, produtos, aberta, setAberta, convidados, setConvidados, salva }: {
  link: LinkPub | null; telefone?: string | null; d: P.DadosProposta; setD: React.Dispatch<React.SetStateAction<P.DadosProposta>>; eventoId: string; p2p: boolean; naSala: boolean; produtos: P.ProdutoConfig[];
  aberta: boolean; setAberta: (v: boolean) => void; convidados: number | null; setConvidados: (n: number) => void; salva: "nao" | "salvando" | "ok";
}) {
  const [historia, setHistoria] = useState(false);
  const erros = useMemo(() => P.validar(d), [d]);
  const conta = useMemo(() => P.calcular(d.valores), [d.valores]);
  const setV = (p: Partial<P.DadosProposta["valores"]>) => setD((x) => ({ ...x, valores: { ...x.valores, ...p } }));
  const ativo = produtos.find((p) => p.produto.meses === d.produto.meses && p.valores.final_centavos === d.valores.final_centavos && p.produto.tipo === d.produto.tipo && !d.produto.linha)?.id;

  const enviar = async (dados: P.DadosProposta | null) => {
    if (!naSala) return false;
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
        <ProdutosDaCasa compacto d={d} escolher={(p) => setD((x) => P.escolherProduto(x, p))} />
        <p className="mb-1.5 mt-3 text-xs font-semibold text-ink-muted">Condições prontas</p>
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

      <div className="space-y-2 rounded-2xl border border-line p-3">
        <button type="button" onClick={() => setHistoria((x) => !x)} className="flex w-full items-center justify-between text-left text-xs font-semibold text-ink-muted">
          <span>História da proposta {d.historia.ouvimos.length ? `· ${d.historia.ouvimos.length} pontos da conversa` : "· ficha ainda vazia"}</span><span>{historia ? "fechar" : "editar"}</span>
        </button>
        {historia && <div className="space-y-2">
          <Field label="Título da capa (*palavra* fica em destaque)"><Input value={d.historia.titulo} onChange={(e) => setD((x) => ({ ...x, historia: { ...x.historia, titulo: e.target.value } }))} /></Field>
          <Field label="Abertura"><Textarea rows={4} value={d.historia.abertura} onChange={(e) => setD((x) => ({ ...x, historia: { ...x.historia, abertura: e.target.value } }))} /></Field>
          {d.historia.ouvimos.map((o, i) => (
            <Field key={i} label={o.titulo}><Textarea rows={2} value={o.texto} onChange={(e) => setD((x) => ({ ...x, historia: { ...x.historia, ouvimos: x.historia.ouvimos.map((y, j) => (j === i ? { ...y, texto: e.target.value } : y)) } }))} /></Field>
          ))}
          <Field label="Como fica (um por linha — vem do plano do copiloto)"><Textarea rows={4} value={d.historia.diagnostico.depois.join("\n")} onChange={(e) => setD((x) => ({ ...x, historia: { ...x.historia, diagnostico: { ...x.historia.diagnostico, titulo: x.historia.diagnostico.titulo || "O que trava hoje e *o que muda* com o plano.", depois: e.target.value.split("\n") } } }))} /></Field>
        </div>}
        <Button variant="ghost" size="sm" onClick={async () => { try { setD(await refazer(eventoId, d)); toast.success("História refeita com a ficha e o plano de agora."); } catch (e) { toast.error((e as Error).message); } }}>
          <RefreshCw className="h-4 w-4" />Refazer com a ficha e o plano
        </Button>
      </div>

      {naSala && (p2p ? (
        aberta
          ? <div className="space-y-2">
              <p className="rounded-xl bg-emerald-500/10 px-3 py-2 text-xs font-semibold text-emerald-600">● Ao vivo na tela do cliente{convidados === 0 ? " (abre quando ele entrar)" : ""}. Cada ajuste aparece para ele.</p>
              <Button variant="outline" className="w-full" onClick={fechar}><MonitorX className="h-4 w-4" />Fechar a proposta na tela dele</Button>
            </div>
          : <Button size="lg" className="w-full" disabled={erros.length > 0} onClick={mostrar}><MonitorUp className="h-4 w-4" />Mostrar na tela do cliente</Button>
      ) : <p className="text-xs text-ink-muted">Mostrar na tela do cliente funciona na sala nativa (P2P). Aqui, abra a proposta e compartilhe a tela.</p>)}
      <LinkProposta eventoId={eventoId} d={d} inicial={link} telefone={telefone} />
      <div className="flex flex-wrap items-center gap-1">
        <Button variant="ghost" size="sm" onClick={() => abrirHTML(P.renderPropostaHTML(d, { pagamentoPrimeiro: naSala }))}><ExternalLink className="h-4 w-4" />Abrir</Button>
        <Button variant="ghost" size="sm" onClick={() => void copiarResumo(d)}><Copy className="h-4 w-4" />Resumo WhatsApp</Button>
        <Button variant="ghost" size="sm" disabled={erros.length > 0} onClick={() => baixarProposta(d)}><Download className="h-4 w-4" />Baixar</Button>
        <span className="ml-auto text-[11px] text-ink-muted">{salva === "salvando" ? "salvando…" : salva === "ok" ? "salva na reunião" : "ainda não salva"}</span>
      </div>
    </div>
  );
}
