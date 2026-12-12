/**
 * PlacePay (/placepay): visão geral (o que fazer hoje), cobranças e vendas em listas editáveis, link de pagamento rápido,
 * venda parcelada e configuração em seções (gestor).
 */
import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Link2, Trash2, Upload } from "lucide-react";
import { api } from "@/lib/api";
import { useMe } from "@/lib/session";
import { Badge, Button, Field, Input, PageHeader, Select, Spinner, Switch, Tabs } from "@/components/ui";
import { VenderPlacePay } from "@/components/placepay/VenderPlacePay";
import { LinkRapido, PainelCobranca, PainelVenda, TabelaCobrancas, TabelaVendas, VisaoGeral } from "@/components/placepay/Gestao";
import { ClientesCobranca, ConfigClosers, ConfigCobranca, ConfigContrato, type CfgCobranca, type CfgContrato } from "@/components/placepay/Extrato";

type Aba = "inicio" | "cobrancas" | "vendas" | "clientes" | "vender" | "config";
const VELHAS: Record<string, Aba> = { pedidos: "vendas", imagens: "config" };

export default function PlacePayPage() {
  const me = useMe().data;
  const [sp, setSp] = useSearchParams();
  const bruta = sp.get("aba") ?? "inicio";
  const aba = (VELHAS[bruta] ?? bruta) as Aba;
  const [cob, setCob] = useState<string | null>(null);
  const [venda, setVenda] = useState<string | null>(null);
  const [link, setLink] = useState(false);
  const ir = (a: string, filtro?: string) => setSp(filtro ? { aba: a, filtro } : { aba: a });
  const itens: { value: Aba; label: string }[] = [{ value: "inicio", label: "Visão geral" }, { value: "cobrancas", label: "Cobranças" }, { value: "vendas", label: "Vendas" }, { value: "clientes", label: "Clientes" }, ...(me?.isAdmin ? [{ value: "config" as const, label: "Configurações" }] : [])];
  return (
    <div className="page py-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <PageHeader title={<>Place<span className="text-brand-600">Pay</span></>} subtitle="Cobranças, vendas e links de pagamento: Pix, cartão e parcelas, com lembrete automático no WhatsApp." />
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => setSp({ aba: "vender" })}>Venda parcelada</Button>
          <Button onClick={() => setLink(true)}><Link2 className="h-4 w-4" />Novo link de pagamento</Button>
        </div>
      </div>
      {aba !== "vender" && <Tabs value={aba} onChange={(v) => setSp({ aba: v })} items={itens} className="mb-5" />}
      {aba === "inicio" && <VisaoGeral onAbrir={setCob} onVenda={setVenda} onIr={ir} />}
      {aba === "cobrancas" && <TabelaCobrancas filtroInicial={sp.get("filtro") ?? undefined} onAbrir={setCob} />}
      {aba === "vendas" && <TabelaVendas onAbrir={setVenda} />}
      {aba === "clientes" && <ClientesCobranca />}
      {aba === "vender" && <div className="max-w-2xl space-y-3"><Button variant="ghost" onClick={() => setSp({ aba: "vendas" })}>← Voltar</Button><div className="card p-5"><h2 className="mb-3 text-lg font-semibold">Venda parcelada</h2><VenderPlacePay key={sp.get("de") ?? "nova"} basePedidoId={sp.get("de")} /></div></div>}
      {aba === "config" && <ConfigAbas inicial={bruta === "imagens" ? "imagens" : undefined} />}
      <PainelCobranca id={cob} onFechar={() => setCob(null)} onVenda={setVenda} />
      <PainelVenda id={venda} onFechar={() => setVenda(null)} onCobranca={(id) => { setVenda(null); setCob(id); }} onNovaCobranca={(id) => setSp({ aba: "vender", de: id })} />
      <LinkRapido aberto={link} onFechar={() => setLink(false)} />
    </div>
  );
}

