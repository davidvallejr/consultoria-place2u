/**
 * /propostas — gerador de proposta comercial. O closer mexe só na história (capa, "o que ouvimos", diagnóstico) e nos
 * valores; o resto (Método P.L.A.C.E, CCR, jornada, entregáveis, cases, aceite pelo WhatsApp) vem de
 * packages/domain/src/proposta.ts. Sai um HTML único: baixar, abrir, copiar o resumo de WhatsApp.
 * O rascunho fica no navegador (localStorage), um por pessoa. "Gerar link" publica a proposta em
 * <sistema>/proposta/<código> (mesmo cliente = mesmo link, atualizado); "Links gerados" lista os já enviados.
 */
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { BookmarkPlus, Copy, Download, ExternalLink, Link2, RotateCcw, X } from "lucide-react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { proposta as P } from "@place2u/domain";
import { Button, Card, Field, Input, PageHeader, SectionTitle, Select, Switch, Textarea } from "@/components/ui";
import { Dinheiro } from "@/components/proposta/Dinheiro";
import { abrirHTML, apagarProduto, emDias, hojeISO, lerProdutos, lerRascunho, salvarProduto, salvarRascunho } from "@/lib/proposta";
import { cn } from "@/lib/cn";

type D = P.DadosProposta;

const linhas = (xs: string[]) => xs.join("\n");
const deLinhas = (s: string) => s.split("\n").map((x) => x.trim()).filter(Boolean);

