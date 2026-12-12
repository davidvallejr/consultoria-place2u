/**
 * PlacePay — o painel do vendedor (lateral da sala de reunião e página /placepay).
 * Monta a oferta na hora (produto, valor, forma, cartão e quanto de juros a Place2u assume), mostra na tela do cliente
 * por cima do vídeo e manda o link pelo WhatsApp. Acompanha o status ao vivo e dá baixa no Pix com "Recebi".
 */
import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Check, Copy, Eye, EyeOff, MessageCircle, MonitorUp, X } from "lucide-react";
import { api } from "@/lib/api";
import { cn } from "@/lib/cn";
import { Badge, Button, Field, Input, Select, Spinner, Switch } from "@/components/ui";
import { useMe } from "@/lib/session";
import { brl } from "./Checkout";
import { EditorModalidades, modalidadesApi, modelos, type ModalidadeUI } from "./Modalidades";

interface CfgVendas {
  produtos: { id: string; nome: string; preco_centavos: number | null; entrada_minima_centavos?: number | null; encontros?: number | null }[];
  cartao: { max_parcelas: number; juros_mes_pct: number; opcoes_sem_juros: number[]; padrao_sem_juros: number };
  cartao_disponivel: boolean; pix_mp_disponivel: boolean; pix_chave_ok: boolean; confirmacao_padrao: "manual" | "mercadopago";
  formas: { id: Forma; rotulo: string }[]; categorias: { k: string; rotulo: string }[];
}
type Forma = "avista" | "hibrido" | "playparcela" | "recorrente" | "semanal" | "personalizado";
interface Cob { id: string; n: number; codigo: string; tipo: string; meio_fixo: string | null; centavos: number; vencimento: string; status: string; vencida: boolean; meio: string | null; parcelas_cartao: number | null; informado_em: string | null }
export interface PedidoPP { aprovacao?: { status?: string; motivos?: string[]; codigo?: string; enviados?: { nome: string; em: string; erro: string | null }[]; decidido_por?: string } | null; opcoes?: { id: string; rotulo: string }[] | null; opcao_escolhida?: string | null; id: string; codigo: string; produto: string; total_centavos: number; forma: Forma; status: string; exigir_dados?: boolean; contrato_dados_em?: string | null; contrato?: { status?: string; link_assinatura?: string | null; ajuste?: { por: string; obs: string | null } | null } | null; nome: string; link: string; evento_id: string | null; criado_em: string; whatsapp_em: string | null; whatsapp_erro: string | null; confirmacao: string; cobrancas: Cob[] }
interface Contexto { ultimo_encontro: string | null; fim_contrato: string | null; data_limite: string | null; cliente_id: string | null; nome: string; email: string; telefone: string; documento: string; canais: string[]; categoria: string; pedidos: PedidoPP[] }