type SecCfg = "recebimento" | "cobranca" | "produtos" | "contrato" | "pos" | "closers" | "imagens";
function ConfigAbas({ inicial }: { inicial?: SecCfg }) {
  const [sec, setSec] = useState<SecCfg>(inicial ?? "recebimento");
  const itens: { value: SecCfg; label: string }[] = [{ value: "recebimento", label: "Recebimento" }, { value: "cobranca", label: "Cobrança e régua" }, { value: "produtos", label: "Produtos" }, { value: "contrato", label: "Contrato" }, { value: "pos", label: "Pós-pagamento" }, { value: "closers", label: "Closers" }, { value: "imagens", label: "Banco de imagens" }];
  return (
    <div className="space-y-4">
      <Tabs value={sec} onChange={setSec} items={itens} />
      {sec === "imagens" ? <Imagens /> : <Config sec={sec} />}
    </div>
  );
}

interface CfgAdmin extends CfgCobranca, CfgContrato {
  pix: { chave: string; tipo: string; nome: string; cidade: string } | null;
  mp: { public_key: string; final: string; teste: boolean; webhook: boolean; pix_ativo: boolean; cartao_ativo: boolean; email_padrao: string | null } | null;
  cartao: { max_parcelas: number; juros_mes_pct: number; opcoes_sem_juros: number[]; padrao_sem_juros: number };
  produtos: { id: string; nome: string; preco_centavos: number | null; preco_minimo_centavos?: number | null; entrada_minima_centavos?: number | null; encontros?: number | null; consultor_pct?: number | null }[]; confirmacao_padrao: "manual" | "mercadopago"; webhook_url: string;
  cs: { whatsapp: string | null; nome: string | null }; whatsapp_conectado: string | null;
}

