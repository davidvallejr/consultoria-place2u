/** Calculadora de preços do painel do cliente: o Empresário conduz, passo a passo, do custo ao preço que dá lucro,
 *  por canal do contrato. Mesma conta da planilha (motor em @place2u/domain). Também usada na ficha, só para ler. */
import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Briefcase, Download, Pencil, Plus, Trash2 } from "lucide-react";
import { precificacao as P } from "@place2u/domain";
import { api } from "@/lib/api";
import { cn } from "@/lib/cn";
import { Button, Field, Input, LoadError, Select, Spinner, Switch } from "@/components/ui";

type Entrada = P.Entrada;
interface Item { id: string; canal: P.Canal; nome: string; entrada: Entrada; atualizado_por: string | null; atualizado_em: string }
interface Dados { canais: P.Canal[]; itens: Item[] }

const brl = (v: number | null | undefined) => (v === null || v === undefined ? "—" : v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" }));
const pc = (v: number) => `${v.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`;
const PASSOS = ["Canal", "Custos", "Como você vende", "Lucro", "Seu preço"] as const;

/** "1.234,56", "12,5" e "12.5" (teclado do celular) viram número */
export const lerNumero = (t: string) => Number(t.includes(",") ? t.replace(/\./g, "").replace(",", ".") : (t.match(/\./g) ?? []).length > 1 ? t.replace(/\./g, "") : t) || 0;
/** campo numérico que aceita vírgula e deixa o campo vazio enquanto a pessoa digita */
function Num({ valor, onChange, sufixo, ...p }: { valor: number | null | undefined; onChange: (v: number) => void; sufixo?: string } & Omit<React.InputHTMLAttributes<HTMLInputElement>, "onChange">) {
  const [txt, setTxt] = useState(valor ? String(valor).replace(".", ",") : "");
  const lido = lerNumero(txt);
  // valor mudou por fora (ex.: botão de 15%): o campo acompanha sem perder o foco de quem digita
  useEffect(() => { if ((valor || 0) !== lido) setTxt(valor ? String(valor).replace(".", ",") : ""); }, [valor]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="relative">
      <Input inputMode="decimal" value={txt} onChange={(e) => { const t = e.target.value.replace(/[^\d,.]/g, ""); setTxt(t); onChange(lerNumero(t)); }} className={cn(sufixo && "pr-12")} {...p} />
      {sufixo && <span className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 text-sm text-ink-muted">{sufixo}</span>}
    </div>
  );
}

/** a fala do Empresário em cada passo */
function Empresario({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex gap-3 rounded-2xl bg-canvas p-4" data-uso-area="precos-guia">
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-brand-700 text-white" aria-hidden><Briefcase className="h-5 w-5" /></span>
      <div className="min-w-0 text-sm leading-relaxed"><p className="font-semibold">Empresário</p><div className="mt-0.5 space-y-1.5 text-ink">{children}</div></div>
    </div>
  );
}

function Assistente({ inicial, canais, onSalvar, salvando, onFechar }: { inicial: Entrada; canais: P.Canal[]; onSalvar: (e: Entrada) => void; salvando: boolean; onFechar: () => void }) {
  const [e, setE] = useState<Entrada>(inicial);
  const [passo, setPasso] = useState(canais.length === 1 || inicial.nome ? 1 : 0);
  const [subir, setSubir] = useState(20), [desc, setDesc] = useState(20);
  const muda = (p: Partial<Entrada>) => setE((x) => ({ ...x, ...p }));
  const sho = e.sho ?? P.PADRAO_SHO, ml = e.ml ?? P.PADRAO_ML, amz = e.amz ?? P.PADRAO_AMZ;
  const ideal = useMemo(() => P.precoParaMeta(e), [e]), minimo = useMemo(() => P.precoMinimo(e), [e]);
  const r = ideal === null ? null : P.calcular(e, ideal), atual = e.preco_atual ? P.calcular(e, e.preco_atual) : null;
  const cen = useMemo(() => (passo === 4 ? P.cenarios(e) : []), [e, passo]);
  const dicas = ideal === null ? [] : P.dicas(e, atual ? e.preco_atual! : ideal);
  const ajuste = ideal === null ? null : P.subirEDescontar(e, e.preco_atual || ideal, subir, desc);
  const falta = passo === 1 && (!e.nome.trim() || !e.custo) ? "Dê um nome e informe o custo do produto." : passo === 2 && e.canal === "AMZ" ? P.limitesFBA(amz)[0] ?? null : null;
  const canal = P.NOME_CANAL[e.canal];

  return (
    <div className="rounded-3xl border border-line bg-surface p-4 sm:p-6" data-uso-area="precos-assistente">
      <ol className="mb-5 flex flex-wrap gap-1.5" aria-label="Passos">
        {PASSOS.map((t, i) => (
          <li key={t}><button type="button" disabled={i > passo && !!falta} onClick={() => setPasso(i)} aria-current={i === passo ? "step" : undefined}
            className={cn("rounded-full px-3 py-1 text-xs font-semibold", i === passo ? "bg-brand-700 text-white" : i < passo ? "bg-brand-50 text-brand-700" : "bg-canvas text-ink-muted")}>{i + 1}. {t}</button></li>))}
      </ol>

      {passo === 0 && <div className="space-y-4">
        <Empresario><p>Vamos achar o preço certo juntos. Primeiro: em qual canal você vai vender este produto? Cada um cobra de um jeito, então a conta muda.</p></Empresario>
        <div className="grid gap-2 sm:grid-cols-3">{canais.map((c) => (
          <button key={c} type="button" onClick={() => { setE({ ...P.novaEntrada(c), nome: e.nome, custo: e.custo, custo_variavel: e.custo_variavel, nf_pct: e.nf_pct, despesas_pct: e.despesas_pct, custo_fixo: e.custo_fixo, meta_pct: e.meta_pct, preco_atual: e.preco_atual }); setPasso(1); }}
            className={cn("rounded-2xl border p-4 text-left font-semibold", e.canal === c ? "border-brand-600 bg-brand-50" : "border-line hover:border-brand-400")}>{P.NOME_CANAL[c]}</button>))}</div>
      </div>}

      {passo === 1 && <div className="space-y-4">
        <Empresario><p>Agora o que o produto custa para você. Preço certo começa em custo certo: se esquecer a embalagem ou o imposto, o lucro some sem você ver.</p>
          <p>Imposto é o da nota fiscal, em % da venda. Na dúvida, pergunte ao seu contador. Despesas fixas são aluguel, equipe e ferramentas, em % do que você fatura.</p></Empresario>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Nome do produto" className="sm:col-span-2"><Input value={e.nome} onChange={(x) => muda({ nome: x.target.value })} placeholder="Ex.: Camiseta UV infantil" maxLength={120} /></Field>
          <Field label="Custo do produto" hint="Quanto você paga por unidade."><Num valor={e.custo} onChange={(v) => muda({ custo: v })} sufixo="R$" /></Field>
          <Field label="Embalagem, etiqueta e brinde" hint="Por unidade vendida."><Num valor={e.custo_variavel} onChange={(v) => muda({ custo_variavel: v })} sufixo="R$" /></Field>
          <Field label="Imposto da nota" hint="Simples Nacional no comércio começa em 4%."><Num valor={e.nf_pct} onChange={(v) => muda({ nf_pct: v })} sufixo="%" /></Field>
          <Field label="Despesas fixas (opcional)" hint="Aluguel, equipe, ferramentas: % do faturamento."><Num valor={e.despesas_pct} onChange={(v) => muda({ despesas_pct: v })} sufixo="%" /></Field>
        </div>
      </div>}

      {passo === 2 && <div className="space-y-4">
        {e.canal === "SHO" && <>
          <Empresario><p>Na Shopee a comissão e a taxa fixa mudam pela faixa de preço: até R$ 79,99 são 20% + R$ 4,50; acima disso 14% + uma taxa fixa que sobe com o preço. Eu já faço essa conta para você.</p></Empresario>
          <Field label="Você vende como"><Select value={sho.vendedor} onChange={(x) => muda({ sho: { ...sho, vendedor: x.target.value as "CPF" | "CNPJ", mais450: x.target.value === "CPF" && sho.mais450 } })}><option value="CNPJ">CNPJ</option><option value="CPF">CPF</option></Select></Field>
          {sho.vendedor === "CPF" && <Switch checked={sho.mais450} onChange={(v) => muda({ sho: { ...sho, mais450: v } })} label="Mais de 450 pedidos nos últimos 90 dias" description="A Shopee cobra R$ 3 a mais por item." />}
          <Switch checked={sho.destaque} onChange={(v) => muda({ sho: { ...sho, destaque: v } })} label="Participa da campanha de destaque" description="Soma 2,5% do preço à comissão." />
        </>}
        {e.canal === "ML" && <>
          <Empresario><p>No Mercado Livre a comissão depende da categoria e do tipo de anúncio. Veja o número exato na tela de criar anúncio e escolha aqui.</p>
            <p>Abaixo de R$ 79 o ML cobra uma taxa fixa; a partir de R$ 79 você paga parte do frete, que depende do peso e da sua reputação. Nunca os dois.</p></Empresario>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Tipo de anúncio"><Select value={ml.tipo} onChange={(x) => { const t = x.target.value as "classico" | "premium"; muda({ ml: { ...ml, tipo: t, comissao_pct: t === "premium" ? 17 : 12 } }); }}><option value="classico">Clássico</option><option value="premium">Premium</option></Select></Field>
            <Field label="Comissão da sua categoria"><Select value={String(ml.comissao_pct)} onChange={(x) => muda({ ml: { ...ml, comissao_pct: Number(x.target.value) } })}>{P.COMISSOES_ML[ml.tipo].map((c) => <option key={c} value={c}>{pc(c)}</option>)}</Select></Field>
            <Field label="Forma de envio"><Select value={ml.envio} onChange={(x) => muda({ ml: { ...ml, envio: x.target.value as P.MercadoLivre["envio"] } })}>{Object.entries(P.ENVIOS_ML).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
            <Field label="Sua reputação"><Select value={ml.reputacao} onChange={(x) => muda({ ml: { ...ml, reputacao: x.target.value as P.MercadoLivre["reputacao"] } })}>{Object.entries(P.REPUTACOES_ML).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
            <Field label="Peso com embalagem" hint="Define o frete a partir de R$ 79."><Num valor={ml.peso_kg} onChange={(v) => muda({ ml: { ...ml, peso_kg: v } })} sufixo="kg" /></Field>
            <Field label="Taxa fixa abaixo de R$ 79"><Select value={ml.taxa} onChange={(x) => muda({ ml: { ...ml, taxa: x.target.value as P.MercadoLivre["taxa"] } })}>{Object.entries(P.TAXA_ML).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
          </div>
          <Switch checked={ml.pet} onChange={(v) => muda({ ml: { ...ml, pet: v } })} label="Alimento para animais" description="Frete com 75% de desconto entre R$ 79 e R$ 200, para reputação verde." />
        </>}
        {e.canal === "AMZ" && <>
          <Empresario><p>Na Amazon a comissão vem da categoria (com mínimo de R$ 1 ou R$ 2 por venda) e a tarifa de envio vem do programa.</p>
            <p>No FBA o seu estoque fica na Amazon e vale o peso de envio: o maior entre o peso real e as medidas da caixa. No DBA a Amazon coleta com você e vale o peso real.</p></Empresario>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Categoria" className="sm:col-span-2"><Select value={amz.categoria} onChange={(x) => muda({ amz: { ...amz, categoria: x.target.value } })}>{Object.entries(P.CATEGORIAS_AMZ).sort((a, b) => a[1].localeCompare(b[1])).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
            <Field label="Programa"><Select value={amz.programa} onChange={(x) => muda({ amz: { ...amz, programa: x.target.value as "FBA" | "DBA" } })}>{Object.entries(P.PROGRAMAS_AMZ).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
            <Field label="Peso com embalagem"><Num valor={amz.peso_kg} onChange={(v) => muda({ amz: { ...amz, peso_kg: v } })} sufixo="kg" /></Field>
            {amz.programa === "FBA" && <div className="grid grid-cols-3 gap-2 sm:col-span-2">
              <Field label="Comprimento"><Num valor={amz.c} onChange={(v) => muda({ amz: { ...amz, c: v } })} sufixo="cm" /></Field>
              <Field label="Largura"><Num valor={amz.l} onChange={(v) => muda({ amz: { ...amz, l: v } })} sufixo="cm" /></Field>
              <Field label="Altura"><Num valor={amz.a} onChange={(v) => muda({ amz: { ...amz, a: v } })} sufixo="cm" /></Field>
            </div>}
          </div>
          {P.limitesFBA(amz).map((x) => <p key={x} role="alert" className="text-sm text-coral-600">{x}</p>)}
        </>}
      </div>}

      {passo === 3 && <div className="space-y-4">
        <Empresario><p>Quanto você quer que sobre limpo em cada venda, depois de pagar tudo? Esse é o lucro líquido. Para começar, 10% a 15% é um alvo saudável; abaixo de 5% qualquer imprevisto vira prejuízo.</p>
          <p>Se já vende este produto, informe o preço de hoje: eu comparo com o ideal.</p></Empresario>
        <div className="flex flex-wrap gap-2">{[5, 10, 15, 20, 25].map((m) => <button key={m} type="button" onClick={() => muda({ meta_pct: m })} className={cn("rounded-full border px-4 py-1.5 text-sm font-semibold", e.meta_pct === m ? "border-brand-600 bg-brand-50 text-brand-700" : "border-line")}>{m}%</button>)}</div>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Lucro líquido desejado"><Num valor={e.meta_pct} onChange={(v) => muda({ meta_pct: Math.min(80, v) })} sufixo="%" /></Field>
          <Field label="Preço que você pratica hoje (opcional)"><Num valor={e.preco_atual ?? 0} onChange={(v) => muda({ preco_atual: v || null })} sufixo="R$" /></Field>
          <Field label="Custo fixo por unidade (opcional)" hint="Se rateia algo fixo em R$ por peça."><Num valor={e.custo_fixo} onChange={(v) => muda({ custo_fixo: v })} sufixo="R$" /></Field>
        </div>
      </div>}

      {passo === 4 && <div className="space-y-5">
        {ideal === null ? <Empresario><p>Com esses custos, imposto e despesas, não existe preço que dê {pc(e.meta_pct)} de lucro: as taxas e os percentuais já comem tudo. Baixe a meta ou reveja custos e despesas.</p></Empresario> : <>
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="rounded-2xl bg-brand-700 p-4 text-white sm:col-span-1"><p className="text-xs opacity-80">Preço para {pc(e.meta_pct)} de lucro no {canal}</p><p className="mt-1 text-3xl font-bold tabular-nums">{brl(ideal)}</p><p className="mt-1 text-sm opacity-90">Sobra {brl(r!.lucro)} por venda</p></div>
            <div className="rounded-2xl bg-canvas p-4"><p className="text-xs text-ink-muted">Preço mínimo, sem prejuízo</p><p className="mt-1 text-2xl font-semibold tabular-nums">{brl(minimo)}</p><p className="mt-1 text-xs text-ink-muted">Abaixo disso, cada venda custa dinheiro.</p></div>
            {atual ? <div className={cn("rounded-2xl p-4", atual.lucro < 0 ? "bg-coral-50" : "bg-canvas")}><p className="text-xs text-ink-muted">Seu preço de hoje, {brl(e.preco_atual)}</p><p className={cn("mt-1 text-2xl font-semibold tabular-nums", atual.lucro < 0 && "text-coral-600")}>{brl(atual.lucro)}</p><p className="mt-1 text-xs text-ink-muted">{pc(atual.lucro_pct)} de lucro por venda</p></div>
              : <div className="rounded-2xl bg-canvas p-4"><p className="text-xs text-ink-muted">O canal leva</p><p className="mt-1 text-2xl font-semibold tabular-nums">{brl(r!.tarifas)}</p><p className="mt-1 text-xs text-ink-muted">{pc((r!.tarifas / ideal) * 100)} do preço em tarifas</p></div>}
          </div>
          {dicas.length > 0 && <Empresario>{dicas.map((d) => <p key={d}>{d}</p>)}</Empresario>}
          <details className="rounded-2xl border border-line p-4" open>
            <summary className="cursor-pointer font-semibold">Para onde vai cada real em {brl(ideal)}</summary>
            <ul className="mt-3 divide-y divide-line text-sm">{r!.linhas.map((l) => <li key={l.rotulo} className="flex items-baseline justify-between gap-3 py-1.5"><span>{l.rotulo}{l.detalhe && <span className="block text-xs text-ink-muted">{l.detalhe}</span>}</span><span className="tabular-nums">− {brl(l.valor)}</span></li>)}
              <li className="flex justify-between gap-3 py-2 font-semibold"><span>Lucro por venda</span><span className="tabular-nums">{brl(r!.lucro)} ({pc(r!.lucro_pct)})</span></li></ul>
          </details>
          <div>
            <h4 className="font-semibold">Quanto cobrar para cada lucro</h4>
            <div className="mt-2 overflow-x-auto"><table className="w-full min-w-[420px] text-sm"><thead><tr className="text-left text-xs text-ink-muted"><th className="py-1 font-medium">Lucro</th><th className="font-medium">Preço</th><th className="font-medium">Tarifas</th><th className="font-medium">Sobra por venda</th></tr></thead>
              <tbody>{cen.map((c) => <tr key={c.meta} className={cn("border-t border-line", c.meta === e.meta_pct && "font-semibold")}><td className="py-1.5">{pc(c.meta)}</td><td className="tabular-nums">{c.preco === null ? "não fecha" : brl(c.preco)}</td><td className="tabular-nums">{brl(c.resultado?.tarifas)}</td><td className="tabular-nums">{brl(c.resultado?.lucro)}</td></tr>)}</tbody></table></div>
          </div>
          <div className="rounded-2xl border border-line p-4" data-uso-area="precos-ancora">
            <h4 className="font-semibold">Âncora: subir e dar desconto</h4>
            <p className="mt-1 text-sm text-ink-muted">O cliente compara com o preço cheio. Simule quanto subir e quanto descontar, partindo de {e.preco_atual ? "o seu preço de hoje" : "o preço ideal"}.</p>
            <div className="mt-3 grid grid-cols-2 gap-3 sm:max-w-sm"><Field label="Subir"><Num valor={subir} onChange={setSubir} sufixo="%" /></Field><Field label="Desconto"><Num valor={desc} onChange={setDesc} sufixo="%" /></Field></div>
            {ajuste && <p className="mt-3 text-sm">Preço cheio <b className="tabular-nums">{brl(ajuste.cheio)}</b>, com {pc(desc)} de desconto o cliente paga <b className="tabular-nums">{brl(ajuste.final)}</b> e sobram <b className={cn("tabular-nums", ajuste.resultado.lucro < 0 && "text-coral-600")}>{brl(ajuste.resultado.lucro)}</b> por venda ({pc(ajuste.resultado.lucro_pct)}).{" "}
              {ajuste.final < (ideal ?? 0) ? `Fica ${brl((ideal ?? 0) - ajuste.final)} abaixo do preço ideal.` : ajuste.resultado.lucro_pct >= e.meta_pct ? "Bate a sua meta." : ""}</p>}
            <p className="mt-3 text-xs text-ink-muted">Para chegar em {brl(ideal)} depois do desconto: {P.tabelaAncora(e).map((a) => `${a.desconto}% → cheio ${brl(a.cheio)}`).join(" · ")}.</p>
            <p className="mt-2 text-xs text-ink-muted">O preço cheio precisa ser um preço que você pratica de verdade. Subir só para dar desconto é propaganda enganosa pelo Código de Defesa do Consumidor, e as plataformas podem barrar a promoção.</p>
          </div>
        </>}
        <p className="text-xs text-ink-muted">Tarifas: {P.VIGENCIA[e.canal]}. Os canais mudam tarifas com frequência; confira no painel do canal antes de mudar o preço.</p>
      </div>}

      {falta && <p role="alert" className="mt-4 text-sm text-coral-600">{falta}</p>}
      <div className="mt-6 flex flex-wrap items-center justify-between gap-2">
        <Button variant="ghost" onClick={onFechar}>Cancelar</Button>
        <div className="flex gap-2">
          {passo > 0 && <Button variant="outline" onClick={() => setPasso(passo - 1)}>Voltar</Button>}
          {passo < 4 ? <Button disabled={!!falta || (passo === 0 && !canais.includes(e.canal))} onClick={() => setPasso(passo + 1)}>{passo === 3 ? "Ver meu preço" : "Continuar"}</Button>
            : <Button loading={salvando} disabled={!e.nome.trim()} onClick={() => onSalvar(e)}>Salvar na planilha</Button>}
        </div>
      </div>
    </div>
  );
}

/** Seção do painel do cliente (base = /api/public/c/:token ou /api/cliente). */
export function CalculadoraPrecos({ base }: { base: string }) {
  const qc = useQueryClient(), k = ["cliente-precos", base];
  const q = useQuery({ queryKey: k, queryFn: () => api.get<Dados>(`${base}/precos`) });
  const [editando, setEditando] = useState<{ id?: string; e: Entrada } | null>(null);
  const salvar = useMutation({
    mutationFn: ({ id, e }: { id?: string; e: Entrada }) => (id ? api.put(`${base}/precos/${id}`, e) : api.post(`${base}/precos`, e)),
    onSuccess: () => { qc.invalidateQueries({ queryKey: k }); setEditando(null); toast.success("Salvo. Ele já está na sua planilha."); }, onError: (x: Error) => toast.error(x.message) });
  const apagar = useMutation({ mutationFn: (id: string) => api.del(`${base}/precos/${id}`), onSuccess: () => { qc.invalidateQueries({ queryKey: k }); toast.success("Produto apagado."); }, onError: (x: Error) => toast.error(x.message) });
  if (q.error) return <section className="secao" id="precos"><LoadError error={q.error} retry={() => q.refetch()} /></section>;
  if (!q.data) return <section className="secao" id="precos"><Spinner /></section>;
  const { canais, itens } = q.data;
  if (!canais.length) return null;
  return (
    <section className="secao" id="precos" data-uso-area="precos">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div><h2 className="titulo">Calculadora de preços</h2><p className="mt-1 max-w-2xl text-sm text-ink-muted">O Empresário te leva do custo ao preço que dá lucro no {canais.map((c) => P.NOME_CANAL[c]).join(", ").replace(/, ([^,]*)$/, " e $1")}. Tudo o que você salvar vai para a sua planilha.</p></div>
        {!editando && <div className="flex flex-wrap gap-2">
          {itens.length > 0 && <a href={`${base}/precos/planilha`} className="inline-flex h-10 items-center gap-2 rounded-full border border-line bg-surface px-4 text-sm font-semibold hover:bg-canvas"><Download className="h-4 w-4" />Baixar planilha</a>}
          <Button onClick={() => setEditando({ e: P.novaEntrada(canais[0]) })}><Plus className="h-4 w-4" />Precificar produto</Button>
        </div>}
      </div>
      {editando ? <div className="mt-4"><Assistente key={editando.id ?? "novo"} inicial={editando.e} canais={canais} salvando={salvar.isPending} onFechar={() => setEditando(null)} onSalvar={(e) => salvar.mutate({ id: editando.id, e })} /></div>
        : itens.length === 0 ? <div className="mt-4"><Empresario><p>Comece pelo produto que mais vende. Em dois minutos você sabe o preço mínimo, o preço que dá o lucro que você quer e quanto pode dar de desconto.</p></Empresario></div>
        : <ul className="mt-4 grid gap-3 sm:grid-cols-2">{itens.map((i) => { const s = P.resumo(i.entrada); return (
          <li key={i.id} className="rounded-2xl border border-line bg-surface p-4">
            <div className="flex items-start justify-between gap-2"><div className="min-w-0"><p className="truncate font-semibold">{i.nome}</p><p className="text-xs text-ink-muted">{P.NOME_CANAL[i.canal]} · meta de {pc(i.entrada.meta_pct)}</p></div>
              <div className="flex shrink-0 gap-1"><button type="button" aria-label={`Editar ${i.nome}`} onClick={() => setEditando({ id: i.id, e: i.entrada })} className="rounded-full p-2 hover:bg-canvas"><Pencil className="h-4 w-4" /></button>
                <button type="button" aria-label={`Apagar ${i.nome}`} onClick={() => confirm(`Apagar ${i.nome} da planilha?`) && apagar.mutate(i.id)} className="rounded-full p-2 text-coral-600 hover:bg-canvas"><Trash2 className="h-4 w-4" /></button></div></div>
            <dl className="mt-3 grid grid-cols-3 gap-2 text-sm"><div><dt className="text-xs text-ink-muted">Mínimo</dt><dd className="tabular-nums">{brl(s.minimo)}</dd></div><div><dt className="text-xs text-ink-muted">Ideal</dt><dd className="font-semibold tabular-nums">{brl(s.ideal)}</dd></div>
              <div><dt className="text-xs text-ink-muted">{s.atual ? "Hoje sobra" : "Sobra"}</dt><dd className={cn("tabular-nums", (s.atual ?? s.resultado)?.lucro! < 0 && "text-coral-600")}>{brl((s.atual ?? s.resultado)?.lucro)}</dd></div></dl>
          </li>); })}</ul>}
    </section>
  );
}

/** Ficha do cliente: o que ele precificou, ao vivo, e a mesma planilha que ele baixa. */
export function PrecosDaFicha({ clienteId }: { clienteId: string }) {
  const q = useQuery({ queryKey: ["ficha-precos", clienteId], queryFn: () => api.get<Dados>(`/api/clientes/${clienteId}/precos`), refetchInterval: 30_000 });
  if (q.error) return <LoadError error={q.error} retry={() => q.refetch()} />;
  if (!q.data) return <Spinner />;
  const { canais, itens } = q.data;
  return (
    <div className="rounded-3xl border border-line bg-surface p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold">Calculadora de preços</h2>
        {itens.length > 0 && <a href={`/api/clientes/${clienteId}/precos/planilha`} className="inline-flex items-center gap-1.5 text-sm font-semibold text-brand-700 hover:underline"><Download className="h-4 w-4" />Planilha</a>}
      </div>
      <p className="mt-1 text-xs text-ink-muted">{canais.length ? `Aberta no painel dele para ${canais.map((c) => P.NOME_CANAL[c]).join(", ")}.` : "Sem contrato ativo: a calculadora não aparece no painel dele."}</p>
      {!itens.length ? <p className="mt-3 text-sm text-ink-muted">Ele ainda não precificou nenhum produto.</p>
        : <div className="mt-3 overflow-x-auto"><table className="w-full min-w-[520px] text-sm"><thead><tr className="text-left text-xs text-ink-muted"><th className="py-1 font-medium">Produto</th><th className="font-medium">Canal</th><th className="font-medium">Custo</th><th className="font-medium">Meta</th><th className="font-medium">Mínimo</th><th className="font-medium">Ideal</th><th className="font-medium">Preço de hoje</th><th className="font-medium">Atualizado</th></tr></thead>
          <tbody>{itens.map((i) => { const s = P.resumo(i.entrada); return (
            <tr key={i.id} className="border-t border-line"><td className="py-1.5 font-medium">{i.nome}</td><td>{P.NOME_CANAL[i.canal]}</td><td className="tabular-nums">{brl(i.entrada.custo)}</td><td>{pc(i.entrada.meta_pct)}</td><td className="tabular-nums">{brl(s.minimo)}</td><td className="tabular-nums font-semibold">{brl(s.ideal)}</td>
              <td className={cn("tabular-nums", s.atual && s.atual.lucro < 0 && "text-coral-600")}>{i.entrada.preco_atual ? `${brl(i.entrada.preco_atual)} (${pc(s.atual!.lucro_pct)})` : "—"}</td>
              <td className="text-xs text-ink-muted">{new Date(i.atualizado_em).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}{i.atualizado_por ? ` · ${i.atualizado_por}` : ""}</td></tr>); })}</tbody></table></div>}
    </div>
  );
}