const CANAIS = [{ k: "ML", rotulo: "Mercado Livre", cor: "#FFE600" }, { k: "AMZ", rotulo: "Amazon", cor: "#FF9900" }, { k: "SHO", rotulo: "Shopee", cor: "#EE4D2D" }, { k: "TTK", rotulo: "TikTok", cor: "#25F4EE" }];
const FORMA_CURTA: Record<Forma, string> = { avista: "À vista", hibrido: "Pix + cartão", playparcela: "PlayParcela", semanal: "Semanal", recorrente: "Mensal", personalizado: "Personalizado" };
const centavos = (s: string) => { const t = s.replace(/[^\d,.]/g, ""); const v = t.includes(",") ? Number(t.replace(/\./g, "").replace(",", ".")) : Number(t.replace(/\.(?=\d{3}(\D|$))/g, "")); return Number.isFinite(v) ? Math.round(v * 100) : 0; };
const dataBR = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
const addDias = (iso: string, n: number) => { const d = new Date(`${iso}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const CONTRATO: Record<string, string> = { analise_juridica: "Contrato: em validação no jurídico", ajuste_juridico: "Contrato: jurídico pediu ajuste", preparando: "Contrato: preparando", aguardando_assinatura: "Contrato: aguardando assinatura", assinado: "Contrato assinado ✓", erro: "Contrato: com erro (tentando de novo)" };

export function VenderPlacePay({ eventoId, naSala = false, basePedidoId }: { eventoId?: string; naSala?: boolean; basePedidoId?: string | null }) {
  const qc = useQueryClient();
  const cfgQ = useQuery({ queryKey: ["pp-config"], queryFn: () => api.get<{ vendas: CfgVendas }>("/api/placepay/config") });
  const ctxQ = useQuery({ queryKey: ["pp-ctx", eventoId], queryFn: () => api.get<Contexto>(`/api/placepay/contexto/${eventoId}`), enabled: !!eventoId, refetchInterval: 4000 });
  const cfg = cfgQ.data?.vendas;

  const [produto, setProduto] = useState(""); const [valor, setValor] = useState(""); const [forma, setForma] = useState<Forma>("avista");
  const [pix, setPix] = useState(""); const [limite, setLimite] = useState(""); const [meses, setMeses] = useState(12);
  const [aceitaCartao, setAceitaCartao] = useState(true); const [semJuros, setSemJuros] = useState(1); const [confirmacao, setConfirmacao] = useState<"manual" | "mercadopago">("manual");
  const [nome, setNome] = useState(""); const [tel, setTel] = useState(""); const [email, setEmail] = useState(""); const [doc, setDoc] = useState("");
  const [canais, setCanais] = useState<string[]>([]); const [categoria, setCategoria] = useState("geral"); const [whats, setWhats] = useState(true);
  const [montando, setMontando] = useState(true);
  const [entrada, setEntrada] = useState(""); const [ultimo, setUltimo] = useState(""); const [exigirDados, setExigirDados] = useState(true);
  const [mods, setMods] = useState<ModalidadeUI[]>([]); const [encontros, setEncontros] = useState("");

  useEffect(() => { if (cfg) { setSemJuros(cfg.cartao.padrao_sem_juros); setConfirmacao(cfg.pix_mp_disponivel ? cfg.confirmacao_padrao : "manual"); setAceitaCartao(cfg.cartao_disponivel); if (!produto && cfg.produtos[0]) { setProduto(cfg.produtos[0].nome); if (cfg.produtos[0].preco_centavos) setValor(String(cfg.produtos[0].preco_centavos / 100)); } } }, [cfg]); // eslint-disable-line react-hooks/exhaustive-deps
  // "nova cobrança para este cliente": puxa os dados do pedido de origem
  const baseQ = useQuery({ queryKey: ["pp-base", basePedidoId], queryFn: () => api.get<Record<string, any>>(`/api/placepay/pedidos/${basePedidoId}`), enabled: !!basePedidoId });
  const [baseCliente, setBaseCliente] = useState<string | null>(null);
  useEffect(() => { const b = baseQ.data; if (b) { setNome(b.nome ?? ""); setTel(b.telefone ? String(b.telefone).replace(/^55/, "") : ""); setEmail(b.email ?? ""); setDoc(b.documento ?? ""); setCanais(b.canais ?? []); setCategoria(b.categoria ?? "geral"); setBaseCliente(b.cliente_id ?? null); setProduto(b.produto ?? ""); } }, [baseQ.data]);
  const ctx = ctxQ.data;
  useEffect(() => { if (ctx) { setNome((n) => n || ctx.nome); setTel((t) => t || ctx.telefone); setEmail((e) => e || ctx.email); setDoc((d) => d || ctx.documento); setCanais((c) => (c.length ? c : ctx.canais)); setCategoria((c) => (c !== "geral" ? c : ctx.categoria)); if (ctx.pedidos.length) setMontando(false); setUltimo((u) => u || ctx.ultimo_encontro || (ctx.fim_contrato ?? "")); } }, [ctx?.cliente_id, ctx?.pedidos.length]); // eslint-disable-line react-hooks/exhaustive-deps

  const total = centavos(valor);
  const corpo = useMemo(() => ({
    produto, total_centavos: total, forma, confirmacao, aceita_cartao: aceitaCartao, cartao_sem_juros_ate: semJuros,
    pix_centavos: forma === "hibrido" ? centavos(pix) : null, data_limite: forma === "playparcela" ? limite || null : null, meses: forma === "recorrente" ? meses : null,
    entrada_centavos: forma === "semanal" ? centavos(entrada) || null : null, ultimo_encontro: forma === "semanal" || forma === "personalizado" ? ultimo || null : null, exigir_dados: exigirDados,
    ...(forma === "personalizado" ? (mods.length > 1 ? { opcoes: modalidadesApi(mods) } : { blocos: modalidadesApi(mods)[0]?.blocos ?? [] }) : {}),
    encontros: Number(encontros) || null,
    nome: nome.trim(), telefone: tel || null, email: email || null, documento: doc || null, canais, categoria, cliente_id: ctx?.cliente_id ?? baseCliente, evento_id: eventoId ?? null,
  }), [produto, total, forma, confirmacao, aceitaCartao, semJuros, pix, limite, meses, entrada, ultimo, exigirDados, mods, encontros, nome, tel, email, doc, canais, categoria, ctx?.cliente_id, baseCliente, eventoId]);

  const sim = useQuery({
    queryKey: ["pp-sim", corpo.total_centavos, forma, corpo.pix_centavos, corpo.data_limite, corpo.meses, corpo.entrada_centavos, corpo.ultimo_encontro, semJuros, canais.join(), JSON.stringify(mods), produto, encontros],
    queryFn: () => api.post<Sim>("/api/placepay/simular", corpo),
    enabled: total >= 100 && !!produto && (forma !== "personalizado" || mods.length > 0), retry: false,
  });

  const criar = useMutation({
    mutationFn: (mostrar: boolean) => api.post<{ id: string; link: string; aprovacao?: { status: string; aviso: string | null }; sala: { convidados?: number; erro?: string } | null; whatsapp: { ok: boolean; erro: string | null } | null }>("/api/placepay/pedidos", { ...corpo, mostrar, whatsapp: whats }),
    onSuccess: (r, mostrar) => {
      if (r.aprovacao) {
        toast.message(r.aprovacao.aviso ?? "Entrada abaixo do mínimo: pedi aprovação ao gestor no WhatsApp. O link libera sozinho quando ele aprovar.");
        setMontando(false); qc.invalidateQueries({ queryKey: ["pp-ctx", eventoId] }); qc.invalidateQueries({ queryKey: ["pp-pedidos"] });
        return;
      }
      const partes = [mostrar ? (r.sala?.erro ? `Tela: ${r.sala.erro}` : r.sala?.convidados ? "Na tela do cliente ✓" : "Cliente ainda não está na sala — abre quando ele entrar") : "Link criado ✓", whats ? (r.whatsapp?.ok ? "WhatsApp enviado ✓" : `WhatsApp não foi: ${r.whatsapp?.erro ?? "?"}`) : null].filter(Boolean);
      toast.success(partes.join(" · "));
      if (!eventoId) void navigator.clipboard.writeText(r.link).catch(() => null);
      setMontando(false); qc.invalidateQueries({ queryKey: ["pp-ctx", eventoId] }); qc.invalidateQueries({ queryKey: ["pp-pedidos"] });
    },
    onError: (e) => toast.error((e as Error).message),
  });

  if (!cfg) return <Spinner />;
  const semPix = !cfg.pix_chave_ok && !cfg.pix_mp_disponivel;
  const pedidos = ctx?.pedidos ?? [];

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h3 className="text-base font-bold">Place<span className="text-brand-600">Pay</span> <span className="text-sm font-normal text-ink-muted">· fechar agora</span></h3>
        {pedidos.length > 0 && <Button size="sm" variant={montando ? "ghost" : "outline"} onClick={() => setMontando(!montando)}>{montando ? "Ver pedidos" : "+ Nova oferta"}</Button>}
      </div>
      {semPix && <p className="rounded-xl bg-amber-950/50 px-3 py-2 text-sm text-amber-300 ring-1 ring-amber-900">Falta a chave Pix CNPJ da Place2u (ou o Mercado Pago) em <a className="underline" href="/placepay?aba=config">Configurações › PlacePay</a>.</p>}

      {(montando || !pedidos.length) ? (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-1.5">
            {cfg.produtos.map((p) => <Chip key={p.id} on={produto === p.nome} onClick={() => { setProduto(p.nome); if (p.preco_centavos) setValor(String(p.preco_centavos / 100)); }}>{p.nome}</Chip>)}
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Produto"><Input value={produto} onChange={(e) => setProduto(e.target.value)} /></Field>
            <Field label="Valor total (R$)"><Input inputMode="decimal" value={valor} onChange={(e) => setValor(e.target.value)} placeholder="6.000,00" className="text-lg font-semibold" /></Field>
          </div>

          <div className="grid grid-cols-3 gap-1 rounded-xl bg-canvas p-1 sm:grid-cols-6">
            {cfg.formas.map((f) => <button key={f.id} type="button" title={f.rotulo} onClick={() => { setForma(f.id); if (f.id === "personalizado" && !mods.length && total >= 100) setMods(modelos(total, ultimo ? addDias(ultimo, -7) : null)); }} className={cn("rounded-lg px-1 py-2 text-xs font-semibold transition", forma === f.id ? "bg-surface shadow ring-1 ring-line" : "text-ink-muted hover:text-ink")}>{FORMA_CURTA[f.id]}</button>)}
          </div>
          {forma === "hibrido" && <Field label="Quanto vai no Pix (R$)" hint={total && centavos(pix) ? `Cartão: ${brl(Math.max(0, total - centavos(pix)))}` : "O resto vai no cartão."}><Input inputMode="decimal" value={pix} onChange={(e) => setPix(e.target.value)} placeholder="2.000,00" /></Field>}
          {forma === "playparcela" && <Field label="Data-limite (tudo pago até)" hint="Quanto mais longe, menor a entrada (até 7 dias = à vista; 30 = 50%; 60 = 30%; 120 = 25%; depois 20%)."><Input type="date" value={limite} onChange={(e) => setLimite(e.target.value)} /></Field>}
          {forma === "semanal" && (
            <div className="grid grid-cols-2 gap-3">
              <Field label="Entrada hoje (R$)"><Input inputMode="decimal" value={entrada} onChange={(e) => setEntrada(e.target.value)} placeholder="300,00" /></Field>
              <Field label="Último encontro" hint={ultimo ? `Última parcela até ${dataBR(addDias(ultimo, -7))} (7 dias antes).` : ctx && !ctx.ultimo_encontro ? "Sem encontros marcados: informe a data." : undefined}><Input type="date" value={ultimo} onChange={(e) => setUltimo(e.target.value)} /></Field>
            </div>
          )}
          {forma === "personalizado" && (
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <Field label="Último encontro" hint={ultimo ? `Quitação até ${dataBR(addDias(ultimo, -7))}.` : "Opcional: trava a quitação 7 dias antes."}><Input type="date" value={ultimo} onChange={(e) => setUltimo(e.target.value)} /></Field>
                <Field label="Encontros do contrato" hint="Liberação progressiva pelo valor pago."><Input type="number" min={1} max={60} value={encontros} onChange={(e) => setEncontros(e.target.value)} placeholder={String(cfg.produtos.find((p) => p.nome === produto)?.encontros ?? "6")} /></Field>
              </div>
              <EditorModalidades valor={mods} onChange={setMods} totalCent={total} limite={ultimo ? addDias(ultimo, -7) : null} />
            </div>
          )}
          {forma === "recorrente" && <Field label="Meses"><Select value={meses} onChange={(e) => setMeses(Number(e.target.value))}>{[2, 3, 4, 5, 6, 8, 10, 12, 18, 24, 36].map((m) => <option key={m} value={m}>{m} meses</option>)}</Select></Field>}

          {cfg.cartao_disponivel && (
            <div className="space-y-2 rounded-2xl bg-canvas p-3">
              {forma !== "hibrido" && <Switch checked={aceitaCartao} onChange={setAceitaCartao} label="Cliente pode pagar no cartão" />}
              {(aceitaCartao || forma === "hibrido") && (
                <div>
                  <p className="mb-1.5 text-xs font-semibold text-ink-muted">A Place2u assume os juros até</p>
                  <div className="flex flex-wrap gap-1.5">{cfg.cartao.opcoes_sem_juros.map((n) => <Chip key={n} on={semJuros === n} onClick={() => setSemJuros(n)}>{n === 1 ? "só 1×" : `${n}× sem juros`}</Chip>)}</div>
                  <p className="mt-1.5 text-[11px] text-ink-muted">Acima disso, até {cfg.cartao.max_parcelas}× com juros de {String(cfg.cartao.juros_mes_pct).replace(".", ",")}% a.m. pagos pelo cliente.</p>
                </div>
              )}
            </div>
          )}
          {cfg.pix_mp_disponivel && cfg.pix_chave_ok && (
            <div>
              <p className="mb-1.5 text-xs font-semibold text-ink-muted">Confirmação do Pix</p>
              <div className="flex gap-1.5"><Chip on={confirmacao === "manual"} onClick={() => setConfirmacao("manual")}>Chave CNPJ · eu confirmo</Chip><Chip on={confirmacao === "mercadopago"} onClick={() => setConfirmacao("mercadopago")}>Mercado Pago · automática</Chip></div>
            </div>
          )}

          <details className="rounded-2xl ring-1 ring-line" open={!ctx?.cliente_id}>
            <summary className="cursor-pointer px-3 py-2 text-sm font-semibold">Cliente {nome && <span className="font-normal text-ink-muted">· {nome}</span>}</summary>
            <div className="grid grid-cols-2 gap-3 p-3 pt-1">
              <Field label="Nome / empresa" className="col-span-2"><Input value={nome} onChange={(e) => setNome(e.target.value)} /></Field>
              <Field label="WhatsApp"><Input inputMode="tel" value={tel} onChange={(e) => setTel(e.target.value)} placeholder="(11) 98888-7777" /></Field>
              <Field label="E-mail"><Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
              <Field label="CPF/CNPJ"><Input value={doc} onChange={(e) => setDoc(e.target.value)} /></Field>
              <Field label="Categoria (losangos)"><Select value={categoria} onChange={(e) => setCategoria(e.target.value)}>{cfg.categorias.map((c) => <option key={c.k} value={c.k}>{c.rotulo}</option>)}</Select></Field>
              <div className="col-span-2"><p className="mb-1.5 text-xs font-semibold text-ink-muted">Canais (cores do checkout)</p>
                <div className="flex flex-wrap gap-1.5">{CANAIS.map((c) => <Chip key={c.k} on={canais.includes(c.k)} onClick={() => setCanais(canais.includes(c.k) ? canais.filter((x) => x !== c.k) : [...canais, c.k].slice(-2))}><span className="mr-1 inline-block h-2.5 w-2.5 rounded-full align-middle" style={{ background: c.cor }} />{c.rotulo}</Chip>)}</div></div>
            </div>
          </details>

          {sim.data?.aprovacao?.precisa && <p className="rounded-xl bg-amber-950/50 px-3 py-2 text-xs text-amber-300 ring-1 ring-amber-900"><b>Vai pedir aprovação do gestor</b> (WhatsApp): {sim.data.aprovacao.motivos.join(" · ")}. O link só libera depois do SIM.</p>}
          {sim.data?.modalidades && (
            <div className="space-y-2">{sim.data.modalidades.map((m) => (
              <div key={m.id} className="rounded-2xl p-3 text-xs ring-1 ring-line">
                <p className="mb-1 text-sm font-semibold">{m.rotulo}{m.entrada_centavos != null && <span className="font-normal text-ink-muted"> · entrada {brl(m.entrada_centavos)}</span>}</p>
                {m.erro ? <p className="text-coral-600">{m.erro}</p> : <ul className="grid grid-cols-2 gap-x-3">{m.parcelas!.map((p) => <li key={p.n} className="flex justify-between"><span className="text-ink-muted">{dataBR(p.vencimento)}{p.meio_fixo === "cartao" ? " · cartão" : ""}</span><b>{brl(p.centavos)}</b></li>)}</ul>}
              </div>
            ))}</div>
          )}
          {sim.data?.liberacao && <p className="text-[11px] text-ink-muted">Liberação dos encontros: {sim.data.liberacao.map((l) => `${l.encontro}º ${brl(l.necessario)}`).join(" · ")}</p>}
          {sim.data && !sim.data.modalidades && (
            <div className="overflow-hidden rounded-2xl ring-1 ring-line">
              <div className="h-1.5" style={{ background: sim.data.tema.gradiente }} />
              <ul className="space-y-1 p-3 text-sm">
                {sim.data.parcelas.map((p) => <li key={p.n} className="flex justify-between"><span className="text-ink-muted">{p.forma === "cartao" ? `Cartão · ${dataBR(p.vencimento)}` : p.tipo === "entrada" ? "Entrada (hoje)" : p.tipo === "unica" ? "Pagamento" : `${p.n}ª · ${dataBR(p.vencimento)}`}</span><b>{brl(p.centavos)}</b></li>)}
              </ul>
              {(aceitaCartao || forma === "hibrido") && cfg.cartao_disponivel && <p className="border-t border-line px-3 py-2 text-xs text-ink-muted">Cartão: {sim.data.cartao.filter((c) => c.semJuros).slice(-1).map((c) => `até ${c.n}× de ${brl(c.parcelaCent)} sem juros`)}{sim.data.cartao.length > 1 && ` · ${sim.data.cartao.at(-1)!.n}× de ${brl(sim.data.cartao.at(-1)!.parcelaCent)}`}</p>}
            </div>
          )}
          {sim.error && <p className="text-sm text-coral-600">{(sim.error as Error).message}</p>}

          <Switch checked={exigirDados} onChange={setExigirDados} label="Pedir os dados e gerar o contrato" description="O cliente preenche CNPJ, CPF, endereço… antes de pagar; paga a entrada e o contrato sai pronto para assinar." />
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={whats} onChange={(e) => setWhats(e.target.checked)} />Mandar o link no WhatsApp do cliente</label>
          <div className="flex flex-col gap-2">
            {eventoId && <Button size="lg" loading={criar.isPending && criar.variables === true} disabled={!sim.data || nome.trim().length < 2 || semPix} onClick={() => criar.mutate(true)}><MonitorUp className="h-4 w-4" />Mostrar na tela do cliente</Button>}
            <Button variant={eventoId ? "outline" : "primary"} loading={criar.isPending && criar.variables === false} disabled={!sim.data || nome.trim().length < 2 || semPix} onClick={() => criar.mutate(false)}>Só gerar o link</Button>
          </div>
        </div>
      ) : (
        <div className="space-y-3">{pedidos.map((p) => <CartaoPedido key={p.id} p={p} naSala={naSala} onMudou={() => qc.invalidateQueries({ queryKey: ["pp-ctx", eventoId] })} />)}</div>
      )}
    </div>
  );
}

interface Sim {
  parcelas: { n: number; vencimento: string; centavos: number; tipo: string; forma: string; meio_fixo?: string | null }[]; cartao: { n: number; parcelaCent: number; totalCent: number; semJuros: boolean }[]; tema: { gradiente: string; nome: string };
  modalidades: { id: string; rotulo: string; entrada_centavos?: number; erro?: string; parcelas?: { n: number; vencimento: string; centavos: number; meio_fixo: string | null }[] }[] | null;
  aprovacao: { precisa: boolean; motivos: string[] }; liberacao: { encontro: number; necessario: number }[] | null;
}

function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return <button type="button" onClick={onClick} className={cn("rounded-full px-3 py-1.5 text-xs font-semibold ring-1 transition", on ? "bg-ink text-canvas ring-ink" : "bg-surface text-ink-muted ring-line hover:text-ink")}>{children}</button>;
}

const STATUS: Record<string, [string, string]> = {
  aberto: ["Aguardando", "bg-amber-950/50 text-amber-300 ring-amber-900"], parcial: ["Parcial", "bg-sky-950/50 text-sky-300 ring-sky-900"],
  pago: ["Pago ✓", "bg-emerald-950/50 text-emerald-300 ring-emerald-900"], cancelado: ["Cancelado", "bg-canvas text-ink-muted ring-line"],
};

export function CartaoPedido({ p, naSala, onMudou }: { p: PedidoPP; naSala?: boolean; onMudou: () => void }) {
  const acao = useMutation({
    mutationFn: ({ url, corpo }: { url: string; corpo?: unknown }) => api.post<any>(url, corpo ?? {}),
    onSuccess: (r, v) => { onMudou(); if (v.url.endsWith("/whatsapp")) toast[r.ok ? "success" : "error"](r.ok ? "WhatsApp enviado." : r.erro); else if (v.url.endsWith("/mostrar")) toast.success((v.corpo as any)?.abrir ? (r.convidados ? "Na tela do cliente." : "O cliente ainda não está na sala.") : "Fechado na tela do cliente."); else if (v.url.endsWith("/recebi")) toast.success("Baixa feita. O cliente já vê aprovado."); },
    onError: (e) => toast.error((e as Error).message),
  });
  const me = useMe().data;
  const aguardando = p.aprovacao?.status === "aguardando";
  const [st, tom] = aguardando ? ["Aguardando gestor", "bg-amber-950/50 text-amber-300 ring-amber-900"] : STATUS[p.status] ?? STATUS.aberto;
  const aberto = p.status === "aberto" || p.status === "parcial";
  return (
    <div className={cn("rounded-2xl p-3 ring-1", p.status === "pago" ? "bg-emerald-950/50 ring-emerald-900" : "bg-surface ring-line")}>
      <div className="flex items-start justify-between gap-2">
        <div><p className="font-semibold">{p.produto} · {brl(p.total_centavos)}</p><p className="text-xs text-ink-muted">{p.nome} · {FORMA_CURTA[p.forma]} · {p.codigo}</p></div>
        <Badge tone={tom}>{st}</Badge>
      </div>
      <ul className="mt-2 space-y-1 text-sm">
        {p.cobrancas.filter((c) => c.status !== "cancelado").map((c) => (
          <li key={c.id} className="flex items-center justify-between gap-2">
            <span className="text-ink-muted">{c.meio_fixo === "cartao" ? "Cartão" : c.tipo === "entrada" ? "Entrada" : c.tipo === "unica" ? "Pagamento" : `${c.n}ª`} · {dataBR(c.vencimento)} · <b className="text-ink">{brl(c.centavos)}</b>
              {c.vencida && <span className="ml-1 text-coral-600">atrasada</span>}</span>
            {c.status === "pago" ? <span className="flex items-center gap-1 text-xs font-semibold text-emerald-300"><Check className="h-3.5 w-3.5" />{c.meio === "cartao_mp" ? `cartão ${c.parcelas_cartao ?? ""}×` : "Pix"}</span>
              : c.meio_fixo !== "cartao" && <Button size="sm" variant={c.status === "em_analise" ? "primary" : "outline"} className={cn("h-7", c.status === "em_analise" && "animate-pulse")} loading={acao.isPending && acao.variables?.url.includes(c.id)}
                onClick={() => { if (confirm(`Confirmar que o Pix de ${brl(c.centavos)} caiu na conta?`)) acao.mutate({ url: `/api/placepay/cobrancas/${c.id}/recebi` }); }}>{c.status === "em_analise" ? "Cliente pagou? Recebi" : "Recebi"}</Button>}
          </li>
        ))}
      </ul>
      {aguardando && (
        <div className="mt-2 rounded-xl bg-amber-950/50 p-2 text-xs text-amber-300 ring-1 ring-amber-900">
          <p><b>Aprovação da entrada</b> · {p.aprovacao?.motivos?.join(" · ")}</p>
          <p className="mt-0.5">{p.aprovacao?.enviados?.length ? `Enviado a ${p.aprovacao.enviados.map((e) => e.nome + (e.erro ? " (falhou)" : "")).join(" → ")}` : "Nenhum aprovador com WhatsApp configurado."}</p>
          {me?.isAdmin && <div className="mt-1.5 flex gap-1.5"><Button size="sm" className="h-7" onClick={() => acao.mutate({ url: `/api/placepay/pedidos/${p.id}/aprovacao`, corpo: { decisao: "aprovado" } })}>Aprovar</Button><Button size="sm" variant="ghost" className="h-7 text-coral-600" onClick={() => acao.mutate({ url: `/api/placepay/pedidos/${p.id}/aprovacao`, corpo: { decisao: "recusado" } })}>Recusar</Button></div>}
        </div>
      )}
      {p.aprovacao?.decidido_por && <p className="mt-1 text-[11px] text-ink-muted">Entrada {p.aprovacao.status} por {p.aprovacao.decidido_por}</p>}
      {p.opcoes?.length && !p.opcao_escolhida ? <p className="mt-1 text-[11px] text-ink-muted">Cliente ainda vai escolher entre {p.opcoes.map((o) => o.rotulo).join(" ou ")}</p> : null}
      {p.whatsapp_erro && <p className="mt-1 text-[11px] text-coral-600">WhatsApp: {p.whatsapp_erro}</p>}
      {p.exigir_dados && <p className="mt-1 text-[11px] text-ink-muted">{p.contrato?.status ? CONTRATO[p.contrato.status] ?? p.contrato.status : p.contrato_dados_em ? "Dados do contrato recebidos ✓" : "Aguardando os dados do contrato"}</p>}
      {p.contrato?.ajuste && p.contrato.status === "ajuste_juridico" && <p className="mt-1 text-[11px] text-coral-600">Ajuste pedido por {p.contrato.ajuste.por}: {p.contrato.ajuste.obs ?? "(sem detalhe)"}</p>}
      {me?.isAdmin && p.exigir_dados && p.contrato_dados_em && p.contrato?.status !== "assinado" && <AcoesContrato p={p} onMudou={onMudou} />}
      {aberto && (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {naSala && p.evento_id && <><Button size="sm" variant="outline" className="h-7" onClick={() => acao.mutate({ url: `/api/placepay/pedidos/${p.id}/mostrar`, corpo: { abrir: true } })}><Eye className="h-3.5 w-3.5" />Mostrar</Button>
            <Button size="sm" variant="ghost" className="h-7" onClick={() => acao.mutate({ url: `/api/placepay/pedidos/${p.id}/mostrar`, corpo: { abrir: false } })}><EyeOff className="h-3.5 w-3.5" />Fechar tela</Button></>}
          <Button size="sm" variant="ghost" className="h-7" onClick={() => acao.mutate({ url: `/api/placepay/pedidos/${p.id}/whatsapp` })}><MessageCircle className="h-3.5 w-3.5" />WhatsApp</Button>
          <Button size="sm" variant="ghost" className="h-7" onClick={() => { void navigator.clipboard.writeText(p.link); toast.success("Link copiado."); }}><Copy className="h-3.5 w-3.5" />Link</Button>
          <Button size="sm" variant="ghost" className="h-7 text-coral-600" onClick={() => { if (confirm("Cancelar este pedido? As cobranças em aberto param.")) acao.mutate({ url: `/api/placepay/pedidos/${p.id}/cancelar` }); }}><X className="h-3.5 w-3.5" />Cancelar</Button>
        </div>
      )}
    </div>
  );
}

/** Gestor: colar o link da Autentique (enquanto o CRM não devolve sozinho), validar pelo jurídico, marcar assinado. */
function AcoesContrato({ p, onMudou }: { p: PedidoPP; onMudou: () => void }) {
  const [link, setLink] = useState("");
  const m = useMutation({ mutationFn: ({ url, corpo }: { url: string; corpo?: unknown }) => api.post<{ status: string }>(url, corpo ?? {}), onSuccess: (r) => { toast.success(CONTRATO[r.status] ?? r.status); setLink(""); onMudou(); }, onError: (e) => toast.error((e as Error).message) });
  const st = p.contrato?.status;
  return (
    <div className="mt-2 space-y-1.5 rounded-xl bg-canvas p-2 text-xs">
      {(!st || st === "preparando" || st === "ajuste_juridico" || st === "erro") && (
        <div className="flex gap-1.5"><Input className="h-7 text-xs" value={link} onChange={(e) => setLink(e.target.value)} placeholder="Link de assinatura da Autentique (https://…)" /><Button size="sm" className="h-7" disabled={!link.startsWith("https://")} loading={m.isPending} onClick={() => m.mutate({ url: `/api/placepay/pedidos/${p.id}/contrato`, corpo: { link_assinatura: link } })}>Contrato gerado</Button></div>
      )}
      {st === "analise_juridica" && <div className="flex gap-1.5"><Button size="sm" className="h-7" onClick={() => m.mutate({ url: `/api/placepay/pedidos/${p.id}/juridico`, corpo: { decisao: "ok" } })}>Jurídico OK · liberar</Button><Button size="sm" variant="ghost" className="h-7" onClick={() => { const obs = prompt("O que o jurídico pediu para ajustar?"); if (obs !== null) m.mutate({ url: `/api/placepay/pedidos/${p.id}/juridico`, corpo: { decisao: "ajuste", obs } }); }}>Pedir ajuste</Button></div>}
      {st === "aguardando_assinatura" && <Button size="sm" variant="outline" className="h-7" onClick={() => m.mutate({ url: `/api/placepay/pedidos/${p.id}/assinado` })}>Marcar como assinado</Button>}
    </div>
  );
}