function Config({ sec }: { sec: Exclude<SecCfg, "imagens"> }) {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["pp-config"], queryFn: () => api.get<{ admin: CfgAdmin }>("/api/placepay/config") });
  const inval = () => { qc.invalidateQueries({ queryKey: ["pp-config"] }); };
  const m = (url: string, metodo: "put" | "patch" | "del", msg: string) => ({ mutationFn: (b?: unknown) => (metodo === "del" ? api.del(url) : api[metodo](url, b)), onSuccess: () => { toast.success(msg); inval(); }, onError: (e: unknown) => toast.error((e as Error).message) });
  const sPix = useMutation(m("/api/placepay/config/pix", "put", "Chave Pix salva."));
  const sMP = useMutation(m("/api/placepay/config/mp", "put", "Mercado Pago conectado e testado."));
  const pMP = useMutation(m("/api/placepay/config/mp", "patch", "Salvo."));
  const dMP = useMutation(m("/api/placepay/config/mp", "del", "Mercado Pago desconectado."));
  const sCartao = useMutation(m("/api/placepay/config/cartao", "put", "Regras do cartão salvas. Já valem na próxima oferta."));
  const sGeral = useMutation(m("/api/placepay/config/geral", "put", "Salvo."));
  const sCS = useMutation(m("/api/placepay/config/cs", "put", "WhatsApp do CS salvo. Já aparece na tela de obrigado."));
  const [cs, setCs] = useState({ whatsapp: "", nome: "" });

  const c = q.data?.admin;
  const [pix, setPix] = useState({ chave: "", tipo: "cnpj", nome: "", cidade: "" });
  const [mp, setMp] = useState({ access_token: "", public_key: "" });
  const [cartao, setCartao] = useState({ max_parcelas: 12, juros_mes_pct: "2,99", opcoes: [1, 4, 7, 10], padrao: 1 });
  const [produtos, setProdutos] = useState<{ id: string; nome: string; preco: string; minimo: string; entrada: string; encontros: string; pct: string }[]>([]);
  const [webhook, setWebhook] = useState(""); const [emailPadrao, setEmailPadrao] = useState("");
  useEffect(() => {
    if (!c) return;
    if (c.pix) setPix(c.pix);
    setCartao({ max_parcelas: c.cartao.max_parcelas, juros_mes_pct: String(c.cartao.juros_mes_pct).replace(".", ","), opcoes: c.cartao.opcoes_sem_juros, padrao: c.cartao.padrao_sem_juros });
    const r = (x?: number | null) => (x ? String(x / 100).replace(".", ",") : "");
    setProdutos(c.produtos.map((p) => ({ id: p.id, nome: p.nome, preco: r(p.preco_centavos), minimo: r(p.preco_minimo_centavos), entrada: r(p.entrada_minima_centavos), encontros: p.encontros ? String(p.encontros) : "", pct: p.consultor_pct != null ? String(p.consultor_pct).replace(".", ",") : "" })));
    setEmailPadrao(c.mp?.email_padrao ?? "");
    setCs({ whatsapp: c.cs.whatsapp ?? "", nome: c.cs.nome ?? "" });
  }, [c]);
  if (!c) return <Spinner />;

  return (
    <div className="grid gap-5 lg:grid-cols-2">
      {sec === "recebimento" && <>
      <section className="card space-y-4 p-5">
        <h2 className="text-lg font-semibold">Pix na chave da Place2u</h2>
        <p className="text-sm text-ink-muted">O QR Code sai com o valor e o código da cobrança (aparece no seu extrato). Quando o Pix cair, o vendedor clica em <b>Recebi</b> e a tela do cliente vira “aprovado”.</p>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Tipo"><Select value={pix.tipo} onChange={(e) => setPix({ ...pix, tipo: e.target.value })}><option value="cnpj">CNPJ</option><option value="email">E-mail</option><option value="telefone">Telefone</option><option value="aleatoria">Aleatória</option><option value="cpf">CPF</option></Select></Field>
          <Field label="Chave"><Input value={pix.chave} onChange={(e) => setPix({ ...pix, chave: e.target.value })} placeholder="00.000.000/0001-00" /></Field>
          <Field label="Nome do recebedor (como no banco)"><Input value={pix.nome} onChange={(e) => setPix({ ...pix, nome: e.target.value })} placeholder="PLACE2U LTDA" /></Field>
          <Field label="Cidade"><Input value={pix.cidade} onChange={(e) => setPix({ ...pix, cidade: e.target.value })} placeholder="São Paulo" /></Field>
        </div>
        <Button loading={sPix.isPending} onClick={() => sPix.mutate(pix)}>Salvar chave Pix</Button>
      </section>

      <section className="card space-y-4 p-5">
        <div className="flex items-center gap-2"><h2 className="text-lg font-semibold">Mercado Pago</h2>{c.mp ? <Badge tone="bg-emerald-950/50 text-emerald-300 ring-emerald-900">conectado …{c.mp.final}{c.mp.teste ? " · teste" : ""}</Badge> : <Badge tone="bg-amber-950/50 text-amber-300 ring-amber-900">não conectado</Badge>}</div>
        <p className="text-sm text-ink-muted">Para o <b>cartão</b> e para o <b>Pix automático</b> (confirma sozinho). Pegue em mercadopago.com.br/developers › Suas integrações › Credenciais de produção.</p>
        <div className="grid gap-3">
          <Field label="Access Token"><Input type="password" autoComplete="off" value={mp.access_token} onChange={(e) => setMp({ ...mp, access_token: e.target.value })} placeholder="APP_USR-…" /></Field>
          <Field label="Public Key"><Input value={mp.public_key} onChange={(e) => setMp({ ...mp, public_key: e.target.value })} placeholder={c.mp?.public_key || "APP_USR-…"} /></Field>
        </div>
        <div className="flex gap-2"><Button loading={sMP.isPending} disabled={!mp.access_token || !mp.public_key} onClick={() => sMP.mutate(mp)}>Testar e salvar</Button>{c.mp && <Button variant="ghost" className="text-coral-600" onClick={() => { if (confirm("Desconectar o Mercado Pago? Cartão e Pix automático param.")) dMP.mutate(undefined); }}>Desconectar</Button>}</div>
        {c.mp && (
          <div className="space-y-3 border-t border-line pt-3">
            <Switch checked={c.mp.cartao_ativo} onChange={(v) => pMP.mutate({ cartao_ativo: v })} label="Cartão de crédito habilitado para os vendedores" />
            <Switch checked={c.mp.pix_ativo} onChange={(v) => pMP.mutate({ pix_ativo: v })} label="Pix automático (Mercado Pago) habilitado para os vendedores" description="O vendedor escolhe, na oferta, entre a chave CNPJ (ele confirma) e o automático (o Mercado Pago confirma; ~0,99% de taxa)." />
            <Field label="Confirmação do Pix que já vem marcada"><Select value={c.confirmacao_padrao} onChange={(e) => sGeral.mutate({ confirmacao_padrao: e.target.value, produtos: c.produtos })}><option value="manual">Chave CNPJ · o vendedor confirma</option><option value="mercadopago">Mercado Pago · automática</option></Select></Field>
            <Field label="E-mail padrão do pagador (Pix automático sem e-mail do cliente)"><div className="flex gap-2"><Input type="email" value={emailPadrao} onChange={(e) => setEmailPadrao(e.target.value)} placeholder="financeiro@place2u.com.br" /><Button variant="outline" onClick={() => pMP.mutate({ email_padrao: emailPadrao || null })}>Salvar</Button></div></Field>
            <Field label="Webhook (Mercado Pago › Suas integrações › Webhooks › evento Pagamentos)" hint={<>Cole esta URL lá e depois a <b>assinatura secreta</b> aqui. {c.mp.webhook ? "Assinatura configurada ✓" : "Sem assinatura, o sistema confere cada aviso direto na API (funciona, mas configure)."}</>}>
              <Input readOnly value={c.webhook_url} onFocus={(e) => e.currentTarget.select()} />
              <div className="mt-2 flex gap-2"><Input type="password" value={webhook} onChange={(e) => setWebhook(e.target.value)} placeholder="assinatura secreta" /><Button variant="outline" disabled={!webhook} onClick={() => { pMP.mutate({ webhook_secret: webhook }); setWebhook(""); }}>Salvar</Button></div>
            </Field>
            <p className="rounded-xl bg-amber-950/50 px-3 py-2 text-xs text-amber-300 ring-1 ring-amber-900">No Mercado Pago, deixe o <b>parcelamento por conta do vendedor</b> (sem juros para o comprador). O PlacePay já cobra os juros que você define abaixo; se o Mercado Pago também cobrar, o cliente paga juros duas vezes.</p>
          </div>
        )}
      </section>

      <section className="card space-y-4 p-5">
        <h2 className="text-lg font-semibold">Cartão: juros que a Place2u assume</h2>
        <p className="text-sm text-ink-muted">Marque as opções que o vendedor pode oferecer na reunião (“a Place2u assume os juros até N×”). Acima do escolhido, o cliente paga os juros abaixo.</p>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Parcelas no máximo"><Select value={cartao.max_parcelas} onChange={(e) => setCartao({ ...cartao, max_parcelas: Number(e.target.value) })}>{Array.from({ length: 12 }, (_, i) => i + 1).map((n) => <option key={n} value={n}>{n}×</option>)}</Select></Field>
          <Field label="Juros do cliente (% ao mês)"><Input inputMode="decimal" value={cartao.juros_mes_pct} onChange={(e) => setCartao({ ...cartao, juros_mes_pct: e.target.value })} /></Field>
        </div>
        <div>
          <p className="mb-2 text-xs font-semibold text-ink-muted">Opções liberadas para o vendedor (sem juros até…)</p>
          <div className="flex flex-wrap gap-1.5">{Array.from({ length: cartao.max_parcelas }, (_, i) => i + 1).map((n) => {
            const on = cartao.opcoes.includes(n);
            return <button key={n} type="button" disabled={n === 1} onClick={() => setCartao({ ...cartao, opcoes: on ? cartao.opcoes.filter((x) => x !== n) : [...cartao.opcoes, n].sort((a, b) => a - b) })}
              className={`h-9 w-12 rounded-xl text-sm font-semibold ring-1 transition ${on ? "bg-ink text-canvas ring-ink" : "bg-surface text-ink-muted ring-line hover:text-ink"}`}>{n}×</button>;
          })}</div>
        </div>
        <Field label="Já vem marcada na oferta"><Select value={cartao.padrao} onChange={(e) => setCartao({ ...cartao, padrao: Number(e.target.value) })}>{cartao.opcoes.filter((n) => n <= cartao.max_parcelas).map((n) => <option key={n} value={n}>{n === 1 ? "só 1× sem juros" : `até ${n}× sem juros`}</option>)}</Select></Field>
        <Button loading={sCartao.isPending} onClick={() => sCartao.mutate({ max_parcelas: cartao.max_parcelas, juros_mes_pct: Number(cartao.juros_mes_pct.replace(",", ".")) || 0, opcoes_sem_juros: cartao.opcoes, padrao_sem_juros: cartao.padrao })}>Salvar regras do cartão</Button>
      </section>

      </>}
      {sec === "pos" && <section className="card space-y-4 p-5">
        <h2 className="text-lg font-semibold">Tela de obrigado: CS no WhatsApp</h2>
        <p className="text-sm text-ink-muted">Pagou → a tela vira “Obrigado” com o botão <b>Falar com o CS no WhatsApp</b> (mensagem pronta com nome, produto e pedido). O link também vai na confirmação do WhatsApp.
          {!c.cs.whatsapp && <> Sem número aqui, usa o WhatsApp conectado ao sistema{c.whatsapp_conectado ? ` (${c.whatsapp_conectado})` : " (nenhum conectado ainda — o botão não aparece)"}.</>}</p>
        <div className="grid grid-cols-2 gap-3">
          <Field label="WhatsApp do CS"><Input inputMode="tel" value={cs.whatsapp} onChange={(e) => setCs({ ...cs, whatsapp: e.target.value })} placeholder="(11) 98888-7777" /></Field>
          <Field label="Nome no botão (opcional)"><Input value={cs.nome} onChange={(e) => setCs({ ...cs, nome: e.target.value })} placeholder="time de Sucesso do Cliente" /></Field>
        </div>
        <Button loading={sCS.isPending} onClick={() => sCS.mutate({ whatsapp: cs.whatsapp || null, nome: cs.nome || null })}>Salvar</Button>
      </section>}
      {sec === "cobranca" && <ConfigCobranca key={JSON.stringify([c.tarifas, c.regua, c.aprovacao])} c={c} onSalvo={inval} />}
      {sec === "contrato" && <ConfigContrato key={JSON.stringify([c.juridico, c.integracao])} c={c} onSalvo={inval} />}
      {sec === "closers" && <ConfigClosers />}

      {sec === "produtos" && <section className="card space-y-4 p-5 lg:col-span-2">
        <h2 className="text-lg font-semibold">Produtos e preços mínimos</h2>
        <p className="text-sm text-ink-muted">Atalhos do vendedor e a tabela do gestor: abaixo do <b>preço mínimo</b> ou da <b>entrada mínima</b>, a oferta pede aprovação (em Cobrança e régua). Encontros = liberação progressiva; % = recebível do consultor (vazio = o padrão de Cobrança e régua).</p>
        {produtos.map((p, i) => {
          const set = (k: string, v: string) => setProdutos(produtos.map((x, j) => (j === i ? { ...x, [k]: v } : x)));
          return (
            <div key={i} className="space-y-2 rounded-2xl p-3 ring-1 ring-line">
              <div className="flex gap-2"><Input value={p.nome} onChange={(e) => set("nome", e.target.value)} placeholder="Nome" /><Button variant="ghost" onClick={() => setProdutos(produtos.filter((_, j) => j !== i))}><Trash2 className="h-4 w-4" /></Button></div>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                <Field label="Preço cheio"><Input inputMode="decimal" value={p.preco} onChange={(e) => set("preco", e.target.value)} placeholder="R$" /></Field>
                <Field label="Preço mínimo"><Input inputMode="decimal" value={p.minimo} onChange={(e) => set("minimo", e.target.value)} placeholder="R$" /></Field>
                <Field label="Entrada mínima"><Input inputMode="decimal" value={p.entrada} onChange={(e) => set("entrada", e.target.value)} placeholder="R$" /></Field>
                <Field label="Encontros"><Input type="number" value={p.encontros} onChange={(e) => set("encontros", e.target.value)} placeholder="6" /></Field>
                <Field label="% consultor"><Input inputMode="decimal" value={p.pct} onChange={(e) => set("pct", e.target.value)} placeholder="padrão" /></Field>
              </div>
            </div>
          );
        })}
        <div className="flex gap-2">
          <Button variant="outline" onClick={() => setProdutos([...produtos, { id: `p${Date.now()}`, nome: "", preco: "", minimo: "", entrada: "", encontros: "", pct: "" }])}>+ Produto</Button>
          <Button loading={sGeral.isPending} onClick={() => { const cent = (s: string) => (s ? Math.round(Number(s.replace(/\./g, "").replace(",", ".")) * 100) || null : null); sGeral.mutate({ confirmacao_padrao: c.confirmacao_padrao, produtos: produtos.filter((p) => p.nome.trim()).map((p) => ({ id: p.id, nome: p.nome.trim(), preco_centavos: cent(p.preco), preco_minimo_centavos: cent(p.minimo), entrada_minima_centavos: cent(p.entrada), encontros: Number(p.encontros) || null, consultor_pct: p.pct ? Number(p.pct.replace(",", ".")) : null })) }); }}>Salvar produtos</Button>
        </div>
      </section>}
    </div>
  );
}