export default function PropostaGeradorPage() {
  const [d, setD] = useState<D>(lerRascunho);
  const [produtos, setProdutos] = useState(lerProdutos);
  useEffect(() => salvarRascunho(d), [d]);
  const guardarProduto = () => {
    const rotulo = prompt("Nome do produto (aparece na tela da reunião):", `${P.nomeProduto(d)} · ${d.produto.meses} meses`);
    if (!rotulo?.trim()) return;
    salvarProduto(P.comoProduto(d, rotulo)); setProdutos(lerProdutos()); toast.success("Produto salvo. Já aparece na sala.");
  };

  const set = <K extends keyof D>(k: K, v: D[K]) => setD((x) => ({ ...x, [k]: v }));
  const setH = (p: Partial<D["historia"]>) => setD((x) => ({ ...x, historia: { ...x.historia, ...p } }));
  const setDiag = (p: Partial<D["historia"]["diagnostico"]>) => setH({ diagnostico: { ...d.historia.diagnostico, ...p } });
  const setV = (p: Partial<D["valores"]>) => setD((x) => ({ ...x, valores: { ...x.valores, ...p } }));
  const setOuv = (i: number, p: Partial<P.CardTexto>) => setH({ ouvimos: d.historia.ouvimos.map((o, j) => (j === i ? { ...o, ...p } : o)) });
  const mostrar = { place: true, ccr: true, entregaveis: true, cases: true, ...(d.mostrar ?? {}) };

  const erros = useMemo(() => P.validar(d), [d]);
  const html = useMemo(() => P.renderPropostaHTML(d), [d]);
  const conta = useMemo(() => P.calcular(d.valores), [d.valores]);
  const arquivo = `Proposta_${P.nomeProduto(d)}_${d.cliente.nome || "cliente"}.html`.replace(/[^\p{L}\p{N}._-]+/gu, "_");

  const baixar = () => {
    const url = URL.createObjectURL(new Blob([html], { type: "text/html;charset=utf-8" }));
    const a = Object.assign(document.createElement("a"), { href: url, download: arquivo });
    a.click(); setTimeout(() => URL.revokeObjectURL(url), 2000);
  };
  const abrir = () => abrirHTML(html);
  const copiar = async (t: string, ok: string) => { try { await navigator.clipboard.writeText(t); toast.success(ok); } catch { toast.error("Não consegui copiar."); } };
  const qc = useQueryClient();
  const [link, setLink] = useState<{ token: string; url: string; cliente: string } | null>(() => { try { return JSON.parse(localStorage.getItem("p2u_proposta_link_v1") || "null"); } catch { return null; } });
  const [gerando, setGerando] = useState(false);
  const gerarLink = async () => {
    setGerando(true);
    try {
      const mesmo = link && link.cliente.trim().toLowerCase() === d.cliente.nome.trim().toLowerCase();
      const r = await api.post<{ token: string; url: string }>("/api/propostas/link", { dados: d, token: mesmo ? link!.token : undefined });
      const novo = { ...r, cliente: d.cliente.nome };
      setLink(novo); try { localStorage.setItem("p2u_proposta_link_v1", JSON.stringify(novo)); } catch { /* sem storage */ }
      await navigator.clipboard.writeText(r.url).catch(() => undefined);
      toast.success(mesmo ? "Link atualizado e copiado." : "Link criado e copiado.");
      void qc.invalidateQueries({ queryKey: ["propostas-links"] });
    } catch (e) { toast.error((e as Error).message); } finally { setGerando(false); }
  };
  const recomecar = () => { if (confirm("Voltar ao modelo da Carla? O rascunho atual é substituído.")) setD({ ...P.exemploCarla(), data: hojeISO(), validade: emDias(3) }); };

  return (
    <div className="page max-w-7xl py-6">
      <PageHeader title="Gerador de proposta" subtitle="Mexa na história e nos valores. O Método Place, a jornada e o aceite saem prontos."
        actions={<div className="flex flex-wrap gap-2">
          <Button variant="ghost" size="sm" onClick={recomecar}><RotateCcw className="h-4 w-4" />Modelo</Button>
          <Button variant="outline" size="sm" onClick={() => copiar(P.resumoWhatsApp(d), "Resumo copiado.")}><Copy className="h-4 w-4" />Resumo WhatsApp</Button>
          <Button variant="outline" size="sm" onClick={abrir}><ExternalLink className="h-4 w-4" />Abrir</Button>
          <Button variant="outline" size="sm" onClick={baixar} disabled={erros.length > 0}><Download className="h-4 w-4" />Baixar HTML</Button>
          <Button size="sm" onClick={gerarLink} loading={gerando} disabled={erros.length > 0}><Link2 className="h-4 w-4" />{link && link.cliente.trim().toLowerCase() === d.cliente.nome.trim().toLowerCase() ? "Atualizar link" : "Gerar link"}</Button>
        </div>} />

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div className="space-y-5">
          <Card className="space-y-3 p-4 sm:p-5">
            <SectionTitle title="Produtos configurados" subtitle="Um toque troca produto e condição. Os mesmos aparecem na aba Proposta da sala." action={<Button size="sm" variant="outline" onClick={guardarProduto}><BookmarkPlus className="h-4 w-4" />Salvar atual</Button>} />
            <div className="flex flex-wrap gap-1.5">
              {produtos.map((p) => (
                <span key={p.id} className={cn("inline-flex items-center gap-1 rounded-full border border-line pl-3 pr-1 text-xs font-semibold", p.produto.meses === d.produto.meses && p.valores.final_centavos === d.valores.final_centavos && "border-ink")}>
                  <button type="button" className="py-1.5" onClick={() => setD((x) => P.aplicarProduto(x, p))}>{p.rotulo}</button>
                  {!P.PRODUTOS_INICIAIS.some((i) => i.id === p.id) && <button type="button" aria-label="Apagar" className="rounded-full p-1 text-ink-muted hover:text-ink" onClick={() => { apagarProduto(p.id); setProdutos(lerProdutos()); }}><X className="h-3 w-3" /></button>}
                </span>
              ))}
            </div>
          </Card>

          <Card className="space-y-4 p-4 sm:p-5">
            <SectionTitle title="Valores" subtitle={`${d.valores.entrada_centavos ? "Entrada + " : ""}${conta.cronograma.length}x de ${P.moeda(conta.parcela_centavos)} · última em ${P.dataBR(conta.ultima)}${conta.economia_centavos ? ` · economia ${P.moeda(conta.economia_centavos)}` : ""}`} />
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Valor de tabela (R$)"><Dinheiro valor={d.valores.tabela_centavos} onChange={(c) => setV({ tabela_centavos: c })} /></Field>
              <Field label="Condição especial (R$)"><Dinheiro valor={d.valores.final_centavos} onChange={(c) => setV({ final_centavos: c })} /></Field>
              <Field label="Entrada (R$)" hint="0 = sem entrada"><Dinheiro valor={d.valores.entrada_centavos} onChange={(c) => setV({ entrada_centavos: c })} /></Field>
              <Field label="Entrada via"><Input value={d.valores.entrada_meio} onChange={(e) => setV({ entrada_meio: e.target.value })} /></Field>
              <Field label="Parcelas do restante"><Input type="number" min={1} max={24} value={d.valores.parcelas} onChange={(e) => setV({ parcelas: Number(e.target.value) || 1 })} /></Field>
              <Field label="1ª parcela em"><Input type="date" value={d.valores.primeira_parcela} onChange={(e) => setV({ primeira_parcela: e.target.value })} /></Field>
              <Field label="Parcelas no" hint="Opcional: cartão, boleto…"><Input value={d.valores.parcelas_meio ?? ""} placeholder="(não dizer)" onChange={(e) => setV({ parcelas_meio: e.target.value || null })} /></Field>
              <Field label="Condição vale até"><Input type="date" value={d.validade} onChange={(e) => set("validade", e.target.value)} /></Field>
            </div>
          </Card>

          <Card className="space-y-4 p-4 sm:p-5">
            <SectionTitle title="Cliente e produto" />
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Nome do cliente"><Input value={d.cliente.nome} onChange={(e) => set("cliente", { ...d.cliente, nome: e.target.value })} /></Field>
              <Field label="Empresa" hint="Opcional"><Input value={d.cliente.empresa ?? ""} onChange={(e) => set("cliente", { ...d.cliente, empresa: e.target.value || null })} /></Field>
              <Field label="Closer"><Input value={d.closer.nome} onChange={(e) => set("closer", { ...d.closer, nome: e.target.value })} /></Field>
              <Field label="WhatsApp do closer" hint="Com 55 e DDD. Vazio = o cliente escolhe o contato."><Input inputMode="numeric" placeholder="5513999999999" value={d.closer.whatsapp ?? ""} onChange={(e) => set("closer", { ...d.closer, whatsapp: e.target.value.replace(/\D/g, "") || null })} /></Field>
              <Field label="Produto">
                <Select value={d.produto.tipo} onChange={(e) => set("produto", { ...d.produto, tipo: e.target.value as "consultoria" })}>
                  <option value="consultoria">Consultoria</option><option value="assessoria">Assessoria</option>
                </Select>
              </Field>
              <Field label="Canal"><Input value={d.produto.canal} onChange={(e) => set("produto", { ...d.produto, canal: e.target.value })} /></Field>
              <Field label="Meses de contrato"><Input type="number" min={1} max={24} value={d.produto.meses} onChange={(e) => set("produto", { ...d.produto, meses: Number(e.target.value) || 1 })} /></Field>
              <Field label="Data da proposta" hint="Dá o nome dos meses da jornada"><Input type="date" value={d.data} onChange={(e) => set("data", e.target.value)} /></Field>
            </div>
          </Card>

          <Card className="space-y-4 p-4 sm:p-5">
            <SectionTitle title="História inicial" subtitle="Use *asteriscos* para destacar em laranja. Só o que o cliente contou: nada de número inventado." />
            <Field label="Título da capa"><Textarea className="min-h-[64px]" value={d.historia.titulo} onChange={(e) => setH({ titulo: e.target.value })} /></Field>
            <Field label="Abertura"><Textarea value={d.historia.abertura} onChange={(e) => setH({ abertura: e.target.value })} /></Field>
            <div className="grid gap-3 sm:grid-cols-2">
              {d.historia.ouvimos.map((o, i) => (
                <div key={i} className="space-y-2 rounded-2xl border border-line p-3">
                  <Input className="h-10" value={o.titulo} placeholder="Título do card" onChange={(e) => setOuv(i, { titulo: e.target.value })} />
                  <Textarea className="min-h-[72px]" value={o.texto} placeholder="O que o cliente contou" onChange={(e) => setOuv(i, { texto: e.target.value })} />
                </div>
              ))}
            </div>
            <Field label="Diagnóstico · título"><Input value={d.historia.diagnostico.titulo} onChange={(e) => setDiag({ titulo: e.target.value })} /></Field>
            <Field label="Diagnóstico · texto"><Textarea value={d.historia.diagnostico.texto} onChange={(e) => setDiag({ texto: e.target.value })} /></Field>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Como está hoje" hint="Uma linha por item"><Textarea value={linhas(d.historia.diagnostico.hoje)} onChange={(e) => setDiag({ hoje: e.target.value.split("\n") })} onBlur={(e) => setDiag({ hoje: deLinhas(e.target.value) })} /></Field>
              <Field label="Como fica com o Método" hint="Uma linha por item"><Textarea value={linhas(d.historia.diagnostico.depois)} onChange={(e) => setDiag({ depois: e.target.value.split("\n") })} onBlur={(e) => setDiag({ depois: deLinhas(e.target.value) })} /></Field>
            </div>
          </Card>

          <Card className="space-y-3 p-4 sm:p-5">
            <SectionTitle title="Blocos da página" />
            <Switch checked={mostrar.place} onChange={(v) => set("mostrar", { ...mostrar, place: v })} label="Método P.L.A.C.E" description="O que a gente faz na loja" />
            <Switch checked={mostrar.ccr} onChange={(v) => set("mostrar", { ...mostrar, ccr: v })} label="Método CCR" description="Como o cliente aprende (ótimo para consultoria)" />
            <Switch checked={mostrar.entregaveis} onChange={(v) => set("mostrar", { ...mostrar, entregaveis: v })} label="7 entregáveis" />
            <Switch checked={mostrar.cases} onChange={(v) => set("mostrar", { ...mostrar, cases: v })} label="Cases" description="Karol Criativa, Rafael Abreu, Space Print" />
          </Card>
        </div>

        <div className="lg:sticky lg:top-4 lg:self-start">
          {erros.length > 0 && (
            <div className="mb-3 rounded-2xl border border-coral-600/40 bg-coral-600/10 p-3 text-sm">
              {erros.map((e) => <p key={e}>⚠️ {e}</p>)}
            </div>
          )}
          {link && link.cliente.trim().toLowerCase() === d.cliente.nome.trim().toLowerCase() && (
            <div className="mb-3 flex items-center gap-2 rounded-2xl bg-canvas p-2.5" data-link-gerador>
              <Input readOnly value={link.url} className="h-9 flex-1 text-xs" onFocus={(e) => e.currentTarget.select()} />
              <Button size="sm" variant="outline" onClick={() => copiar(link.url, "Link copiado.")}><Copy className="h-4 w-4" />Copiar</Button>
            </div>
          )}
          <div className="overflow-hidden rounded-3xl border border-line bg-[#0B1020]">
            <iframe title="Prévia da proposta" srcDoc={html} className="h-[78vh] w-full" sandbox="allow-scripts allow-popups" />
          </div>
          <p className="hint mt-2">Prévia do celular do cliente. O botão de aceite abre o WhatsApp com a mensagem pronta.</p>
          <LinksGerados />
        </div>
      </div>
    </div>
  );
}

interface LinhaLink { token: string; url: string; cliente: string; evento_id: string | null; atualizado_em: string; vistas: number; visto_em: string | null; por: string | null; desativado: boolean }
/** os links de proposta já gerados (do gerador e das reuniões), com quantas vezes o cliente abriu */
function LinksGerados() {
  const q = useQuery({ queryKey: ["propostas-links"], queryFn: () => api.get<{ itens: LinhaLink[] }>("/api/propostas/links") });
  const it = (q.data?.itens ?? []).filter((l) => !l.desativado);
  if (!it.length) return null;
  const quando = (iso: string) => new Date(iso).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Sao_Paulo" });
  return (
    <Card className="mt-4 p-4">
      <SectionTitle title="Links gerados" subtitle="Cada cliente com o seu link. Os das reuniões mostram sempre a proposta atual da reunião." />
      <ul className="mt-2 divide-y divide-line text-sm">{it.map((l) => (
        <li key={l.token} className="flex items-center gap-2 py-2">
          <div className="min-w-0 flex-1"><b className="block truncate">{l.cliente || "—"}</b>
            <span className="text-xs text-ink-muted">{l.evento_id ? "da reunião" : "avulso"} · {quando(l.atualizado_em)}{l.por ? ` · ${l.por}` : ""} · {l.vistas ? `aberto ${l.vistas}×` : "ainda não aberto"}</span></div>
          <Button size="sm" variant="ghost" onClick={() => void navigator.clipboard.writeText(l.url).then(() => toast.success("Link copiado."))}><Copy className="h-4 w-4" /></Button>
          <Button size="sm" variant="ghost" onClick={() => window.open(l.url, "_blank", "noopener")}><ExternalLink className="h-4 w-4" /></Button>
        </li>
      ))}</ul>
    </Card>
  );
}