function Imagens() {
  const qc = useQueryClient();
  const cfg = useQuery({ queryKey: ["pp-config"], queryFn: () => api.get<{ vendas: { categorias: { k: string; rotulo: string }[] } }>("/api/placepay/config") });
  const q = useQuery({ queryKey: ["pp-imagens"], queryFn: () => api.get<{ itens: { id: string; categoria: string; arquivo: string; titulo: string | null }[] }>("/api/placepay/imagens") });
  const [cat, setCat] = useState("geral");
  const subir = useMutation({
    mutationFn: async (files: FileList) => { for (const f of Array.from(files)) { const fd = new FormData(); fd.append("arquivo", f); fd.append("categoria", cat); await api.post("/api/placepay/imagens", fd); } },
    onSuccess: () => { toast.success("Imagens no banco. Já aparecem nos losangos."); qc.invalidateQueries({ queryKey: ["pp-imagens"] }); }, onError: (e) => toast.error((e as Error).message),
  });
  const apagar = useMutation({ mutationFn: (id: string) => api.del(`/api/placepay/imagens/${id}`), onSuccess: () => qc.invalidateQueries({ queryKey: ["pp-imagens"] }) });
  const cats = cfg.data?.vendas.categorias ?? [];
  return (
    <div className="space-y-5">
      <div className="card flex flex-wrap items-end gap-3 p-5">
        <Field label="Categoria"><Select value={cat} onChange={(e) => setCat(e.target.value)}>{cats.map((c) => <option key={c.k} value={c.k}>{c.rotulo}</option>)}</Select></Field>
        <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-ink px-4 py-2.5 text-sm font-semibold text-canvas">{subir.isPending ? <Spinner className="h-4 w-4" /> : <Upload className="h-4 w-4" />}Enviar fotos<input type="file" accept="image/*" multiple className="hidden" onChange={(e) => e.target.files?.length && subir.mutate(e.target.files)} /></label>
        <p className="text-sm text-ink-muted">Fotos quadradas de produto, fundo limpo, ficam lindas no losango. A categoria vem do nicho do cliente; sem foto, entra um ícone elegante.</p>
      </div>
      {cats.map((c) => {
        const im = (q.data?.itens ?? []).filter((i) => i.categoria === c.k);
        return (
          <div key={c.k}>
            <h3 className="mb-2 text-sm font-semibold">{c.rotulo} <span className="font-normal text-ink-muted">· {im.length}</span></h3>
            <div className="flex flex-wrap gap-3">{im.map((i) => (
              <div key={i.id} className="group relative h-20 w-20 rotate-45 overflow-hidden rounded-[26%] ring-1 ring-line">
                <img src={i.arquivo} alt="" className="h-[142%] w-[142%] max-w-none -translate-x-[15%] -translate-y-[15%] -rotate-45 object-cover" />
                <button type="button" onClick={() => apagar.mutate(i.id)} className="absolute inset-0 hidden -rotate-45 items-center justify-center bg-black/50 text-white group-hover:flex"><Trash2 className="h-4 w-4" /></button>
              </div>
            ))}{!im.length && <p className="text-xs text-ink-muted">sem fotos (usa o ícone)</p>}</div>
          </div>
        );
      })}
    </div>
  );
}
